import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, type Authorization, type Config, type Entry, type Req, type UserNavigation } from '../src/policy.ts';
import { protect } from '../../matcher/src/index.ts';
import { createHash } from 'node:crypto';
const sha256 = (v: string) => createHash('sha256').update(v.trim().toLowerCase()).digest('hex');

const EMAIL = 'ddg.synthetic+policy@example.test';
const OTHER = 'ddg.synthetic.b+policy@example.test';
const cfg: Config = { mode: 'enforce', submissionWindowMs: 5000, uninspectableBody: 'block', exceptions: [], functionalControls: [
  { id: 'FC3', site: 'shop.test', method: 'POST', pathPattern: '^/api/email-available$', kinds: ['email'], transforms: ['plain'] }] };
const entry = (key: string, v: string, frameOrigin = 'https://shop.test', formKey = 'T|fA'): Entry => ({ key, frameOrigin, formKey, kind: 'email', prot: protect(key, v, 'email')!, current: true });
const req = (o: Partial<Req>): Req => ({ url: 'https://x.test/', method: 'GET', resourceType: 'Image', requesterOrigin: 'https://shop.test', isSubframe: false, topHost: 'shop.test', body: null, bodyStatus: 'none', ...o });
const auth = (o: Partial<Authorization> = {}): Authorization => ({ id: 'a1', frameOrigin: 'https://shop.test', formKey: 'T|fA', action: 'https://shop.test/subscribe?t=1', method: 'POST', fieldKeys: new Set(['k1']), currentKeys: ['k1'], armedAt: 1000, consumed: false, ...o });
const body = 'email=' + encodeURIComponent(EMAIL);

test('same-origin request is NOT trusted: hashed email to the form action origin is blocked', () => {
  const d = decide(req({ url: 'https://shop.test/g/collect?em=' + sha256(EMAIL) }), [entry('k1', EMAIL)], [], cfg, 2000);
  assert.equal(d.decision, 'block'); assert.equal(d.rule, 'P1_PRE_SUBMIT');
});

test('bound submission: allowed, and duplicates to the SAME recipient within the window are allowed', () => {
  const a = auth();
  const r = req({ url: 'https://shop.test/subscribe?t=1', method: 'POST', resourceType: 'Document', body, bodyStatus: 'inline' });
  assert.equal(decide(r, [entry('k1', EMAIL)], [a], cfg, 2000).rule, 'FC1_BOUND_SUBMISSION');
  const dup = decide(req({ url: 'https://shop.test/subscribe?t=2', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [a], cfg, 2100);
  assert.equal(dup.rule, 'FC1_DUPLICATE_SAME_RECIPIENT');
});

test('bound recipient: same path on a DIFFERENT origin is blocked', () => {
  const d = decide(req({ url: 'https://collect.shop.test/subscribe', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [auth()], cfg, 2000);
  assert.equal(d.decision, 'block'); assert.equal(d.rule, 'P2_POST_SUBMIT_UNBOUND');
});

test('bound recipient: a request after the window is blocked even to the same recipient', () => {
  const a = auth();
  decide(req({ url: 'https://shop.test/subscribe?t=1', method: 'POST', resourceType: 'Document', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [a], cfg, 2000);
  const late = decide(req({ url: 'https://shop.test/subscribe?t=1', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [a], cfg, 1000 + 5001);
  assert.equal(late.decision, 'block');
});

test('bound recipient: a request with plaintext AND a hashed copy is blocked', () => {
  const d = decide(req({ url: 'https://shop.test/subscribe?em=' + sha256(EMAIL), method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [auth()], cfg, 2000);
  assert.equal(d.decision, 'block');
});

const nav = (o: Partial<UserNavigation> = {}): UserNavigation => ({ id: 'n1', href: 'https://idp.test/authorize?login_hint=' + encodeURIComponent(EMAIL), frameOrigin: 'https://shop.test', armedAt: 1000, consumed: false, ...o });
test('P6: user-clicked top-level navigation to exactly the link URL, plaintext, is allowed once', () => {
  const n = nav();
  const r = req({ url: 'https://idp.test/authorize?login_hint=' + encodeURIComponent(EMAIL), resourceType: 'Document' });
  assert.equal(decide(r, [entry('k1', EMAIL)], [], cfg, 2000, [n]).rule, 'P6_USER_NAVIGATION');
  assert.equal(decide(r, [entry('k1', EMAIL)], [], cfg, 2100, [n]).decision, 'block');
});
test('P6: not for subframes, hashed values, other URLs, non-Document requests, or when disabled', () => {
  const url = 'https://idp.test/authorize?login_hint=' + encodeURIComponent(EMAIL);
  assert.equal(decide(req({ url, resourceType: 'Document', isSubframe: true }), [entry('k1', EMAIL)], [], cfg, 2000, [nav()]).decision, 'block');
  assert.equal(decide(req({ url: 'https://idp.test/authorize?h=' + sha256(EMAIL), resourceType: 'Document' }), [entry('k1', EMAIL)], [], cfg, 2000, [nav({ href: 'https://idp.test/authorize?h=' + sha256(EMAIL) })]).decision, 'block');
  assert.equal(decide(req({ url: url + '&x=1', resourceType: 'Document' }), [entry('k1', EMAIL)], [], cfg, 2000, [nav()]).decision, 'block');
  assert.equal(decide(req({ url, resourceType: 'Image' }), [entry('k1', EMAIL)], [], cfg, 2000, [nav()]).decision, 'block');
  assert.equal(decide(req({ url, resourceType: 'Document' }), [entry('k1', EMAIL)], [], { ...cfg, allowUserNavigation: false }, 2000, [nav()]).decision, 'block');
});

test('submission authorisation is not consumed by a request to a different destination', () => {
  const a = auth();
  const tracker = decide(req({ url: 'https://collect.shop.test/c', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [a], cfg, 2000);
  assert.equal(tracker.decision, 'block'); assert.equal(a.consumed, false);
});

test('a hashed-only request to the action URL cannot use the authorisation', () => {
  const a = auth();
  const h = sha256(EMAIL);
  const d = decide(req({ url: 'https://shop.test/subscribe?em=' + h, method: 'POST', resourceType: 'Fetch', body: 'x', bodyStatus: 'inline' }), [entry('k1', EMAIL)], [a], cfg, 2000);
  assert.equal(d.decision, 'block'); assert.equal(a.consumed, false);
});

test('authorisation for form A does not release form B values', () => {
  const a = auth();
  const d = decide(req({ url: 'https://shop.test/subscribe?t=1', method: 'POST', resourceType: 'Fetch', body: body + '&email2=' + encodeURIComponent(OTHER), bodyStatus: 'inline' }),
    [entry('k1', EMAIL), entry('k2', OTHER, 'https://shop.test', 'T|fB')], [a], cfg, 2000);
  assert.equal(d.decision, 'block');
});

test('authorisation expires after the submission window (first request)', () => {
  const d = decide(req({ url: 'https://shop.test/subscribe?t=1', method: 'POST', resourceType: 'Document', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [auth()], cfg, 1000 + 5001);
  assert.equal(d.decision, 'block');
});

test('FC2 applies only to subframes sending their own values to their own origin', () => {
  const e = entry('k9', EMAIL, 'https://pay.vendor.test', 'P|fPay');
  const own = decide(req({ url: 'https://pay.vendor.test/x?e=' + encodeURIComponent(EMAIL), requesterOrigin: 'https://pay.vendor.test', isSubframe: true }), [e], [], cfg, 0);
  assert.equal(own.rule, 'FC2_FIELD_OWNER_FRAME');
  const parentValueInFrame = decide(req({ url: 'https://ads.unknown-analytics.test/r?e=' + encodeURIComponent(EMAIL), requesterOrigin: 'https://ads.unknown-analytics.test', isSubframe: true }), [entry('k1', EMAIL)], [], cfg, 0);
  assert.equal(parentValueInFrame.decision, 'block');
  const topFrameOwnOrigin = decide(req({ url: 'https://shop.test/x?e=' + encodeURIComponent(EMAIL) }), [entry('k1', EMAIL)], [], cfg, 0);
  assert.equal(topFrameOwnOrigin.decision, 'block');
});

test('FC3 allows only the configured endpoint, method, kind and plaintext', () => {
  const ok = decide(req({ url: 'https://shop.test/api/email-available?t=1', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [], cfg, 0);
  assert.equal(ok.rule, 'FC3_FUNCTIONAL_CONTROL');
  const wrongPath = decide(req({ url: 'https://shop.test/api/email-available2', method: 'POST', resourceType: 'Fetch', body, bodyStatus: 'inline' }), [entry('k1', EMAIL)], [], cfg, 0);
  assert.equal(wrongPath.decision, 'block');
});

test('uninspectable body is blocked only when protected values exist', () => {
  assert.equal(decide(req({ method: 'POST', bodyStatus: 'uninspectable' }), [entry('k1', EMAIL)], [], cfg, 0).rule, 'UNINSPECTABLE_BODY');
  assert.equal(decide(req({ method: 'POST', bodyStatus: 'uninspectable' }), [], [], cfg, 0).decision, 'allow');
});

test('observe mode never blocks but records the rule', () => {
  const d = decide(req({ url: 'https://x.test/?e=' + encodeURIComponent(EMAIL) }), [entry('k1', EMAIL)], [], { ...cfg, mode: 'observe' }, 0);
  assert.equal(d.decision, 'allow'); assert.equal(d.rule, 'OBSERVE_P1_PRE_SUBMIT');
});

test('site exception disables the guard for that top-level site', () => {
  const d = decide(req({ url: 'https://x.test/?e=' + encodeURIComponent(EMAIL) }), [entry('k1', EMAIL)], [], { ...cfg, exceptions: ['shop.test'] }, 0);
  assert.equal(d.rule, 'EXCEPTION');
});
