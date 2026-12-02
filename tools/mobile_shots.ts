// Full-page screenshots of every page at mobile and tablet widths, for visual review.
// Usage: node tools/mobile_shots.ts <chrome> <outdir> [widths=320,375,390,430,768] [pages=index,...]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { launchChromium } from '../packages/guard-cdp/src/cdp.ts';
const [exe, out, wArg, pArg] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const SITE = path.resolve(import.meta.dirname, '..', 'site');
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url!, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = path.join(SITE, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(9701);
const b = await launchChromium({ executable: exe, mapHosts: false, extraArgs: ['--hide-scrollbars', '--font-render-hinting=none'] });
const { targetId } = await b.cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId: s } = await b.cdp.send('Target.attachToTarget', { targetId, flatten: true });
const send = (m: string, p: object = {}) => b.cdp.send(m, p, s);
await send('Page.enable');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const widths = (wArg || '320,375,390,430,768').split(',').map(Number);
const pages = (pArg || 'index,demo,research,compare,proposal,docs').split(',');
for (const w of widths) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: w < 700 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const p of pages) {
    await send('Page.navigate', { url: `http://127.0.0.1:9701/${p}.html` }); await sleep(900);
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    fs.writeFileSync(path.join(out, `${p}-${w}.png`), Buffer.from(r.data, 'base64'));
  }
}
await b.close(); srv.close(); console.log('done');
