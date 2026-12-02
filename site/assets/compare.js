// Comparison from window.FG_CMP (generated from committed results). A browser with no
// committed results is "Not tested" everywhere; it is never drawn as a failure.
(function () {
  var C = window.FG_CMP; if (!C) return;
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var SV = {
    ok: '<path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    leak: '<path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    brk: '<path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    nt: '<path d="M4.5 8h7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    uns: '<path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    inc: '<path d="M6 6.3a2 2 0 1 1 2.7 1.9c-.5.2-.7.5-.7 1v.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="12" r="1.1" fill="currentColor"/>',
    pol: '<rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/>'
  };
  var NAME = { ok: 'Protection confirmed', works: 'Functionality preserved', leak: 'Disclosure observed', brk: 'Functionality broken', nt: 'Not tested', uns: 'Unsupported', inc: 'Inconclusive', pol: 'Allowed by policy', dlv: 'Delivered' };
  var SHORT = ['Form Guard', 'Chromium', 'DuckDuckGo', 'Brave Std', 'Brave Aggr', 'Chrome'];
  function st(c, b) {
    var r = c.r[b.id]; if (!r) return { cls: 'nt', name: NAME.nt, n: '' };
    r._g = b.guard;
    var f = function (x) { return x + '/' + r.n; };
    if (r.s === 'inconclusive') return { cls: 'inc', name: NAME.inc, n: 'not a valid test here; see evidence' };
    if (r.lx) { var o = st0(c, r); o.n += ', from the full Linux matrix'; o.lx = true; return o; }
    return st0(c, r);
  }
  function st0(c, r) {
    var f = function (x) { return x + '/' + r.n; };
    var b = { guard: r._g };
    if (c.k === 'legit') return r.ok === r.n ? { cls: 'ok', name: NAME.works, n: f(r.ok) } : r.ok === 0 ? { cls: 'brk', name: NAME.brk, n: f(r.ok) } : { cls: 'inc', name: NAME.inc, n: f(r.ok) };
    if (c.k === 'unsupported' && b.guard) return { cls: 'uns', name: NAME.uns, n: 'delivered ' + f(r.d) };
    if (c.k === 'policy') return { cls: 'pol', name: b.guard ? NAME.pol : NAME.dlv, n: 'delivered ' + f(r.d) };
    return r.d === 0 ? { cls: 'ok', name: NAME.ok, n: 'delivered 0/' + r.n } : r.d === r.n ? { cls: 'leak', name: NAME.leak, n: 'delivered ' + f(r.d) } : { cls: 'inc', name: NAME.inc, n: 'delivered ' + f(r.d) };
  }
  function icon(s, label) { return '<span class="si ' + s.cls + (s.lx ? ' lx' : '') + '" role="img" aria-label="' + esc(label + ': ' + s.name + (s.n ? ' (' + s.n + ')' : '')) + '"><svg viewBox="0 0 16 16" aria-hidden="true">' + SV[s.cls] + '</svg></span>'; }

  // Overview
  var leaks = C.cases.filter(function (c) { return c.k === 'leak'; }), legit = C.cases.filter(function (c) { return c.k === 'legit'; });
  $('#overview').innerHTML = C.browsers.map(function (b, i) {
    var valid = function (c) { var r = c.r[b.id]; return r && r.s !== 'inconclusive' && !r.lx; };
    var tested = leaks.some(valid);
    if (!tested) return '<div class="ov nt"><b>' + esc(b.name) + '</b><span class="d">' + esc(b.detail) + '</span><span class="v">' + icon({ cls: 'nt', name: 'Not tested', n: '' }, b.name) + ' Not tested yet</span></div>';
    var L = leaks.filter(valid), G = legit.filter(valid), nInc = leaks.filter(function (c) { return c.r[b.id] && c.r[b.id].s === 'inconclusive'; }).length;
    var nLx = leaks.filter(function (c) { return c.r[b.id] && c.r[b.id].lx; }).length;
    var stopped = L.filter(function (c) { return c.r[b.id].d === 0; }).length, works = G.filter(function (c) { return c.r[b.id].ok === c.r[b.id].n; }).length;
    var part = L.length < leaks.length ? '<span class="d">Pilot: ' + L.length + ' of ' + leaks.length + ' leak cases tested' + (nInc ? '; ' + nInc + ' inconclusive, not counted' : '') + (nLx ? '; the other ' + nLx + ' are shown from the full Linux matrix (dashed), not counted here' : '') + '</span>' : '';
    return '<div class="ov' + (b.guard ? ' fg' : '') + '"><b>' + esc(b.name) + '</b><span class="d">' + esc(b.config) + ' \u00b7 ' + esc((b.meta && b.meta.version) || '') + '</span>' +
      '<span class="v"><span class="meter"><i data-w="' + (100 * stopped / Math.max(1, L.length)).toFixed(1) + '%"></i></span>' + stopped + ' of ' + L.length + ' leak cases stopped in every run</span>' +
      '<span class="v"><span class="meter g"><i data-w="' + (100 * works / Math.max(1, G.length)).toFixed(1) + '%"></i></span>' + works + ' of ' + G.length + ' site features worked in every run</span>' + part + '</div>';
  }).join('');

  // Scenario filters
  // Honesty rule: wherever a measured competitor beats Form Guard on a case, say so first.
  var fg = C.browsers.filter(function (b) { return b.guard; })[0], comp = C.browsers.filter(function (b) { return !b.guard && b.id !== 'chrome-cft-guard-off' && b.meta; });
  var better = [];
  C.cases.forEach(function (c) {
    var f = c.r[fg.id]; if (!f || f.lx) return;
    comp.forEach(function (b) { var r = c.r[b.id]; if (!r || r.s === 'inconclusive') return;
      var win = c.k === 'legit' ? (r.ok / r.n > f.ok / f.n) : (c.k === 'leak' || c.k === 'residual' || c.k === 'unsupported' || c.k === 'policy') && (r.d / r.n < f.d / f.n);
      if (win) better.push(b.name + ' (' + b.config + ') beats Form Guard on ' + c.id + ': ' + c.l); });
  });
  var bx = $('#better');
  if (bx) bx.innerHTML = better.length ? '<div class="notice"><span><b>Where other browsers do better (' + better.length + ')</b><ul>' + better.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></span></div>' : (comp.length ? '<p class="caption">No tested competing browser outperformed Form Guard within this Mac pilot. The wider Linux benchmark includes documented compatibility failures and unsupported cases.</p>' : '');
  // Measured gaps: leak cases Form Guard stopped in every run while EVERY tested comparison browser
  // (valid runs only) let the value through in every run.
  var gx = $('#gaps');
  if (gx && fg) {
    var gaps = leaks.filter(function (c) {
      var f = c.r[fg.id]; if (!f || f.d !== 0 || f.lx) return false;
      var others = comp.filter(function (b) { var r = c.r[b.id]; return r && r.s !== 'inconclusive'; });
      return others.length >= 2 && others.every(function (b) { var r = c.r[b.id]; return r.d === r.n; });
    });
    var items = gaps.map(function (c) { var nm = comp.filter(function (b) { return c.r[b.id] && c.r[b.id].s !== 'inconclusive'; }).map(function (b) { return b.name + (b.id.indexOf('brave') === 0 ? ' ' + b.detail.split(' ')[1] : ''); }); return '<li><b>' + esc(c.id) + '</b> ' + esc(c.l) + ' <span class="mute">(' + esc(nm.join(', ')) + ')</span></li>'; }).join('');
    var tail = 'Controlled local tests with synthetic identities; not a claim about overall browser protection.';
    var mq = window.matchMedia ? matchMedia('(max-width:760px)') : null;
    var drawGaps = function () {
      if (!gaps.length) { gx.innerHTML = ''; return; }
      var title = '<b>Measured gaps in this pilot (' + gaps.length + ')</b>';
      // Desktop keeps the original inline notice; small screens get a collapsible summary.
      gx.innerHTML = (mq && mq.matches)
        ? '<div class="notice gap"><details class="gapd"><summary>' + title + '</summary><span>Cases Form Guard stopped in every run while every other tested browser delivered the value in every valid run:</span><ul>' + items + '</ul><span>' + tail + '</span></details></div>'
        : '<div class="notice gap"><span>' + title + ' — cases Form Guard stopped in every run while every other tested browser delivered the value in every valid run:<ul>' + items + '</ul>' + tail + '</span></div>';
    };
    drawGaps();
    if (mq && mq.addEventListener) mq.addEventListener('change', drawGaps);
  }
  var hashed = /sha256|sha1|md5/i, encoded = /base64/i;
  var SCEN = [
    { id: 'unknown', name: 'Unknown third party', f: function (c) { return c.k === 'leak' && c.dc === 'unknown-3p'; } },
    { id: 'first', name: 'First-party collector', f: function (c) { return c.k === 'leak' && c.dc === 'first-party-subdomain'; } },
    { id: 'same', name: 'Same-origin collector', f: function (c) { return c.k === 'leak' && c.dc === 'same-origin'; } },
    { id: 'hashed', name: 'Hashed identifier', f: function (c) { return c.k === 'leak' && hashed.test(c.l); } },
    { id: 'encoded', name: 'Encoded identifier', f: function (c) { return c.k === 'leak' && encoded.test(c.l); } },
    { id: 'legit', name: 'Legitimate submission', f: function (c) { return c.k === 'legit'; } },
    { id: 'limits', name: 'Limits & exceptions', f: function (c) { return c.k === 'unsupported' || c.k === 'policy' || c.k === 'residual'; } }
  ];
  // Widths go through CSSOM: the CSP forbids inline style attributes.
  document.querySelectorAll('#overview i[data-w]').forEach(function (i) { i.style.width = i.dataset.w; });

  var head = '<div class="crow chead" aria-hidden="true"><span></span>' + SHORT.map(function (s) { return '<span>' + s + '</span>'; }).join('') + '</div>';
  function rows(list, prefix) {
    return head + list.map(function (c) {
      var id = prefix + c.s + '-' + c.id;
      var ev = C.browsers.filter(function (b) { return c.r[b.id]; }).map(function (b) {
        var r = c.r[b.id];
        var m = (r.lx ? C.linuxMeta[b.id] : b.meta) || {};
        return '<li><b>' + esc(b.name) + '</b> (' + esc(b.config) + '): ' + (c.k === 'legit' ? 'worked in ' + r.ok + ' of ' + r.n + ' runs' : 'receiver logged the value in ' + r.d + ' of ' + r.n + ' runs') + '; content-verified in ' + r.v + '.' + (r.x ? ' ' + r.x + ' run(s) excluded as inconclusive.' : '') + (r.s === 'inconclusive' ? ' <b>Inconclusive:</b> ' + esc(r.why) : '') +
          '<br><span class="mute small">' + esc(m.version || '') + ' \u00b7 ' + esc(m.mode || '') + ' \u00b7 ' + esc(m.platform || '') + ' \u00b7 ' + esc(m.date || '') + ' \u00b7 commit ' + esc(m.commit || '?') + ' \u00b7 <a href="' + esc(m.raw || C.meta.raw) + '">raw evidence (' + esc(m.files || '') + '.*)</a></span></li>';
      }).join('');
      return '<div class="crow"><button class="clabel" aria-expanded="false" aria-controls="' + id + '"><b>' + esc(c.id) + '</b> ' + esc(c.l) + '</button>' +
        C.browsers.map(function (b, i) { var s = st(c, b); return '<span class="cell b' + i + '">' + icon(s, b.name) + '<small>' + SHORT[i] + '</small><em class="stt">' + esc(s.name + (s.n ? ' · ' + s.n : '')) + '</em></span>'; }).join('') + '</div>' +
        '<div class="cdet" id="' + id + '" hidden><dl class="kv"><dt>Test page</dt><dd><code>' + esc(c.s) + '</code> · case <code>' + esc(c.id) + '</code></dd><dt>Transport</dt><dd>' + esc(c.t) + '</dd><dt>Destination type</dt><dd>' + esc(c.dc) + '</dd>' +
        '<dt>Conditions</dt><dd>Synthetic identities, controlled local test pages, receivers on mapped hostnames; details per browser below.</dd><dt>Receiver evidence</dt><dd><ul>' + ev + '</ul>Browsers marked “Not tested” have no committed results.</dd></dl></div>';
    }).join('');
  }
  var tabs = $('#scen-tabs'), out = $('#scen-rows');
  tabs.innerHTML = SCEN.map(function (s, i) { var n = C.cases.filter(s.f).length; return '<button role="tab" aria-selected="' + (i === 0) + '" data-id="' + s.id + '">' + esc(s.name) + ' <span>' + n + '</span></button>'; }).join('');
  function show(id) {
    var s = SCEN.filter(function (x) { return x.id === id; })[0];
    tabs.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.id === id)); });
    out.innerHTML = rows(C.cases.filter(s.f), 's-');
  }
  tabs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) show(b.dataset.id); });
  tabs.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var bs = [].slice.call(tabs.querySelectorAll('button')), i = bs.indexOf(document.activeElement); if (i < 0) return;
    var n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.focus(); show(n.dataset.id);
  });
  show('unknown');
  // Full matrix
  $('#matrix').innerHTML = C.groups.map(function (g) {
    var list = C.cases.filter(function (c) { return c.k === g.k; });
    return '<h3>' + esc(g.title) + ' <span class="mute">(' + list.length + ')</span></h3><p class="mute small">' + esc(g.note) + '</p>' + rows(list, 'm-');
  }).join('');
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.clabel'); if (!b) return;
    var o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(o)); document.getElementById(b.getAttribute('aria-controls')).hidden = !o;
  });

  // Mobile: compare Form Guard with one browser at a time (all columns stay available).
  var bs = $('#bsel');
  if (bs) {
    var opts = [{ i: '', n: 'All browsers' }].concat(C.browsers.map(function (b, i) { return { i: String(i), n: SHORT[i], g: b.guard }; }).filter(function (o) { return !o.g; }));
    bs.innerHTML = '<span class="lbl">Compare Form Guard with</span>' + opts.map(function (o) { return '<button type="button" data-i="' + o.i + '" aria-pressed="' + (o.i === '' ? 'true' : 'false') + '">' + esc(o.n) + '</button>'; }).join('');
    bs.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      bs.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === t ? 'true' : 'false'); });
      document.querySelectorAll('#scen-rows, #matrix').forEach(function (el) { if (t.dataset.i) el.setAttribute('data-sel', t.dataset.i); else el.removeAttribute('data-sel'); });
    });
  }
})();
