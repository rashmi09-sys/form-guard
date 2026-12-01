// Tracks every CDP target (pages, out-of-process iframes, workers) via flat
// auto-attach, and lets plug-ins configure each target BEFORE it runs.
import type { CDP } from './cdp.ts';

export interface Session {
  id: string; type: string; targetId: string; url: string;
  parent?: string; tab: string;                   // tab = sessionId of the root page
  frames: Map<string, { url: string; parentId?: string }>;
  mainFrameId?: string;
  contexts: Map<string, number>;                  // `${frameId}|${worldName}` → executionContextId
}

export type AttachHook = (s: Session) => Promise<void>;

export class Sessions {
  readonly byId = new Map<string, Session>();
  private hooks: AttachHook[] = [];
  private waiters: Array<(s: Session) => void> = [];
  readonly cdp: CDP;
  constructor(cdp: CDP) {
    this.cdp = cdp;
    cdp.on((method, params, sessionId) => {
      if (method === 'Target.attachedToTarget') void this.attached(params, sessionId);
      else if (method === 'Target.detachedFromTarget') this.byId.delete(params.sessionId);
      else if (sessionId && this.byId.has(sessionId)) this.track(this.byId.get(sessionId)!, method, params);
    });
  }
  addHook(h: AttachHook) { this.hooks.push(h); }

  async start() {
    await this.cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  }

  private async attached(p: any, parentSessionId?: string) {
    const info = p.targetInfo;
    const parent = parentSessionId ? this.byId.get(parentSessionId) : undefined;
    const s: Session = { id: p.sessionId, type: info.type, targetId: info.targetId, url: info.url, parent: parentSessionId, tab: parent ? parent.tab : p.sessionId, frames: new Map(), contexts: new Map() };
    this.byId.set(s.id, s);
    const send = (m: string, prm: object = {}) => this.cdp.send(m, prm, s.id);
    try {
      if (['page', 'iframe', 'worker'].includes(s.type)) {
        await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }).catch(() => {});
      }
      if (s.type === 'page' || s.type === 'iframe') {
        await send('Page.enable');
        await send('Runtime.enable');
        const tree = await send('Page.getFrameTree');
        const walk = (n: any) => { s.frames.set(n.frame.id, { url: n.frame.url, parentId: n.frame.parentId }); (n.childFrames ?? []).forEach(walk); };
        walk(tree.frameTree); s.mainFrameId = tree.frameTree.frame.id;
      }
      for (const h of this.hooks) await h(s);
    } catch { /* target may have gone away */ }
    await send('Runtime.runIfWaitingForDebugger').catch(() => {});
    if (s.type === 'page') { const w = this.waiters.shift(); w?.(s); }
  }

  private track(s: Session, method: string, p: any) {
    if (method === 'Page.frameNavigated') s.frames.set(p.frame.id, { url: p.frame.url, parentId: p.frame.parentId });
    if (method === 'Runtime.executionContextCreated') {
      const c = p.context; const fid = c.auxData?.frameId;
      if (fid) s.contexts.set(`${fid}|${c.name || (c.auxData?.isDefault ? 'main' : '')}`, c.id);
    }
    if (method === 'Runtime.executionContextsCleared') s.contexts.clear();
  }

  nextPage(): Promise<Session> { return new Promise(r => this.waiters.push(r)); }
  tabSessions(tab: string) { return [...this.byId.values()].filter(s => s.tab === tab); }
  frameUrl(s: Session, frameId?: string): string {
    if (frameId) for (const x of this.tabSessions(s.tab)) { const f = x.frames.get(frameId); if (f) return f.url; }
    return s.url;
  }
  isSubframe(s: Session, frameId?: string): boolean {
    for (const x of this.tabSessions(s.tab)) { const f = x.frames.get(frameId ?? ''); if (f) return !!f.parentId || x.type === 'iframe'; }
    return s.type === 'iframe';
  }
  topUrl(tab: string): string { const t = this.byId.get(tab); return t?.frames.get(t.mainFrameId ?? '')?.url ?? t?.url ?? ''; }
}
