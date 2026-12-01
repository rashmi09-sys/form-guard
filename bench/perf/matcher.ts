// Matcher microbenchmark: the production-relevant cost (no CDP involved).
//   node bench/perf/matcher.ts [--out results/<dir>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { protect, scan, scanReference } from '../../packages/matcher/src/index.ts';

const { values: a } = parseArgs({ options: { out: { type: 'string', default: '' } } });
const q = (xs: number[], p: number) => { const s = [...xs].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

function timeIt(fn: () => void, warm = 1000, n = 10000) {
  for (let i = 0; i < warm; i++) fn();
  const xs: number[] = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); fn(); xs.push((performance.now() - t) * 1000); }
  return { median_us: +q(xs, 0.5).toFixed(2), p95_us: +q(xs, 0.95).toFixed(2), n };
}

const emails = ['ddg.synthetic+a@example.test', 'ddg.synthetic+b@example.test', 'ddg.synthetic+c@example.test'];
const phone = '(202) 555-0142';
const res: any = { date: new Date().toISOString(), node: process.version, cpu: os.cpus()[0]?.model, platform: `${os.platform()} ${os.arch()}` };

res.variantSet_email = timeIt(() => { protect('f', emails[0], 'email'); }, 200, 2000);
res.variantSet_phone = timeIt(() => { protect('f', phone, 'phone'); }, 200, 2000);
const entries1 = [protect('a', emails[0], 'email')!];
const entries4 = [...emails.map((e, i) => protect('e' + i, e, 'email')!), protect('p', phone, 'phone')!];
res.variantsPerEmail = entries1[0].variants.length;
res.variantsPerPhone = entries4[3].variants.length;
const noise = (n: number) => 'x='.padEnd(n, 'abcdefghij0123456789');   // adversarial: ~1 digit run per 20 chars
// realistic: GA4/Meta-style batched analytics JSON (event names, ids, timestamps, URLs), no protected value
const realistic = (n: number) => { const ev: any[] = []; let i = 0; while (JSON.stringify(ev).length < n) ev.push({ en: 'page_view', ts: 1764590000000 + i, cid: '1872364512.' + (1764500000 + i), sid: 1764590000 + i, dl: 'https://shop.test/products/item-' + i + '?ref=nav', dt: 'Product ' + i + ' | Shop', ul: 'en-us', sr: '1440x900', _p: 'a' + (i++).toString(36), ep: { value: (i * 3.17).toFixed(2), currency: 'USD' } }); return JSON.stringify(ev).slice(0, n); };
for (const [kind, gen] of [['realistic', realistic], ['adversarial', noise]] as const) {
  for (const kb of [0.1, 1, 10, 100]) {
    const body = gen(Math.round(kb * 1024));
    for (const [label, ents] of [['0', []], ['1', entries1], ['4', entries4]] as const) {
      res[`scan_${kind}_${kb}KB_${label}values`] = timeIt(() => { scan({ url: 'https://collector.test/c?id=1', body }, ents as any); }, 200, kb >= 100 ? 500 : 3000);
    }
    res[`reference_${kind}_${kb}KB_4values`] = timeIt(() => { scanReference({ url: 'https://collector.test/c?id=1', body }, entries4); }, 100, kb >= 100 ? 200 : 1000);
  }
}
// a matching request (value present, hashed) for completeness
const hit = 'https://collector.test/c?em=' + (await import('node:crypto')).createHash('sha256').update(emails[0]).digest('hex');
const body10 = realistic(10240);
res.scan_hit_url_4values_10KB_body = timeIt(() => { scan({ url: hit, body: body10 }, entries4); }, 200, 3000);
console.log(JSON.stringify(res, null, 1));
if (a.out) { fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, 'perf-matcher.json'), JSON.stringify(res, null, 2)); }
