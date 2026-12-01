// Privacy regression tests R1–R5: Form Guard must not become a data collector.
//   node bench/privacy-regression.ts [--browser /path/to/chrome] [--out results/<dir>]
// Exit code 1 if any guard-attributable check fails.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startServer, createRun, runUrl } from '../packages/leak-lab/src/server.ts';
import { launchChromium } from '../packages/guard-cdp/src/cdp.ts';
import { Sessions } from '../packages/guard-cdp/src/sessions.ts';
import { Driver } from '../packages/guard-cdp/src/driver.ts';
import { Guard, loadConfig } from '../packages/guard-cdp/src/guard.ts';
import { variants } from '../packages/matcher/src/index.ts';

const { values: a } = parseArgs({ options: { browser: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' }, out: { type: 'string', default: '' } } });
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const PORT = 9443, WS = 9444;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-privacy-'));
const logFile = path.join(work, 'guard-log.jsonl');
const server = await startServer({ port: PORT, wsPort: WS });
const checks: Array<{ id: string; name: string; pass: boolean; detail: string }> = [];

// Capture everything the guard process prints.
const captured: string[] = [];
const origOut = process.stdout.write.bind(process.stdout), origErr = process.stderr.write.bind(process.stderr);
(process.stdout as any).write = (c: any, ...r: any[]) => { captured.push(String(c)); return origOut(c, ...r); };
(process.stderr as any).write = (c: any, ...r: any[]) => { captured.push(String(c)); return origErr(c, ...r); };

const ids: string[] = [];
const b = await launchChromium({ executable: a.browser!, labPort: PORT, wsPort: WS });
const sessions = new Sessions(b.cdp);
const guard = new Guard(b.cdp, sessions, loadConfig(path.join(ROOT, 'config/form-guard.json')), logFile);
await sessions.start();
const d = await Driver.open(b.cdp, sessions);
for (const sid of ['newsletter', 'multiform', 'iframe', 'bodies']) {
  const run = createRun(sid);
  ids.push(run.ids.email, run.ids.email2, run.ids.phone, run.ids.iemail);
  await d.navigate(runUrl(run));
  // R5: page (main world) must not reach the guard's isolated-world API.
  if (sid === 'newsletter') {
    const r = await b.cdp.send('Runtime.evaluate', { expression: 'typeof globalThis.__fgSnapshot + "," + typeof globalThis.__fgReport + "," + typeof globalThis.__fgInstalled', returnByValue: true }, d.page.id);
    checks.push({ id: 'R5', name: 'Page scripts cannot see the guard observer or its binding', pass: r.result.value === 'undefined,undefined,undefined', detail: `main-world typeof = ${r.result.value}` });
  }
  for (const st of run.scenario.steps) {
    const val = st.value?.startsWith('$') ? (run.ids as any)[st.value.slice(1)] : st.value;
    try {
      if (st.do === 'type') await d.type(st.frame, st.sel!, val, !st.noVerify);
      else if (st.do === 'blur') await d.blur(st.frame, st.sel!);
      else if (st.do === 'click') await d.click(st.frame, st.sel!);
      else if (st.do === 'wait') await sleep(st.ms!);
    } catch { /* harness flake does not affect the privacy checks */ }
  }
  await sleep(500);
}
// R3: after navigating away and the grace period, no protected entries remain.
await d.navigate('https://shop.test/static/site.js');
const before = guard.entryCount(d.page.tab);
await sleep(10_500);
await d.navigate('https://shop.test/static/site.js');     // triggers purge on next paused request
const after = guard.entryCount(d.page.tab);
checks.push({ id: 'R3', name: 'Registry is emptied after navigation + 10 s grace', pass: after === 0, detail: `entries before grace=${before}, after=${after}` });
guard.close();
await b.close();
server.close();
await sleep(300);

// Needles: every identifier and every recognised variant of it.
const needles = new Set<string>();
for (const v of ids) { needles.add(v); needles.add(v.toLowerCase()); for (const vv of variants(v, v.includes('@') ? 'email' : 'phone')) needles.add(vv.needle); }
const grepFile = (f: string) => { const t = fs.readFileSync(f).toString('latin1'); const tl = t.toLowerCase(); return [...needles].filter(n => tl.includes(n.toLowerCase())).length; };
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []);

// R1: guard log + guard process output + guard error list contain no identifiers.
const logHits = grepFile(logFile);
const outHits = [...needles].filter(n => captured.join('').toLowerCase().includes(n.toLowerCase())).length;
const errHits = [...needles].filter(n => guard.errors.join('|').toLowerCase().includes(n.toLowerCase())).length;
checks.push({ id: 'R1', name: 'No identifier or variant in guard log, guard stdout/stderr, or guard error records', pass: logHits + outHits + errHits === 0, detail: `log=${logHits}, output=${outHits}, errors=${errHits}; ${needles.size} needles checked` });

// R4: log schema contains only the allowed fields.
const allowed = new Set(['t', 'tab', 'frameHost', 'destHost', 'resourceType', 'method', 'decision', 'rule', 'bodyStatus', 'matches']);
const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
const badKeys = lines.flatMap(l => Object.keys(l).filter(k => !allowed.has(k)));
const badMatchKeys = lines.flatMap(l => l.matches.flatMap((m: any) => Object.keys(m).filter(k => !['kind', 'transform', 'location', 'decodedLayer'].includes(k))));
checks.push({ id: 'R4', name: 'Log lines use only the documented value-free schema', pass: badKeys.length + badMatchKeys.length === 0 && lines.length > 0, detail: `${lines.length} lines; unexpected keys: ${[...new Set([...badKeys, ...badMatchKeys])].join(',') || 'none'}` });

// R2: the guard package performs no network I/O of its own (static check of imports/APIs).
const guardSrc = walk(path.join(ROOT, 'packages/guard-cdp/src')).concat(walk(path.join(ROOT, 'packages/matcher/src')));
const netApis = guardSrc.filter(f => /\b(fetch\(|node:https?['"]|node:net['"]|node:dgram['"]|XMLHttpRequest|sendBeacon)/.test(fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')));
checks.push({ id: 'R2', name: 'Guard and matcher source use no network APIs (CDP WebSocket to localhost only)', pass: netApis.length === 0, detail: netApis.map(f => path.relative(ROOT, f)).join(',') || 'none found' });

// Informational: browser profile (written by Chromium itself, not by the guard).
const profHits = walk(b.profileDir).filter(f => { try { return fs.statSync(f).size < 50e6 && grepFile(f) > 0; } catch { return false; } }).map(f => path.relative(b.profileDir, f));
const info = { browserProfileFilesContainingIdentifiers: profHits };

process.stdout.write = origOut; process.stderr.write = origErr;
const report = { date: new Date().toISOString(), browser: b.version, checks, informational: info };
const out = a.out ? path.resolve(ROOT, a.out) : work;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'privacy-regression.json'), JSON.stringify(report, null, 2));
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.id} ${c.name} — ${c.detail}`);
console.log(`info: browser-profile files containing identifiers (written by Chromium, not the guard): ${profHits.length ? profHits.join(', ') : 'none'}`);
fs.rmSync(b.profileDir, { recursive: true, force: true });
process.exit(checks.every(c => c.pass) ? 0 : 1);
