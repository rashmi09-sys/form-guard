// Home page: pause control for the illustration, reveal-on-scroll, bar charts. No network, no storage.
(function () {
  var stage = document.querySelector('.hero-stage'), pb = document.querySelector('.pause-btn');
  if (stage && pb) pb.addEventListener('click', function () {
    var p = stage.classList.toggle('paused');
    pb.setAttribute('aria-label', p ? 'Play illustration' : 'Pause illustration');
    pb.innerHTML = p ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3h2v10H5zM9 3h2v10H9z" fill="currentColor"/></svg>';
  });
  document.querySelectorAll('.fill[data-w]').forEach(function (f) { f.style.width = f.dataset.w; });
})();
