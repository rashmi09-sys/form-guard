// Form Guard — research instrumentation for Chromium via CDP.
//
// This is REAL enforcement in a real browser (requests are paused in Chromium's
// network stack and either continued or failed with BlockedByClient), but it
// is NOT how a shipping browser would implement it: decisions cross a process
// boundary over the DevTools Protocol. See docs/architecture.md.
//
// Log hygiene invariant: nothing written by this module (log lines, errors,
// stdout) contains a protected value, a variant of one, or a request URL path
// or query. Only hosts, field kinds, transformation names and rule ids.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { protect } from '../../matcher/src/index.ts';
import { decide, type Authorization, type Config, type Entry, type Req, type UserNavigation } from './policy.ts';
import type { Sessions, Session } from './sessions.ts';
import type { CDP } from './cdp.ts';

const OBSERVER = fs.readFileSync(path.join(import.meta.dirname, 'observer.js'), 'utf8');
const WORLD = '__fg';
const NAV_GRACE_MS = 10_000;

export interface GuardEvent {
  t: number; tab: string; frameHost: string; destHost: string; resourceType: string; method: string;
  decision: 'allow' | 'block'; rule: string; bodyStatus: string;
  matches: Array<{ kind: string; transform: string; location: string; decodedLayer: string }>;
}
export interface Coverage { target: string; fetchInterception: 'enabled' | 'unavailable' }

interface TabState { entries: Map<string, Entry & { expires?: number }>; auths: Authorization[]; submitSeen: Set<string>; allowedChains: Map<string, string>; navs: Map<string, UserNavigation> }

export const DEFAULT_CONFIG: Config = { mode: 'enforce', submissionWindowMs: 5000, uninspectableBody: 'block', exceptions: [], functionalControls: [] };

export function loadConfig(file: string): Config {
  const f = JSON.parse(fs.readFileSync(file, 'utf8')).features.formGuard;
  return { ...DEFAULT_CONFIG, ...f.settings, exceptions: (f.exceptions ?? []).map((e: any) => e.domain) };
}

const host = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };
const site = (h: string) => h.split('.').slice(-2).join('.');
const origin = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };
const vh = (v: string) => crypto.createHash('sha256').update(v).digest('hex').slice(0, 16);   // in-memory dedupe key only

export class Guard {
  readonly events: GuardEvent[] = [];
  readonly coverage: Coverage[] = [];
  readonly errors: string[] = [];          // error names/codes only, never messages
  /** Per-request timing for performance analysis (numbers only, memory only). */
  readonly timings: Array<{ totalMs: number; pullMs: number; decideUs: number; pulled: boolean; hadValues: boolean }> = [];
  private tabs = new Map<string, TabState>();
  private logStream?: fs.WriteStream;

  private cdp: CDP; private sessions: Sessions; private cfg: Config;
  constructor(cdp: CDP, sessions: Sessions, cfg: Config = DEFAULT_CONFIG, logFile?: string) {
    this.cdp = cdp; this.sessions = sessions; this.cfg = cfg;
    if (logFile) { fs.mkdirSync(path.dirname(logFile), { recursive: true }); this.logStream = fs.createWriteStream(logFile, { flags: 'a' }); }
    sessions.addHook(s => this.configure(s));
    cdp.on((method, params, sid) => {
      if (!sid) return;
      const s = sessions.byId.get(sid); if (!s) return;
      if (method === 'Fetch.requestPaused') void this.onPaused(s, params);
      else if (method === 'Runtime.bindingCalled' && params.name === '__fgReport') this.onReport(s, params);
      else if (method === 'Page.frameNavigated' && !params.frame.parentId && s.type === 'page') this.onTopNavigation(s);
    });
  }

  private tab(id: string): TabState {
    let t = this.tabs.get(id);
    if (!t) { t = { entries: new Map(), auths: [], submitSeen: new Set(), allowedChains: new Map(), navs: new Map() }; this.tabs.set(id, t); }
    return t;
  }

  private async configure(s: Session) {
    const send = (m: string, p: object = {}) => this.cdp.send(m, p, s.id);
    if (s.type === 'page' || s.type === 'iframe') {
      await send('Runtime.addBinding', { name: '__fgReport', executionContextName: WORLD });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER, worldName: WORLD, runImmediately: true });
    }
    try {
      await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
      this.coverage.push({ target: s.type, fetchInterception: 'enabled' });
    } catch {
      this.coverage.push({ target: s.type, fetchInterception: 'unavailable' });
    }
  }

  // ---- registry ------------------------------------------------------------
  private frameOriginOf(s: Session) { return origin(this.sessions.frameUrl(s, s.mainFrameId)); }

  private addValue(s: Session, f: { fieldId: string; formId: string | null; kind: 'email' | 'phone'; value: string }) {
    const t = this.tab(s.tab);
    const frameOrigin = this.frameOriginOf(s);
    const fieldKey = `${s.targetId}|${f.fieldId}`;
    const key = `${fieldKey}|${vh(f.value)}`;
    for (const e of t.entries.values()) if (e.key.startsWith(fieldKey + '|')) e.current = false;
    const existing = t.entries.get(key);
    if (existing) { existing.current = true; return key; }
    const prot = protect(key, f.value, f.kind);
    if (!prot) return null;
    t.entries.set(key, { key, frameOrigin, formKey: f.formId ? `${s.targetId}|${f.formId}` : null, kind: f.kind, prot, current: true });
    return key;
  }

  private addSubmit(s: Session, sub: any) {
    const t = this.tab(s.tab);
    const dedupe = `${s.targetId}|${sub.seq}`;
    if (t.submitSeen.has(dedupe)) return;
    t.submitSeen.add(dedupe);
    if (!sub.trusted || sub.activation === false) return;            // only user-initiated submits arm FC1
    const currentKeys = (sub.fields as any[]).map(f => this.addValue(s, { ...f, formId: sub.formId })).filter(Boolean) as string[];
    const formKey = `${s.targetId}|${sub.formId}`;
    const fieldPrefixes = new Set((sub.fields as any[]).map(f => `${s.targetId}|${f.fieldId}|`));
    const fieldKeys = new Set([...t.entries.keys()].filter(k => [...fieldPrefixes].some(p => k.startsWith(p))));
    t.auths.push({ id: dedupe, frameOrigin: this.frameOriginOf(s), formKey, action: sub.action, method: sub.method, fieldKeys, currentKeys, armedAt: Date.now(), consumed: false });
  }

  private addNav(s: Session, n: any) {
    if (n.activation === false) return;                            // only user-activated clicks
    const t = this.tab(s.tab); const id = `${s.targetId}|${n.seq}`;
    const ex = t.navs.get(id);
    if (ex) { ex.href = n.href; return; }                          // pull refreshes the href
    t.navs.set(id, { id, href: n.href, frameOrigin: this.frameOriginOf(s), armedAt: Date.now(), consumed: false });
  }

  private onReport(s: Session, p: any) {
    try {
      const m = JSON.parse(p.payload);
      if (m.t === 'value') this.addValue(s, m);
      else if (m.t === 'submit') this.addSubmit(s, m);
      else if (m.t === 'nav') this.addNav(s, m);
    } catch (e) { this.err('REPORT_PARSE', e); }
  }

  private onTopNavigation(s: Session) {
    // Values from the previous document stay matchable for a short grace period
    // (beacons fired during unload can be paused after the commit), then go.
    const t = this.tab(s.tab); const exp = Date.now() + NAV_GRACE_MS;
    for (const e of t.entries.values()) if (!e.expires) e.expires = exp;
  }

  private purge(t: TabState) {
    const now = Date.now();
    for (const [k, e] of t.entries) if (e.expires && e.expires < now) t.entries.delete(k);
  }

  /** Pull the authoritative current state from every frame of the tab. */
  private async pull(tab: string) {
    const sess = this.sessions.tabSessions(tab).filter(x => x.type === 'page' || x.type === 'iframe');
    await Promise.all(sess.map(async (x) => {
      const ctx = x.contexts.get(`${x.mainFrameId}|${WORLD}`);
      if (!ctx) return;
      try {
        const r = await Promise.race([
          this.cdp.send('Runtime.evaluate', { expression: 'globalThis.__fgSnapshot ? __fgSnapshot() : null', contextId: ctx, returnByValue: true }, x.id),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 250)),
        ]) as any;
        const v = r?.result?.value; if (!v) return;
        const snap = JSON.parse(v);
        for (const f of snap.fields) this.addValue(x, f);
        for (const sub of snap.submits) this.addSubmit(x, sub);
        for (const n of snap.navs ?? []) this.addNav(x, n);
      } catch (e) { this.err('PULL', e); }
    }));
  }

  // ---- request decision ----------------------------------------------------
  private async onPaused(s: Session, p: any) {
    const rid = p.requestId;
    let ev: GuardEvent | undefined;
    let block = false;
    const t0 = performance.now(); let pullMs = 0, decideUs = 0, pulled = false, hadValues = false;
    try {
      const t = this.tab(s.tab);
      this.purge(t);
      const req = p.request;
      const frameUrl = this.sessions.frameUrl(s, p.frameId);
      const topUrl = this.sessions.topUrl(s.tab);
      // Body extraction: postData (string) → postDataEntries (base64 parts) → uninspectable.
      let body: string | null = null; let bodyStatus: Req['bodyStatus'] = 'none';
      if (typeof req.postData === 'string') { body = req.postData; bodyStatus = 'inline'; }
      else if (Array.isArray(req.postDataEntries) && req.postDataEntries.some((x: any) => x.bytes)) {
        body = req.postDataEntries.map((x: any) => x.bytes ? Buffer.from(x.bytes, 'base64').toString('utf8') : '').join(''); bodyStatus = 'entries';
      } else if (req.hasPostData) bodyStatus = 'uninspectable';
      // A6 finding: for some bodies (e.g. sendBeacon(Blob)) Chromium's CDP reports
      // neither postData nor hasPostData. A POST/PUT/PATCH with no visible body is
      // therefore treated as uninspectable rather than as empty.
      else if (['POST', 'PUT', 'PATCH'].includes(req.method) && p.resourceType !== 'Document') bodyStatus = 'uninspectable';

      const tp = performance.now();
      await this.pull(s.tab);
      pullMs = performance.now() - tp; pulled = true;
      const entries = [...t.entries.values()];
      hadValues = entries.length > 0;
      const td = performance.now();
      const r: Req = {
        url: req.url, method: req.method, resourceType: p.resourceType ?? 'Other',
        requesterOrigin: origin(frameUrl), isSubframe: this.sessions.isSubframe(s, p.frameId), topHost: host(topUrl),
        body, bodyStatus, headers: req.headers,
      };
      let d;
      const chainKey = p.networkId ?? '';
      const allowedSite = chainKey ? t.allowedChains.get(chainKey) : undefined;
      if (allowedSite) {
        // Redirect hop of an already-allowed bound submission: same site only.
        const sameSite = site(host(req.url)) === allowedSite;
        d = sameSite ? { decision: 'allow' as const, rule: 'FC1_REDIRECT_SAME_SITE', matches: [] }
          : decide(r, entries, [], this.cfg, Date.now());
        if (!sameSite && d.rule.startsWith('P1')) d.rule = 'P2_REDIRECT_CROSS_SITE';
      } else {
        d = decide(r, entries, t.auths, this.cfg, Date.now(), [...t.navs.values()]);
        if (d.rule === 'FC1_BOUND_SUBMISSION' && chainKey) t.allowedChains.set(chainKey, site(host(req.url)));
      }
      decideUs = (performance.now() - td) * 1000;
      block = d.decision === 'block';
      ev = { t: Date.now(), tab: s.tab.slice(0, 8), frameHost: host(frameUrl), destHost: host(req.url), resourceType: r.resourceType, method: r.method,
        decision: d.decision, rule: d.rule, bodyStatus, matches: d.matches.map(m => ({ kind: m.kind, transform: m.transform, location: m.location, decodedLayer: m.decodedLayer })) };
    } catch (e) {
      // Fail closed only if this tab holds protected values.
      this.err('DECIDE', e);
      block = (this.tabs.get(s.tab)?.entries.size ?? 0) > 0;
      ev = { t: Date.now(), tab: s.tab.slice(0, 8), frameHost: '', destHost: '', resourceType: p.resourceType ?? '', method: p.request?.method ?? '', decision: block ? 'block' : 'allow', rule: 'GUARD_ERROR', bodyStatus: 'unknown', matches: [] };
    }
    try {
      if (block) await this.cdp.send('Fetch.failRequest', { requestId: rid, errorReason: 'BlockedByClient' }, s.id);
      else await this.cdp.send('Fetch.continueRequest', { requestId: rid }, s.id);
    } catch (e) { this.err('RESOLVE', e); }
    this.timings.push({ totalMs: performance.now() - t0, pullMs, decideUs, pulled, hadValues });
    if (ev && (ev.matches.length || ev.decision === 'block' || ev.rule === 'GUARD_ERROR')) this.log(ev);
  }

  private log(ev: GuardEvent) { this.events.push(ev); this.logStream?.write(JSON.stringify(ev) + '\n'); }
  private err(code: string, e: unknown) { this.errors.push(`${code}:${(e as any)?.name ?? 'Error'}`); }
  close() { this.logStream?.end(); this.tabs.clear(); }

  /** Test hook (R3): number of protected entries held for a tab. */
  entryCount(tab: string) { return this.tabs.get(tab)?.entries.size ?? 0; }
}
