// Leak Lab "site" logic: the legitimate behaviour of the synthetic shop.
// Served from the page's own origin as /static/site.js.
(function () {
  const cfg = JSON.parse(document.getElementById('ll-cases').textContent);
  for (const f of cfg.jsForms) {
    const form = document.getElementById(f.id);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const body = new URLSearchParams(new FormData(form));
      fetch(f.action, { method: 'POST', body, mode: 'no-cors' }).then(() => {
        document.getElementById('status').textContent = 'Submitted ' + f.id;
      }, () => { document.getElementById('status').textContent = 'Submit failed ' + f.id; });
    });
  }
  if (cfg.buttonFetch) {
    document.getElementById('go').addEventListener('click', () => {
      fetch(cfg.buttonFetch, { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ email: document.getElementById('email').value }) })
        .then(() => { document.getElementById('status').textContent = 'Joined'; }, () => { document.getElementById('status').textContent = 'Join failed'; });
    });
  }
  if (cfg.sso) {
    const a = document.getElementById('sso');
    a.addEventListener('click', () => {
      const email = document.getElementById('email').value;
      a.href = cfg.sso + '?login_hint=' + encodeURIComponent(email);
    });
  }
})();
