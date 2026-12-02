// Shared page behaviour: mobile menu, header border on scroll. No network access, no storage.
(function () {
  document.documentElement.classList.add('js');
  var btn = document.querySelector('.menu-btn'), nav = document.querySelector('nav.main');
  if (btn && nav) btn.addEventListener('click', function () {
    var open = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  // Tables: give each cell its column name, so narrow screens can show rows as stacked cards.
  document.querySelectorAll('table.tbl').forEach(function (t) {
    var h = [].map.call(t.querySelectorAll('thead th'), function (th) { return th.textContent.trim(); });
    t.querySelectorAll('tbody tr').forEach(function (tr) { [].forEach.call(tr.children, function (td, i) { if (h[i]) td.setAttribute('data-label', h[i]); }); });
  });
  var top = document.querySelector('.top');
  if (top) { var f = function () { top.classList.toggle('scrolled', window.scrollY > 4); }; window.addEventListener('scroll', f, { passive: true }); f(); }
})();
