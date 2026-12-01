// Form Guard field observer. Injected with Page.addScriptToEvaluateOnNewDocument
// into an ISOLATED world ("__fg"): page scripts cannot see or modify it.
// It shares the DOM with the page, so it can read field values, but its own
// prototypes are pristine (page overrides of `value` getters do not affect it).
//
// Two channels to the guard process:
//   push: __fgReport(json) binding on input/change/submit (may arrive late)
//   pull: __fgSnapshot() evaluated by the guard while a request is paused
//         (authoritative at decision time; closes the "send before report" race)
(() => {
  if (globalThis.__fgInstalled) return;
  globalThis.__fgInstalled = true;
  const report = (m) => { try { globalThis.__fgReport(JSON.stringify(m)); } catch (_) { /* binding not ready */ } };
  const kindOf = (el) => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return null;
    const t = (el.type || '').toLowerCase();
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (t === 'email' || /(^|\s)email(\s|$)/.test(ac)) return 'email';
    if (t === 'tel' || /(^|\s)tel(-national)?(\s|$)/.test(ac)) return 'phone';
    return null;
  };
  const ids = new WeakMap(); let n = 0;
  const idOf = (el) => { if (!ids.has(el)) ids.set(el, 'f' + (n++)); return ids.get(el); };
  const formKey = (f) => f ? (f.id || ('form-' + idOf(f))) : null;
  const fieldsOf = (root) => [...root.querySelectorAll('input,textarea')]
    .map((el) => ({ el, kind: kindOf(el) }))
    .filter((x) => x.kind && x.el.value)
    .map(({ el, kind }) => ({ fieldId: idOf(el), formId: formKey(el.form), kind, value: el.value }));
  let seq = 0; const pendingSubmits = [];
  const onValue = (e) => {
    const el = e.target; const kind = kindOf(el);
    if (kind && el.value) report({ t: 'value', fieldId: idOf(el), formId: formKey(el.form), kind, value: el.value });
  };
  addEventListener('input', onValue, true);
  addEventListener('change', onValue, true);
  addEventListener('submit', (e) => {
    const f = e.target;
    const s = {
      t: 'submit', seq: ++seq, formId: formKey(f), action: f.action, method: (f.method || 'get').toUpperCase(),
      trusted: e.isTrusted, activation: navigator.userActivation ? navigator.userActivation.isActive : null,
      fields: [...f.elements].filter((el) => kindOf(el) && el.value).map((el) => ({ fieldId: idOf(el), kind: kindOf(el), value: el.value })),
    };
    pendingSubmits.push(s); report(s);
  }, true);
  // P6: trusted, user-activated clicks on links. The href is read again at pull
  // time because sites legitimately set it during their own click handler.
  const navs = []; let navSeq = 0;
  addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    const n = { seq: ++navSeq, t: Date.now(), el: a, activation: navigator.userActivation ? navigator.userActivation.isActive : null };
    navs.push(n); report({ t: 'nav', seq: n.seq, href: a.href, activation: n.activation });
  }, true);
  globalThis.__fgSnapshot = () => JSON.stringify({
    fields: fieldsOf(document), submits: pendingSubmits.slice(),
    navs: navs.filter((n) => Date.now() - n.t < 5000).map((n) => ({ seq: n.seq, href: n.el.href, activation: n.activation })),
  });
})();
