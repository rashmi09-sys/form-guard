"""Build the public website (site/) from committed results only.

Presentation layer only: reads results/<dir>/*.json(l); never touches the engine.
Usage: python3 tools/build_site2.py results/2026-12-01-linux-v2 [results/<mac-dir> ...]
Output: site/*.html + site/assets/* (static, no external requests, no analytics).
"""
import json, os, sys, html, glob, shutil, math

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GH = 'https://github.com/rashmi09-sys/form-guard'
dirs = sys.argv[1:] or ['results/2026-12-01-linux-v2']
MAIN = dirs[0]
S = json.load(open(os.path.join(MAIN, 'summary.json')))
OFF = next(t for t in S if t.endswith('guard-off')); ON = next(t for t in S if t.endswith('guard-on'))
META = json.load(open(os.path.join(MAIN, ON + '.meta.json')))
PM = json.load(open(os.path.join(MAIN, 'perf-matcher.json')))
PP = json.load(open(os.path.join(MAIN, 'perf-pageload.json')))
PR = json.load(open(os.path.join(MAIN, 'privacy-regression.json')))
DIRNAME = os.path.basename(MAIN.rstrip('/'))
RAW = f'{GH}/tree/main/results/{DIRNAME}'
COMMIT = META['commit']; BROWSER = META['browserCliVersion']; DATE = META['date'][:10]
e = lambda s: html.escape(str(s))

def tot(tag, kind, legit=False):
    cs = [c for c in S[tag]['cases'] if c['kind'] == kind]
    return sum(c['ok_runs'] if legit else c['delivered_runs'] for c in cs), sum(c['runs'] for c in cs)
LK_OFF, NLK = tot(OFF, 'leak'); LK_ON, _ = tot(ON, 'leak'); LG_OFF, NLG = tot(OFF, 'legit', True); LG_ON, _ = tot(ON, 'legit', True)
on_idx = {(c['scenario'], c['id']): c for c in S[ON]['cases']}
off_idx = {(c['scenario'], c['id']): c for c in S[OFF]['cases']}
NCASES = len(S[ON]['cases']); NSCEN = len(META['scenarios']); RUNS = META['runs']
HERR = sum(len(S[t].get('harness_errors') or []) for t in S)

def wilson_upper(k, n, z=1.96):
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); r = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (c + r) / d
UP_LEAK = wilson_upper(LK_ON, NLK) * 100
broken = [c for c in S[ON]['cases'] if c['kind'] == 'legit' and c['ok_runs'] < c['runs']]
verified_ok = all(c['verified_runs'] == (c['ok_runs'] if c['kind'] == 'legit' else c['delivered_runs']) for t in S for c in S[t]['cases'])
v1 = os.path.join(os.path.dirname(MAIN.rstrip('/')), '2026-12-01-linux-v1', 'summary.json')
V1 = None
if os.path.exists(v1):
    s1 = json.load(open(v1)); o1 = next(t for t in s1 if t.endswith('off')); n1 = next(t for t in s1 if t.endswith('on'))
    f = lambda t, k, lg=False: (sum(c['ok_runs'] if lg else c['delivered_runs'] for c in s1[t]['cases'] if c['kind'] == k), sum(c['runs'] for c in s1[t]['cases'] if c['kind'] == k))
    V1 = dict(lk_off=f(o1, 'leak'), lk_on=f(n1, 'leak'), lg_off=f(o1, 'legit', True), lg_on=f(n1, 'legit', True))

# ---------- demo data: one recorded newsletter run, both sides ----------
ENC = {'plain': 'Plaintext', 'md5': 'MD5 hash', 'sha1': 'SHA-1 hash', 'sha256': 'SHA-256 hash', 'base64': 'Base64 encoded'}
def enc_of(transforms):
    out = []
    for t in transforms:
        for k, v in ENC.items():
            if t.startswith(k) and v not in out: out.append(v)
    if 'Base64 encoded' in out and 'Plaintext' in out: out.remove('Plaintext')  # plain found inside the decoded layer
    return out
LANES = [('intended', 'shop.test/subscribe', 'The newsletter you asked for'), ('same', 'shop.test', 'Same-origin collector'),
         ('first', 'collect.shop.test', 'First-party collector'), ('unknown', 'unknown-analytics.test', 'Unknown third party'),
         ('pixel', 'connect.facebook.net', 'Social-network pixel host')]
ROLE = {l[0]: l[2] for l in LANES}
def lane_of(host, path_or_type):
    if host == 'shop.test': return 'intended' if path_or_type in ('/subscribe', 'Document') else 'same'
    return {'collect.shop.test': 'first', 'unknown-analytics.test': 'unknown', 'connect.facebook.net': 'pixel'}[host]
def shorten(s, n=150):
    import re
    s = re.sub(r'([0-9a-f]{12})[0-9a-f]{16,}', r'\1…', s)
    return s if len(s) <= n else s[:n] + '…'
labels = {c['id']: c for c in S[OFF]['cases'] if c['scenario'] == 'newsletter'}
arr = [json.loads(l) for l in open(os.path.join(MAIN, OFF + '.raw-arrivals.jsonl'))]
arr = [r for r in arr if r['scenario'] == 'newsletter' and r['run'] == 0]; t0 = min(r['t'] for r in arr)
SHORT = {'Plaintext': 'email', 'SHA-256 hash': 'sha256', 'MD5 hash': 'md5', 'SHA-1 hash': 'sha1', 'Base64 encoded': 'base64'}
def enc_from_label(lbl):
    l = lbl.lower(); out = []
    for k, v in [('sha256', 'SHA-256 hash'), ('md5', 'MD5 hash'), ('sha1', 'SHA-1 hash'), ('base64', 'Base64 encoded'), ('plaintext', 'Plaintext')]:
        if k in l: out.append(v)
    return out or ['Plaintext']
off_ev = []
for r in sorted(arr, key=lambda r: r['t']):
    c = labels[r['caseId']]; lane = lane_of(r['host'], r['path']); legit = c['kind'] == 'legit'
    encs = ['Form submission'] if legit else enc_from_label(c['label'])
    off_ev.append(dict(lane=lane, host=r['host'] + ('/subscribe' if lane == 'intended' else ''), role=ROLE[lane], kind='legit' if legit else 'leak',
                       pre=(r['t'] - t0) < 1000, enc=encs, short='signup' if legit else SHORT[encs[0]],
                       evidence=shorten(f"{r['method']} {r['host']}{r['url']}" + (f"\nbody: {r['body']}" if r['body'] else ''), 230)))
gl = [json.loads(l) for l in open(os.path.join(MAIN, ON + '.guard-log.jsonl'))]
tab = gl[0]['tab']; g0 = gl[0]['t']; on_ev = []
RULE = {'P1_PRE_SUBMIT': 'Blocked: it carried the email before Subscribe was pressed.',
        'P2_POST_SUBMIT_UNBOUND': 'Blocked: sent after Subscribe, but not to the form’s own destination.',
        'FC1_BOUND_SUBMISSION': 'Allowed: the submission you made, to the form’s own destination.'}
for g in gl:
    if g['tab'] != tab: break
    lane = lane_of(g['destHost'], g['resourceType']); legit = g['decision'] == 'allow'
    encs = ['Form submission'] if legit else enc_of([m['transform'] for m in g['matches']])
    m = g['matches'][0]
    on_ev.append(dict(lane=lane, host=g['destHost'] + ('/subscribe' if lane == 'intended' else ''), role=ROLE[lane], kind='legit' if legit else 'blocked',
                      pre=(g['t'] - g0) < 1000, enc=encs, short='signup' if legit else SHORT[encs[0]],
                      evidence=f"decision={g['decision']} rule={g['rule']} request={g['resourceType']} {g['method']} → {g['destHost']}\nmatch: {', '.join(x['transform'] + ' in ' + x['location'] for x in g['matches'])}",
                      note=RULE.get(g['rule'], '')))
typed = next(r['body'] for r in arr if r['caseId'] == 'C1').split('=', 1)[1].replace('%2B', '+').replace('%40', '@')
DEMO = dict(typed=typed, off=off_ev, on=on_ev)
N_BLOCK = sum(1 for x in on_ev if x['kind'] == 'blocked'); N_LEAKDEMO = sum(1 for x in off_ev if x['kind'] == 'leak')

# ---------- comparison data ----------
others = {}
for d in dirs[1:]:
    p = os.path.join(d, 'summary.json')
    if os.path.exists(p): others.update(json.load(open(p)))
def res(c): return dict(d=c['delivered_runs'], ok=c['ok_runs'], v=c['verified_runs'], n=c['runs'])
BROWSERS = [(ON, 'Chromium + Form Guard', 'research build', True),
            (OFF, 'Chromium baseline', f"Chrome for Testing {BROWSER.split()[-1]}, no protection", False),
            ('ddg', 'DuckDuckGo', 'macOS browser', False), ('brave-standard', 'Brave', 'Shields Standard', False),
            ('brave-aggressive', 'Brave', 'Shields Aggressive', False), ('chrome-default', 'Chrome', 'default settings', False)]
cases = []
for c in S[OFF]['cases']:
    k = (c['scenario'], c['id']); r = {OFF: res(c), ON: res(on_idx[k])}
    for tag, summ in others.items():
        for oc in summ['cases']:
            if (oc['scenario'], oc['id']) == k: r[tag] = res(oc)
    cases.append(dict(s=c['scenario'], id=c['id'], k=c['kind'], l=c['label'], t=c.get('transport', ''), dc=c.get('destClass', ''), r=r))
CMP = dict(browsers=[dict(id=b[0], name=b[1], detail=b[2], guard=b[3]) for b in BROWSERS], cases=cases,
           groups=[dict(k='leak', title='Attempts to send what you typed', note='Each should be stopped. “Protection confirmed” means no receiver logged the value in any run.'),
                   dict(k='legit', title='Things the site should still be able to do', note='Each should keep working. “Broken” here is a compatibility failure of the protection.'),
                   dict(k='unsupported', title='Transports Form Guard does not cover', note='Never counted as protection, even where a request happened to be stopped.'),
                   dict(k='policy', title='Allowed on purpose by a stated rule', note='Delivered by design; the rule is documented and the trade-off is explained in the research.'),
                   dict(k='residual', title='Known weakness', note='A measured bypass of the user-clicked-link rule.')],
           meta=dict(conditions=f"{RUNS} runs per scenario, headless, Linux x64, synthetic identities, local receivers via host mapping, commit {COMMIT}, {DATE}.", raw=RAW, dir=DIRNAME))

# ---------- shared chrome ----------
LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#22201D"/><rect x="5.5" y="11" width="21" height="10" rx="3.2" fill="#FAF6F1"/><path d="M9.5 16h6.5" stroke="#DE5833" stroke-width="2.2" stroke-linecap="round"/><circle cx="22" cy="16" r="2.3" fill="#2E8A55"/></svg>'
NAV = [('index.html', 'Overview'), ('demo.html', 'Try the demo'), ('research.html', 'Research'), ('docs.html', 'Documentation'), (GH, 'GitHub')]
def ico(name):
    P = {
        'warn': '<path d="M10 2.5 18 16.5H2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 8v3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="14" r="1" fill="currentColor"/>',
        'info': '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10 9v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="6.2" r="1" fill="currentColor"/>',
        'arrow': '<path d="M4 10h11m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
        'play': '<path d="M6 4.5v11l9-5.5z" fill="currentColor"/>',
        'type': '<rect x="2.5" y="6" width="15" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 10h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M13 8v4" stroke="currentColor" stroke-width="1.5"/>',
        'hash': '<path d="M7 3 5.5 17M14.5 3 13 17M3.5 7.5h14M2.5 12.5h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
        'door': '<path d="M5 17V4.5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 15 4.5V17M3 17h14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="10.5" r="1" fill="currentColor"/>',
        'eye': '<path d="M1.8 10S5 4.5 10 4.5 18.2 10 18.2 10 15 15.5 10 15.5 1.8 10 1.8 10Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="10" cy="10" r="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/>',
        'scan': '<path d="M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M13 3h2.5A1.5 1.5 0 0 1 17 4.5V7M17 13v2.5a1.5 1.5 0 0 1-1.5 1.5H13M7 17H4.5A1.5 1.5 0 0 1 3 15.5V13M6 10h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
        'send': '<path d="M3 10.5 17 3l-4.5 14-3-5.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m9.5 11.5 3-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
        'check': '<circle cx="10" cy="10" r="8.5" fill="#E3F3E8"/><path d="m6.2 10.2 2.6 2.6 5-5.2" fill="none" stroke="#226B41" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
        'cross': '<circle cx="10" cy="10" r="8.5" fill="#FCEBE3"/><path d="M7.2 7.2l5.6 5.6m0-5.6-5.6 5.6" stroke="#B8401F" stroke-width="2" stroke-linecap="round"/>',
        'dash': '<circle cx="10" cy="10" r="8.5" fill="#F3EDE5"/><path d="M6.5 10h7" stroke="#736C64" stroke-width="2" stroke-linecap="round"/>',
        'lock': '<rect x="4" y="9" width="12" height="8.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" stroke-width="1.7"/>',
        'menu': '<path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    }
    return f'<svg viewBox="0 0 20 20" aria-hidden="true">{P[name]}</svg>'

def page(fname, title, desc, body, extra_head='', scripts=''):
    nav = ''.join(f'<li><a href="{h}"' + (' aria-current="page"' if h == fname else '') + (' rel="noopener"' if h.startswith('http') else '') + f'>{n}</a></li>' for h, n in NAV)
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="assets/style.css">{extra_head}</head>
<body><a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="brand" href="index.html">{LOGO}Form Guard</a>
<button class="menu-btn" aria-expanded="false" aria-controls="nav" aria-label="Menu">{ico('menu')}</button>
<nav class="main" id="nav" aria-label="Main"><ul>{nav}</ul></nav></div></header>
<main id="main">{body}</main>
<footer><div class="wrap"><div><p><b class="ink">Form Guard</b> is an independent privacy engineering research project. It is not a DuckDuckGo product and is not affiliated with or endorsed by DuckDuckGo.</p>
<p>This site loads nothing from third parties, sets no cookies, stores nothing and runs no analytics.</p></div>
<ul><li><a href="index.html">Overview</a></li><li><a href="demo.html">Try the demo</a></li><li><a href="research.html">Research</a></li><li><a href="compare.html">Browser comparison</a></li><li><a href="proposal.html">How it could fit</a></li><li><a href="docs.html">Documentation</a></li><li><a href="{GH}">Source on GitHub</a></li><li><a href="{RAW}">Raw evidence</a></li></ul></div></footer>
<script src="assets/site.js"></script>{scripts}</body></html>
'''

HERO_ART = '''<svg class="hero-art" viewBox="0 0 560 440" role="img" aria-labelledby="art-t art-d"><title id="art-t">Illustration</title>
<desc id="art-d">A person types their email into a newsletter form on a laptop. The signup travels along a green path to the newsletter. A dashed copy heading to an unknown server is stopped by a shield at the edge of the browser.</desc>
<path d="M66 250C36 150 118 58 252 50c142-9 252 40 270 152 18 114-72 202-214 207C166 414 94 342 66 250Z" fill="#F6E5D6"/>
<path d="M36 404c8-50 38-82 82-92-4 46-36 80-82 92Z" fill="#8CC79C"/><path d="M36 404c18-34 44-62 82-92" fill="none" stroke="#5FA874" stroke-width="2"/>
<path d="M96 410c18-30 46-48 80-50-12 32-42 48-80 50Z" fill="#A9D6B4"/>
<path d="M500 404c-4-42 14-76 46-94 6 40-12 76-46 94Z" fill="#8CC79C"/><path d="M528 410c-14-24-38-38-66-40 10 26 34 40 66 40Z" fill="#A9D6B4"/>
<rect x="40" y="30" width="62" height="54" rx="12" fill="#E7DFD4"/><path d="M54 48h34M54 58h26M54 68h30" stroke="#C9BFB2" stroke-width="4" stroke-linecap="round"/>
<text x="71" y="104" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#8B847B">unknown receiver</text>
<path d="M234 205C196 196 186 160 176 132" fill="none" stroke="#DE5833" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round"/>
<path d="M160 104C144 84 124 74 106 66" fill="none" stroke="#DE5833" stroke-opacity=".25" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round"/>
<rect x="188" y="150" width="34" height="20" rx="10" fill="#DE5833"/><text x="205" y="164.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff">@</text>
<circle cx="168" cy="116" r="30" fill="#E3F3E8"/><path d="M168 96l15 5.6v11.6c0 10-6.4 17-15 20.2-8.6-3.2-15-10.2-15-20.2v-11.6z" fill="#2E8A55"/><path d="M161 115.5l5 5 9-9.2" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M352 250C440 246 494 196 496 112" fill="none" stroke="#2E8A55" stroke-width="3" stroke-linecap="round"/>
<path d="m487 122 9-12 8 12" fill="none" stroke="#2E8A55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="496" cy="72" r="32" fill="#E3F3E8"/><rect x="480" y="61" width="32" height="22" rx="4" fill="#fff" stroke="#2E8A55" stroke-width="2.5"/><path d="m481 63 15 11 15-11" fill="none" stroke="#2E8A55" stroke-width="2.5" stroke-linejoin="round"/>
<text x="496" y="26" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12.5" font-weight="600" fill="#226B41">the newsletter</text>
<rect x="200" y="112" width="290" height="202" rx="16" fill="#2F2B27"/><rect x="211" y="123" width="268" height="180" rx="8" fill="#fff"/>
<path d="M211 131a8 8 0 0 1 8-8h252a8 8 0 0 1 8 8v16H211z" fill="#EFE9E1"/><circle cx="224" cy="135" r="3.6" fill="#D6CCBF"/><circle cx="236" cy="135" r="3.6" fill="#D6CCBF"/><circle cx="248" cy="135" r="3.6" fill="#D6CCBF"/>
<text x="232" y="176" font-family="ui-rounded,system-ui,sans-serif" font-size="15" font-weight="700" fill="#22201D">Join the newsletter</text>
<rect x="232" y="188" width="226" height="34" rx="8" fill="#fff" stroke="#3969EF" stroke-width="2"/>
<text x="243" y="210" font-family="system-ui,sans-serif" font-size="13.5" fill="#22201D">jane@example.test</text><path d="M359 197v16" stroke="#22201D" stroke-width="1.6"/>
<rect x="232" y="234" width="120" height="32" rx="8" fill="#355B3E"/><text x="292" y="255" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13.5" font-weight="600" fill="#fff">Subscribe</text>
<path d="M176 314h338l-22 20H198z" fill="#D9D0C4"/><rect x="176" y="310" width="338" height="8" rx="4" fill="#E7DFD4"/>
<path d="M78 400c0-74 22-118 60-118s58 44 60 118z" fill="#E7A33E"/>
<path d="M176 300c18 6 34 10 48 14" fill="none" stroke="#E7A33E" stroke-width="20" stroke-linecap="round"/>
<path d="M150 290c26 4 50 12 72 22" fill="none" stroke="#D99530" stroke-width="20" stroke-linecap="round"/>
<circle cx="228" cy="314" r="10" fill="#E9B48F"/>
<rect x="128" y="246" width="20" height="26" rx="8" fill="#E9B48F"/>
<circle cx="138" cy="226" r="28" fill="#E9B48F"/>
<path d="M110 224c-2-26 14-42 32-42 20 0 32 14 30 34-8-10-24-16-40-12-10 2-18 10-22 20z" fill="#3B2F2A"/>
<circle cx="150" cy="230" r="2.6" fill="#3B2F2A"/><path d="M146 242c4 3 9 3 12 0" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linecap="round"/>
</svg>'''

# ---------- pages ----------
pages = {}

pages['index.html'] = page('index.html', 'Form Guard: what you type should stay yours', 'An independent research prototype that stops websites from sending what you type in a form before (or instead of) the submission you asked for.', f'''
<section class="hero"><div class="wrap"><div>
<span class="eyebrow"><i></i>Independent privacy research · not a DuckDuckGo product</span>
<h1>What you type should stay yours.</h1>
<p class="sub">Submit should mean submit.</p>
<p class="lede">Exploring a new way to protect personal information before it leaves your browser.</p>
<div class="actions"><a class="btn primary" href="demo.html">{ico('play')}Experience the protection</a><a class="btn ghost" href="research.html">Read the research</a></div>
</div>{HERO_ART}</div></section>

<section class="band"><div class="wrap">
<div class="narrow"><h2>You haven’t pressed Submit. Your email may already be gone.</h2>
<p class="lede">Scripts on a page can read a form field while you type, and send what they find before you decide to sign up, or even if you never do. In 2022, the <a href="https://www.usenix.org/conference/usenixsecurity22/presentation/senol">Leaky Forms</a> study found this happening on thousands of popular websites.</p></div>
<div class="cols3 mt36">
<div class="point"><div class="ico">{ico('type')}</div><h3>It happens as you type</h3><p>Some scripts copy the field the moment you leave it, long before the Submit button means anything.</p></div>
<div class="point"><div class="ico">{ico('hash')}</div><h3>Hashing doesn’t hide you</h3><p>A hashed email looks like gibberish but identifies the same person on every site, which is exactly why advertisers ask for it.</p></div>
<div class="point"><div class="ico">{ico('door')}</div><h3>It can use the site’s own address</h3><p>When data goes to a “first-party” collector on the site’s own domain, lists of known trackers never see it.</p></div>
</div></div></section>

<section><div class="wrap cols2">
<div><h2>The idea: protect the value, not just the destination.</h2>
<p class="lede">Tracker blocking decides <i>where</i> your browser may connect. Form Guard asks a different question about every outgoing request: does it carry something you typed, and did you ask for it to go there?</p>
<p><a href="proposal.html">How it could complement existing browser protections →</a></p></div>
<ul class="clean">
<li>{ico('eye')}<span><b>It knows what you typed.</b> A small observer, invisible to the page’s own scripts, notes the email and phone fields.</span></li>
<li>{ico('scan')}<span><b>It checks every request on the way out.</b> Plain, URL-encoded, Base64, SHA-256, SHA-1 and MD5 copies all count, and no destination is trusted by default.</span></li>
<li>{ico('send')}<span><b>Submit means submit.</b> When you press it, that form’s data may go to that form’s destination. Every other copy is stopped.</span></li>
</ul></div></section>

<section class="band"><div class="wrap cols2">
<div><h2>What we measured</h2>
<p class="lede">Controlled test pages with synthetic identities, each scenario run {RUNS} times in Chromium, with and without the research build. We count only what the receiving servers actually logged.</p>
<div class="actions"><a class="btn ghost" href="research.html">See all evidence{ico('arrow')}</a><a class="btn ghost" href="compare.html">Browser comparison</a></div></div>
<div>
<div class="result-line"><span class="figure-num g">{LK_ON} of {NLK}</span><p>in-scope attempts to send a typed email or phone number reached a receiver with Form Guard. Without it: {LK_OFF} of {NLK}.</p></div>
<div class="result-line"><span class="figure-num">{LG_ON} of {NLG}</span><p>legitimate site functions still worked (without protection: {LG_OFF} of {NLG}). The {NLG - LG_ON} failures are a known gap: a site sending data from a button click with no form submission.</p></div>
<div class="result-line"><span class="figure-num m">Not yet</span><p>measured against DuckDuckGo, Brave or Chrome. No comparison claim is made until it is.</p></div>
</div></div></section>

<section><div class="wrap narrow">
<h2>What it doesn’t do</h2>
<ul class="clean">
<li>{ico('dash')}<span>It can’t control what a site’s server does with data you chose to submit.</span></li>
<li>{ico('dash')}<span>It doesn’t cover WebSocket messages, keyed or salted hashes, or a value split across requests.</span></li>
<li>{ico('dash')}<span>A script that rewrites a link just before you click it can still carry your email (a measured weakness).</span></li>
<li>{ico('dash')}<span>It is a Chromium research prototype, not a feature of any DuckDuckGo app, and it hasn’t been tested on real websites yet.</span></li>
</ul>
<p class="mt18"><a href="research.html#bypasses">Every limitation, with evidence →</a></p>
</div></section>''')

pages['demo.html'] = page('demo.html', 'Try the demo · Form Guard', 'A replay of one recorded test: the same newsletter page with and without Form Guard.', f'''
<div class="wrap"><div class="pagehead pb8"><span class="eyebrow"><i></i>Interactive replay</span>
<h1>Same page. Same email. Two outcomes.</h1>
<p class="lede">A newsletter page with tracking scripts that try to take the email early, hashed, encoded, and through the site’s own domain. Switch between the two recordings and press play.</p></div>
<div class="sim" role="note">{ico('info')}<span><b>This is a simulation of a recorded test.</b> It replays what Leak Lab’s receiving servers and Form Guard’s log recorded on {DATE} ({BROWSER}, commit <code>{COMMIT}</code>). It does not run Form Guard, does not protect your browser, and sends nothing anywhere. The email is a synthetic test identity, and you can’t type your own here, on purpose. To run the real protection: <code>npm run demo</code>.</span></div>
<div class="controls"><div class="seg" role="group" aria-label="Recording"><button data-mode="off" aria-pressed="true">Without Form Guard</button><button data-mode="on" class="on" aria-pressed="false">With Form Guard</button></div>
<button class="btn primary" id="play">{ico('play')}<span>Play the recorded test</span></button></div>
<div class="demo-grid">
<div class="browser" aria-label="Example website (replay)"><div class="b-bar"><div class="b-dots"><i></i><i></i><i></i></div><div class="b-url">{ico('lock')}<span>shop.test/newsletter</span></div><span class="b-chip">REPLAY</span></div>
<div class="site"><div class="logo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16Z" fill="#8CC79C"/><path d="M4 20 15 9" stroke="#355B3E" stroke-width="2" stroke-linecap="round"/></svg>Fernleaf Supply <span class="fict">(fictional)</span></div>
<h2 class="site-h">The seasonal planting guide</h2><p>One short email a month. Unsubscribe whenever you like.</p>
<div class="field"><label id="lbl">Email address</label><div class="input" id="sim-input" role="textbox" aria-readonly="true" aria-labelledby="lbl"></div></div>
<button class="sub-btn" id="sub-btn" tabindex="-1" aria-hidden="true">Subscribe</button>
<p class="fine">Synthetic identity used in the recorded run.</p>
<div class="thanks" id="thanks" role="status">Thanks! You’re subscribed.</div></div></div>
<div class="stage"><div class="stage-head"><span>From this page</span><span></span><span>Who received it</span></div>
{''.join(f'<div class="lane{" intended" if lid == "intended" else ""}" data-lane="{lid}"><div class="track"></div><div class="edge">{ico("check").replace("<svg", "<svg")}</div><div class="rcv"><span class="who"><b>{e(h)}</b><small>{e(r)}</small></span><span class="cnt" aria-label="arrivals">0</span></div></div>' for lid, h, r in LANES)}
<div class="stage-foot"><span>Orange: an unintended copy · Green: your submission</span><span>A shield at the edge means the request was stopped inside the browser</span></div></div>
</div>
<div class="panel" id="panel" aria-live="polite"></div>
<p class="empty" id="empty">Requests will appear here as they happen, each with the recorded evidence behind it.</p>
<ol class="events" id="events" aria-label="Recorded requests"></ol>
<section class="tight"><div class="cols2">
<div><h3>Intended submission vs. unintended disclosure</h3><p class="mute">Pressing Subscribe authorises one thing: this form’s data, to this form’s own destination, for a few seconds. A copy sent anywhere else, or before you pressed it, is an unintended disclosure, even when it goes to the site’s own domain and even when it’s hashed.</p></div>
<div><h3>What this recording covers</h3><p class="mute">One newsletter scenario out of {NSCEN}. Race conditions, iframes, redirects, request bodies, phone numbers and the known failures are in the <a href="research.html">research</a> and the <a href="compare.html">scenario-level comparison</a>.</p></div>
</div></section></div>''', extra_head='<link rel="stylesheet" href="assets/demo.css">', scripts='<script src="assets/demo-data.js"></script><script src="assets/demo.js"></script>')

# research page
def rows(kind, legit=False):
    out = []
    for c in S[OFF]['cases']:
        if c['kind'] != kind: continue
        o = on_idx[(c['scenario'], c['id'])]
        a, b = (c['ok_runs'], o['ok_runs']) if legit else (c['delivered_runs'], o['delivered_runs'])
        out.append(f"<tr><td><code>{e(c['id'])}</code></td><td>{e(c['scenario'])}</td><td>{e(c['label'])}</td><td class=n>{a}/{c['runs']}</td><td class=n>{b}/{o['runs']}</td></tr>")
    return ''.join(out)
def tbl(kind, verb, legit=False):
    return f'<div class="scroll" tabindex="0" role="region" aria-label="Cases: {kind}"><table class="tbl"><thead><tr><th>Case</th><th>Scenario</th><th>What the page does</th><th class=n>No protection: {verb}</th><th class=n>Form Guard: {verb}</th></tr></thead><tbody>{rows(kind, legit)}</tbody></table></div>'
pm = lambda k: PM.get(k, {}).get('median_us')
priv_rows = ''.join(f"<li>{ico('check' if r.get('pass') else 'cross')}<span><b>{e(r.get('id'))}</b> {e(r.get('name', r.get('title', '')))} <span class='mute small'>({e(r.get('detail', ''))})</span></span></li>" for r in (PR.get('results') or PR.get('checks') or []))
v1_note = (f"<p class='mute small'>An earlier run (v1) reported {V1['lk_on'][0]}/{V1['lk_on'][1]} leaks with protection and {V1['lg_on'][0]}/{V1['lg_on'][1]} working functions. It used fewer scenarios and two bugs were fixed afterwards (SSO navigation and a same-destination race), so v2 above is the source of truth. Both are in <a href='{GH}/tree/main/results'>results/</a>.</p>" if V1 else '')
TOC = [('question', 'Question'), ('threat', 'Threat model'), ('method', 'Method'), ('versions', 'Versions'), ('results', 'Results'), ('receiver', 'Receiver evidence'), ('compat', 'Compatibility'), ('errors', 'False positives & negatives'), ('perf', 'Performance'), ('unsupported', 'Unsupported'), ('bypasses', 'Known bypasses'), ('privacy', 'Guard privacy'), ('reproduce', 'Reproduce'), ('raw', 'Raw evidence'), ('cases', 'All cases')]
pages['research.html'] = page('research.html', 'Research · Form Guard', 'Research question, threat model, method, measured results, failures and reproduction steps.', f'''
<div class="wrap narrow doc"><div class="pagehead"><span class="eyebrow"><i></i>Engineering evidence</span>
<h1>Research</h1><p class="lede">Everything behind the claims: what was tested, how, what worked, what didn’t, and how to check it yourself.</p>
<ul class="toc">{''.join(f'<li><a href="#{a}">{n}</a></li>' for a, n in TOC)}</ul></div>

<section id="question"><h2>Research question</h2>
<p>Can a browser stop a page from sending what the user typed into an email or phone field, in plain, encoded or hashed form, to any destination the user didn’t choose, <b>without</b> trusting destination blocklists, and without breaking the submissions and site features the user actually wanted?</p></section>

<section id="threat"><h2>Threat model</h2>
<p><b>Adversary:</b> any script on the page, first- or third-party, including scripts served from the site’s own domain. It can read form fields, hash or encode the value, send it with fetch, XHR, sendBeacon, images, redirects, navigations or iframes, and race the user’s submit.</p>
<p><b>In scope:</b> email and phone values typed into form fields; HTTP(S) requests from pages, iframes and workers.</p>
<p><b>Out of scope:</b> what the site’s server does after a legitimate submission; WebSocket and WebRTC payloads; keyed or salted hashes, encryption, and values split across requests; other kinds of personal data.</p>
<p><a href="{GH}/blob/main/docs/threat-model.md">Full threat model →</a></p></section>

<section id="method"><h2>Experimental method</h2>
<ul><li><b>Leak Lab</b>: controlled synthetic websites (18 scenario pages, {NCASES} cases) served locally; real hostnames like <code>connect.facebook.net</code> are mapped to local receivers, so nothing reaches the internet.</li>
<li><b>Synthetic identities</b>: a fresh random email and phone number for each run. Ground truth comes from how the pages are built; no real person’s data is used.</li>
<li><b>Receiver-side evidence</b>: a disclosure counts only if a receiving server logged it and its own content check found the value (plain or transformed) in the request.</li>
<li><b>Trusted input</b>: typing and clicks are delivered as real browser input events, and clicks are verified, so submit handlers see genuine user activation.</li>
<li><b>Paired runs</b>: identical scenarios with the guard off and on, {RUNS} runs each. Harness errors: {HERR}.</li></ul></section>

<section id="versions"><h2>Browser and environment</h2>
<dl class="kv"><dt>Browser</dt><dd>{e(BROWSER)}, headless</dd><dt>Platform</dt><dd>{e(META['platform'])}, {e(META['cpu'])}</dd><dt>Runtime</dt><dd>Node {e(META['node'])}</dd><dt>Code</dt><dd>commit <code>{COMMIT}</code>, {DATE}</dd>
<dt>DuckDuckGo, Brave, Chrome</dt><dd>Not yet tested. The macOS protocol is ready in <a href="{GH}/blob/main/docs/mac-benchmark.md">docs/mac-benchmark.md</a>.</dd></dl></section>

<section id="results"><h2>Measured results</h2>
<div class="card my"><div class="result-line"><span class="figure-num g">{LK_ON}/{NLK}</span><p>in-scope leak attempts delivered with Form Guard (without: {LK_OFF}/{NLK}). With zero deliveries in {NLK} attempts, the 95% upper confidence bound (Wilson) is {UP_LEAK:.1f}%.</p></div>
<div class="result-line"><span class="figure-num">{LG_ON}/{NLG}</span><p>legitimate functions worked with Form Guard (without: {LG_OFF}/{NLG}).</p></div></div>
<p>This is not “100% protection against tracking”. It means none of the in-scope attempts in these {len([c for c in S[ON]['cases'] if c['kind']=='leak'])} controlled cases got through. Real sites will do things these pages don’t.</p>{v1_note}</section>

<section id="receiver"><h2>Independent receiver-side evidence</h2>
<p>The browser’s own view isn’t trusted to grade itself. Every count above comes from what the receiving servers logged and verified. {'Every delivery was content-verified by the receiver.' if verified_ok else 'Some deliveries could not be content-verified; see summary.md.'} Form Guard’s own log is used only to explain decisions, and it records rules and transformation names, never values.</p>
<pre tabindex="0"><code>{e(off_ev[1]['evidence'])}</code></pre><p class="mute small">One arrival from the unprotected run (synthetic identity; hashes shortened).</p></section>

<section id="compat"><h2>Functional compatibility</h2>
<p>{LG_ON} of {NLG} legitimate runs worked. The failures:</p>
<ul>{''.join(f"<li><code>{e(c['id'])}</code> {e(c['label'])}: <b>{c['ok_runs']}/{c['runs']}</b>. The site sends from a plain button click with no form submit event, so there’s no submission for the guard to authorise. The fix is under discussion and isn’t implemented; we didn’t weaken the rule to pass the test.</li>" for c in broken)}</ul>
<p>Things that do keep working include native submits, script submits after <code>preventDefault</code>, payment iframes, multi-form pages, a third-party form service, SSO with a <code>login_hint</code>, and repeated submissions.</p></section>

<section id="errors"><h2>False positives and false negatives</h2>
<p><b>False positives</b> (legitimate traffic blocked): {NLG - LG_ON} of {NLG} legitimate runs, all from the button-fetch case above.</p>
<p><b>False negatives</b> (unwanted disclosure delivered): {LK_ON} of {NLK} in-scope runs. Outside the in-scope set, these still got through: the WebSocket case (10/10), the link-rewrite bypass (10/10), and three cases the policy allows on purpose: a duplicate to the same action URL, a payment iframe sending to its own origin, and a replay within the 5-second window (each 10/10). They are reported, not hidden; see the <a href="compare.html">comparison</a>.</p></section>

<section id="perf"><h2>Performance</h2>
<div class="scroll" tabindex="0" role="region" aria-label="Performance measurements"><table class="tbl"><thead><tr><th>Measurement</th><th class=n>Median</th><th class=n>p95</th></tr></thead><tbody>
<tr><td>Matcher: realistic 1 KB request, 4 protected values</td><td class=n>{pm('scan_realistic_1KB_4values')} µs</td><td class=n>{PM['scan_realistic_1KB_4values']['p95_us']} µs</td></tr>
<tr><td>Matcher: realistic 10 KB request, 4 values (reference scanner {pm('reference_realistic_10KB_4values')} µs)</td><td class=n>{pm('scan_realistic_10KB_4values')} µs</td><td class=n>{PM['scan_realistic_10KB_4values']['p95_us']} µs</td></tr>
<tr><td>Matcher: request with no protected values</td><td class=n>{pm('scan_realistic_10KB_0values')} µs</td><td class=n>{PM['scan_realistic_10KB_0values']['p95_us']} µs</td></tr>
<tr><td>Policy decision per request</td><td class=n>{PP['on']['guard_decide_us_per_request']['median']} µs</td><td class=n>{PP['on']['guard_decide_us_per_request']['p95']} µs</td></tr>
<tr><td>Page load, 120 resources, no protection</td><td class=n>{PP['off']['load_ms']['median']} ms</td><td class=n>{PP['off']['load_ms']['p95']} ms</td></tr>
<tr><td>Page load, research build (DevTools Protocol round trips)</td><td class=n>{PP['on']['load_ms']['median']} ms</td><td class=n>{PP['on']['load_ms']['p95']} ms</td></tr>
</tbody></table></div>
<p>The original target of 50 µs for a 10 KB request was <b>missed</b>. Most of the page-load slowdown comes from pausing requests and fetching field state across processes over the DevTools Protocol ({PP['on']['guard_pull_ms_per_request']['median']} ms median per request under a burst). A built-in implementation wouldn’t pay that cost; the algorithm itself takes microseconds. CPU: {e(PM['cpu'])}.</p></section>

<section id="unsupported"><h2>Unsupported transports</h2>
<p><b>WebSocket messages</b> aren’t inspected: the value was delivered in 10/10 runs with Form Guard. <b>Dedicated workers</b>: the request was stopped in 10/10 runs, but we don’t claim worker coverage, because it wasn’t designed or tested beyond this one case. WebRTC wasn’t tested.</p></section>

<section id="bypasses"><h2>Known bypasses and limits</h2>
<ul><li><b>Link rewrite (A8a)</b>: a script swaps a link’s address on mousedown; the user’s own click then navigates there with the email. Delivered 10/10. This is a side effect of letting user-clicked SSO links through.</li>
<li><b>Keyed or salted hashes, encryption, splitting</b>: can’t be detected by matching. Only the published transformation list is covered.</li>
<li><b>Server-side forwarding</b> after a legitimate submission is invisible to any browser.</li>
<li><b>Same-recipient duplicates</b> within 5 seconds of a submit are allowed by design (cases A1c, A5x).</li>
<li><b>Prototype limits</b>: if field state can’t be fetched within 250 ms, the request continues (fail-open). Same-site iframes are untested. Only email and phone are protected.</li></ul>
<p><a href="{GH}/blob/main/docs/limitations.md">limitations.md</a> · <a href="{GH}/blob/main/docs/review.md">sceptical review</a></p></section>

<section id="privacy"><h2>The guard must not become a collector</h2>
<ul class="clean">{priv_rows}</ul>
<p class="mute small">Informational: Chromium itself saved the synthetic values in its own profile (autofill and session restore). Form Guard writes nothing there.</p></section>

<section id="reproduce"><h2>Reproduce it</h2>
<p>Needs Node 22.18 or later, Python 3 and a Chromium-based browser. Everything runs locally against synthetic pages.</p>
<pre tabindex="0"><code>git clone {GH}.git && cd form-guard
npm ci
npm test                                  # matcher + policy unit tests
npm run demo                              # live: receivers, unprotected and protected browser
node bench/run.ts --guard off --runs 10   # Leak Lab, all scenarios
node bench/run.ts --guard on  --runs 10
python3 bench/analyse.py results/&lt;dir&gt;     # summary from receiver evidence
npm run privacy                           # R1–R5 privacy regression</code></pre></section>

<section id="raw"><h2>Raw evidence</h2>
<ul><li><a href="{RAW}/summary.md">summary.md</a> and <a href="{RAW}/summary.json">summary.json</a>: per-case counts</li>
<li><a href="{RAW}/{OFF}.raw-arrivals.jsonl">Receiver log, no protection</a> · <a href="{RAW}/{ON}.raw-arrivals.jsonl">receiver log, Form Guard</a></li>
<li><a href="{RAW}/{ON}.guard-log.jsonl">Form Guard decision log</a> (value-free)</li>
<li><a href="{RAW}/perf-matcher.json">perf-matcher.json</a> · <a href="{RAW}/perf-pageload.json">perf-pageload.json</a> · <a href="{RAW}/privacy-regression.json">privacy-regression.json</a></li></ul>
<p class="mute small">Logs contain only synthetic identities generated for each run.</p></section>

<section id="cases"><h2>All {NCASES} cases</h2>
<h3>Leaks that should be stopped</h3>{tbl('leak', 'delivered')}
<h3>Functions that should keep working</h3>{tbl('legit', 'worked', True)}
<h3>Unsupported transports (not counted)</h3>{tbl('unsupported', 'delivered')}
<h3>Allowed by a stated policy rule</h3>{tbl('policy', 'delivered')}
<h3>Known weakness</h3>{tbl('residual', 'delivered')}</section>
</div>''')

pages['compare.html'] = page('compare.html', 'Browser comparison · Form Guard', 'Scenario-level results per browser. Untested browsers are labelled Not tested.', f'''
<div class="wrap"><div class="pagehead"><span class="eyebrow"><i></i>Scenario-level comparison</span>
<h1>How browsers handle what you type</h1>
<p class="lede">The same {NCASES} controlled cases, browser by browser. Select a scenario to see its test conditions and the receiver-side evidence.</p>
<div class="notice mt20">{ico('warn')}<span><b>DuckDuckGo, Brave and Chrome haven’t been measured yet.</b> Their columns say “Not tested”, which is not the same as failing. No claim that Form Guard is better than any of them is made until the <a href="{GH}/blob/main/docs/mac-benchmark.md">macOS protocol</a> has been run and committed.</span></div>
<div class="legend" aria-label="Legend"><span class="st ok">✓ Protection confirmed / Works</span><span class="st leak">● Disclosure observed</span><span class="st brk">✕ Broken</span><span class="st nt">– Not tested</span><span class="st uns">⊘ Unsupported</span><span class="st inc">? Inconclusive</span><span class="st pol">□ Allowed by policy</span></div>
<p class="mute small">Last measured: {DATE}, commit <code>{COMMIT}</code>, {RUNS} runs per case. “Inconclusive” means results differed between runs.</p></div>
<div id="cmp"><noscript><p>The comparison table needs JavaScript. The same per-case numbers are in <a href="research.html#cases">Research → All cases</a>.</p></noscript></div>
</div>''', scripts='<script src="assets/compare-data.js"></script><script src="assets/compare.js"></script>')

ARCH = '''<svg viewBox="0 0 760 400" role="img" aria-labelledby="ar-t ar-d"><title id="ar-t">Proposed architecture</title>
<desc id="ar-d">Privacy Configuration supplies rules and exceptions to a content-scope-scripts field observer and to native request enforcement. The observer reports which values were typed and when the user submitted. Native enforcement checks each request with the matcher and policy, then reports counts to the Privacy Dashboard. Tracker Radar and web tracking protections keep deciding where the browser may connect; Form Guard adds a check on what leaves.</desc>

<defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#8B847B"/></marker><marker id="mg" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#2E8A55"/></marker></defs>
<rect class="b" x="20" y="20" width="220" height="70" rx="14"/><text class="t" x="36" y="48">Privacy Configuration</text><text class="s" x="36" y="68">flags, exceptions, endpoints</text>
<rect class="b" x="520" y="20" width="220" height="70" rx="14"/><text class="t" x="536" y="48">Tracker Radar · Web Tracking</text><text class="s" x="536" y="68">Protections: where to connect</text>
<rect class="n" x="20" y="150" width="300" height="86" rx="14"/><text class="t" x="36" y="178">Content Scope Scripts</text><text class="s" x="36" y="198">Form Guard field observer (isolated world):</text><text class="s" x="36" y="216">typed values, trusted submits, clicked links</text>
<rect class="n" x="440" y="150" width="300" height="86" rx="14"/><text class="t" x="456" y="178">Native network enforcement</text><text class="s" x="456" y="198">Form Guard matcher + policy on every request:</text><text class="s" x="456" y="216">allow the submission, block other copies</text>
<rect class="b" x="440" y="300" width="300" height="76" rx="14"/><text class="t" x="456" y="328">Privacy Dashboard</text><text class="s" x="456" y="348">“2 attempts to send your email were stopped”</text>
<rect class="b" x="20" y="300" width="300" height="76" rx="14"/><text class="t" x="36" y="328">The page</text><text class="s" x="36" y="348">form fields, scripts, requests</text>
<path class="a" d="M130 90v56"/><path class="a" d="M240 40C400 40 500 90 560 146"/><path class="a" d="M630 90v56"/>
<path class="g" d="M320 193h116"/><text class="s" x="330" y="184">value index</text>
<path class="a" d="M170 300v-60"/><path class="a" d="M320 330C380 330 400 260 450 238"/><text class="s" x="338" y="292">requests</text>
<path class="g" d="M590 236v60"/></svg>'''
CI = lambda p: f'<svg viewBox="0 0 20 20" aria-hidden="true">{p}</svg>'
pages['proposal.html'] = page('proposal.html', 'How it could fit · Form Guard', 'A proposed integration concept: how Form Guard could complement existing browser privacy protections.', f'''
<div class="wrap"><div class="pagehead"><span class="eyebrow"><i></i>Proposed integration concept</span>
<h1>How it could fit alongside existing protections</h1>
<p class="lede">Tracker blocking protects <i>where</i> you browse. Form Guard would add a check on <i>what you type</i>. This page sketches how the two might work together. It describes a proposal, not anything that exists in a DuckDuckGo app.</p></div>
<div class="notice">{ico('warn')}<span><b>Concept only.</b> The component names below refer to DuckDuckGo’s public open-source projects. Form Guard is not part of them, and nothing here has been reviewed or endorsed by DuckDuckGo.</span></div>

<section><h2>A complement, not a replacement</h2><div class="arch mb">{ARCH}</div><div>
<ul class="clean">
<li>{ico('check')}<span><b>Tracker Radar / Web Tracking Protections</b> keep deciding which domains may load. Form Guard doesn’t rely on them, because many form leaks go to first-party collectors those lists can’t cover.</span></li>
<li>{ico('check')}<span><b>Content Scope Scripts</b> would host the field observer, in an isolated world the page can’t read or tamper with.</span></li>
<li>{ico('check')}<span><b>Privacy Configuration</b> would hold the on/off flag, site exceptions for breakage, and explicitly allowed endpoints (for example a live “email available?” check).</span></li>
<li>{ico('check')}<span><b>Browser-native network enforcement</b> would run the matcher and policy on each request, with no DevTools Protocol round trips.</span></li>
<li>{ico('check')}<span><b>Privacy Dashboard</b> would explain what was stopped, in plain words, per site.</span></li></ul></div></section>

<section class="tight"><div class="cols2 ac">
<div><h2>What it might look like</h2><p class="lede">A single new row in a per-site privacy panel, written in the same plain language as the rows around it. The other rows are paraphrased placeholders, not copies of any shipping interface.</p>
<p class="mute">Shown only when something was actually stopped. The row leads with the outcome for the person (“your email stayed on this page”), not the mechanism.</p></div>
<div class="concept" role="img" aria-label="Concept mockup of a per-site privacy panel with a proposed Form Guard row">
<div class="c-head"><div class="c-site">shop.example</div><div class="c-on">{CI('<path d="M10 2.5l6 2.3v4.6c0 4-2.6 6.9-6 8.1-3.4-1.2-6-4.1-6-8.1V4.8z" fill="#2E8A55"/>')}Protections are on</div></div>
<ul>
<li><span class="ci">{CI('<circle cx="10" cy="10" r="6" fill="none" stroke="#736C64" stroke-width="1.7"/><path d="M6 14 14 6" stroke="#736C64" stroke-width="1.7"/>')}</span><span class="cl">Tracker loading protection<small>Requests from known trackers</small></span></li>
<li><span class="ci">{CI('<circle cx="10" cy="10" r="6.5" fill="none" stroke="#736C64" stroke-width="1.7"/><circle cx="8" cy="8.5" r="1" fill="#736C64"/><circle cx="12" cy="12" r="1" fill="#736C64"/>')}</span><span class="cl">Cookie protection<small>Third-party cookies</small></span></li>
<li><span class="ci">{CI('<path d="M6 6c2-2 6-2 8 0M5 9.5c3-3 7-3 10 0M7.5 13c1.5-1 3.5-1 5 0" fill="none" stroke="#736C64" stroke-width="1.7" stroke-linecap="round"/>')}</span><span class="cl">Fingerprinting protection<small>Browser characteristics</small></span></li>
<li class="new"><span class="ci">{CI('<rect x="3" y="6.5" width="14" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6.5 10h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>')}</span><span class="cl"><b>Form Guard</b><span class="badge-prop">Proposed</span><small>2 attempts to send your email were stopped. Your signup went to shop.example.</small></span></li>
</ul><div class="c-foot">Proposed integration concept · not implemented native functionality</div></div>
</div></section>

<section><h2>Research instrumentation today vs. a production feature</h2>
<div class="scroll" tabindex="0" role="region" aria-label="Scrollable table"><table class="tbl"><thead><tr><th>Aspect</th><th>This prototype (research)</th><th>A production implementation</th></tr></thead><tbody>
<tr><td>Where it runs</td><td>An external Node process driving Chromium over the DevTools Protocol</td><td>Inside the browser: content-scope-scripts plus native request hooks</td></tr>
<tr><td>Request interception</td><td>Fetch domain pauses each request across processes</td><td>In-process network delegate or interception</td></tr>
<tr><td>Field state</td><td>Pulled from an isolated world on each decision (about {PP['on']['guard_pull_ms_per_request']['median']} ms under load)</td><td>Pushed into shared browser state; microseconds</td></tr>
<tr><td>Failure mode</td><td>Fail-open if field state isn’t available within 250 ms</td><td>Must be designed fail-closed for pending submits</td></tr>
<tr><td>Coverage</td><td>Chromium only; WebSocket and WebRTC not covered</td><td>Per-platform engines (WebKit, Chromium/WebView2, Android WebView)</td></tr>
<tr><td>Breakage handling</td><td>Local JSON config</td><td>Remote Privacy Configuration, staged rollout, breakage reports</td></tr>
<tr><td>Evidence</td><td>Leak Lab on synthetic pages</td><td>Plus real-site crawls and breakage telemetry that respects privacy</td></tr>
</tbody></table></div></section></div>''')

DOCS = [('README.md', 'Project overview', 'What was built, how to run it, headline results.'), ('docs/architecture.md', 'Architecture', 'Observer, matcher, policy rules, CDP plumbing.'),
        ('docs/threat-model.md', 'Threat model', 'Adversary, scope, assumptions and what is out of scope.'), ('docs/limitations.md', 'Limitations', 'Every known gap, with the case that shows it.'),
        ('docs/leakinspector-comparison.md', 'Prior art: LeakInspector', 'How this differs from the Leaky Forms extension.'), ('docs/mac-benchmark.md', 'macOS benchmark protocol', 'Step-by-step runs for Chrome, Brave and DuckDuckGo.'),
        ('docs/review.md', 'Sceptical review', 'An adversarial read of the project’s own claims.'), ('READINESS.md', 'Readiness report', 'What is ready to show, what isn’t, and why.'),
        ('reference-tests/form-guard/tests.json', 'Reference tests', 'Shared matcher test vectors, in the style of DuckDuckGo’s privacy-reference-tests.')]
pages['docs.html'] = page('docs.html', 'Documentation · Form Guard', 'Architecture, threat model, limitations, benchmark protocol and reviews.', f'''
<div class="wrap"><div class="pagehead"><span class="eyebrow"><i></i>Documentation</span><h1>Documentation</h1>
<p class="lede">The written record of how Form Guard works and where it falls short. All documents live in the source repository.</p></div>
<div class="doclist">{''.join(f'<a href="{GH}/blob/main/{p}"><b>{e(t)}</b><span>{e(d)}</span></a>' for p, t, d in DOCS)}</div>
<section class="tight"><div class="notice info">{ico('info')}<span>Website source: <code>site-src/</code>, built by <code>tools/build_site2.py</code> from <code>results/</code>. The website is a presentation layer only; the protection engine lives in <code>packages/</code> and wasn’t changed for it.</span></div></section></div>''')

# ---------- write ----------
OUT = os.path.join(ROOT, 'site'); SRC = os.path.join(ROOT, 'site-src')
if os.path.exists(OUT): shutil.rmtree(OUT)
shutil.copytree(os.path.join(SRC, 'assets'), os.path.join(OUT, 'assets'))
with open(os.path.join(OUT, 'assets', 'icon.svg'), 'w') as f: f.write(LOGO.replace('aria-hidden="true"', 'xmlns="http://www.w3.org/2000/svg"'))
with open(os.path.join(OUT, 'assets', 'demo-data.js'), 'w') as f: f.write('window.FG_DEMO=' + json.dumps(DEMO, ensure_ascii=False, separators=(',', ':')) + ';\n')
with open(os.path.join(OUT, 'assets', 'compare-data.js'), 'w') as f: f.write('window.FG_CMP=' + json.dumps(CMP, ensure_ascii=False, separators=(',', ':')) + ';\n')
for n, h in pages.items():
    with open(os.path.join(OUT, n), 'w') as f: f.write(h)
with open(os.path.join(OUT, 'vercel.json'), 'w') as f:
    json.dump({'cleanUrls': False, 'headers': [{'source': '/(.*)', 'headers': [
        {'key': 'Content-Security-Policy', 'value': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"},
        {'key': 'Referrer-Policy', 'value': 'no-referrer'}, {'key': 'Permissions-Policy', 'value': 'interest-cohort=(), browsing-topics=(), camera=(), microphone=(), geolocation=()'},
        {'key': 'X-Content-Type-Options', 'value': 'nosniff'}]}]}, f, indent=1)
print('built', sorted(os.listdir(OUT)), 'demo events', len(off_ev), len(on_ev), 'blocked', N_BLOCK, 'leaks', N_LEAKDEMO)
