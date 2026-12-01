// End-to-end overhead of the CDP research instrumentation (NOT a production estimate).
//   node bench/perf/pageload.ts --runs 30 [--out results/<dir>]
// Per run, alternating guard off/on with a fresh profile:
//   load_ms      loadEventEnd of /perf-heavy (100 images + 20 scripts across 4 hosts), no values typed yet
//   fetch_ms_*   in-page duration of 50 sequential value-free fetches AFTER an email was typed
//                (every request is paused, the tab's frames are pulled, the matcher runs)
//   rss_mb       peak resident memory of the browser process tree + this Node process
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { startServer } from '../../packages/leak-lab/src/server.ts';
import { launchChromium } from '../../packages/guard-cdp/src/cdp.ts';
import { Sessions } from '../../packages/guard-cdp/src/sessions.ts';
import { Driver } from '../../packages/guard-cdp/src/driver.ts';
import { Guard, loadConfig } from '../../packages/guard-cdp/src/guard.ts';

const { values: a } = parseArgs({ options: { runs: { type: 'string', default: '30' }, out: { type: 'string', default: '' }, browser: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' } } });
const ROOT = path.resolve(import.meta.dirname, '../..');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const q = (xs: number[], p: number) => { const s = [...xs].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const rssMb = (pid: number) => { try { const out = execSync(`ps -o rss= -p ${pid} --ppid ${pid} 2>/dev/null || ps -o rss= -p ${pid}`).toString(); return out.trim().split(/\s+/).map(Number).reduce((x, y) => x + y, 0) / 1024; } catch { return NaN; } };

const server = await startServer({ port: 9543, wsPort: 9544 });
const rows: any[] = [];
for (let i = 0; i < Number(a.runs) * 2; i++) {
  const guardOn = i % 2 === 1;
  const b = await launchChromium({ executable: a.browser!, labPort: 9543, wsPort: 9544 });
  const s = new Sessions(b.cdp);
  const g = guardOn ? new Guard(b.cdp, s, loadConfig(path.join(ROOT, 'config/form-guard.json'))) : undefined;
  await s.start();
  const d = await Driver.open(b.cdp, s);
  await d.navigate('https://shop.test/perf-heavy');
  const ev = async (expr: string) => (await b.cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, d.page.id)).result.value;
  const load = await ev(`performance.getEntriesByType('navigation')[0].loadEventEnd`);
  await d.type(undefined, '#email', 'ddg.synthetic+perf@example.test');
  const fetchTimes: number[] = await ev(`(async () => { const xs = []; for (let k = 0; k < 50; k++) { const t = performance.now(); await fetch('https://collect.shop.test/r/perf' + k, { mode: 'no-cors' }); xs.push(performance.now() - t); } return xs; })()`);
  const rss = rssMb(b.proc.pid!) + process.memoryUsage().rss / 1048576;
  const tm = g?.timings ?? [];
  const tq = (k: 'totalMs' | 'pullMs' | 'decideUs', f: (x: any) => boolean = () => true) => { const xs = tm.filter(f).map(x => x[k]); return xs.length ? q(xs, 0.5) : null; };
  rows.push({ guard: guardOn, load_ms: load, fetch_ms_median: q(fetchTimes, 0.5), fetch_ms_p95: q(fetchTimes, 0.95), rss_mb: rss,
    guard_requests: tm.length, guard_total_ms_median: tq('totalMs'), guard_pull_ms_median: tq('pullMs'), guard_decide_us_median: tq('decideUs'),
    guard_decide_us_median_with_values: tq('decideUs', x => x.hadValues), guard_total_ms_median_with_values: tq('totalMs', x => x.hadValues) });
  g?.close(); await b.close(); fs.rmSync(b.profileDir, { recursive: true, force: true });
  process.stdout.write(`${guardOn ? 'on ' : 'off'} load=${load.toFixed(0)}ms fetch_med=${q(fetchTimes, 0.5).toFixed(1)}ms\n`);
}
server.close();
const agg = (on: boolean, k: string) => { const xs = rows.filter(r => r.guard === on).map(r => r[k]); return { median: +q(xs, 0.5).toFixed(2), p95: +q(xs, 0.95).toFixed(2), n: xs.length }; };
const res = { date: new Date().toISOString(), browser: (await import('node:child_process')).execSync(`"${a.browser}" --version`).toString().trim(), cpu: os.cpus()[0]?.model,
  note: 'CDP research instrumentation overhead; a production implementation would not pay CDP round trips (see perf-matcher.json for matcher cost).',
  off: { load_ms: agg(false, 'load_ms'), fetch_ms_median: agg(false, 'fetch_ms_median'), fetch_ms_p95: agg(false, 'fetch_ms_p95'), rss_mb: agg(false, 'rss_mb') },
  on: { load_ms: agg(true, 'load_ms'), fetch_ms_median: agg(true, 'fetch_ms_median'), fetch_ms_p95: agg(true, 'fetch_ms_p95'), rss_mb: agg(true, 'rss_mb'),
    guard_total_ms_per_request: agg(true, 'guard_total_ms_median'), guard_pull_ms_per_request: agg(true, 'guard_pull_ms_median'),
    guard_decide_us_per_request: agg(true, 'guard_decide_us_median'), guard_decide_us_with_values: agg(true, 'guard_decide_us_median_with_values') }, rows };
console.log(JSON.stringify({ off: res.off, on: res.on }, null, 1));
if (a.out) { fs.mkdirSync(path.resolve(ROOT, a.out), { recursive: true }); fs.writeFileSync(path.resolve(ROOT, a.out, 'perf-pageload.json'), JSON.stringify(res, null, 2)); }
process.exit(0);
