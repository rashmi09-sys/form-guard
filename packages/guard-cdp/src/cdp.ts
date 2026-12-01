// Minimal Chrome DevTools Protocol client over Node's built-in WebSocket.
// Flat sessions (Target.setAutoAttach flatten:true) are addressed by sessionId.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Listener = (method: string, params: any, sessionId?: string) => void;

export class CDP {
  private ws: WebSocket;
  private id = 0;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; method: string }>();
  private listeners = new Set<Listener>();
  closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (ev: MessageEvent) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id); if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) { const e = new Error(`${p.method}: ${msg.error.message}`); (e as any).code = msg.error.code; p.reject(e); } else p.resolve(msg.result);
      } else {
        for (const l of this.listeners) { try { l(msg.method, msg.params, msg.sessionId); } catch { /* listener errors are isolated */ } }
      }
    });
    ws.addEventListener('close', () => { this.closed = true; for (const p of this.pending.values()) p.reject(new Error('cdp closed')); this.pending.clear(); });
  }

  static connect(url: string): Promise<CDP> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new CDP(ws)), { once: true });
      ws.addEventListener('error', () => reject(new Error('cdp connect failed')), { once: true });
    });
  }

  send<T = any>(method: string, params: object = {}, sessionId?: string): Promise<T> {
    if (this.closed) return Promise.reject(new Error('cdp closed'));
    const id = ++this.id;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(l: Listener) { this.listeners.add(l); return () => this.listeners.delete(l); }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

export interface LaunchOptions {
  executable: string;
  headless?: boolean;
  extraArgs?: string[];
  labPort?: number;
  wsPort?: number;
  profileDir?: string;
  mapHosts?: boolean;     // use --host-resolver-rules (Chromium family); false when /etc/hosts is used
}

export interface Launched { cdp: CDP; proc: ChildProcess; profileDir: string; version: string; close: () => Promise<void> }

export async function launchChromium(o: LaunchOptions): Promise<Launched> {
  const profileDir = o.profileDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fg-profile-'));
  const args = [
    `--user-data-dir=${profileDir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--ignore-certificate-errors', '--window-size=1200,900', '--disable-features=Translate,MediaRouter',
  ];
  if (o.mapHosts !== false) args.push(`--host-resolver-rules=MAP ws.unknown-analytics.test 127.0.0.1:${o.wsPort ?? 8444}, MAP * 127.0.0.1:${o.labPort ?? 8443}`);
  if (o.headless !== false) args.push('--headless=new');
  if (process.platform === 'linux' && process.getuid?.() === 0) args.push('--no-sandbox');
  args.push(...(o.extraArgs ?? []), 'about:blank');
  const proc = spawn(o.executable, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  const t0 = Date.now();
  while (!fs.existsSync(portFile) || fs.readFileSync(portFile, 'utf8').split('\n').length < 2) {
    if (Date.now() - t0 > 20000) { proc.kill('SIGKILL'); throw new Error('browser did not start'); }
    await new Promise(r => setTimeout(r, 50));
  }
  const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  const cdp = await CDP.connect(`ws://127.0.0.1:${port}${wsPath}`);
  const v = await cdp.send('Browser.getVersion');
  return {
    cdp, proc, profileDir, version: v.product,
    close: async () => {
      try { await cdp.send('Browser.close'); } catch { /* ignore */ }
      cdp.close();
      await new Promise<void>(r => { if (proc.exitCode !== null) return r(); const t = setTimeout(() => { proc.kill('SIGKILL'); r(); }, 3000); proc.once('exit', () => { clearTimeout(t); r(); }); });
    },
  };
}
