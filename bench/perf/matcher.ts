// Matcher microbenchmark: the production-relevant cost (no CDP involved).
//   node bench/perf/matcher.ts [--out results/<dir>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { protect, scan } from '../../packages/matcher/src/index.ts';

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
const noise = (n: number) => 'x='.padEnd(n, 'abcdefghij0123456789');
for (const kb of [0.1, 1, 10, 100]) {
  const body = noise(Math.round(kb * 1024));
  for (const [label, ents] of [['0', []], ['1', entries1], ['4', entries4]] as const) {
    res[`scan_${kb}KB_${label}values_nomatch`] = timeIt(() => { scan({ url: 'https://collector.test/c?id=1', body }, ents as any); }, 200, kb >= 100 ? 500 : 3000);
  }
}
console.log(JSON.stringify(res, null, 1));
if (a.out) { fs.mkdirSync(a.out, { recursive: true }); fs.writeFileSync(path.join(a.out, 'perf-matcher.json'), JSON.stringify(res, null, 2)); }
