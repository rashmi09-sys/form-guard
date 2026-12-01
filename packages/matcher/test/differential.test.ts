// Differential test: the indexed scanner must detect everything the slow
// reference scanner detects, across many containers and encodings, and must not
// report matches on value-free noise. Deterministic PRNG so failures reproduce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protect, scan, scanReference, variants } from '../src/index.ts';

let seed = 0x5eed;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
const word = (n: number) => Array.from({ length: n }, () => pick([...'abcdefghijklmnopqrstuvwxyz0123456789'])).join('');

const EMAILS = ['ddg.synthetic+fz1@example.test', 'Mixed.Case+fz2@Example.Test', 'a.b-c_d+fz3@sub.example.test'];
const PHONES = ['(202) 555-0142', '+44 20 7946 0958', '202.555.0199'];
const containers: Array<(v: string) => { url: string; body?: string }> = [
  v => ({ url: `https://c.test/p?${word(3)}=${encodeURIComponent(v)}&z=${word(5)}` }),
  v => ({ url: `https://c.test/p?${word(3)}=${v}` }),
  v => ({ url: 'https://c.test/x', body: JSON.stringify({ [word(4)]: v, n: rnd() }) }),
  v => ({ url: 'https://c.test/x', body: new URLSearchParams({ [word(4)]: v }).toString() }),
  v => ({ url: 'https://c.test/x', body: `--b\r\nContent-Disposition: form-data; name="${word(3)}"\r\n\r\n${v}\r\n--b--` }),
  v => ({ url: `https://c.test/collect/${v}` }),
  v => ({ url: 'https://c.test/x', body: 'p=' + Buffer.from(JSON.stringify({ ud: { em: v } })).toString('base64') }),
  v => ({ url: 'https://c.test/x', body: word(200) + ' ' + v + ' ' + word(200) }),
  v => ({ url: `https://c.test/tr?id=1&ud%5Bem%5D=${v}` }),
];

test('indexed scanner detects every case the reference scanner detects (3000 fuzz cases)', () => {
  const missed: string[] = [];
  let refHits = 0;
  for (let i = 0; i < 3000; i++) {
    const isPhone = rnd() < 0.35;
    const value = isPhone ? pick(PHONES) : pick(EMAILS);
    const kind = isPhone ? 'phone' : 'email';
    const e = protect('f', value, kind)!;
    const vs = variants(value, kind);
    const v = pick(vs).needle;
    const req = pick(containers)(v);
    const ref = scanReference(req, [e]).length > 0;
    const got = scan(req, [e]).length > 0;
    if (ref) refHits++;
    if (ref && !got) missed.push(`${kind} transform-needle-len=${v.length} req=${JSON.stringify(req).slice(0, 160)}`);
  }
  assert.ok(refHits > 2000, `reference should detect most generated cases (got ${refHits})`);
  if (missed.length) console.log(missed.slice(0, 12).join("\n"));
  assert.deepEqual(missed.slice(0, 5), [], `${missed.length} cases missed by the indexed scanner`);
});

test('no matches on value-free noise (2000 cases, both scanners)', () => {
  const ents = [protect('a', EMAILS[0], 'email')!, protect('b', PHONES[0], 'phone')!];
  for (let i = 0; i < 2000; i++) {
    const req = pick(containers)(word(8 + Math.floor(rnd() * 60)) + (rnd() < 0.3 ? '@' + word(6) + '.test' : ''));
    assert.deepEqual(scan(req, ents), [], 'indexed scanner false positive: ' + JSON.stringify(req).slice(0, 120));
    assert.deepEqual(scanReference(req, ents), [], 'reference false positive');
  }
});

test('reports ALL matches: plaintext and a hashed copy in one request are both reported', () => {
  const v = EMAILS[0];
  const e = protect('f', v, 'email')!;
  const h = variants(v, 'email').find(x => x.transform === 'sha256-hex(norm)')!.needle;
  const m = scan({ url: 'https://c.test/?e=' + encodeURIComponent(v) + '&h=' + h }, [e]);
  assert.ok(m.some(x => x.transform.startsWith('plain(') || x.transform.startsWith('url(')));
  assert.ok(m.some(x => x.transform.startsWith('sha256')));
});
