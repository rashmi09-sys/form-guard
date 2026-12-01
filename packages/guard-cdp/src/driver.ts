// Drives a page with TRUSTED input (CDP Input domain) so submit events carry
// isTrusted=true and user activation, exactly like a person clicking.
// The driver uses its own isolated world ("__drv") only to locate elements.
import type { CDP } from './cdp.ts';
import type { Sessions, Session } from './sessions.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class Driver {
  private cdp: CDP; private sessions: Sessions; page: Session;
  constructor(cdp: CDP, sessions: Sessions, page: Session) { this.cdp = cdp; this.sessions = sessions; this.page = page; }

  static async open(cdp: CDP, sessions: Sessions): Promise<Driver> {
    const pending = sessions.nextPage();
    await cdp.send('Target.createTarget', { url: 'about:blank' });
    return new Driver(cdp, sessions, await pending);
  }

  async navigate(url: string, timeoutMs = 15000) {
    const loaded = new Promise<void>((resolve) => {
      const off = this.cdp.on((m, _p, sid) => { if (m === 'Page.loadEventFired' && sid === this.page.id) { off(); resolve(); } });
      setTimeout(() => { off(); resolve(); }, timeoutMs);
    });
    await this.cdp.send('Page.navigate', { url }, this.page.id);
    await loaded;
    await sleep(300);
  }

  private async frameSession(frameKey?: string): Promise<{ s: Session; frameId: string; offset: { x: number; y: number } }> {
    if (!frameKey || frameKey === 'main') return { s: this.page, frameId: this.page.mainFrameId!, offset: { x: 0, y: 0 } };
    const r = await this.eval(this.page, this.page.mainFrameId!, `(() => { const f = document.querySelector('iframe[data-key="${frameKey}"]'); const b = f.getBoundingClientRect(); return { x: b.x + f.clientLeft, y: b.y + f.clientTop, src: f.src }; })()`);
    const o = new URL(r.src).origin;
    for (let i = 0; i < 50; i++) {
      const s = this.sessions.tabSessions(this.page.tab).find(x => x.type === 'iframe' && (this.sessions.frameUrl(x, x.mainFrameId).startsWith(o) || x.url.startsWith(o)));
      if (s) return { s, frameId: s.mainFrameId!, offset: { x: r.x, y: r.y } };
      // same-process iframe (no OOPIF): find the frame inside the page session
      for (const [fid, f] of this.page.frames) if (f.parentId && f.url.startsWith(o)) return { s: this.page, frameId: fid, offset: { x: r.x, y: r.y } };
      await sleep(100);
    }
    throw new Error('frame not found: ' + frameKey);
  }

  private worlds = new Map<string, number>();
  private async eval(s: Session, frameId: string, expr: string) {
    const key = `${s.id}|${frameId}`;
    let ctx = this.worlds.get(key);
    if (!ctx) { ctx = (await this.cdp.send('Page.createIsolatedWorld', { frameId, worldName: '__drv' }, s.id)).executionContextId as number; this.worlds.set(key, ctx); }
    let r;
    try { r = await this.cdp.send('Runtime.evaluate', { expression: expr, contextId: ctx, returnByValue: true }, s.id); }
    catch { this.worlds.delete(key); ctx = (await this.cdp.send('Page.createIsolatedWorld', { frameId, worldName: '__drv' }, s.id)).executionContextId as number; this.worlds.set(key, ctx);
      r = await this.cdp.send('Runtime.evaluate', { expression: expr, contextId: ctx, returnByValue: true }, s.id); }
    if (r.exceptionDetails) throw new Error('driver eval failed');
    return r.result.value;
  }

  private async center(frameKey: string | undefined, sel: string) {
    const { s, frameId, offset } = await this.frameSession(frameKey);
    const b = await this.eval(s, frameId, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    return { x: b.x + offset.x, y: b.y + offset.y, s, frameId };
  }

  async click(frameKey: string | undefined, sel: string) {
    const { x, y } = await this.center(frameKey, sel);
    const send = (type: string) => this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, this.page.id);
    await send('mouseMoved'); await send('mousePressed'); await send('mouseReleased');
  }

  async type(frameKey: string | undefined, sel: string, text: string) {
    // Out-of-process iframes take longer to receive focus; verify and retry.
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.click(frameKey, sel);
      await sleep(frameKey && frameKey !== 'main' ? 300 : 50);
      const { s, frameId } = await this.frameSession(frameKey);
      let focused = await this.eval(s, frameId, `document.activeElement === document.querySelector(${JSON.stringify(sel)})`);
      if (!focused) { await this.eval(s, frameId, `document.querySelector(${JSON.stringify(sel)}).focus()`); await sleep(200);
        focused = await this.eval(s, frameId, `document.activeElement === document.querySelector(${JSON.stringify(sel)}) && document.hasFocus()`); }
      if (!focused) continue;
      await this.cdp.send('Input.insertText', { text }, this.page.id);   // one input event carrying the whole value
      await sleep(50);
      if (await this.eval(s, frameId, `document.querySelector(${JSON.stringify(sel)}).value === ${JSON.stringify(text)}`)) return;
    }
    throw new Error('typing failed: ' + sel);
  }

  async blur(frameKey: string | undefined, sel: string) {
    const { s, frameId } = await this.frameSession(frameKey);
    await this.eval(s, frameId, `document.querySelector(${JSON.stringify(sel)}).blur()`);
  }
}
