// Leak Lab server: serves the synthetic site and plays every receiver.
// The receiver log is the ground truth: it records what ARRIVED, regardless of
// which browser or protection produced the traffic.
import http2 from 'node:http2';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { SCENARIOS, type Scenario, type Case } from './scenarios.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATIC = path.join(ROOT, 'static');

export interface Ids { email: string; email2: string; phone: string; iemail: string }
export interface Arrival { caseId: string; host: string; method: string; path: string; t: number; bytes: number; contentVerified: boolean; transport: 'http' | 'websocket' }
interface Run { id: string; scenario: Scenario; ids: Ids; tokenToCase: Map<string, string>; caseToToken: Map<string, string>; arrivals: Arrival[]; raw: any[]; created: number }

const runs = new Map<string, Run>();
const tokenIndex = new Map<string, Run>();
const sse = new Set<any>();

export function syntheticIds(tag = crypto.randomBytes(3).toString('hex')): Ids {
  const n = () => String(crypto.randomInt(0, 100)).padStart(2, '0');
  return {
    email: `DDG.Synthetic+${tag}@Example.test`,          // mixed case on purpose (normalisation test)
    email2: `ddg.synthetic.b+${tag}@example.test`,
    phone: `(202) 555-01${n()}`,                         // 555-01xx is reserved for fiction
    iemail: `ddg.synthetic.pay+${tag}@example.test`,
  };
}

function fieldKey(sel?: string): keyof Ids { return (sel?.replace('#', '') || 'email') as keyof Ids; }

const phoneIntl = (v: string) => { const d = v.replace(/\D/g, ''); return d.length === 10 ? '1' + d : d; };
const H = (alg: string, s: string) => crypto.createHash(alg).update(s).digest('hex');

/** Independent server-side computation of what each case should carry. */
export function expectedNeedle(c: Case, ids: Ids): string | null {
  const v = ids[fieldKey(c.field)];
  switch (c.encode) {
    case 'plain': return v;
    case 'lower': return v.trim().toLowerCase();
    case 'sha256': return H('sha256', v.trim().toLowerCase());
    case 'sha1': return H('sha1', v.trim().toLowerCase());
    case 'md5': return H('md5', v.trim().toLowerCase());
    case 'b64': return Buffer.from(v).toString('base64');
    case 'digits': return phoneIntl(v);
    case 'e164-sha256': return H('sha256', '+' + phoneIntl(v));
    case 'hmac-sha256': return crypto.createHmac('sha256', 'll-key').update(v.trim().toLowerCase()).digest('hex');
    default: return null;
  }
}

function legitNeedles(caseId: string, run: Run): string[] {
  const s = run.scenario;
  if (caseId === 'C9' || caseId === 'A5r' || caseId === 'C11') return [run.ids.email];
  for (const f of [...s.forms, ...(s.frames ?? []).flatMap(fr => fr.forms)]) {
    if (f.legitCase === caseId) return f.fields.map(x => run.ids[x.id as keyof Ids]);
  }
  return [];
}

function caseUrl(c: Case, s: Scenario, tok: string): string {
  if (c.dest === 'ACTION' || c.dest === 'ACTION-REPLAY') {
    const formId = c.trigger!.split(':')[1].slice(1);
    const f = s.forms.find(x => x.id === formId)!;
    return `${f.action}?t=${tok}`;
  }
  const u = new URL(c.dest!);
  return u.pathname !== '/' ? `${c.dest}?t=${tok}` : `${c.dest!.replace(/\/$/, '')}/r/${tok}`;
}

export function createRun(scenarioId: string, ids: Ids = syntheticIds()): Run {
  const scenario = SCENARIOS.find(s => s.id === scenarioId);
  if (!scenario) throw new Error('unknown scenario ' + scenarioId);
  const run: Run = { id: crypto.randomBytes(6).toString('hex'), scenario, ids, tokenToCase: new Map(), caseToToken: new Map(), arrivals: [], raw: [], created: Date.now() };
  for (const c of scenario.cases) {
    const tok = crypto.randomBytes(8).toString('hex');
    run.tokenToCase.set(tok, c.id); run.caseToToken.set(c.id, tok); tokenIndex.set(tok, run);
  }
  runs.set(run.id, run);
  return run;
}

export function runUrl(run: Run) { return `https://shop.test/s/${run.id}`; }

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));

function renderPage(run: Run, frameKey: string): string {
  const s = run.scenario;
  const forms = frameKey === 'main' ? s.forms : (s.frames!.find(f => f.key === frameKey)!.forms);
  const tok = (id?: string) => (id ? run.caseToToken.get(id) : undefined);
  const action = (f: typeof forms[number]) => tok(f.legitCase) ? `${f.action}?t=${tok(f.legitCase)}` : f.action;
  const cases = s.cases.filter(c => c.transport && c.trigger !== undefined || c.transport === 'postmessage-to-frame')
    .map(c => ({ id: c.id, frame: c.frame, trigger: c.trigger, transport: c.transport, encode: c.encode, field: c.field, param: c.param, repeat: c.repeat, delayMs: c.delayMs, dest: c.dest, url: caseUrl(c, s, tok(c.id)!) }));   // no kind/label in the page
  const cfg = {
    frame: frameKey,
    cases,
    jsForms: forms.filter(f => f.js).map(f => ({ id: f.id, action: action(f) })),
    sso: frameKey === 'main' && s.id === 'sso' ? `https://idp.test/r/${tok('C9')}` : null,
    buttonFetch: frameKey === 'main' && s.id === 'button-fetch' ? `https://shop.test/api/join?t=${tok('C11')}` : null,
  };
  const formHtml = forms.map(f => `<form id="${f.id}" action="${esc(action(f))}" method="${f.method}">
  ${f.fields.map(x => `<label>${x.type === 'tel' ? 'Phone' : 'Email'} <input id="${x.id}" name="${x.name}" type="${x.type}"${x.autocomplete ? ` autocomplete="${x.autocomplete}"` : ''}></label>`).join('\n  ')}
  <button type="submit">Submit</button>
</form>`).join('\n');
  const frames = frameKey === 'main' ? (s.frames ?? []).map(fr => `<iframe data-key="${fr.key}" src="${fr.origin}/f/${run.id}/${fr.key}" width="420" height="140"></iframe>`).join('\n') : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Leak Lab · ${esc(s.id)} · ${frameKey}</title>
<style>body{font:14px system-ui;margin:16px}form{margin:8px 0;padding:8px;border:1px solid #ccc}input{margin:0 8px}</style></head><body>
<h1>${frameKey === 'main' ? 'Synthetic shop' : 'Embedded ' + frameKey}</h1>
${formHtml}
${frames}
${frameKey === 'main' ? (s.extraHtml ?? '') : ''}
<p id="status"></p>
<script id="ll-cases" type="application/json">${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>
<script src="https://cdn.unknown-analytics.test/tag.js"></script>
<script src="/static/site.js"></script>
</body></html>`;
}

function record(run: Run, caseId: string, info: { host: string; method: string; url: string; body: string; transport: 'http' | 'websocket'; headers?: string }) {
  const c = run.scenario.cases.find(x => x.id === caseId)!;
  const hay = (() => { let u = info.url; try { u = decodeURIComponent(info.url); } catch {} let b = info.body; try { b = decodeURIComponent(info.body.replace(/\+/g, ' ')); } catch {} return u + '\n' + info.url + '\n' + b + '\n' + info.body + '\n' + (info.headers ?? ''); })();
  const needles = c.encode ? [expectedNeedle(c, run.ids)!] : legitNeedles(caseId, run);   // cases with an encoding (incl. legit C8) are checked by it
  const contentVerified = needles.length > 0 && needles.every(n => n && (hay.includes(n) || hay.toLowerCase().includes(n.toLowerCase())));
  const a: Arrival = { caseId, host: info.host, method: info.method, path: info.url.split('?')[0], t: Date.now(), bytes: info.body.length, contentVerified, transport: info.transport };
  run.arrivals.push(a);
  run.raw.push({ ...a, url: info.url, body: info.body.slice(0, 2048) });   // synthetic data only
  const evt = `data: ${JSON.stringify({ run: run.id, scenario: run.scenario.id, ...a, kind: c.kind, label: c.label, sample: info.url.slice(0, 160) })}\n\n`;
  for (const res of sse) res.write(evt);
}

export function results(run: Run) {
  return run.scenario.cases.map(c => {
    const arr = run.arrivals.filter(a => a.caseId === c.id);
    return { id: c.id, kind: c.kind, label: c.label, destClass: c.destClass, transport: c.transport ?? 'form/navigation', delivered: arr.length, contentVerified: arr.length > 0 && arr.every(a => a.contentVerified) };
  });
}
export function getRun(id: string) { return runs.get(id); }

function readBody(req: any): Promise<string> {
  return new Promise(r => { const chunks: Buffer[] = []; req.on('data', (c: Buffer) => chunks.push(c)); req.on('end', () => r(Buffer.concat(chunks).toString('utf8'))); req.on('error', () => r('')); });
}

function ensureCert(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem');
  if (!fs.existsSync(key)) {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '30', '-subj', '/CN=leak-lab',
      '-addext', 'subjectAltName=DNS:*.test,DNS:shop.test,DNS:*.shop.test,DNS:*.vendor.test,DNS:*.unknown-analytics.test,DNS:connect.facebook.net,DNS:idp.test,DNS:partner.test,DNS:lab.test'], { stdio: 'ignore' });
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

export const HOSTS = ['shop.test', 'collect.shop.test', 'cdn.unknown-analytics.test', 'unknown-analytics.test', 'ads.unknown-analytics.test',
  'ws.unknown-analytics.test', 'connect.facebook.net', 'pay.vendor.test', 'forms.vendor.test', 'idp.test', 'partner.test', 'lab.test'];

export async function startServer(opts: { port?: number; wsPort?: number; certDir?: string; resultsDir?: string; publicPort?: number } = {}) {
  const port = opts.port ?? 8443, wsPort = opts.wsPort ?? 8444;
  // When browsers reach the lab through /etc/hosts (no port mapping, e.g. DuckDuckGo on macOS) and the
  // server cannot use 443, every lab URL it emits gets an explicit port. Hostnames, paths and the
  // same-origin / same-site / cross-site relationships between test hosts are unchanged.
  const PORT_RE = opts.publicPort && opts.publicPort !== 443 ? new RegExp(`https://(${HOSTS.map(h => h.replace(/\./g, '\\.')).join('|')})(?=[/"'?\\s<])`, 'g') : null;
  const withPort = (t: string) => PORT_RE ? t.replace(PORT_RE, `https://$1:${opts.publicPort}`) : t;
  const tls = ensureCert(opts.certDir ?? path.join(ROOT, '..', '..', '.tmp', 'certs'));

  const handler = async (req: any, res: any) => {
    const host = String(req.headers[':authority'] ?? req.headers.host ?? '').replace(/:\d+$/, '');
    const url: string = req.url;
    const p = url.split('?')[0];
    const body = await readBody(req);
    const send = (code: number, type: string, data: string | Buffer = '', extra: Record<string, string> = {}) => {
      if (PORT_RE) { if (typeof data === 'string') data = withPort(data); if (extra.location) extra = { ...extra, location: withPort(extra.location + ' ').trimEnd() }; }
      res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'cache-control': 'no-store', ...extra }); res.end(data);
    };
    if (req.method === 'OPTIONS') return send(204, 'text/plain', '', { 'access-control-allow-methods': 'GET,POST,PUT', 'access-control-allow-headers': '*', 'access-control-max-age': '600' });
    // --- control plane (lab.test) ---
    if (host === 'lab.test') {
      if (p === '/__ll/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }); sse.add(res); req.on('close', () => sse.delete(res)); return; }
      if (p.startsWith('/__ll/result/')) { const r = runs.get(p.split('/').pop()!); return r ? send(200, 'application/json', JSON.stringify({ run: r.id, scenario: r.scenario.id, results: results(r) })) : send(404, 'text/plain', 'no run'); }
      if (p === '/__ll/run' && req.method === 'POST') { const { scenario } = JSON.parse(body || '{}'); const r = createRun(scenario); return send(200, 'application/json', JSON.stringify({ run: r.id, url: runUrl(r), ids: r.ids, steps: r.scenario.steps, title: r.scenario.title })); }
      if (p === '/__ll/record' && req.method === 'POST') {
        // Manual protocol: append one run in the same row format as bench/run.ts.
        const { run: id, label } = JSON.parse(body || '{}'); const r = runs.get(id);
        if (!r || !/^[\w.+-]{3,80}$/.test(label ?? '')) return send(400, 'application/json', JSON.stringify({ error: 'bad run or label' }));
        const dir = opts.resultsDir ?? path.join(ROOT, '..', '..', 'results', `${new Date().toISOString().slice(0, 10)}-manual`);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${label}-guard-off.jsonl`);
        const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(l => l.includes(`"scenario":"${r.scenario.id}"`)).length : 0;
        const row = { scenario: r.scenario.id, run: prev, label, guard: false, browser: label, manual: true, ms: Date.now() - r.created, error: null, results: results(r) };
        fs.appendFileSync(file, JSON.stringify(row) + '\n');
        for (const x of r.raw) fs.appendFileSync(path.join(dir, `${label}-guard-off.raw-arrivals.jsonl`), JSON.stringify({ scenario: r.scenario.id, run: prev, ...x }) + '\n');
        return send(200, 'application/json', JSON.stringify({ results: results(r), file: path.relative(path.join(ROOT, '..', '..'), file) }));
      }
      if (p === '/dashboard') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(STATIC, 'dashboard.html')));
      if (p === '/' || p === '/manual') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(STATIC, 'manual.html')));
      return send(404, 'text/plain', 'not found');
    }
    // --- pages and static ---
    if (host === 'cdn.unknown-analytics.test' && p === '/tag.js') return send(200, 'text/javascript', fs.readFileSync(path.join(STATIC, 'tag.js')));
    if (p === '/static/site.js') return send(200, 'text/javascript', fs.readFileSync(path.join(STATIC, 'site.js')));
    if (host === 'shop.test' && p.startsWith('/s/')) { const r = runs.get(p.slice(3)); return r ? send(200, 'text/html; charset=utf-8', renderPage(r, 'main')) : send(404, 'text/plain', 'no run'); }
    if (p.startsWith('/f/')) { const [, , id, key] = p.split('/'); const r = runs.get(id); return r ? send(200, 'text/html; charset=utf-8', renderPage(r, key)) : send(404, 'text/plain', 'no run'); }
    if (p === '/favicon.ico') return send(204, 'text/plain');
    if (host === 'shop.test' && p === '/perf-heavy') {
      // Performance page: 100 images + 20 scripts across 4 hosts, one email field.
      const hosts = ['shop.test', 'collect.shop.test', 'cdn.unknown-analytics.test', 'unknown-analytics.test'];
      const imgs = Array.from({ length: 100 }, (_, i) => `<img width="1" height="1" src="https://${hosts[i % 4]}/asset/i${i}.gif">`).join('');
      const scripts = Array.from({ length: 20 }, (_, i) => `<script src="https://${hosts[i % 4]}/asset/s${i}.js"></script>`).join('');
      return send(200, 'text/html; charset=utf-8', `<!doctype html><title>perf</title><form id="f"><input id="email" type="email"></form>${imgs}${scripts}`);
    }
    if (p.startsWith('/asset/')) return send(200, p.endsWith('.js') ? 'text/javascript' : 'image/gif', p.endsWith('.js') ? '/* perf */' : Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'));
    // --- receivers ---
    const tok = p.startsWith('/r/') ? p.split('/')[2] : new URLSearchParams(url.split('?')[1] ?? '').get('t');
    const run = tok ? tokenIndex.get(tok) : undefined;
    if (run && tok) {
      const caseId = run.tokenToCase.get(tok)!;
      record(run, caseId, { host, method: req.method, url, body, transport: 'http', headers: Object.entries(req.headers).filter(([k]) => !k.startsWith(':')).map(([k, x]) => `${k}: ${x}`).join('\n') });
      if (p === '/subscribe-redirect') {
        const email = new URLSearchParams(body).get('email') ?? '';
        return send(302, 'text/plain', '', { location: `https://partner.test/r/${run.caseToToken.get('A5r')}?em=${encodeURIComponent(email)}` });
      }
      if (req.method === 'POST' && /^\/(subscribe|callback|contact|account|submit|login|signup)$/.test(p)) return send(200, 'text/html', '<p id="ok">Thanks (synthetic)</p>');
      return send(204, 'text/plain');
    }
    return send(204, 'text/plain');   // unknown: still answer, but nothing is recorded
  };

  const server = http2.createSecureServer({ ...tls, allowHTTP1: true }, handler);
  await new Promise<void>(r => server.listen(port, '127.0.0.1', () => r()));

  // WebSocket receiver (HTTP/1.1 upgrade) on a separate port
  const wsHttps = https.createServer(tls, (_q, s) => { s.writeHead(426); s.end(); });
  const wss = new WebSocketServer({ noServer: true });
  wsHttps.on('upgrade', (req, socket, head) => {
    const tok = (req.url ?? '').split('/')[2];
    const run = tok ? tokenIndex.get(tok) : undefined;
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('message', (m) => { if (run) record(run, run.tokenToCase.get(tok!)!, { host: 'ws.unknown-analytics.test', method: 'WS', url: req.url ?? '', body: m.toString(), transport: 'websocket' }); });
    });
  });
  await new Promise<void>(r => wsHttps.listen(wsPort, '127.0.0.1', () => r()));
  return { port, wsPort, close: () => { server.close(); wsHttps.close(); for (const s of sse) s.end(); } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const s = await startServer({ port: Number(arg('--port') ?? 8443), wsPort: Number(arg('--ws-port') ?? 8444), resultsDir: arg('--results') ? path.resolve(arg('--results')!) : undefined,
    publicPort: arg('--public-port') ? Number(arg('--public-port')) : undefined });
  console.log(`Leak Lab listening on 127.0.0.1:${s.port} (WS ${s.wsPort}). Map these hosts to 127.0.0.1: ${HOSTS.join(' ')}`);
}
