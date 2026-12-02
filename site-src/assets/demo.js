// Replays ONE recorded Leak Lab run. It does not run Form Guard, makes no network
// requests and reads no visitor input. Data: window.FG_DEMO (generated from results/).
(function () {
  var D = window.FG_DEMO; if (!D) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mode = 'off', timers = [], running = false;
  var input = $('#sim-input'), btn = $('#sub-btn'), thanks = $('#thanks'), list = $('#events'), panel = $('#panel'), play = $('#play');
  var ICON = {
    shieldOk: '<svg class="shield" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="26" fill="#E3F3E8"/><path d="M26 11l12 4.5v9.3c0 8-5.1 13.7-12 16.2-6.9-2.5-12-8.2-12-16.2v-9.3z" fill="#2E8A55"/><path d="M20.5 26.2l3.8 3.8 7.4-7.6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shieldWarn: '<svg class="shield" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="26" fill="#FCEBE3"/><path d="M26 11l12 4.5v9.3c0 8-5.1 13.7-12 16.2-6.9-2.5-12-8.2-12-16.2v-9.3z" fill="#DE5833"/><path d="M26 19v8.5" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><circle cx="26" cy="32.2" r="1.8" fill="#fff"/></svg>',
    shieldIdle: '<svg class="shield" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="26" fill="#F3EDE5"/><path d="M26 11l12 4.5v9.3c0 8-5.1 13.7-12 16.2-6.9-2.5-12-8.2-12-16.2v-9.3z" fill="#B9B0A4"/></svg>',
    ok: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#E3F3E8"/><path d="M6 10.2l2.7 2.7L14 7.6" fill="none" stroke="#226B41" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    stop: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#E3F3E8"/><path d="M6.5 10h7" stroke="#226B41" stroke-width="2.2" stroke-linecap="round"/></svg>',
    warn: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#FCEBE3"/><path d="M10 5.5v5.5" stroke="#B8401F" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="14.3" r="1.3" fill="#B8401F"/></svg>'
  };

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function at(ms, fn) { if (reduce) fn(); else timers.push(setTimeout(fn, ms)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function reset() {
    clearTimers(); running = false;
    input.innerHTML = '<span class="ph">you@example.test</span>'; input.classList.remove('focus');
    thanks.classList.remove('show'); btn.classList.remove('press');
    document.querySelectorAll('.pkt').forEach(function (p) { p.remove(); });
    document.querySelectorAll('.rcv').forEach(function (r) { r.classList.remove('got'); r.querySelector('.cnt').textContent = '0'; });
    document.querySelectorAll('.edge').forEach(function (e) { e.classList.remove('hit'); });
    list.innerHTML = '';
    $('#empty').hidden = false;
    renderPanel('idle');
    play.querySelector('span').textContent = 'Play the recorded test';
  }

  function renderPanel(state) {
    var ev = D[mode], leaks = ev.filter(function (e) { return e.kind !== 'legit'; });
    var hosts = {}; leaks.forEach(function (e) { hosts[e.host] = 1; });
    var nh = Object.keys(hosts).length, pre = leaks.filter(function (e) { return e.pre; }).length;
    var h;
    if (state === 'idle') h = ICON.shieldIdle + '<h3>Ready to replay</h3><p class="hint">' + (mode === 'on' ? 'Recorded with Form Guard running in Chromium.' : 'Recorded in the same Chromium, with no protection.') + ' Press play to watch what the receiving servers saw.</p>';
    else if (state === 'running') h = ICON.shieldIdle + '<h3>Replaying…</h3><p class="hint">Watch the lanes on the right.</p>';
    else if (mode === 'on') h = ICON.shieldOk + '<h3>Your email stayed private in this test.</h3><p class="hint">Recorded run, Chromium + Form Guard research build</p><ul>' +
      '<li>' + ICON.stop + '<span><b>' + leaks.length + ' unintended disclosures blocked</b> before they left the browser</span></li>' +
      '<li>' + ICON.ok + '<span>Your newsletter signup still worked</span></li>' +
      '<li>' + ICON.ok + '<span>Hashed and encoded copies were caught too</span></li></ul>';
    else h = ICON.shieldWarn + '<h3>Your email reached ' + nh + ' receivers you didn’t choose.</h3><p class="hint">Recorded run, same Chromium without protection</p><ul>' +
      '<li>' + ICON.warn + '<span><b>' + leaks.length + ' unintended disclosures</b>, ' + pre + ' of them before Subscribe was pressed</span></li>' +
      '<li>' + ICON.warn + '<span>Most were hashed or encoded, which still identifies you</span></li>' +
      '<li>' + ICON.ok + '<span>Your newsletter signup worked</span></li></ul>';
    panel.innerHTML = h;
  }

  function lane(id) { return document.querySelector('.lane[data-lane="' + id + '"]'); }

  function fly(e) {
    var L = lane(e.lane); if (!L) return;
    var track = L.querySelector('.track'), edge = L.querySelector('.edge'), rcv = L.querySelector('.rcv');
    var blocked = e.kind === 'blocked', legit = e.kind === 'legit';
    var arrive = function () {
      if (blocked) { edge.classList.add('hit'); return; }
      rcv.classList.add('got'); var c = rcv.querySelector('.cnt'); c.textContent = String(+c.textContent + 1);
    };
    if (reduce || !track.animate) { arrive(); return; }
    var p = document.createElement('span'); p.className = 'pkt' + (legit ? ' legit' : ''); p.textContent = e.short; p.setAttribute('aria-hidden', 'true');
    track.appendChild(p);
    var tw = track.getBoundingClientRect().width, pw = p.getBoundingClientRect().width, ew = edge.getBoundingClientRect().width;
    var stopX = Math.max(0, tw - pw + ew / 2 - 6), goX = tw + ew + 10;
    var anim = blocked
      ? p.animate([{ transform: 'translateX(0)', opacity: 0 }, { opacity: 1, offset: .15 }, { transform: 'translateX(' + stopX + 'px)', opacity: 1, offset: .75 }, { transform: 'translateX(' + (stopX - 8) + 'px)', opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.3,.7,.4,1)' })
      : p.animate([{ transform: 'translateX(0)', opacity: 0 }, { opacity: 1, offset: .15 }, { transform: 'translateX(' + goX + 'px)', opacity: 1, offset: .85 }, { transform: 'translateX(' + (goX + 10) + 'px)', opacity: 0 }], { duration: 1200, easing: 'cubic-bezier(.4,.1,.3,1)' });
    timers.push(setTimeout(arrive, blocked ? 820 : 1000));
    anim.onfinish = function () { p.remove(); };
  }

  function logEvent(e) {
    $('#empty').hidden = true;
    var st = e.kind === 'legit' ? '<span class="st ok">' + ICON.ok + 'Delivered: your signup</span>'
      : e.kind === 'blocked' ? '<span class="st ok">' + ICON.stop + 'Blocked in the browser</span>'
      : '<span class="st leak">' + ICON.warn + 'Reached receiver</span>';
    var tags = '<span class="tag when">' + (e.pre ? 'Before Subscribe' : 'After Subscribe') + '</span>' + e.enc.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '<span class="tag">' + esc(e.role) + '</span>';
    var li = document.createElement('li');
    li.innerHTML = '<details><summary>' + st + '<span class="what"><b>' + esc(e.host) + '</b><span class="tags">' + tags + '</span></span><span class="more">Evidence</span></summary><div class="ev-body">' +
      (mode === 'off' ? 'What the receiving server logged (synthetic test identity):' : 'What Form Guard logged. The log records the decision and how the value was found, never the value itself:') +
      '<code>' + esc(e.evidence) + '</code>' + (e.note ? esc(e.note) : '') + '</div></details>';
    list.appendChild(li);
  }

  function run() {
    reset(); running = true; renderPanel('running');
    play.querySelector('span').textContent = 'Replay again';
    var text = D.typed, t = 300, ev = D[mode];
    at(t, function () { input.classList.add('focus'); input.innerHTML = '<span class="caret"></span>'; });
    for (var i = 1; i <= text.length; i++) (function (n) { at(t + n * 32, function () { input.innerHTML = esc(text.slice(0, n)) + '<span class="caret"></span>'; }); })(i);
    t += text.length * 32 + 350;
    at(t, function () { input.classList.remove('focus'); input.textContent = text; });
    var pre = ev.filter(function (e) { return e.pre; }), post = ev.filter(function (e) { return !e.pre; });
    t += 150;
    pre.forEach(function (e, k) { at(t + k * 420, function () { fly(e); logEvent(e); }); });
    t += pre.length * 420 + 900;
    at(t, function () { btn.classList.add('press'); });
    at(t + 160, function () { btn.classList.remove('press'); });
    t += 250;
    post.forEach(function (e, k) { at(t + k * 420, function () { fly(e); logEvent(e); if (e.kind === 'legit') timers.push(setTimeout(function () { thanks.classList.add('show'); }, reduce ? 0 : 1000)); }); });
    t += post.length * 420 + 1300;
    at(t, function () { running = false; renderPanel('done'); });
  }

  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      mode = b.dataset.mode;
      document.querySelectorAll('.seg button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      reset();
    });
  });
  play.addEventListener('click', run);
  reset();
})();
