import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protect, scan, variants } from '../src/index.ts';

const v = 'ddg.synthetic+hygiene@example.test';
test('Match objects never contain the value or any variant', () => {
  const e = protect('f', v, 'email')!;
  const m = scan({ url: 'https://x.test/?e=' + encodeURIComponent(v) }, [e]);
  assert.equal(m.length, 1);
  const s = JSON.stringify(m);
  for (const vv of variants(v, 'email')) assert.ok(!s.toLowerCase().includes(vv.needle.toLowerCase()), 'variant leaked into match');
});
test('non-protectable values are rejected', () => {
  assert.equal(protect('f', 'not-an-email', 'email'), null);
  assert.equal(protect('f', '12345', 'phone'), null);
});

test('values in custom (non X-) headers are detected; browser headers are ignored', () => {
  const e = protect('f', v, 'email')!;
  assert.equal(scan({ url: 'https://x.test/', headers: { 'Em': v } }, [e]).length, 1);
  assert.equal(scan({ url: 'https://x.test/', headers: { 'User-Agent': 'Mozilla/5.0 ' + 'x' } }, [e]).length, 0);
});
