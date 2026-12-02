// Renders the comparison from window.FG_CMP (generated from results/ summary.json files).
// A browser with no committed results is shown as "Not tested", never as failing.
(function () {
  var C = window.FG_CMP, root = document.getElementById('cmp'); if (!C || !root) return;
  var I = {
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    leak: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5" fill="currentColor"/></svg>',
    nt: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    uns: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="1.8"/></svg>',
    inc: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 6.2a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="12" r="1" fill="currentColor"/></svg>',
    pol: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    brk: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };
  var NAMES = { ok: 'Protection confirmed', works: 'Works', leak: 'Disclosure observed', nt: 'Not tested', uns: 'Unsupported', inc: 'Inconclusive', pol: 'Allowed by policy', brk: 'Broken', dlv: 'Delivered' };
  function chip(cls, name, extra) { return '<span class="st ' + cls + '">' + I[cls === 'works' ? 'ok' : cls] + name + (extra ? ' <span class="sw">' + extra + '</span>' : '') + '</span>'; }
  function status(c, b) {
    var r = c.r[b.id];
    if (!r) return chip('nt', NAMES.nt);
    var frac = function (x) { return x + '/' + r.n; };
    if (c.k === 'legit') return r.ok === r.n ? chip('ok', NAMES.works, frac(r.ok)) : r.ok === 0 ? chip('brk', NAMES.brk, frac(r.ok)) : chip('inc', NAMES.inc, frac(r.ok));
    if (c.k === 'unsupported' && b.guard) return chip('uns', NAMES.uns, 'delivered ' + frac(r.d));
    if (c.k === 'policy') return b.guard ? chip('pol', NAMES.pol, frac(r.d)) : chip('pol', NAMES.dlv, frac(r.d));
    return r.d === 0 ? chip('ok', NAMES.ok, '0/' + r.n) : r.d === r.n ? chip('leak', NAMES.leak, frac(r.d)) : chip('inc', NAMES.inc, frac(r.d));
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var head = '<tr><th scope="col">Scenario</th>' + C.browsers.map(function (b) { return '<th scope="col">' + esc(b.name) + '<br><span class="mute sw">' + esc(b.detail) + '</span></th>'; }).join('') + '</tr>';
  var html = '';
  C.groups.forEach(function (g) {
    var rows = C.cases.filter(function (c) { return c.k === g.k; }); if (!rows.length) return;
    html += '<h2 class="grp">' + esc(g.title) + '</h2><p class="mute small">' + esc(g.note) + '</p><div class="scroll" tabindex="0" role="region" aria-label="' + esc(g.title) + '"><table class="tbl cmp"><thead>' + head + '</thead><tbody>';
    rows.forEach(function (c) {
      var id = 'd-' + c.s + '-' + c.id;
      html += '<tr><th scope="row"><button class="xp" aria-expanded="false" aria-controls="' + id + '"><b>' + esc(c.id) + '</b> ' + esc(c.l) + '</button></th>' + C.browsers.map(function (b) { return '<td>' + status(c, b) + '</td>'; }).join('') + '</tr>';
      var ev = C.browsers.filter(function (b) { return c.r[b.id]; }).map(function (b) {
        var r = c.r[b.id];
        return '<li><b>' + esc(b.name) + ':</b> ' + (c.k === 'legit' ? 'worked in ' + r.ok + ' of ' + r.n + ' runs' : 'receiver logged the value in ' + r.d + ' of ' + r.n + ' runs') + '; content verified server-side in ' + r.v + ' of ' + (c.k === 'legit' ? r.ok : r.d) + ' deliveries.</li>';
      }).join('');
      html += '<tr class="det" id="' + id + '" hidden><td colspan="' + (C.browsers.length + 1) + '"><div class="det-in"><dl class="kv">' +
        '<dt>Scenario page</dt><dd><code>' + esc(c.s) + '</code>, case <code>' + esc(c.id) + '</code></dd>' +
        '<dt>What the page does</dt><dd>' + esc(c.l) + '</dd>' +
        '<dt>Transport · destination</dt><dd>' + esc(c.t) + ' · ' + esc(c.dc) + '</dd>' +
        '<dt>Test conditions</dt><dd>' + esc(C.meta.conditions) + '</dd>' +
        '<dt>Receiver-side evidence</dt><dd><ul>' + ev + '</ul>Browsers marked “Not tested” have no committed results.</dd>' +
        '<dt>Raw logs</dt><dd><a href="' + C.meta.raw + '">results/' + esc(C.meta.dir) + '</a></dd></dl></div></td></tr>';
    });
    html += '</tbody></table></div>';
  });
  root.innerHTML = html;
  root.addEventListener('click', function (e) {
    var b = e.target.closest('.xp'); if (!b) return;
    var open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(open));
    document.getElementById(b.getAttribute('aria-controls')).hidden = !open;
  });
})();
