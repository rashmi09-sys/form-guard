// 60-second live demo. Three Chromium windows:
//   1. receiver dashboard  2. no protection  3. Form Guard (research instrumentation)
// The same synthetic newsletter page is driven in 2 and 3 with trusted input.
//
//   node demo/live.ts                 # headful (presenter mode)
//   node demo/live.ts --headless --screenshot docs/demo.png
import path from 'node:path';
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { startServer, createRun, runUrl, results, syntheticIds } from '../packages/leak-lab/src/server.ts';
import { launchChromium } from '../packages/guard-cdp/src/cdp.ts';
import { Sessions } from '../packages/guard-cdp/src/sessions.ts';
import { Driver } from '../packages/guard-cdp/src/driver.ts';
import { Guard, loadConfig } from '../packages/guard-cdp/src/guard.ts';

const { values: a } = parseArgs({ options: {
  browser: { type: 'string', default: process.env.CHROME ?? '/usr/bin/google-chrome' },
  headless: { type: 'boolean', default: false }, screenshot: { type: 'string', default: '' },
  manual: { type: 'boolean', default: false }, pace: { type: 'string', default: '1' },
} });
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms * Number(a.pace)));
const PORT = 9643, WS = 9644;
const server = await startServer({ port: PORT, wsPort: WS });
const ids = syntheticIds('demo');
const left = createRun('newsletter', ids), right = createRun('newsletter', ids);

const open = async (guard: boolean, pos: string, size = '760,820') => {
  const b = await launchChromium({ executable: a.browser!, headless: a.headless, labPort: PORT, wsPort: WS, extraArgs: [`--window-position=${pos}`, `--window-size=${size}`] });
  const s = new Sessions(b.cdp);
  const g = guard ? new Guard(b.cdp, s, loadConfig(path.join(ROOT, 'config/form-guard.json'))) : undefined;
  await s.start();
  return { b, d: await Driver.open(b.cdp, s), g };
};
const dash = await open(false, '0,0', a.headless ? '1200,980' : '760,820');
await dash.d.navigate(`https://lab.test/dashboard?left=${left.id}&right=${right.id}&email=${encodeURIComponent(ids.email)}`);
const phase = (n: number) => dash.b.cdp.send('Runtime.evaluate', { expression: `location.hash = '${n}'` }, dash.d.page.id);
const plain = await open(false, '760,0');
const guarded = await open(true, '1520,0');
await plain.d.navigate(runUrl(left));
await guarded.d.navigate(runUrl(right));

if (a.manual) {
  console.log(`Presenter mode. Type ${ids.email} into both windows, click elsewhere, then press Subscribe. Ctrl+C to end.`);
  await new Promise(() => {});
}
await phase(1);
await Promise.all([plain.d.type(undefined, '#email', ids.email), guarded.d.type(undefined, '#email', ids.email)]);
await sleep(600);
await Promise.all([plain.d.blur(undefined, '#email'), guarded.d.blur(undefined, '#email')]);
await phase(2);
await sleep(3000);
await Promise.all([plain.d.click(undefined, '#fNews button'), guarded.d.click(undefined, '#fNews button')]);
await phase(3);
await sleep(2500);

const fmt = (r: ReturnType<typeof results>) => r.map(x => `${x.id}:${x.delivered}`).join(' ');
console.log('no protection  :', fmt(results(left)));
console.log('with Form Guard:', fmt(results(right)));
if (a.screenshot) {
  const shot = await dash.b.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, dash.d.page.id);
  fs.mkdirSync(path.dirname(path.resolve(ROOT, a.screenshot)), { recursive: true });
  fs.writeFileSync(path.resolve(ROOT, a.screenshot), Buffer.from(shot.data, 'base64'));
  console.log('screenshot →', a.screenshot);
}
if (a.headless) { for (const x of [dash, plain, guarded]) await x.b.close(); server.close(); process.exit(0); }
console.log('Windows stay open. Ctrl+C to end.');
