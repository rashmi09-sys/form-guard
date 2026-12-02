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
const VIEW: Record<string, any> = { d1440: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, d1280: { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, t768: { width: 768, height: 1024, deviceScaleFactor: 1, mobile: true }, m390: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, m375: { width: 375, height: 667, deviceScaleFactor: 2, mobile: true } };
async function go(url: string) { await send('Page.navigate', { url }); await sleep(900); }
async function shot(name: string, full = true) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64'));
}
const axeSrc = fs.readFileSync(axePath, 'utf8'); const report: any = { pages: {} };
const PAGES = ['index', 'demo', 'research', 'compare', 'proposal', 'docs'];
const ONLY = (process.env.QA_PAGES || '').split(',').filter(Boolean);
for (const [vn, v] of Object.entries(VIEW)) {
  await send('Emulation.setDeviceMetricsOverride', v);
  for (const p of (ONLY.length ? ONLY : PAGES)) {
    reqs.length = 0; errs.length = 0;
    await go(`http://127.0.0.1:9700/${p}.html`);
    const overflow = await ev(`(()=>{const w=innerWidth;const bad=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>w+1&&!e.closest('.scroll,pre')&&getComputedStyle(e).position!=='fixed'}).slice(0,5).map(e=>e.tagName+'.'+e.className+' r='+Math.round(e.getBoundingClientRect().right));return {sw:document.documentElement.scrollWidth,w,bad}})()`);
    const small = await ev(`[...document.querySelectorAll('a,button,summary')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&(r.height<24||r.width<24)&&getComputedStyle(e).display!=='inline'}).slice(0,6).map(e=>(e.innerText||e.getAttribute('aria-label')||e.tagName).slice(0,30)+':'+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height))`);
    await shot(`${vn}-${p}`);
    let axe: any = null;
    if (vn === 'd1440' || vn === 'm390') {
      await send('Runtime.evaluate', { expression: axeSrc });
      axe = await ev(`axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','best-practice']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,t:v.nodes.slice(0,3).map(x=>x.target.join(' '))})))`);
    }
    if (p === 'index') { await ev(`scrollTo(0,0)`); await sleep(2600); await shot(`${vn}-index-hero-t3`, false); }
    if (p === 'demo') {
      await ev(`document.getElementById('play').click()`); await sleep(3600); await shot(`${vn}-demo-mid`, false);
      await sleep(9000);
      report[`demo_${vn}`] = await ev(`[...document.querySelectorAll('.pane')].map(p=>p.dataset.side+': '+[...p.querySelectorAll('.rc')].map(r=>r.dataset.cat+'='+r.querySelector('.cnt').textContent).join(' ')+' | '+p.querySelector('.sum').innerText+' | thx='+p.querySelector('.thx').classList.contains('show'))`);
      await ev(`document.querySelectorAll('details.more')[1].open=true; document.querySelector('#ev-on details').open=true`);
      await shot(`${vn}-demo-done`);
      if (vn.startsWith('m')) { await ev(`document.querySelector('.seg button[data-side=on]').click(); scrollTo(0, document.querySelector('.duo-demo').offsetTop-80)`); await sleep(300); await shot(`${vn}-demo-on`, false); }
    }
    if (p === 'compare') { await ev(`document.querySelector('#scen-tabs [data-id=hashed]').click(); document.querySelector('#scen-rows .clabel').click(); document.getElementById('scen-tabs').scrollIntoView()`); await sleep(300); await shot(`${vn}-compare-hashed`, false); report[`compare_${vn}`] = await ev(`document.querySelectorAll('#scen-rows .crow:not(.chead)').length + ' rows; matrix ' + document.querySelectorAll('#matrix .crow:not(.chead)').length`); }
    if (p === 'proposal') { await ev(`document.querySelector('.shield-btn').click()`); await sleep(400); await ev(`document.getElementById('fg-row').click(); document.querySelector('.cx-wrap').scrollIntoView()`); await sleep(400); await shot(`${vn}-proposal-open`, false); report[`proposal_${vn}`] = await ev(`({panel:!document.getElementById('pp').hidden, detail:!document.getElementById('fg-detail').hidden, focus:document.activeElement.id})`); }
    report.pages[`${vn}-${p}`] = { overflow, small, requests: [...reqs].filter(u => !u.includes('127.0.0.1:9700')), errors: [...errs], axe };
  }
}
// reduced motion: demo must reach the final state with no animation
await send('Emulation.setDeviceMetricsOverride', VIEW.d1440);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await go('http://127.0.0.1:9700/demo.html'); await ev(`document.getElementById('play').click()`); await sleep(300);
report.reducedMotion = await ev(`({sums:[...document.querySelectorAll('.sum')].map(s=>s.innerText),pkts:document.querySelectorAll('.pkt').length})`);
await go('http://127.0.0.1:9700/index.html'); await sleep(300); await shot('reduced-index-hero', false);
// keyboard: tab order on demo
await send('Emulation.setEmulatedMedia', { features: [] }); await go('http://127.0.0.1:9700/demo.html');
const tabs: string[] = [];
for (let i = 0; i < 10; i++) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); tabs.push(await ev(`(document.activeElement.innerText||document.activeElement.getAttribute('aria-label')||document.activeElement.tagName).slice(0,40)`)); }
report.tabOrderDemo = tabs;
fs.writeFileSync(path.join(out, 'qa-report.json'), JSON.stringify(report, null, 1));
await b.close(); srv.close();
const summ: any = {};
for (const [k, v] of Object.entries(report.pages) as any) { if (k.endsWith('old')) continue; const o: any = {}; if (v.overflow.sw > v.overflow.w || v.overflow.bad.length) o.overflow = v.overflow; if (v.small.length) o.small = v.small; if (v.requests.length) o.ext = v.requests; if (v.errors.length) o.err = v.errors; if (v.axe && v.axe.length) o.axe = v.axe.map((x: any) => `${x.id}(${x.impact})x${x.n} ${x.t[0]}`); if (Object.keys(o).length) summ[k] = o; }
console.log(JSON.stringify({ issues: summ, demo: [report.demo_d1440, report.demo_m390], compare: report.compare_d1440, proposal: [report.proposal_d1440, report.proposal_m390], reduced: report.reducedMotion, tabs: report.tabOrderDemo }, null, 1));
