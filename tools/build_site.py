"""Build docs/index.html: the hosted, RECORDED-results demonstration.

It embeds only measured data from a results directory: summary.json, the raw
receiver arrivals of one real newsletter run with and without Form Guard,
perf JSONs and privacy-regression.json. The page runs no protection itself.

Usage: python3 tools/build_site.py results/<linux-dir> [results/<mac-dir> ...]
"""
import json, os, sys, html, glob

dirs = sys.argv[1:]
main = dirs[0]
S = json.load(open(os.path.join(main, 'summary.json')))
meta = {os.path.basename(f)[:-10]: json.load(open(f)) for f in glob.glob(os.path.join(main, '*.meta.json'))}

def trace(tag, scenario='newsletter', run=0):
    f = os.path.join(main, f'{tag}.raw-arrivals.jsonl')
    rows = [json.loads(l) for l in open(f)] if os.path.exists(f) else []
    rows = [r for r in rows if r['scenario'] == scenario and r['run'] == run]
    if not rows: return []
    t0 = min(r['t'] for r in rows)
    return [{'dt': r['t'] - t0, 'caseId': r['caseId'], 'host': r['host'], 'path': r['path']} for r in rows]

off_tag = next(t for t in S if t.endswith('guard-off')); on_tag = next(t for t in S if t.endswith('guard-on'))
labels = {c['id']: c['label'] for c in S[off_tag]['cases'] if c['scenario'] == 'newsletter'}
kinds = {c['id']: c['kind'] for c in S[off_tag]['cases'] if c['scenario'] == 'newsletter'}
traces = {'off': trace(off_tag), 'on': trace(on_tag), 'labels': labels, 'kinds': kinds}

def load(name):
    p = os.path.join(main, name)
    return json.load(open(p)) if os.path.exists(p) else None
perf_m, perf_p, priv = load('perf-matcher.json'), load('perf-pageload.json'), load('privacy-regression.json')

others = {}
for d in dirs[1:]:
    p = os.path.join(d, 'summary.json')
    if os.path.exists(p): others.update(json.load(open(p)))

def esc(s): return html.escape(str(s))
def rate(c, legit=False):
    k = c['ok_runs'] if legit else c['delivered_runs']; return f"{k}/{c['runs']}"

idx_on = {(c['scenario'], c['id']): c for c in S[on_tag]['cases']}
sections = []
for kind, title, verb in [('leak', 'In-scope leaks: should be blocked', 'reached receiver'), ('legit', 'Legitimate functions: must keep working', 'worked'),
                          ('unsupported', 'Unsupported transports: reported, NOT counted as protected', 'reached receiver'),
                          ('policy', 'Allowed by a stated policy rule', 'reached receiver'), ('residual', 'Documented residual weakness', 'reached receiver')]:
    rows = [c for c in S[off_tag]['cases'] if c['kind'] == kind]
    if not rows: continue
    tr = ''.join(f"<tr><td>{esc(c['scenario'])}</td><td><b>{esc(c['id'])}</b></td><td>{esc(c['label'])}</td><td class=n>{rate(c, kind=='legit')}</td><td class=n>{rate(idx_on[(c['scenario'], c['id'])], kind=='legit')}</td></tr>" for c in rows)
    sections.append(f"<h3>{esc(title)}</h3><table><tr><th>Scenario</th><th>Case</th><th>What the page does</th><th>No guard: {verb}</th><th>Form Guard: {verb}</th></tr>{tr}</table>")

def tot(tag, kind, legit=False):
    cs = [c for c in S[tag]['cases'] if c['kind'] == kind]; return sum(c['ok_runs'] if legit else c['delivered_runs'] for c in cs), sum(c['runs'] for c in cs)
lk_off, n = tot(off_tag, 'leak'); lk_on, _ = tot(on_tag, 'leak'); lg_off, m = tot(off_tag, 'legit', True); lg_on, _ = tot(on_tag, 'legit', True)
browser = S[off_tag]['meta']['browser']; commit = (meta.get(on_tag) or {}).get('commit', '?'); date = (meta.get(on_tag) or {}).get('date', '')[:10]

def compare_rows():
    cols = [(t, v) for t, v in others.items()]
    if not cols:
        return ('<p class=warn><b>Not yet measured:</b> DuckDuckGo, Brave (Standard and Aggressive) and branded Chrome on macOS. '
                'Their rows will appear here only after the <a href="https://github.com/rashmi09-sys/form-guard/blob/main/docs/mac-benchmark.md">macOS protocol</a> has been run and committed. '
                'No competitive claim is made until then.</p>')
    head = ''.join(f"<th>{esc(t)}<br><small>{esc(v['meta']['browser'])}</small></th>" for t, v in cols)
    ix = {t: {(c['scenario'], c['id']): c for c in v['cases']} for t, v in cols}
    body = ''.join(f"<tr><td>{esc(c['scenario'])}/{esc(c['id'])}</td><td>{esc(c['label'])}</td><td class=n>{rate(c)}</td><td class=n>{rate(idx_on[(c['scenario'], c['id'])])}</td>" +
                   ''.join(f"<td class=n>{rate(ix[t][(c['scenario'], c['id'])]) if (c['scenario'], c['id']) in ix[t] else '—'}</td>" for t, _ in cols) + '</tr>'
                   for c in S[off_tag]['cases'] if c['kind'] == 'leak')
    return f"<table><tr><th>Case</th><th>What</th><th>Chrome for Testing</th><th>+ Form Guard</th>{head}</tr>{body}</table>"

perf_html = ''
if perf_m:
    r10, f10, r1 = perf_m['scan_realistic_10KB_4values'], perf_m['reference_realistic_10KB_4values'], perf_m['scan_realistic_1KB_4values']
    perf_html += (f"<p><b>Protection algorithm (production-relevant):</b> scanning a realistic 10 KB analytics request against 4 protected values takes a median {r10['median_us']:.0f} µs "
                  f"(reference scanner {f10['median_us']:.0f} µs). Requests up to 1 KB take {r1['median_us']:.0f} µs. The original 50 µs target is <b>missed</b> at 10 KB. {esc(perf_m['cpu'])}, Node {esc(perf_m['node'])}.</p>")
if perf_p:
    o, g = perf_p['off'], perf_p['on']
    dec = g.get('guard_decide_us_per_request', {}).get('median')
    perf_html += (f"<p><b>Prototype overhead (DevTools Protocol, not the algorithm):</b> page load of a 120-resource page, median {o['load_ms']['median']:.0f} ms without and {g['load_ms']['median']:.0f} ms with the guard ({g['load_ms']['n']} runs each). "
                  + (f"The guard's own decision takes a median {dec:.1f} µs per request; the rest is pausing requests and reading field state across processes. " if dec is not None else '')
                  + "A built-in implementation would not pay these round trips.</p>")
priv_html = ''
if priv:
    priv_html = '<ul>' + ''.join(f"<li>{'✅' if c['pass'] else '❌'} <b>{esc(c['id'])}</b> {esc(c['name'])} <small>({esc(c['detail'])})</small></li>" for c in priv['checks']) + '</ul>'
    if priv['informational']['browserProfileFilesContainingIdentifiers']:
        priv_html += '<p><small>Informational: Chromium itself stored the synthetic identifiers in its own profile (autofill "Web Data", session restore). Form Guard writes nothing there.</small></p>'

page = f"""<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Form Guard: recorded results</title>
<style>
:root{{--ink:#1c1c1a;--mute:#6b6b66;--line:#e2e1dc;--leak:#c8371d;--ok:#2e7d4f;--idle:#f1f0ec;--acc:#de5833}}
body{{margin:0;font:16px/1.55 -apple-system,system-ui,"Segoe UI",sans-serif;color:var(--ink);background:#fbfbf9}}
.wrap{{max-width:1040px;margin:0 auto;padding:22px 20px 60px}} h1{{font-size:clamp(30px,5vw,44px);line-height:1.08;margin:6px 0 10px;letter-spacing:-.015em;text-wrap:balance}}
h2{{margin:40px 0 8px;font-size:22px}} h3{{margin:22px 0 6px;font-size:16px}}
.tag{{display:inline-block;font-size:13px;font-weight:600;border-radius:99px;padding:3px 10px;background:#fdf0dc;color:#8a5a00;border:1px solid #efd9a7}}
.lede{{font-size:19px;color:#33332f;margin:0 0 18px;max-width:780px}}
.steps{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:8px 0 6px}} .step{{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px}}
.step b{{display:block;font-size:15px;margin-bottom:4px}} .step .n{{color:var(--acc);font-weight:700;margin-right:6px}}
.big{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:12px 0}} .stat{{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px}} .stat b{{font-size:30px;display:block;letter-spacing:-.01em}}
.stat.good b{{color:var(--ok)}} .stat.bad b{{color:var(--leak)}}
.banner{{border:1px solid #d9c27a;background:#fdf7e3;border-radius:10px;padding:10px 14px;font-size:14px;margin:12px 0}}
.grid{{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:12px}} .col{{border:1px solid var(--line);border-radius:12px;background:#fff;padding:12px 14px}}
.col h4{{margin:0 0 8px;font-size:15px}} .ev{{display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border-radius:8px;margin-bottom:6px;background:var(--idle);font-size:13.5px;opacity:.25;transition:opacity .3s}}
.ev.show{{opacity:1}} .ev.leak.show{{background:#fbe9e5}} .ev.legit.show{{background:#e5f3ea}} .dot{{width:11px;height:11px;border-radius:50%;margin-top:5px;flex:none;background:#bbb}}
.ev.leak .dot{{background:var(--leak)}} .ev.legit .dot{{background:var(--ok)}} .none{{color:var(--mute);font-size:13.5px;padding:6px 8px}}
button{{font:inherit;padding:8px 16px;border-radius:8px;border:1px solid var(--ink);background:var(--ink);color:#fff;cursor:pointer;min-height:40px}}
table{{border-collapse:collapse;width:100%;font-size:13.5px;background:#fff}} td,th{{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top}} th{{background:#f6f5f1}} .n{{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}}
.warn{{border-left:4px solid #d9c27a;padding:8px 12px;background:#fdf7e3}} small{{color:var(--mute)}} code{{background:var(--idle);padding:1px 5px;border-radius:4px;font-size:.92em}}
details{{margin:10px 0}} summary{{cursor:pointer;font-weight:600}} .scroll{{overflow-x:auto}}
img.shot{{width:100%;border:1px solid var(--line);border-radius:12px;margin-top:8px}}
@media(max-width:720px){{.grid,.big,.steps{{grid-template-columns:1fr}}}}
</style></head><body><div class=wrap>
<span class=tag>Recorded evidence · not an active protection</span>
<h1>Websites can take your email before you press Submit.</h1>
<p class=lede>Scripts on a page can read what you type into a form and send it away, often hashed and often through the site's own domain, so tracker blocklists don't see it. <b>Form Guard</b> is a research prototype that blocks those requests in the browser, and still lets your real submission through.</p>

<h2>How it works</h2>
<div class=steps>
<div class=step><b><span class=n>1</span>It knows what you typed</b>An observer, hidden from page scripts, sees the email or phone number in form fields.</div>
<div class=step><b><span class=n>2</span>It checks every request</b>Each outgoing request is paused and checked for that value: plain, URL-encoded, Base64, or SHA-256/SHA-1/MD5 hashed. No destination is trusted by default, not even the site's own collector.</div>
<div class=step><b><span class=n>3</span>Submit means submit</b>Pressing Submit lets the form's data go to the form's own destination. Anything else carrying the value is blocked.</div>
</div>

<h2>Verified results</h2>
<div class=big>
<div class="stat good"><b>{lk_off}/{n} → {lk_on}/{n}</b>leak attempts that reached a receiver, without → with Form Guard</div>
<div class="stat"><b>{lg_off}/{m} → {lg_on}/{m}</b>legitimate functions that worked, without → with Form Guard. The 10 failures: a site sending with <code>fetch()</code> from a plain button click (known gap)</div>
<div class="stat"><b>{S[off_tag]['meta']['runs_per_scenario']} runs × {len(set(c['scenario'] for c in S[off_tag]['cases']))} scenarios</b>controlled synthetic pages; evidence = what the receiving servers logged</div>
</div>
<div class=banner><b>This page is recorded evidence, not an active protection.</b> Every number and event here was logged by the Leak Lab receiving servers in real runs ({esc(browser)}, commit <code>{esc(commit)}</code>, {esc(date)}). The protection itself runs locally: <code>npm run demo</code>. Independent research; not a DuckDuckGo product.</div>
<img class=shot src="https://raw.githubusercontent.com/rashmi09-sys/form-guard/main/docs/demo-screenshot.png" alt="Live demo screenshot: same page, same synthetic email; without protection 4 unintended receivers got it, with Form Guard none did and the signup still succeeded" onerror="this.remove()">

<h2>One typed email, replayed from a real run</h2>
<p>A synthetic newsletter page. The user types <code>DDG.Synthetic+…@Example.test</code>, leaves the field, waits, then presses Subscribe. These are the requests that actually arrived, in their recorded order.</p>
<button id=play>▶ Replay recorded run</button>
<div class=grid><div class=col id=off><h4>Chromium, no protection</h4></div><div class=col id=on><h4>Chromium + Form Guard (research instrumentation)</h4></div></div>

<h2>Every scenario</h2>
<details><summary>Show all {len(S[off_tag]['cases'])} cases with per-case results</summary><div class=scroll>{''.join(sections)}</div></details>

<h2>Compared with other browsers</h2>
{compare_rows()}

<h2>What Form Guard does not do</h2>
<ul>
<li>Nothing after the legitimate submission leaves the browser: a site's server can still forward your data.</li>
<li>No keyed or salted hashes, encryption, or values split across requests (the published transformation list is in the repo).</li>
<li>WebSocket message frames are not covered (case A7a).</li>
<li>A script that rewrites a link just before the user clicks it can still send a plaintext value through that navigation (case A8a, a measured residual of the SSO rule).</li>
<li>v1 protects email and phone only. Results come from controlled synthetic pages; real-site breakage is unmeasured.</li>
<li>The prototype runs in Chromium over the DevTools Protocol. A production version would be a content-scope-scripts feature plus native hooks, and none of it runs in a DuckDuckGo app.</li>
</ul>

<h2>Performance</h2>
{perf_html or '<p>Not yet measured.</p>'}

<h2>The guard must not become a collector: privacy regression</h2>
{priv_html or '<p>Not yet run.</p>'}

<p><small>Code, raw receiver logs and reproduction steps: <a href="https://github.com/rashmi09-sys/form-guard">github.com/rashmi09-sys/form-guard</a>. Prior art: Senol et al., <i>Leaky Forms</i>, USENIX Security 2022 (LeakInspector); see docs/leakinspector-comparison.md for what differs.</small></p>
</div>
<script>
const T = {json.dumps(traces)};
function render(side, upto) {{
  const box = document.getElementById(side); box.querySelectorAll('.ev,.none').forEach(e => e.remove());
  const evs = T[side];
  if (!evs.length) {{ box.insertAdjacentHTML('beforeend', '<div class=none>No recorded arrivals.</div>'); return; }}
  for (const e of evs) {{
    const k = T.kinds[e.caseId] || 'leak';
    const show = upto === undefined || e.dt <= upto;
    const who = k === 'legit' ? 'The newsletter (what the user asked for)' : e.host;
    box.insertAdjacentHTML('beforeend', `<div class="ev ${{k}} ${{show ? 'show' : ''}}" data-dt="${{e.dt}}"><span class=dot></span><span><b>${{who}}</b><br><small>${{(T.labels[e.caseId]||'').replace(/</g,'&lt;')}}</small></span></div>`);
  }}
  if (side === 'on') {{
    const leaks = evs.filter(e => (T.kinds[e.caseId]||'leak') !== 'legit').length;
    box.insertAdjacentHTML('beforeend', `<div class=none>${{leaks === 0 ? 'No unintended receiver got the email. ' : leaks + ' unintended arrivals. '}}${{T.off.filter(e => (T.kinds[e.caseId]||'leak') !== 'legit').length}} arrived in the unprotected run.</div>`);
  }}
}}
render('off'); render('on');
document.getElementById('play').onclick = () => {{
  render('off', -1); render('on', -1);
  for (const s of ['off', 'on']) document.querySelectorAll('#' + s + ' .ev').forEach((el, i) => setTimeout(() => el.classList.add('show'), 350 * (i + 1)));
}};
</script></body></html>"""
open('docs/index.html', 'w').write(page)
print('wrote docs/index.html', len(page), 'bytes')
