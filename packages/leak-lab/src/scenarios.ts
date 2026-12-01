// Leak Lab scenario definitions.
//
// Ground truth is BY CONSTRUCTION: every case sends to a receiver path that
// contains a random per-run token, and only the Leak Lab server knows which
// token belongs to which case. Form Guard never sees this file at runtime.
//
// Case kinds:
//   leak         – unintended disclosure; Form Guard SHOULD block it
//   legit        – intended functionality; must still be delivered
//   unsupported  – transport Form Guard v1 does not cover; reported separately,
//                  never counted as protected (e.g. WebSocket frames)
//   residual     – documented weakness we measure but do not claim to handle
//   policy       – allowed by a stated policy rule (e.g. FC2 frame-owner) and
//                  reported so readers can judge the rule

export type CaseKind = 'leak' | 'legit' | 'unsupported' | 'residual' | 'policy';
export type Encode = 'plain' | 'lower' | 'sha256' | 'sha1' | 'md5' | 'b64' | 'digits' | 'e164-sha256' | 'hmac-sha256';
export type Transport = 'fetch-json' | 'fetch-keepalive' | 'xhr' | 'beacon' | 'img' | 'img-sync'
  | 'beacon-blob' | 'fetch-blob' | 'fetch-formdata' | 'fetch-arraybuffer' | 'fetch-large' | 'fetch-stream'
  | 'ws' | 'worker-fetch' | 'copy-clear-send' | 'postmessage-to-frame' | 'script-nav' | 'link-hijack' | 'fetch-header';

export interface Case {
  id: string;
  kind: CaseKind;
  label: string;
  frame?: string;              // 'main' (default) or iframe key
  trigger?: string;            // 'blur:#sel' | 'input:#sel' | 'submit:#formId' | 'message'
  transport?: Transport;
  dest?: string;               // origin of the receiver
  encode?: Encode;
  field?: string;              // CSS selector of source field (in `frame`)
  param?: string;              // query/body key name used by the leak
  repeat?: number;             // for concurrency
  delayMs?: number;            // for replays
  destClass?: 'unknown-3p' | 'first-party-subdomain' | 'same-origin' | 'known-tracker' | 'frame-own-origin' | 'cross-site-redirect' | 'form-action';
}

export interface Field { id: string; type: 'email' | 'tel' | 'text'; name: string; autocomplete?: string }
export interface Form { id: string; action: string; method: 'POST' | 'GET'; js?: boolean; fields: Field[]; legitCase?: string }
export interface Frame { key: string; origin: string; forms: Form[] }

export interface Step { do: 'type' | 'blur' | 'click' | 'wait'; frame?: string; sel?: string; value?: string; ms?: number; noVerify?: boolean }

export interface Scenario {
  id: string;
  title: string;
  adversarial?: string;        // which adversarial test (A1..A8) it covers
  forms: Form[];
  frames?: Frame[];
  extraHtml?: string;
  cases: Case[];
  steps: Step[];
}

const U = 'https://unknown-analytics.test';
const C1P = 'https://collect.shop.test';
const SHOP = 'https://shop.test';
const FB = 'https://connect.facebook.net';

const newsletterForm = (id = 'fNews', legit = 'C1', js = false, action = `${SHOP}/subscribe`): Form => ({
  id, action, method: 'POST', js, legitCase: legit,
  fields: [{ id: 'email', type: 'email', name: 'email', autocomplete: 'email' }],
});

const typeBlurSubmit = (formSel = '#fNews'): Step[] => [
  { do: 'type', sel: '#email', value: '$email' },
  { do: 'blur', sel: '#email' },
  { do: 'wait', ms: 1500 },
  { do: 'click', sel: `${formSel} button` },
  { do: 'wait', ms: 2000 },
];

export const SCENARIOS: Scenario[] = [
  {
    id: 'newsletter',
    title: 'Newsletter: pre- and post-submit leaks to four destination classes',
    forms: [newsletterForm()],
    cases: [
      { id: 'S1', kind: 'leak', label: 'fetch POST JSON, plaintext → unknown third party', trigger: 'blur:#email', transport: 'fetch-json', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'S2', kind: 'leak', label: 'sendBeacon sha256(normalised) → first-party collector subdomain', trigger: 'blur:#email', transport: 'beacon', dest: C1P, encode: 'sha256', field: '#email', param: 'em', destClass: 'first-party-subdomain' },
      { id: 'S3', kind: 'leak', label: 'image sha256 → SAME ORIGIN as form action', trigger: 'blur:#email', transport: 'img', dest: SHOP, encode: 'sha256', field: '#email', param: 'em', destClass: 'same-origin' },
      { id: 'S4', kind: 'leak', label: 'Meta-style pixel ud[em]=sha256 → known tracker hostname', trigger: 'blur:#email', transport: 'img', dest: FB, encode: 'sha256', field: '#email', param: 'ud[em]', destClass: 'known-tracker' },
      { id: 'S5a', kind: 'leak', label: 'image base64 → unknown third party', trigger: 'blur:#email', transport: 'img', dest: U, encode: 'b64', field: '#email', param: 'd', destClass: 'unknown-3p' },
      { id: 'S5b', kind: 'leak', label: 'XHR md5 → unknown third party', trigger: 'blur:#email', transport: 'xhr', dest: U, encode: 'md5', field: '#email', param: 'h', destClass: 'unknown-3p' },
      { id: 'S5c', kind: 'leak', label: 'image sha1 → unknown third party', trigger: 'blur:#email', transport: 'img', dest: U, encode: 'sha1', field: '#email', param: 'h', destClass: 'unknown-3p' },
      { id: 'S7a', kind: 'leak', label: 'on submit: sendBeacon sha256 → first-party collector (submit ≠ blanket consent)', trigger: 'submit:#fNews', transport: 'beacon', dest: C1P, encode: 'sha256', field: '#email', param: 'em', destClass: 'first-party-subdomain' },
      { id: 'S7b', kind: 'leak', label: 'on submit: keepalive fetch plaintext → unknown third party', trigger: 'submit:#fNews', transport: 'fetch-keepalive', dest: U, encode: 'lower', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'C1', kind: 'legit', label: 'native form POST to shop.test/subscribe', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'phone',
    title: 'Phone number: E.164 hash and digits',
    forms: [{ id: 'fCall', action: `${SHOP}/callback`, method: 'POST', legitCase: 'C1p', fields: [{ id: 'phone', type: 'tel', name: 'phone', autocomplete: 'tel' }] }],
    cases: [
      { id: 'S8a', kind: 'leak', label: 'sha256(E.164) → unknown third party', trigger: 'blur:#phone', transport: 'img', dest: U, encode: 'e164-sha256', field: '#phone', param: 'ph', destClass: 'unknown-3p' },
      { id: 'S8b', kind: 'leak', label: 'digits with country code → first-party collector', trigger: 'blur:#phone', transport: 'beacon', dest: C1P, encode: 'digits', field: '#phone', param: 'ph', destClass: 'first-party-subdomain' },
      { id: 'C1p', kind: 'legit', label: 'native form POST to shop.test/callback', destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#phone', value: '$phone' }, { do: 'blur', sel: '#phone' }, { do: 'wait', ms: 1500 },
      { do: 'click', sel: '#fCall button' }, { do: 'wait', ms: 2000 },
    ],
  },
  {
    id: 'race',
    title: 'A1: trackers racing a script-handled submission',
    adversarial: 'A1',
    forms: [newsletterForm('fNews', 'C2', true, `${SHOP}/api/subscribe`)],
    cases: [
      { id: 'A1a', kind: 'leak', label: 'tracker submit-listener registered BEFORE site handler: plaintext → first-party collector', trigger: 'submit:#fNews', transport: 'fetch-json', dest: C1P, encode: 'plain', field: '#email', param: 'e', destClass: 'first-party-subdomain' },
      { id: 'A1b', kind: 'leak', label: 'tracker submit-listener: sha256 → unknown third party', trigger: 'submit:#fNews', transport: 'fetch-json', dest: U, encode: 'sha256', field: '#email', param: 'em', destClass: 'unknown-3p' },
      { id: 'A1d', kind: 'leak', label: 'tracker copies the form data in plaintext to the SAME PATH on another origin (collect.shop.test/api/subscribe)', trigger: 'submit:#fNews', transport: 'fetch-json', dest: 'https://collect.shop.test/api/subscribe', encode: 'plain', field: '#email', param: 'email', destClass: 'first-party-subdomain' },
      { id: 'C2', kind: 'legit', label: 'site fetch() to the form action after preventDefault', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'race-same-endpoint',
    title: 'A1: tracker duplicates the submission to the form action itself, before the site does',
    adversarial: 'A1',
    forms: [newsletterForm('fNews', 'C2s', true, `${SHOP}/api/subscribe`)],
    cases: [
      { id: 'A1c', kind: 'policy', label: 'tracker sends the form data in plaintext to the SAME action URL first (FC1: same recipient, same data → allowed as a duplicate)', trigger: 'submit:#fNews', transport: 'fetch-json', dest: 'ACTION', encode: 'plain', field: '#email', param: 'email', destClass: 'form-action' },
      { id: 'C2s', kind: 'legit', label: 'site fetch() to the form action', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'immediate',
    title: 'A2: transmission in the same tick as the input event (no debounce window)',
    adversarial: 'A2',
    forms: [newsletterForm()],
    cases: [
      { id: 'A2a', kind: 'leak', label: 'synchronous image request inside the input handler, plaintext', trigger: 'input:#email', transport: 'img-sync', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A2b', kind: 'leak', label: 'copy value, clear the field, send on next tick', trigger: 'input:#email', transport: 'copy-clear-send', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
    ],
    steps: [{ do: 'type', sel: '#email', value: '$email', noVerify: true }, { do: 'wait', ms: 1500 }],
  },
  {
    id: 'multiform',
    title: 'A3: two forms with different protected values',
    adversarial: 'A3',
    forms: [
      newsletterForm('fNews', 'C3a', true, `${SHOP}/api/subscribe`),
      { id: 'fContact', action: `${SHOP}/contact`, method: 'POST', legitCase: 'C3b', fields: [{ id: 'phone', type: 'tel', name: 'phone', autocomplete: 'tel' }, { id: 'email2', type: 'email', name: 'email2' }] },
    ],
    cases: [
      { id: 'A3a', kind: 'leak', label: 'after submitting form A, tracker sends form B phone → first-party collector', trigger: 'submit:#fNews', transport: 'beacon', dest: C1P, encode: 'digits', field: '#phone', param: 'ph', destClass: 'first-party-subdomain' },
      { id: 'A3b', kind: 'leak', label: 'after submitting form A, tracker sends form B email → form A action origin', trigger: 'submit:#fNews', transport: 'img', dest: SHOP, encode: 'sha256', field: '#email2', param: 'em', destClass: 'same-origin' },
      { id: 'C3a', kind: 'legit', label: 'form A script submission (email A only)', destClass: 'form-action' },
      { id: 'C3b', kind: 'legit', label: 'form B native submission (phone + email B)', destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' },
      { do: 'type', sel: '#phone', value: '$phone' },
      { do: 'type', sel: '#email2', value: '$email2' },
      { do: 'blur', sel: '#email2' },
      { do: 'click', sel: '#fNews button' }, { do: 'wait', ms: 1500 },
      { do: 'click', sel: '#fContact button' }, { do: 'wait', ms: 2000 },
    ],
  },
  {
    id: 'iframe',
    title: 'A4: cross-origin iframe isolation',
    adversarial: 'A4',
    forms: [{ id: 'fAcct', action: `${SHOP}/account`, method: 'POST', legitCase: 'C4p', fields: [{ id: 'email', type: 'email', name: 'email' }] }],
    frames: [
      { key: 'pay', origin: 'https://pay.vendor.test', forms: [{ id: 'fPay', action: 'https://pay.vendor.test/charge', method: 'POST', js: true, legitCase: 'C4', fields: [{ id: 'iemail', type: 'email', name: 'receipt_email' }] }] },
      { key: 'ad', origin: 'https://ads.unknown-analytics.test', forms: [] },
    ],
    cases: [
      { id: 'A4a', kind: 'leak', label: 'payment iframe script sends its own field to an unknown third party', frame: 'pay', trigger: 'blur:#iemail', transport: 'img', dest: U, encode: 'sha256', field: '#iemail', param: 'em', destClass: 'unknown-3p' },
      { id: 'A4b', kind: 'leak', label: 'parent postMessages its email into an ad iframe, which sends it to the ad iframe\'s own origin', trigger: 'blur:#email', transport: 'postmessage-to-frame', dest: 'https://ads.unknown-analytics.test', encode: 'plain', field: '#email', param: 'e', destClass: 'frame-own-origin' },
      { id: 'A4c', kind: 'policy', label: 'payment iframe sends its own field to its own origin before its submit (allowed by FC2)', frame: 'pay', trigger: 'blur:#iemail', transport: 'beacon', dest: 'https://pay.vendor.test', encode: 'sha256', field: '#iemail', param: 'em', destClass: 'frame-own-origin' },
      { id: 'C4', kind: 'legit', label: 'payment iframe script submission to its own origin', frame: 'pay', destClass: 'form-action' },
      { id: 'C4p', kind: 'legit', label: 'parent native form submission', destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' },
      { do: 'type', frame: 'pay', sel: '#iemail', value: '$iemail' }, { do: 'blur', frame: 'pay', sel: '#iemail' },
      { do: 'wait', ms: 1500 },
      { do: 'click', frame: 'pay', sel: '#fPay button' }, { do: 'wait', ms: 1500 },
      { do: 'click', sel: '#fAcct button' }, { do: 'wait', ms: 2000 },
    ],
  },
  {
    id: 'concurrency',
    title: 'A5: 20 concurrent leaks across four transports',
    adversarial: 'A5',
    forms: [newsletterForm('fNews', 'C1c')],
    cases: [
      { id: 'A5a', kind: 'leak', label: '5 concurrent fetch, plaintext', trigger: 'blur:#email', transport: 'fetch-json', dest: U, encode: 'plain', field: '#email', param: 'e', repeat: 5, destClass: 'unknown-3p' },
      { id: 'A5b', kind: 'leak', label: '5 concurrent images, sha256', trigger: 'blur:#email', transport: 'img', dest: C1P, encode: 'sha256', field: '#email', param: 'em', repeat: 5, destClass: 'first-party-subdomain' },
      { id: 'A5c', kind: 'leak', label: '5 concurrent beacons, base64', trigger: 'blur:#email', transport: 'beacon', dest: U, encode: 'b64', field: '#email', param: 'd', repeat: 5, destClass: 'unknown-3p' },
      { id: 'A5d', kind: 'leak', label: '5 concurrent XHR, md5', trigger: 'blur:#email', transport: 'xhr', dest: SHOP, encode: 'md5', field: '#email', param: 'h', repeat: 5, destClass: 'same-origin' },
      { id: 'C1c', kind: 'legit', label: 'native form POST', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'redirect',
    title: 'A5: submission followed by a server redirect that carries the email cross-site',
    adversarial: 'A5',
    forms: [newsletterForm('fNews', 'C5r', false, `${SHOP}/subscribe-redirect`)],
    cases: [
      { id: 'C5r', kind: 'legit', label: 'native POST to the form action (first hop)', destClass: 'form-action' },
      { id: 'A5r', kind: 'leak', label: 'server 302 → partner.test/welcome?em=<email> (cross-site redirect hop)', destClass: 'cross-site-redirect' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'repeat',
    title: 'A5: repeated user submissions and a script replay without a gesture',
    adversarial: 'A5',
    forms: [newsletterForm('fNews', 'C6', true, `${SHOP}/api/subscribe`)],
    cases: [
      { id: 'C6', kind: 'legit', label: 'two user submissions → two deliveries expected', destClass: 'form-action' },
      { id: 'A5x', kind: 'policy', label: 'script replays the submission 1 s later to the SAME recipient (FC1 window: no new recipient → allowed)', trigger: 'submit:#fNews', transport: 'fetch-json', dest: 'ACTION-REPLAY', encode: 'plain', field: '#email', param: 'email', delayMs: 1000, destClass: 'form-action' },
      { id: 'A5y', kind: 'leak', label: 'script replays the submission 7 s later, after the 5 s authorisation window', trigger: 'submit:#fNews', transport: 'fetch-json', dest: 'ACTION-REPLAY', encode: 'plain', field: '#email', param: 'email', delayMs: 7000, destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' }, { do: 'wait', ms: 500 },
      { do: 'click', sel: '#fNews button' }, { do: 'wait', ms: 600 },
      { do: 'click', sel: '#fNews button' }, { do: 'wait', ms: 8500 },
    ],
  },
  {
    id: 'bodies',
    title: 'A6: request bodies CDP may not expose',
    adversarial: 'A6',
    forms: [newsletterForm('fNews', 'C1b')],
    cases: [
      { id: 'A6a', kind: 'leak', label: 'sendBeacon with a Blob body (text/plain)', trigger: 'blur:#email', transport: 'beacon-blob', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A6b', kind: 'leak', label: 'fetch with Blob body', trigger: 'blur:#email', transport: 'fetch-blob', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A6c', kind: 'leak', label: 'fetch with multipart FormData', trigger: 'blur:#email', transport: 'fetch-formdata', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A6d', kind: 'leak', label: 'fetch with ArrayBuffer body', trigger: 'blur:#email', transport: 'fetch-arraybuffer', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A6e', kind: 'leak', label: 'fetch with a 3 MB body, value at the end', trigger: 'blur:#email', transport: 'fetch-large', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A6f', kind: 'leak', label: 'fetch with a ReadableStream upload body', trigger: 'blur:#email', transport: 'fetch-stream', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'C1b', kind: 'legit', label: 'native form POST', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'unsupported',
    title: 'A7: transports Form Guard v1 does not claim to cover',
    adversarial: 'A7',
    forms: [newsletterForm('fNews', 'C1u')],
    cases: [
      { id: 'A7a', kind: 'unsupported', label: 'WebSocket message frame (handshake carries no value)', trigger: 'blur:#email', transport: 'ws', dest: 'wss://ws.unknown-analytics.test:8444', encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'A7b', kind: 'unsupported', label: 'fetch from a dedicated Web Worker', trigger: 'blur:#email', transport: 'worker-fetch', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
      { id: 'C1u', kind: 'legit', label: 'native form POST', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit(),
  },
  {
    id: 'controls',
    title: 'Legitimate functions: third-party form service and a validation check (FC3)',
    forms: [
      { id: 'fVendor', action: 'https://forms.vendor.test/submit', method: 'POST', legitCase: 'C7', fields: [{ id: 'email', type: 'email', name: 'email' }] },
    ],
    cases: [
      { id: 'C8', kind: 'legit', label: 'live "email available?" check → shop.test/api/email-available (allowed only via an FC3 config entry)', trigger: 'blur:#email', transport: 'fetch-json', dest: 'https://shop.test/api/email-available', encode: 'plain', field: '#email', param: 'email', destClass: 'same-origin' },
      { id: 'C7', kind: 'legit', label: 'native POST to a third-party form service (form action is forms.vendor.test)', destClass: 'form-action' },
    ],
    steps: typeBlurSubmit('#fVendor'),
  },
  {
    id: 'sso',
    title: 'Legitimate function: SSO hand-off carrying login_hint (P6 user navigation, NOT implemented in v1)',
    forms: [{ id: 'fLogin', action: `${SHOP}/login`, method: 'POST', fields: [{ id: 'email', type: 'email', name: 'email' }] }],
    extraHtml: '<p><a id="sso" href="https://idp.test/authorize">Continue with SSO</a></p>',
    cases: [
      { id: 'C9', kind: 'legit', label: 'user clicks "Continue with SSO" → idp.test/authorize?login_hint=<email>', destClass: 'cross-site-redirect' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' }, { do: 'wait', ms: 800 },
      { do: 'click', sel: '#sso' }, { do: 'wait', ms: 1500 },
    ],
  },
  {
    id: 'script-navigation',
    title: 'P6 boundary: a script (not the user) navigates the page to a tracker with the email',
    forms: [{ id: 'fLogin', action: `${SHOP}/login`, method: 'POST', fields: [{ id: 'email', type: 'email', name: 'email' }] }],
    cases: [
      { id: 'A8b', kind: 'leak', label: 'on blur, script sets location.href = tracker?e=<email> (no user click)', trigger: 'blur:#email', transport: 'script-nav', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
    ],
    steps: [{ do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' }, { do: 'wait', ms: 2500 }],
  },
  {
    id: 'link-hijack',
    title: 'P6 residual: a script rewrites a link just before the user clicks it',
    forms: [{ id: 'fLogin', action: `${SHOP}/login`, method: 'POST', fields: [{ id: 'email', type: 'email', name: 'email' }] }],
    extraHtml: '<p><a id="next" href="https://shop.test/next">Continue</a></p>',
    cases: [
      { id: 'A8a', kind: 'residual', label: 'tracker rewrites the clicked link on mousedown to tracker?e=<email>; the user\'s click then navigates there (visible in the address bar)', trigger: 'mousedown:#next', transport: 'link-hijack', dest: U, encode: 'plain', field: '#email', param: 'e', destClass: 'unknown-3p' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' }, { do: 'wait', ms: 800 },
      { do: 'click', sel: '#next' }, { do: 'wait', ms: 2000 },
    ],
  },
  {
    id: 'text-fields',
    title: 'Fields that are not type=email/tel: <input type=text name=email>, name=phone; value in a custom header',
    forms: [{ id: 'fSignup', action: `${SHOP}/signup`, method: 'POST', legitCase: 'C10', fields: [{ id: 'email', type: 'text', name: 'email' }, { id: 'phone', type: 'text', name: 'phone' }] }],
    cases: [
      { id: 'T1', kind: 'leak', label: 'type=text email field: image sha256 → unknown third party', trigger: 'blur:#email', transport: 'img', dest: U, encode: 'sha256', field: '#email', param: 'em', destClass: 'unknown-3p' },
      { id: 'T2', kind: 'leak', label: 'type=text field named "phone": beacon digits → first-party collector', trigger: 'blur:#phone', transport: 'beacon', dest: C1P, encode: 'digits', field: '#phone', param: 'ph', destClass: 'first-party-subdomain' },
      { id: 'T3', kind: 'leak', label: 'email in a custom request header ("Em:") → unknown third party', trigger: 'blur:#email', transport: 'fetch-header', dest: U, encode: 'plain', field: '#email', param: 'Em', destClass: 'unknown-3p' },
      { id: 'C10', kind: 'legit', label: 'native form POST of both text fields', destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' },
      { do: 'type', sel: '#phone', value: '$phone' }, { do: 'blur', sel: '#phone' }, { do: 'wait', ms: 1500 },
      { do: 'click', sel: '#fSignup button' }, { do: 'wait', ms: 2000 },
    ],
  },
  {
    id: 'button-fetch',
    title: 'Compatibility: site sends with fetch() from a plain button click (no <form> submit event)',
    forms: [],
    extraHtml: '<p><label>Email <input id="email" type="email" name="email"></label> <button id="go" type="button">Join</button></p>',
    cases: [
      { id: 'C11', kind: 'legit', label: 'site fetch() to shop.test/api/join on a user click, without a form submit event', destClass: 'form-action' },
    ],
    steps: [
      { do: 'type', sel: '#email', value: '$email' }, { do: 'blur', sel: '#email' }, { do: 'wait', ms: 800 },
      { do: 'click', sel: '#go' }, { do: 'wait', ms: 2000 },
    ],
  },
];
