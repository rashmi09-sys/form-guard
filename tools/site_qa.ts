// Visual + privacy + accessibility QA for site/. Local only: serves site/ with the vercel.json headers,
// records every network request, console error and CSP violation, runs axe-core, and takes screenshots.
// Usage: node tools/site_qa.ts <chrome> <axe.min.js> <outdir>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { launchChromium } from '../packages/guard-cdp/src/cdp.ts';
const [exe, axePath, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const ROOT = path.resolve(import.meta.dirname, '..');
const SITE = path.join(ROOT, 'site'); const hdrs = JSON.parse(fs.readFileSync(path.join(SITE, 'vercel.json'), 'utf8')).headers[0].headers;
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url!, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = p === '/old.html' ? path.join(ROOT, 'docs/index.html') : path.join(SITE, p);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  const h: Record<string, string> = { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' };
  if (p !== '/old.html') for (const x of hdrs) h[x.key] = x.value;
  r.writeHead(200, h); r.end(fs.readFileSync(f));
}).listen(9700);
const b = await launchChromium({ executable: exe, mapHosts: false, extraArgs: ['--hide-scrollbars', '--font-render-hinting=none'] });
const { targetId } = await b.cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId: s } = await b.cdp.send('Target.attachToTarget', { targetId, flatten: true });
const send = (m: string, p: object = {}) => b.cdp.send(m, p, s);
const reqs: string[] = []; const errs: string[] = [];
b.cdp.on((m, p, sid) => {
  if (sid !== s) return;
  if (m === 'Network.requestWillBeSent') reqs.push(p.request.method + ' ' + p.request.url);
  if (m === 'Runtime.exceptionThrown') errs.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text));
  if (m === 'Log.entryAdded' && (p.entry.level === 'error' || /Content Security Policy/.test(p.entry.text))) errs.push(p.entry.source + ': ' + p.entry.text);
  if (m === 'Runtime.consoleAPICalled' && p.type === 'error') errs.push('console: ' + JSON.stringify(p.args.map((a: any) => a.value)));
});
await send('Network.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const ev = async (expr: string) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const VIEW = { desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, mobile: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } };
async function go(url: string) { await send('Page.navigate', { url }); await sleep(900); }
async function shot(name: string, full = true) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64'));
}
const axeSrc = fs.readFileSync(axePath, 'utf8'); const report: any = { pages: {} };
const PAGES = ['index', 'demo', 'research', 'compare', 'proposal', 'docs'];
for (const [vn, v] of Object.entries(VIEW)) {
  await send('Emulation.setDeviceMetricsOverride', v);
  for (const p of [...PAGES, 'old']) {
    reqs.length = 0; errs.length = 0; const t0 = Date.now();
    await go(`http://127.0.0.1:9700/${p}.html`);
    const perf = await ev(`(()=>{const n=performance.getEntriesByType('navigation')[0];const r=performance.getEntriesByType('resource');return {dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),bytes:n.transferSize+r.reduce((a,x)=>a+x.transferSize,0)}})()`);
    await shot(`${vn}-${p}`);
    let axe: any = null;
    if (vn === 'desktop' && p !== 'old') {
      await send('Runtime.evaluate', { expression: axeSrc }); // evaluated via CDP, not loaded by the page
      axe = await ev(`axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','best-practice']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,help:v.help,t:v.nodes.slice(0,3).map(x=>x.target.join(' '))})))`);
    }
    if (p === 'demo') {
      for (const mode of ['off', 'on']) {
        await ev(`document.querySelector('.seg button[data-mode=${mode}]').click()`); await ev(`document.getElementById('play').click()`);
        await sleep(3200); await shot(`${vn}-demo-${mode}-mid`, false);
        await sleep(9000); await ev(`document.querySelector('#events details')?.setAttribute('open','')`);
        await shot(`${vn}-demo-${mode}-done`);
        report[`demo_${vn}_${mode}`] = await ev(`({panel:document.getElementById('panel').innerText,events:document.querySelectorAll('#events li').length,counts:[...document.querySelectorAll('.lane')].map(l=>l.dataset.lane+':'+l.querySelector('.cnt').textContent+(l.querySelector('.edge.hit')?' blocked':'')),thanks:document.getElementById('thanks').classList.contains('show')})`);
      }
    }
    if (p === 'compare') { await ev(`document.querySelector('.xp').click()`); await shot(`${vn}-compare-expanded`, false); report[`compare_rows_${vn}`] = await ev(`document.querySelectorAll('.tbl.cmp tbody tr:not(.det)').length`); }
    report.pages[`${vn}-${p}`] = { ms: Date.now() - t0, perf, requests: [...reqs], errors: [...errs], axe };
  }
}
// reduced motion: demo must reach the final state with no animation
await send('Emulation.setDeviceMetricsOverride', VIEW.desktop);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await go('http://127.0.0.1:9700/demo.html'); await ev(`document.querySelector('.seg button[data-mode=on]').click()`); await ev(`document.getElementById('play').click()`); await sleep(300);
report.reducedMotion = await ev(`({panel:document.getElementById('panel').innerText.split('\\n')[0],events:document.querySelectorAll('#events li').length,pkts:document.querySelectorAll('.pkt').length})`);
// keyboard: tab order on demo
await send('Emulation.setEmulatedMedia', { features: [] }); await go('http://127.0.0.1:9700/demo.html');
const tabs: string[] = [];
for (let i = 0; i < 10; i++) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); tabs.push(await ev(`(document.activeElement.innerText||document.activeElement.getAttribute('aria-label')||document.activeElement.tagName).slice(0,40)`)); }
report.tabOrderDemo = tabs;
fs.writeFileSync(path.join(out, 'qa-report.json'), JSON.stringify(report, null, 1));
await b.close(); srv.close();
const bad = Object.entries(report.pages).filter(([k, v]: any) => !k.endsWith('old') && (v.errors.length || v.requests.some((u: string) => !u.includes('127.0.0.1:9700'))));
console.log(JSON.stringify({ pagesWithErrorsOrExternal: bad.map(([k]) => k), axe: Object.fromEntries(Object.entries(report.pages).filter(([, v]: any) => v.axe).map(([k, v]: any) => [k, v.axe.map((x: any) => `${x.id}(${x.impact})x${x.n}`)])), demo: [report.demo_desktop_off, report.demo_desktop_on], reducedMotion: report.reducedMotion, tabs: report.tabOrderDemo, compareRows: report.compare_rows_desktop }, null, 1));
