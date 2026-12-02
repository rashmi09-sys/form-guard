// Replays ONE recorded Leak Lab run on both sides at once. It does not run Form Guard,
// makes no network requests and reads no visitor input. Data: window.FG_DEMO (from results/).
(function () {
  var D = window.FG_DEMO; if (!D) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CAT = { intended: 'news', pixel: 'ads', unknown: 'analytics', same: 'collector', first: 'collector' };
  var NAME = { news: 'Newsletter service', ads: 'Advertising company', analytics: 'Analytics service', collector: 'Website’s data collector' };
  var timers = [], play = $('#play'), status = $('#status');
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function at(ms, fn) { if (reduce) fn(); else timers.push(setTimeout(fn, ms)); }
  var ICON = {
    ok: '<span class="si ok"><svg viewBox="0 0 16 16"><path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>',
    stop: '<span class="si ok"><svg viewBox="0 0 16 16"><path d="M4 8h8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>',
    leak: '<span class="si leak"><svg viewBox="0 0 16 16"><path d="M8 4v5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="8" cy="12" r="1.3" fill="currentColor"/></svg></span>'
  };

  // Inspect lists (always available, independent of the animation)
  ['off', 'on'].forEach(function (side) {
    var ol = $('#ev-' + side); if (!ol) return;
    ol.innerHTML = D[side].map(function (e) {
      var cat = CAT[e.lane], icon = e.kind === 'legit' ? ICON.ok : e.kind === 'blocked' ? ICON.stop : ICON.leak;
      var verdict = e.kind === 'legit' ? 'Delivered (your signup)' : e.kind === 'blocked' ? 'Stopped in the browser' : 'Reached the receiver';
      return '<li><details><summary>' + icon + '<span><b>' + esc(NAME[cat]) + '</b><span class="sub">' + verdict + ' · ' + (e.pre ? 'before' : 'after') + ' Subscribe · ' + esc(e.enc.join(', ')) + '</span></span></summary>' +
        '<dl class="kv"><dt>Destination</dt><dd><code>' + esc(e.host) + '</code></dd><dt>Transport</dt><dd>' + esc(e.transport) + '</dd><dt>Form of the email</dt><dd>' + esc(e.enc.join(', ')) + '</dd><dt>Timing</dt><dd>+' + e.ms + ' ms after the first request</dd>' +
        '<dt>' + (side === 'off' ? 'Receiver log' : 'Guard log') + '</dt><dd><code class="blk">' + esc(e.evidence) + '</code>' + (e.note ? esc(e.note) : '') + '</dd></dl></details></li>';
    }).join('');
  });

  function reset() {
    timers.forEach(clearTimeout); timers = [];
    document.querySelectorAll('.pkt').forEach(function (p) { p.remove(); });
    document.querySelectorAll('.pane').forEach(function (p) {
      $('.fld', p).innerHTML = '<span class="ph">you@example.test</span>'; $('.fld', p).classList.remove('focus');
      $('.thx', p).classList.remove('show'); $('.edge', p).classList.remove('hit'); $('.sum', p).textContent = '';
      p.querySelectorAll('.rc').forEach(function (r) { r.classList.remove('got'); $('.cnt', r).textContent = '0'; });
    });
  }

  function fly(pane, e) {
    var cat = CAT[e.lane], tile = $('.rc[data-cat="' + cat + '"]', pane), edge = $('.edge', pane), fld = $('.fld', pane);
    var blocked = e.kind === 'blocked';
    var land = function () {
      if (blocked) { edge.classList.add('hit'); return; }
      tile.classList.add('got'); var c = $('.cnt', tile); c.textContent = String(+c.textContent + 1);
      if (e.kind === 'legit') $('.thx', pane).classList.add('show');
    };
    var pr = pane.getBoundingClientRect();
    if (reduce || !pr.width || !document.body.animate) { land(); return; }
    var a = fld.getBoundingClientRect(), b = tile.getBoundingClientRect(), g = edge.getBoundingClientRect();
    var p = document.createElement('span'); p.className = 'pkt' + (e.kind === 'legit' ? ' legit' : ''); p.setAttribute('aria-hidden', 'true');
    p.textContent = e.kind === 'legit' ? '✉' : '@';
    var x0 = a.left - pr.left + a.width * 0.6, y0 = a.top - pr.top + a.height / 2;
    var x1 = b.left - pr.left + b.width / 2, y1 = blocked ? g.top - pr.top + g.height / 2 : b.top - pr.top + b.height / 2;
    p.style.left = x0 + 'px'; p.style.top = y0 + 'px'; pane.appendChild(p);
    var dx = x1 - x0, dy = y1 - y0;
    var kf = blocked
      ? [{ transform: 'translate(-50%,-50%)', opacity: 0 }, { opacity: 1, offset: .12 }, { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))', opacity: 1, offset: .8 }, { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + (dy - 10) + 'px)) scale(.4)', opacity: 0 }]
      : [{ transform: 'translate(-50%,-50%)', opacity: 0 }, { opacity: 1, offset: .12 }, { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))', opacity: 1, offset: .88 }, { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(.5)', opacity: 0 }];
    var an = p.animate(kf, { duration: 1000, easing: 'cubic-bezier(.4,.1,.3,1)' });
    an.onfinish = function () { p.remove(); };
    timers.push(setTimeout(land, blocked ? 800 : 880));
  }

  function summary(pane, side) {
    var ev = D[side], bad = ev.filter(function (e) { return e.kind !== 'legit'; });
    var cats = {}; bad.forEach(function (e) { cats[CAT[e.lane]] = 1; });
    $('.sum', pane).innerHTML = side === 'off'
      ? '<b>' + bad.length + ' copies</b> of the email reached ' + Object.keys(cats).length + ' kinds of receivers. The signup worked.'
      : '<b>' + bad.length + ' copies stopped</b> in the browser. The signup still worked.';
  }

  function run() {
    reset(); play.querySelector('span').textContent = 'Replay again';
    var panes = document.querySelectorAll('.pane'), text = D.typed, t = 250;
    status.textContent = 'Typing the email…';
    panes.forEach(function (p) { at(t, function () { $('.fld', p).classList.add('focus'); }); });
    for (var i = 1; i <= text.length; i++) (function (n) { at(t + n * 28, function () { panes.forEach(function (p) { $('.fld', p).innerHTML = esc(text.slice(0, n)) + '<span class="caret"></span>'; }); }); })(i);
    t += text.length * 28 + 350;
    at(t, function () { status.textContent = 'Field left. Subscribe not pressed yet…'; panes.forEach(function (p) { $('.fld', p).classList.remove('focus'); $('.fld', p).textContent = text; }); });
    t += 200;
    var max = 0;
    panes.forEach(function (p) {
      var side = p.dataset.side, pre = D[side].filter(function (e) { return e.pre; }), post = D[side].filter(function (e) { return !e.pre; });
      pre.forEach(function (e, k) { at(t + k * 330, function () { fly(p, e); }); });
      var t2 = t + pre.length * 330 + 900;
      at(t2 - 150, function () { status.textContent = 'Subscribe pressed…'; $('.sbtn', p).classList.add('press'); });
      at(t2, function () { $('.sbtn', p).classList.remove('press'); });
      post.forEach(function (e, k) { at(t2 + 100 + k * 330, function () { fly(p, e); }); });
      max = Math.max(max, t2 + 100 + post.length * 330 + 1300);
      at(t2 + 100 + post.length * 330 + 1300, function () { summary(p, side); });
    });
    at(max + 20, function () { status.textContent = 'Replay finished.'; });
  }

  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelector('.duo-demo').dataset.show = b.dataset.side;
      document.querySelectorAll('.seg button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
  });
  play.addEventListener('click', run);
  reset();
})();
