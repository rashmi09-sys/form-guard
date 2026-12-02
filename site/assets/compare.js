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
  var NAME = { ok: 'Protection confirmed', works: 'Works', leak: 'Disclosure observed', brk: 'Broken', nt: 'Not tested', uns: 'Unsupported', inc: 'Inconclusive', pol: 'Allowed by policy', dlv: 'Delivered' };
  var SHORT = ['Form Guard', 'Chromium', 'DuckDuckGo', 'Brave Std', 'Brave Aggr', 'Chrome'];
  function st(c, b) {
    var r = c.r[b.id]; if (!r) return { cls: 'nt', name: NAME.nt, n: '' };
    var f = function (x) { return x + '/' + r.n; };
    if (c.k === 'legit') return r.ok === r.n ? { cls: 'ok', name: NAME.works, n: f(r.ok) } : r.ok === 0 ? { cls: 'brk', name: NAME.brk, n: f(r.ok) } : { cls: 'inc', name: NAME.inc, n: f(r.ok) };
    if (c.k === 'unsupported' && b.guard) return { cls: 'uns', name: NAME.uns, n: 'delivered ' + f(r.d) };
    if (c.k === 'policy') return { cls: 'pol', name: b.guard ? NAME.pol : NAME.dlv, n: 'delivered ' + f(r.d) };
    return r.d === 0 ? { cls: 'ok', name: NAME.ok, n: 'delivered 0/' + r.n } : r.d === r.n ? { cls: 'leak', name: NAME.leak, n: 'delivered ' + f(r.d) } : { cls: 'inc', name: NAME.inc, n: 'delivered ' + f(r.d) };
  }
  function icon(s, label) { return '<span class="si ' + s.cls + '" role="img" aria-label="' + esc(label + ': ' + s.name + (s.n ? ' (' + s.n + ')' : '')) + '"><svg viewBox="0 0 16 16" aria-hidden="true">' + SV[s.cls] + '</svg></span>'; }

  // Overview
  var leaks = C.cases.filter(function (c) { return c.k === 'leak'; }), legit = C.cases.filter(function (c) { return c.k === 'legit'; });
  $('#overview').innerHTML = C.browsers.map(function (b, i) {
    var tested = leaks.some(function (c) { return c.r[b.id]; });
    if (!tested) return '<div class="ov nt"><b>' + esc(b.name) + '</b><span class="d">' + esc(b.detail) + '</span><span class="v">' + icon({ cls: 'nt', name: 'Not tested', n: '' }, b.name) + ' Not tested yet</span></div>';
    var stopped = leaks.filter(function (c) { return c.r[b.id].d === 0; }).length, works = legit.filter(function (c) { return c.r[b.id].ok === c.r[b.id].n; }).length;
    return '<div class="ov' + (b.guard ? ' fg' : '') + '"><b>' + esc(b.name) + '</b><span class="d">' + esc(b.detail) + '</span>' +
      '<span class="v"><span class="meter"><i data-w="' + (100 * stopped / leaks.length).toFixed(1) + '%"></i></span>' + stopped + ' of ' + leaks.length + ' leak cases stopped</span>' +
      '<span class="v"><span class="meter g"><i data-w="' + (100 * works / legit.length).toFixed(1) + '%"></i></span>' + works + ' of ' + legit.length + ' site features worked</span></div>';
  }).join('');

  // Scenario filters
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
        return '<li><b>' + esc(b.name) + ':</b> ' + (c.k === 'legit' ? 'worked in ' + r.ok + ' of ' + r.n + ' runs' : 'receiver logged the value in ' + r.d + ' of ' + r.n + ' runs') + '; content-verified in ' + r.v + '.</li>';
      }).join('');
      return '<div class="crow"><button class="clabel" aria-expanded="false" aria-controls="' + id + '"><b>' + esc(c.id) + '</b> ' + esc(c.l) + '</button>' +
        C.browsers.map(function (b, i) { return '<span class="cell">' + icon(st(c, b), b.name) + '<small>' + SHORT[i] + '</small></span>'; }).join('') + '</div>' +
        '<div class="cdet" id="' + id + '" hidden><dl class="kv"><dt>Test page</dt><dd><code>' + esc(c.s) + '</code> · case <code>' + esc(c.id) + '</code></dd><dt>Transport</dt><dd>' + esc(c.t) + '</dd><dt>Destination type</dt><dd>' + esc(c.dc) + '</dd>' +
        '<dt>Conditions</dt><dd>' + esc(C.meta.conditions) + '</dd><dt>Receiver evidence</dt><dd><ul>' + ev + '</ul>Browsers marked “Not tested” have no committed results.</dd><dt>Raw logs</dt><dd><a href="' + C.meta.raw + '">results/' + esc(C.meta.dir) + '</a></dd></dl></div>';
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
})();
