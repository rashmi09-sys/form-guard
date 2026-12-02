// Integration concept: the shield button opens a mock privacy panel. Purely illustrative; no network, no storage.
(function () {
  var btn = document.querySelector('.shield-btn'), pp = document.getElementById('pp'), hint = document.querySelector('.hint');
  if (!btn || !pp) return;
  function set(open) {
    btn.setAttribute('aria-expanded', String(open)); pp.hidden = !open;
    if (hint) hint.classList.add('gone');
    if (open) { var f = pp.querySelector('button'); if (f) f.focus(); }
  }
  btn.addEventListener('click', function () { set(pp.hidden); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pp.hidden) { set(false); btn.focus(); } });
  document.addEventListener('click', function (e) { if (!pp.hidden && !pp.contains(e.target) && !btn.contains(e.target)) set(false); });
  var fg = document.getElementById('fg-row'), det = document.getElementById('fg-detail');
  if (fg && det) fg.addEventListener('click', function () { var o = fg.getAttribute('aria-expanded') !== 'true'; fg.setAttribute('aria-expanded', String(o)); det.hidden = !o; });
})();
