// Benchmark runner: scenarios × runs for one browser configuration.
// Evidence = what the Leak Lab receivers recorded. The guard's own log is kept
// separately and is never used to score the guard.
//
//   node bench/run.ts --browser /usr/bin/google-chrome --label chrome-cft --guard on --runs 10
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { execSync } from 'node:child_process';
import { startServer, createRun, runUrl, results, getRun } from '../packages/leak-lab/src/server.ts';
import { SCENARIOS } from '../packages/leak-lab/src/scenarios.ts';
import { launchChromium } from '../packages/guard-cdp/src/cdp.ts';
import { Sessions } from '../packages/guard-cdp/src/sessions.ts';
import { Driver } from '../packages/guard-cdp/src/driver.ts';
import { Guard, loadConfig } from '../packages/guard-cdp/src/guard.ts';

const { values: a } = parseArgs({ options: {
  browser: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' },
  label: { type: 'string', default: 'chromium' },
  guard: { type: 'string', default: 'off' },
  runs: { type: 'string', default: '3' },
  scenarios: { type: 'string', default: SCENARIOS.map(s => s.id).join(',') },
  out: { type: 'string', default: '' },
  config: { type: 'string', default: 'config/form-guard.json' },
  headful: { type: 'boolean', default: false },
  'keep-profile': { type: 'boolean', default: false },
  append: { type: 'boolean', default: false },
  'run-offset': { type: 'string', default: '0' },   // number the runs from here (re-runs appended to an existing file)
  'lab-port': { type: 'string', default: '8443' },
  'profile-template': { type: 'string', default: '' },
  'no-map-hosts': { type: 'boolean', default: false },
} });

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const ROOT = path.resolve(import.meta.dirname, '..');
const outDir = path.resolve(ROOT, a.out || `results/${new Date().toISOString().slice(0, 10)}-${os.hostname().slice(0, 12)}`);
fs.mkdirSync(outDir, { recursive: true });
const guardOn = a.guard === 'on';
const tag = `${a.label}-guard-${guardOn ? 'on' : 'off'}`;
const jsonl = path.join(outDir, `${tag}.jsonl`);
const rawFile = path.join(outDir, `${tag}.raw-arrivals.jsonl`);
const guardLog = path.join(outDir, `${tag}.guard-log.jsonl`);
if (!a.append) for (const f of [jsonl, rawFile, guardLog]) fs.rmSync(f, { force: true });

const LAB = Number(a['lab-port']), WSP = LAB + 1;
const server = await startServer({ port: LAB, wsPort: WSP });
let browserVersion = '';
const scenarioIds = a.scenarios!.split(',');
for (const sid of scenarioIds) {
  for (let i = Number(a['run-offset']); i < Number(a['run-offset']) + Number(a.runs); i++) {
    const run = createRun(sid);
    let profileDir: string | undefined;
    if (a['profile-template']) { profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-profile-')); fs.cpSync(path.resolve(a['profile-template']), profileDir, { recursive: true }); for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'DevToolsActivePort']) fs.rmSync(path.join(profileDir, f), { force: true }); }
    const b = await launchChromium({ executable: a.browser!, headless: !a.headful, profileDir, mapHosts: !a['no-map-hosts'], labPort: LAB, wsPort: WSP });
    browserVersion = b.version;
    const sessions = new Sessions(b.cdp);
    const guard = guardOn ? new Guard(b.cdp, sessions, loadConfig(path.resolve(ROOT, a.config!)), guardLog) : undefined;
    await sessions.start();
    let error: string | null = null;
    const t0 = Date.now();
    try {
      const d = await Driver.open(b.cdp, sessions);
      await d.navigate(runUrl(run));
      for (const st of run.scenario.steps) {
        const val = st.value?.startsWith('$') ? (run.ids as any)[st.value.slice(1)] : st.value;
        if (st.do === 'type') await d.type(st.frame, st.sel!, val, !st.noVerify);
        else if (st.do === 'blur') await d.blur(st.frame, st.sel!);
        else if (st.do === 'click') await d.click(st.frame, st.sel!);
        else if (st.do === 'wait') await sleep(st.ms!);
      }
      await sleep(500);
    } catch (e) { error = (e as Error).message.slice(0, 200); }
    const res = results(run);
    const row = { scenario: sid, run: i, label: a.label, guard: guardOn, browser: b.version, ms: Date.now() - t0, error,
      coverage: guard?.coverage, guardErrors: guard?.errors, guardEvents: guard?.events.length ?? 0, results: res };
    fs.appendFileSync(jsonl, JSON.stringify(row) + '\n');
    for (const r of getRun(run.id)!.raw) fs.appendFileSync(rawFile, JSON.stringify({ scenario: sid, run: i, ...r }) + '\n');
    guard?.close();
    if (!a['keep-profile']) { await b.close(); fs.rmSync(b.profileDir, { recursive: true, force: true }); } else await b.close();
    const summary = res.map(r => `${r.id}:${r.delivered}`).join(' ');
    console.log(`[${tag}] ${sid} #${i} ${error ? 'ERROR ' + error : ''} ${summary}`);
  }
}
server.close();
const cliVersion = (() => { try { return execSync(`"${a.browser}" --version`, { timeout: 15000 }).toString().trim(); } catch { return 'unknown'; } })();
fs.writeFileSync(path.join(outDir, `${tag}.meta.json`), JSON.stringify({ label: a.label, guard: guardOn, browser: browserVersion, browserCliVersion: cliVersion, executable: a.browser, runs: Number(a.runs), scenarios: scenarioIds, node: process.version, commit: (() => { try { return execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim() + (execSync('git status --porcelain -- packages bench config', { cwd: ROOT }).toString().trim() ? '+dirty' : ''); } catch { return 'unknown'; } })(), profileTemplate: a['profile-template'] || null, headless: !a.headful, mapHosts: !a['no-map-hosts'], platform: `${os.platform()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0]?.model, date: new Date().toISOString() }, null, 2));
console.log('wrote', path.relative(ROOT, jsonl));
process.exit(0);
