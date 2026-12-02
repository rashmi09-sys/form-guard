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
RAW = f'{GH}/tree/main/results/{DIRNAME}'; RAWF = f'{GH}/blob/main/results/{DIRNAME}'
COMMIT = META['commit']; BROWSER = META['browserCliVersion']; DATE = META['date'][:10]
e = lambda s: html.escape(str(s))

def tot(tag, kind, legit=False):
    cs = [c for c in S[tag]['cases'] if c['kind'] == kind]
    return sum(c['ok_runs'] if legit else c['delivered_runs'] for c in cs), sum(c['runs'] for c in cs)
LK_OFF, NLK = tot(OFF, 'leak'); LK_ON, _ = tot(ON, 'leak'); LG_OFF, NLG = tot(OFF, 'legit', True); LG_ON, _ = tot(ON, 'legit', True)
on_idx = {(c['scenario'], c['id']): c for c in S[ON]['cases']}
off_idx = {(c['scenario'], c['id']): c for c in S[OFF]['cases']}
NCASES = len(S[ON]['cases']); NLK_CASES = sum(1 for c in S[ON]['cases'] if c['kind'] == 'leak'); NLG_CASES = sum(1 for c in S[ON]['cases'] if c['kind'] == 'legit'); NSCEN = len(META['scenarios']); RUNS = META['runs']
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
    off_ev.append(dict(ms=r['t'] - t0, transport=f"{r['method']} via {c.get('transport', '')}", lane=lane, host=r['host'] + ('/subscribe' if lane == 'intended' else ''), role=ROLE[lane], kind='legit' if legit else 'leak',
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
    on_ev.append(dict(ms=g['t'] - g0, transport=f"{g['resourceType']} {g['method']}", lane=lane, host=g['destHost'] + ('/subscribe' if lane == 'intended' else ''), role=ROLE[lane], kind='legit' if legit else 'blocked',
                      pre=(g['t'] - g0) < 1000, enc=encs, short='signup' if legit else SHORT[encs[0]],
                      evidence=f"decision={g['decision']} rule={g['rule']} request={g['resourceType']} {g['method']} → {g['destHost']}\nmatch: {', '.join(x['transform'] + ' in ' + x['location'] for x in g['matches'])}",
                      note=RULE.get(g['rule'], '')))
typed = next(r['body'] for r in arr if r['caseId'] == 'C1').split('=', 1)[1].replace('%2B', '+').replace('%40', '@')
DEMO = dict(typed=typed, off=off_ev, on=on_ev)
N_BLOCK = sum(1 for x in on_ev if x['kind'] == 'blocked'); N_LEAKDEMO = sum(1 for x in off_ev if x['kind'] == 'leak')

# ---------- comparison data ----------
# Every column comes from a committed results directory; nothing is typed in by hand.
def res(c): return dict(d=c['delivered_runs'], ok=c['ok_runs'], v=c['verified_runs'], n=c['runs'], x=c.get('inconclusive_runs', 0), **({'s': c['status'], 'why': c.get('statusReason', '')} if c.get('status') else {}))
def col_of(tag):
    t = tag.lower()
    if t.startswith('duckduckgo'): return 'ddg'
    if t.startswith('safari'): return 'safari'
    for k in ('brave-standard', 'brave-aggressive', 'chrome-default'):
        if t.startswith(k): return k
    if t.startswith('cft-guard-on'): return ON
    if t.startswith('cft-guard-off'): return OFF
    return None
def tag_meta(d, tag, summ):
    mf = os.path.join(d, tag + '.meta.json'); m = json.load(open(mf)) if os.path.exists(mf) else {}
    rows = [json.loads(l) for l in open(os.path.join(d, tag + '.jsonl'))] if os.path.exists(os.path.join(d, tag + '.jsonl')) else []
    manual = bool(rows and rows[0].get('manual'))
    env = open(os.path.join(d, 'environment.txt')).read() if os.path.exists(os.path.join(d, 'environment.txt')) else ''
    envver = next((l.strip() for l in env.splitlines() if l.startswith('DuckDuckGo ')), None) if manual else None
    return dict(version=m.get('browserCliVersion') or m.get('browser') or envver or summ['meta'].get('browser'),
                date=(m.get('date') or '')[:10] or os.path.basename(d)[:10], commit=m.get('commit') or (env.split('commit: ')[1].split()[0] if 'commit: ' in env else '?'),
                mode='manual, real browser window' if manual else ('automated, headless, fresh profile' if m.get('headless', True) else 'automated, visible window, fresh profile'),
                platform=m.get('platform', 'macOS' if 'mac' in d else ''), raw=f"{GH}/tree/main/results/{os.path.basename(d.rstrip('/'))}", files=tag)
cols = {ON: dict(S=S[ON], meta=dict(version=BROWSER, date=DATE, commit=COMMIT, mode='automated, headless, fresh profile', platform=META['platform'], raw=RAW, files=ON)),
        OFF: dict(S=S[OFF], meta=dict(version=BROWSER, date=DATE, commit=COMMIT, mode='automated, headless, fresh profile', platform=META['platform'], raw=RAW, files=OFF))}
LINUX = {k: dict(v) for k, v in cols.items()}   # full Linux matrix, kept for cases the Mac pilot did not run
for d in dirs[1:]:
    p = os.path.join(d, 'summary.json')
    if not os.path.exists(p): continue
    for tag, summ in json.load(open(p)).items():
        cid = col_of(tag)
        if cid: cols[cid] = dict(S=summ, meta=tag_meta(d, tag, summ))   # Mac CfT runs replace the Linux ones: same machine as the competitors
CONFIG = {ON: 'Form Guard research build (Chrome for Testing + CDP)', OFF: 'no protection', 'ddg': 'default protections', 'brave-standard': 'Shields Standard (default)',
          'brave-aggressive': 'Shields Aggressive (manually enabled)', 'chrome-default': 'default settings', 'safari': 'default settings'}
BROWSERS = [(ON, 'Chromium + Form Guard', 'research build', True), (OFF, 'Chromium baseline', 'no protection', False),
            ('ddg', 'DuckDuckGo', 'default', False), ('brave-standard', 'Brave', 'Shields Standard (default)', False),
            ('brave-aggressive', 'Brave', 'Shields Aggressive (opt-in)', False), ('chrome-default', 'Chrome', 'default settings', False)]
if 'safari' in cols: BROWSERS.append(('safari', 'Safari', 'default settings', False))
_unt = sorted({b[1] for b in BROWSERS if b[0] not in cols})
UNTESTED_NOTE = (', '.join(_unt[:-1]) + ' and ' + _unt[-1] if len(_unt) > 1 else (_unt[0] if _unt else '')) + ' not tested yet. “Not tested” is not a failure.' if _unt else 'Every listed browser has committed measurements. Pilot columns cover fewer cases.'
cases = []
for c in S[OFF]['cases']:
    k = (c['scenario'], c['id']); r = {}
    for cid, v in cols.items():
        for oc in v['S']['cases']:
            if (oc['scenario'], oc['id']) == k: r[cid] = res(oc)
    for cid in (ON, OFF):   # Mac pilot columns fall back to the full Linux matrix, marked as such
        if cid not in r and LINUX[cid]['S'] is not cols[cid]['S']:
            for oc in LINUX[cid]['S']['cases']:
                if (oc['scenario'], oc['id']) == k: r[cid] = dict(res(oc), lx=1)
    cases.append(dict(s=c['scenario'], id=c['id'], k=c['kind'], l=c['label'], t=c.get('transport', ''), dc=c.get('destClass', ''), r=r))
CMP = dict(browsers=[dict(id=b[0], name=b[1], detail=b[2], guard=b[3], config=CONFIG.get(b[0], ''), meta=cols[b[0]]['meta'] if b[0] in cols else None) for b in BROWSERS], cases=cases,
           groups=[dict(k='leak', title='Attempts to send what you typed', note='Each should be stopped. “Protection confirmed” means no receiver logged the value in any run.'),
                   dict(k='legit', title='Things the site should still be able to do', note='Each should keep working. “Functionality broken” here is a compatibility failure of the protection.'),
                   dict(k='unsupported', title='Transports Form Guard does not cover', note='Never counted as protection, even where a request happened to be stopped.'),
                   dict(k='policy', title='Allowed on purpose by a stated rule', note='Delivered by design; the rule is documented and the trade-off is explained in the research.'),
                   dict(k='residual', title='Known weakness', note='A measured bypass of the user-clicked-link rule.')],
           linuxMeta={k: v['meta'] for k, v in LINUX.items()},
           meta=dict(conditions=f"{RUNS} runs per scenario, headless, Linux x64, synthetic identities, local receivers via host mapping, commit {COMMIT}, {DATE}.", raw=RAW, dir=DIRNAME))

# ---------- shared chrome ----------
LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#22201D"/><rect x="5.5" y="11" width="21" height="10" rx="3.2" fill="#FAF6F1"/><path d="M9.5 16h6.5" stroke="#DE5833" stroke-width="2.2" stroke-linecap="round"/><circle cx="22" cy="16" r="2.3" fill="#2E8A55"/></svg>'
NAV = [('index.html', 'Overview'), ('demo.html', 'How it works'), ('research.html', 'Research'), ('compare.html', 'Compare'), ('proposal.html', 'Concept'), ('docs.html', 'Docs'), (GH, 'GitHub')]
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
<link rel="icon" href="assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="assets/style.css">{extra_head}</head>
<body><a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="brand" href="index.html">{LOGO}Form Guard</a>
<button class="menu-btn" aria-expanded="false" aria-controls="nav" aria-label="Menu">{ico('menu')}</button>
<nav class="main" id="nav" aria-label="Main"><ul>{nav}</ul></nav></div></header>
<main id="main">{body}</main>
<footer><div class="wrap"><span>Form Guard is independent privacy research, built with extensive AI assistance (Claude). Not affiliated with or endorsed by DuckDuckGo. This site loads nothing from third parties and runs no analytics.</span>
<ul><li><a href="demo.html">How it works</a></li><li><a href="research.html">Research</a></li><li><a href="compare.html">Compare</a></li><li><a href="proposal.html">Concept</a></li><li><a href="docs.html">Docs</a></li><li><a href="{GH}">GitHub</a></li><li><a href="{RAW}">Raw evidence</a></li></ul></div></footer>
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
TOC = [('question', 'Question'), ('threat', 'Threat model'), ('method', 'Method'), ('versions', 'Versions'), ('results', 'Linux full matrix'), ('pilot', 'macOS browser pilot'), ('trc', 'Tracker Radar Collector'), ('receiver', 'Receiver evidence'), ('compat', 'Compatibility'), ('errors', 'False positives & negatives'), ('perf', 'Performance'), ('unsupported', 'Unsupported'), ('bypasses', 'Known bypasses'), ('privacy', 'Guard privacy'), ('next', 'What’s next'), ('reproduce', 'Reproduce'), ('raw', 'Raw evidence'), ('cases', 'All cases')]
pages['research.html'] = page('research.html', 'Research · Form Guard', 'Research question, threat model, method, measured results, failures and reproduction steps.', f'''
<div class="wrap narrow doc"><div class="pagehead"><span class="eyebrow"><i></i>Engineering evidence</span>
<h1>Research</h1><p class="lede">Everything behind the claims: what was tested, how, what worked, what didn’t, and how to check it yourself. Three separate pieces of evidence: the full Linux matrix (Form Guard on and off), a smaller macOS pilot with real installed browsers, and a Tracker Radar Collector integration.</p>
<ul class="toc scroll">{''.join(f'<li><a href="#{a}">{n}</a></li>' for a, n in TOC)}</ul></div>

<section id="question"><h2>Research question</h2>
<p>Can a browser stop a page from sending what the user typed into an email or phone field, in plain, encoded or hashed form, to any destination the user didn’t choose, <b>without</b> trusting destination blocklists, and without breaking the submissions and site features the user actually wanted?</p></section>

<section id="threat"><h2>Threat model</h2>
<p><b>Adversary:</b> any script on the page, first- or third-party, including scripts served from the site’s own domain. It can read form fields, hash or encode the value, send it with fetch, XHR, sendBeacon, images, redirects, navigations or iframes, and race the user’s submit.</p>
<p><b>In scope:</b> email and phone values typed into form fields; HTTP(S) requests from pages and iframes. Dedicated-worker requests are paused by the same mechanism and one test case was stopped, but worker coverage is not claimed.</p>
<p><b>Out of scope:</b> what the site’s server does after a legitimate submission; WebSocket and WebRTC payloads; keyed or salted hashes, encryption, and values split across requests; other kinds of personal data.</p>
<p><a href="{GH}/blob/main/docs/threat-model.md">Full threat model →</a></p></section>

<section id="method"><h2>Experimental method</h2>
<ul><li><b>Leak Lab</b>: controlled synthetic websites (18 scenario pages, {NCASES} cases) served locally; real hostnames like <code>connect.facebook.net</code> are mapped to local receivers, so nothing reaches the internet.</li>
<li><b>Synthetic identities</b>: a fresh random email and phone number for each run. Ground truth comes from how the pages are built; no real person’s data is used.</li>
<li><b>Receiver-side evidence</b>: a disclosure counts only if a receiving server logged it and its own content check found the value (plain or transformed) in the request.</li>
<li><b>Trusted input</b>: typing and clicks are delivered as real browser input events, and clicks are verified, so submit handlers see genuine user activation.</li>
<li><b>Paired runs</b>: identical scenarios with the guard off and on, {RUNS} runs each. Harness errors: {HERR}.</li></ul></section>

<section id="versions"><h2>Browser and environment (full matrix)</h2>
<dl class="kv"><dt>Browser</dt><dd>{e(BROWSER)}, headless</dd><dt>Platform</dt><dd>{e(META['platform'])}, {e(META['cpu'])}</dd><dt>Runtime</dt><dd>Node {e(META['node'])}</dd><dt>Code</dt><dd>commit <code>{COMMIT}</code>, {DATE}</dd>
<dt>Other browsers</dt><dd>Chrome, Brave (Standard and Aggressive) and DuckDuckGo: macOS pilot only, see <a href="#pilot">below</a>.</dd></dl></section>

<section id="results"><h2>Full matrix results (Linux, Chromium with and without Form Guard)</h2>
<p class="mute small">All {NSCEN} scenarios, {RUNS} runs each, commit <code>{COMMIT}</code>, {DATE}. Form Guard and an unprotected Chromium only; no other browser is in this matrix.</p>
<div class="card my"><div class="result-line"><span class="figure-num g">{LK_ON}/{NLK}</span><p>in-scope leak case-runs delivered with Form Guard ({NLK_CASES} cases × {RUNS} runs; without: {LK_OFF}/{NLK}). With zero deliveries in {NLK} case-runs, a Wilson 95% upper bound would be {UP_LEAK:.1f}%, but it assumes independent observations; runs of related cases in one browser session are correlated, so read it only as a rough bound for this lab, not as a real-world failure probability.</p></div>
<div class="result-line"><span class="figure-num">{LG_ON}/{NLG}</span><p>legitimate case-runs worked with Form Guard ({NLG_CASES} cases × {RUNS} runs; without: {LG_OFF}/{NLG}).</p></div></div>
<p>This is not “100% protection against tracking”. It means none of the in-scope attempts in these {len([c for c in S[ON]['cases'] if c['kind']=='leak'])} controlled cases got through. Real sites will do things these pages don’t.</p>{v1_note}</section>


<section id="pilot"><h2>macOS browser pilot (real installed browsers)</h2>
<p>A smaller, separate experiment on a MacBook Air M1 (macOS 26.5.2), 2 December 2026: the newsletter and phone scenarios only, 11 disclosure cases and 2 legitimate-submission cases, 3 runs per case (33 and 6 case-runs per browser), synthetic identities, receiver-side evidence. It is a pilot, not a general browser comparison.</p>
<div class="scroll" tabindex="0" role="region" aria-label="macOS pilot results"><table class="tbl"><thead><tr><th>Browser and configuration</th><th class=n>Disclosure case-runs stopped (11 cases × 3 runs)</th><th class=n>Legitimate case-runs worked (2 cases × 3 runs)</th></tr></thead><tbody>
<tr><td>Chromium + Form Guard (research build)</td><td class=n>33/33</td><td class=n>6/6</td></tr>
<tr><td>Chromium, no protection (Chrome for Testing 158.0.8127.91)</td><td class=n>0/33</td><td class=n>6/6</td></tr>
<tr><td>Chrome 158.0.8127.89, default settings</td><td class=n>0/33</td><td class=n>6/6</td></tr>
<tr><td>Brave 1.100.59, Shields Standard (default)</td><td class=n>3/33</td><td class=n>6/6</td></tr>
<tr><td>Brave 1.100.59, Shields Aggressive</td><td class=n>12/33</td><td class=n>6/6</td></tr>
<tr><td>DuckDuckGo 1.218.0, default protections (manual)</td><td class=n>0/30 (10 cases × 3 runs; 1 case inconclusive)</td><td class=n>6/6</td></tr>
</tbody></table></div>
<ul><li><b>Same-origin hashed email (S3).</b> A SHA-256 of the typed email sent to the form’s own origin before submission reached the receiver in every run in Chrome, both Brave modes and DuckDuckGo; Form Guard stopped it in every run. Destination lists cannot see this by design; it is not a defect in those browsers.</li>
<li><b>Where other browsers already protect.</b> Brave Standard and Aggressive stopped the known-tracker case (S4). Brave Aggressive also stopped the three first-party collector cases (S2, S7a, S8b), probably through a generic rule on the <code>collect.</code> hostname used by our test page; the rule was not identified.</li>
<li><b>DuckDuckGo’s known-tracker case is inconclusive, not a failure.</b> Its macOS tracker list blocks only specific <code>facebook.net</code> paths (for example <code>fbevents.js</code>), and our receiver path matched none; its rule compiler also needs <code>/</code> right after the host, so the explicit <code>:8443</code> port used in that run would stop even a listed path from matching. The case is excluded from DuckDuckGo’s denominator. A representative re-test (port 443, listed URL) was not run.</li>
<li><b>Exclusions.</b> One Brave Aggressive phone run was excluded (the experimenter typed into the field during automation) and replaced by a single re-run; the original rows are kept.</li>
<li><b>Different conditions.</b> Chrome, Brave and Chromium were automated with fresh profiles; values were entered with one trusted DevTools text-input event and Chrome and Brave ran in visible windows. DuckDuckGo was driven by hand in its normal profile (values entered by the operator following the on-screen protocol), on port 8443, with a temporary hosts-file entry and test certificate, both removed and verified afterwards.</li></ul>
<p><a href="compare.html">Case-by-case comparison</a> · <a href="{GH}/blob/main/docs/browser-benchmark-2026-12-02.md">method and caveats</a> · raw evidence: <a href="{GH}/tree/main/results/2026-12-02-mac-pilot">automated browsers</a>, <a href="{GH}/tree/main/results/2026-12-02-mac-pilot-ddg">DuckDuckGo</a></p></section>

<section id="trc"><h2>Tracker Radar Collector integration</h2>
<p>The matcher also runs as <code>FormLeakCollector</code> in a fork of DuckDuckGo’s open-source Tracker Radar Collector (based on upstream <code>fa45ed0</code>), so a crawler can find pre-submission disclosures on authorised test sites. It is a research fork: not submitted upstream, and Tracker Radar Detector does not read its output.</p>
<dl class="kv"><dt>Implementation</dt><dd><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/collectors/FormLeakCollector.js"><code>collectors/FormLeakCollector.js</code></a>, <a href="https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector/collectors/FormLeak"><code>FormLeak/matcher.js, receivers.js, synthetic.js</code></a>; registered through <code>main.js</code>; three opt-in CLI options</dd>
<dt>Safety</dt><dd>Off by default; types only on allowed test hosts; never submits; unique synthetic identity per crawl; bounded memory; no identifiers, hashes, bodies or query strings in its output</dd>
<dt>Output</dt><dd><code>data.formLeak</code>: identifier kind, receiver relation (same-origin, same-site via the public suffix list, cross-site), known tracker only from a supplied list, transport, transforms, phase; evidence is “identifier transmitted”, not a claim of tracking purpose</dd>
<dt>Tests</dt><dd><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/tests/collectors/formLeakMatcher.test.js">matcher</a> and <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/tests/collectors/FormLeakCollector.test.js">collector</a> unit tests (upstream fake-CDP style); an <a href="https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector/tests/integration">integration test</a> with real Chromium (sandbox enabled) and a receiver-side oracle</dd></dl>
<div class="scroll" tabindex="0" role="region" aria-label="Collector measurements"><table class="tbl"><thead><tr><th>Measurement</th><th class=n>Result</th></tr></thead><tbody>
<tr><td>Fixture disclosures found: 10 cases × 2 concurrent crawls</td><td class=n>20/20 case-runs, 0 false positives</td></tr>
<tr><td>Negative controls (value-free requests)</td><td class=n>0 findings</td></tr>
<tr><td>CLI demonstration (upstream <code>npm run crawl</code>, 1 crawl)</td><td class=n>10/10 receiver-verified cases found</td></tr>
<tr><td>Upstream lint, type-check, mocha (52), unit tests</td><td class=n>no new failures</td></tr>
<tr><td>Upstream integration tests needing a public test site</td><td class=n>5 fail before and after (site unreachable from our sandbox)</td></tr>
<tr><td>Crawl time on a page with a form, opt-in vs off</td><td class=n>5.05–5.15 s vs 1.59–1.60 s</td></tr>
<tr><td>Matcher scan, 2 KB random payloads (Node 24)</td><td class=n>0.09 ms mean per request</td></tr>
<tr><td>Matcher scan, maximal 256 KiB body</td><td class=n>21 ms</td></tr>
</tbody></table></div>
<p>The extra crawl time is mostly a configurable 3-second settle wait. Chromium memory was not measured. Fixture results show the mechanism works and fails safely; they are not a measurement of real websites. Prior work: Leaky Forms (Senol et al., USENIX Security 2022) built a fork of an older version of this crawler with better field detection and more transformations.</p>
<pre tabindex="0"><code>npm run crawl -- -u "http://shop.localhost:8765/leak?run=CLI" -o ./out -d formLeak -f \
  --form-leak-synthetic --form-leak-allowed-hosts "*.localhost" --form-leak-trackers trackers.txt</code></pre>
<p><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/DESIGN.md">Design document</a> · <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/demo-output.json">CLI output</a> · <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/demo-oracle.json">its receiver-side ground truth</a> · <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/integration-report.json">integration report</a></p></section>

<section id="receiver"><h2>Independent receiver-side evidence</h2>
<p>The browser’s own view isn’t trusted to grade itself. Every count above comes from what the receiving servers logged and verified. {'Every delivery was content-verified by the receiver.' if verified_ok else 'Some deliveries could not be content-verified; see summary.md.'} Form Guard’s own log is used only to explain decisions, and it records rules and transformation names, never values.</p>
<pre tabindex="0"><code>{e(off_ev[1]['evidence'])}</code></pre><p class="mute small">One arrival from the unprotected run (synthetic identity; hashes shortened).</p></section>

<section id="compat"><h2>Functional compatibility</h2>
<p>{LG_ON} of {NLG} legitimate runs worked. The failures:</p>
<ul>{''.join(f"<li><code>{e(c['id'])}</code> {e(c['label'])}: <b>{c['ok_runs']}/{c['runs']}</b>. The site sends from a plain button click with no form submit event, so there’s no submission for the guard to authorise. We found no signal that reliably separates the site’s request from a tracker reacting to the same click, so we didn’t weaken the rule to pass the test. <a href='{GH}/blob/main/docs/c11-button-fetch.md'>Analysis and options →</a></li>" for c in broken)}</ul>
<p>Things that do keep working include native submits, script submits after <code>preventDefault</code>, payment iframes, multi-form pages, a third-party form service, SSO with a <code>login_hint</code>, and repeated submissions.</p></section>

<section id="errors"><h2>False positives and false negatives</h2>
<p><b>Functionality failures</b> (legitimate traffic blocked by policy): {NLG - LG_ON} of {NLG} legitimate case-runs, all from the button-fetch case above. These are not matcher false positives: the matcher correctly found the value; the failure is in submission authorisation. <b>Matcher false positives</b> on value-free traffic: 0 in 2,000 randomised noise cases (unit test).</p>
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
<p>The original target of 50 µs for a 10 KB request was <b>missed</b>. Most of the page-load slowdown comes from pausing requests and fetching field state across processes over the DevTools Protocol ({PP['on']['guard_pull_ms_per_request']['median']} ms median per request under a burst). The matcher and policy decision themselves measured in microseconds. We expect a built-in implementation to avoid most of the round-trip cost, but that is a hypothesis: no native version was built or measured. CPU: {e(PM['cpu'])}.</p></section>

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

<section id="next"><h2>Where this research goes next</h2>
<p>Proposed directions, not implemented, in priority order. Nothing here is a measured result. <a href="{GH}/blob/main/docs/roadmap.md">Full roadmap →</a></p>
<div class="rm-grid"><div class="rm card"><span class="chip">Proposed</span><h3>1. Smarter submission authorisation</h3><dl><dt>Today</dt><dd>Button-click fetch sign-ups are blocked (C11, 10/180 legitimate case-runs).</dd><dt>Approach</dt><dd>Declared destinations or per-site exceptions, chosen after observe-mode study of real sign-ups.</dd><dt>Benefit</dt><dd>Modern sign-ups keep working without weaker protection.</dd><dt>Challenge</dt><dd>A tracker reacting to the same click looks like the site.</dd><dt>Success</dt><dd>C11-style flows pass; every lab leak case still reaches 0 receivers.</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>2. Native browser integration</h3><dl><dt>Today</dt><dd>Out-of-process CDP prototype: 182 → 497 ms page load; Chromium only.</dd><dt>Approach</dt><dd>Value registry in the content-scope layer plus native request checks per engine.</dd><dt>Benefit</dt><dd>Protection without noticeable slowdown on every engine.</dd><dt>Challenge</dt><dd>WebKit doesn’t expose request bodies to native code.</dd><dt>Success</dt><dd>Measured overhead on the same pages (near-matcher cost is a hypothesis).</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>3. More transports</h3><dl><dt>Today</dt><dd>WebSocket frames not enforced (A7a); workers not claimed; service workers, WebRTC, same-site iframes untested.</dd><dt>Approach</dt><dd>Frame inspection where possible; new fixtures per transport.</dd><dt>Benefit</dt><dd>Fewer ways around the protection.</dd><dt>Challenge</dt><dd>Frames can’t be paused like requests.</dd><dt>Success</dt><dd>Each transport moves from unsupported to confirmed with receiver evidence.</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>4. Navigation integrity and timeouts</h3><dl><dt>Today</dt><dd>Link rewrite before a click leaks (A8a, 10/10); 250 ms field-state timeout fails open.</dd><dt>Approach</dt><dd>Freeze link targets at pointerdown; fail closed when values are present.</dd><dt>Benefit</dt><dd>Closes the measured bypass and the fail-open path.</dd><dt>Challenge</dt><dd>Legitimate link rewriting and slow pages.</dd><dt>Success</dt><dd>A8a 0/10 with no new functionality failures.</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>5. Tracker Radar Detector signal</h3><dl><dt>Today</dt><dd>Collector findings aren’t read by the detector.</dd><dt>Approach</dt><dd>Per-domain “receives typed identifiers before submission” signal, first parties kept separate.</dd><dt>Benefit</dt><dd>Typed-data receivers found at scale.</dd><dt>Challenge</dt><dd>Observation is not purpose.</dd><dt>Success</dt><dd>Validated against fixture ground truth; maintainer review.</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>6. Real-world and broader validation</h3><dl><dt>Today</dt><dd>Lab pages only; 2-scenario Mac pilot; no memory data; DuckDuckGo S4 inconclusive.</dd><dt>Approach</dt><dd>Authorised observe-mode crawls, independent fixtures, memory profiling, full matrix on other browsers.</dd><dt>Benefit</dt><dd>Evidence about real sites.</dd><dt>Challenge</dt><dd>Ethics, site terms and variability.</dd><dt>Success</dt><dd>Prevalence and breakage rates with intervals.</dd></dl></div><div class="rm card"><span class="chip">Proposed</span><h3>7. More identifiers and information flow</h3><dl><dt>Today</dt><dd>Email and phone only; keyed hashes, splits and partial values missed.</dd><dt>Approach</dt><dd>New identifiers one at a time; partial-value timing; engine information-flow study.</dd><dt>Benefit</dt><dd>Protection for more of what people type.</dd><dt>Challenge</dt><dd>False positives grow with each identifier.</dd><dt>Success</dt><dd>Per-identifier precision and recall; zero matches on value-free noise.</dd></dl></div></div></section>

<section id="reproduce"><h2>Reproduce it</h2>
<p>Needs Node 22.18 or later, Python 3 and a Chromium-based browser. Everything runs locally against synthetic pages.</p>
<pre tabindex="0"><code>git clone {GH}.git && cd form-guard
npm ci
npm test                                  # matcher + policy unit tests
npm run demo                              # live: receivers, unprotected and protected browser
node bench/run.ts --guard off --runs 10   # Leak Lab, all scenarios
node bench/run.ts --guard on  --runs 10
python3 bench/analyse.py results/&lt;dir&gt;     # summary from receiver evidence
npm run privacy                           # R1–R5 privacy regression
# macOS browser pilot (see docs/mac-benchmark.md)
RUNS=3 SCENARIOS=newsletter,phone OUT=results/&lt;date&gt;-mac-pilot ./bench/mac/run-automated.sh
./bench/mac/ddg-run.sh                    # DuckDuckGo, by hand; restores the Mac afterwards</code></pre></section>

<section id="raw"><h2>Raw evidence</h2>
<ul><li><a href="{RAWF}/summary.md">summary.md</a> and <a href="{RAWF}/summary.json">summary.json</a>: per-case counts</li>
<li><a href="{RAWF}/{OFF}.raw-arrivals.jsonl">Receiver log, no protection</a> · <a href="{RAWF}/{ON}.raw-arrivals.jsonl">receiver log, Form Guard</a></li>
<li><a href="{RAWF}/{ON}.guard-log.jsonl">Form Guard decision log</a> (value-free)</li>
<li><a href="{RAWF}/perf-matcher.json">perf-matcher.json</a> · <a href="{RAWF}/perf-pageload.json">perf-pageload.json</a> · <a href="{RAWF}/privacy-regression.json">privacy-regression.json</a></li>
<li>macOS pilot: <a href="{GH}/tree/main/results/2026-12-02-mac-pilot">automated browsers</a> (with <code>exclusions.json</code>) · <a href="{GH}/tree/main/results/2026-12-02-mac-pilot-ddg">DuckDuckGo</a> (with <code>annotations.json</code>)</li></ul>
<p class="mute small">Logs contain only synthetic identities generated for each run.</p></section>

<section id="cases"><h2>All {NCASES} cases</h2>
<p>Per-case numbers with receiver evidence are in the <a href="compare.html">scenario-level comparison</a>: its browser columns are the macOS pilot; for cases outside the pilot, Form Guard and Chromium show this Linux matrix (marked dashed). Groups: 36 leaks that should be stopped (Form Guard: 0 of 36 cases delivered), 18 functions that should keep working (17 of 18 work; C11 doesn’t), 2 unsupported transports (A7a WebSocket delivered; A7b worker stopped but not claimed), 3 allowed by a stated policy rule (A1c, A4c, A5x) and 1 known weakness (A8a).</p></section>
</div>''')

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

# ===== V3 pages =====
def mini_browser(x, y, w, h, inner):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="#fff" stroke="#E4DCD1"/>'
            f'<path d="M{x} {y+14}a14 14 0 0 1 14-14h{w-28}a14 14 0 0 1 14 14v12H{x}z" fill="#F1ECE5"/>'
            f'<circle cx="{x+16}" cy="{y+13}" r="3.5" fill="#D7CDC0"/><circle cx="{x+28}" cy="{y+13}" r="3.5" fill="#D7CDC0"/><circle cx="{x+40}" cy="{y+13}" r="3.5" fill="#D7CDC0"/>{inner}')
FIELD = lambda x, y, w, txt, cls='': f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="30" rx="7" fill="#fff" stroke="#3969EF" stroke-width="1.6"/><text x="{x+9}" y="{y+20}" font-size="12.5" fill="#1F1D1A" font-family="system-ui,sans-serif">{txt}</text>'
COIN = lambda cx, cy, kind: (f'<g><circle cx="{cx}" cy="{cy}" r="21" fill="#DE5833"/><circle cx="{cx}" cy="{cy}" r="21" fill="none" stroke="#fff" stroke-width="3"/>' + {
    'ads': f'<path d="M{cx-9} {cy-3}h5l9-6v18l-9-6h-5z" fill="#fff"/><path d="M{cx-6} {cy+3}l2 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
    'analytics': f'<path d="M{cx-9} {cy+8}v-7M{cx-2} {cy+8}v-14M{cx+5} {cy+8}v-10" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>',
    'collector': f'<ellipse cx="{cx}" cy="{cy-7}" rx="9" ry="3.5" fill="#fff"/><path d="M{cx-9} {cy-7}v13c0 2 4 3.5 9 3.5s9-1.5 9-3.5v-13" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M{cx-9} {cy-1}c0 2 4 3.5 9 3.5s9-1.5 9-3.5" fill="none" stroke="#fff" stroke-width="2.2"/>'}[kind] + '</g>')
SHIELD = lambda cx, cy, s=1: f'<g transform="translate({cx} {cy}) scale({s})"><path d="M0 -22l17 6.5v13c0 13-7.5 21-17 25-9.5-4-17-12-17-25v-13z" fill="#2E8A55"/><path d="M-7.5 1l5.5 5.5 10-10.5" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>'
MAIL = lambda cx, cy: f'<circle cx="{cx}" cy="{cy}" r="26" fill="#E1F2E7"/><rect x="{cx-14}" y="{cy-9}" width="28" height="19" rx="3.5" fill="#fff" stroke="#2E8A55" stroke-width="2.4"/><path d="M{cx-13} {cy-7}l13 9.5 13-9.5" fill="none" stroke="#2E8A55" stroke-width="2.4" stroke-linejoin="round"/>'
PERSON = '''<g transform="translate(34 132)"><path d="M10 330c0-74 22-118 60-118s58 44 60 118z" fill="#E7A33E"/>
<path d="M108 232c26 4 52 12 82 26" fill="none" stroke="#D99530" stroke-width="22" stroke-linecap="round"/><circle cx="196" cy="262" r="11" fill="#E9B48F"/>
<rect x="60" y="176" width="20" height="26" rx="8" fill="#E9B48F"/><circle cx="70" cy="156" r="28" fill="#E9B48F"/>
<path d="M42 154c-2-26 14-42 32-42 20 0 32 14 30 34-8-10-24-16-40-12-10 2-18 10-22 20z" fill="#3B2F2A"/><circle cx="82" cy="160" r="2.6" fill="#3B2F2A"/><path d="M78 172c4 3 9 3 12 0" fill="none" stroke="#3B2F2A" stroke-width="2" stroke-linecap="round"/></g>'''
HERO = f'''<svg class="ha" viewBox="0 0 980 520" role="img" aria-labelledby="ha-t ha-d"><title id="ha-t">Illustrative concept</title>
<desc id="ha-d">A person types a made-up email into a newsletter form. Three copies of the email fly toward an advertising company, an analytics service and a data collector, but a green shield at the edge of the browser stops them. The real signup then travels to the newsletter, which gets a green check.</desc>
<rect x="40" y="250" width="900" height="250" rx="44" fill="#DCEFE3"/>
<path d="M60 500c6-52 40-86 86-96-4 48-38 84-86 96Z" fill="#8CC79C"/><path d="M880 500c-6-44 16-80 50-98 6 42-14 80-50 98Z" fill="#8CC79C"/><path d="M906 500c-14-24-38-40-68-42 10 28 36 42 68 42Z" fill="#A9D6B4"/>
<rect x="200" y="56" width="560" height="384" rx="20" fill="#fff" stroke="#E2D9CD" stroke-width="1.5"/>
<path d="M200 76a20 20 0 0 1 20-20h520a20 20 0 0 1 20 20v26H200z" fill="#F1ECE5"/>
<circle cx="224" cy="79" r="5" fill="#D7CDC0"/><circle cx="241" cy="79" r="5" fill="#D7CDC0"/><circle cx="258" cy="79" r="5" fill="#D7CDC0"/>
<rect x="290" y="68" width="300" height="22" rx="11" fill="#fff"/><text x="306" y="84" font-size="12.5" fill="#6E675F" font-family="system-ui,sans-serif">fernleaf.example/newsletter</text>
<g transform="translate(250 136)"><path d="M0 20c0-12 8-20 21-21-1 13-9 21-21 21Z" fill="#8CC79C"/><path d="M0 20 13 7" stroke="#355B3E" stroke-width="2" stroke-linecap="round"/></g>
<text x="278" y="152" font-size="15" font-weight="700" fill="#355B3E" font-family="system-ui,sans-serif">Fernleaf Supply</text>
<text x="250" y="196" font-size="27" font-weight="600" fill="#1F1D1A" font-family="system-ui,sans-serif" letter-spacing="-.5">Join our newsletter</text>
<rect class="field" x="250" y="222" width="320" height="46" rx="10" fill="#fff" stroke="#D8CFC3" stroke-width="2"/>
<g class="typed"><text x="266" y="251" font-size="16" fill="#1F1D1A" font-family="system-ui,sans-serif">jane@example.test</text></g>
<rect class="caret" x="410" y="234" width="2" height="22" fill="#1F1D1A"/>
<g class="btn-sub"><rect x="250" y="284" width="160" height="44" rx="10" fill="#355B3E"/><text x="330" y="312" text-anchor="middle" font-size="15" font-weight="600" fill="#fff" font-family="system-ui,sans-serif">Subscribe</text></g>
<g class="ok-banner"><rect x="250" y="344" width="230" height="34" rx="8" fill="#E1F2E7"/><text x="266" y="366" font-size="13.5" font-weight="600" fill="#1F6B40" font-family="system-ui,sans-serif">✓ You’re subscribed</text></g>
<rect x="250" y="398" width="300" height="10" rx="5" fill="#F1ECE5"/><rect x="250" y="416" width="200" height="10" rx="5" fill="#F1ECE5"/>
<g class="trail"><path d="M576 238 L756 176" stroke="#DE5833" stroke-width="2.5" stroke-dasharray="5 7" stroke-linecap="round" opacity=".6"/><path d="M576 245 L756 258" stroke="#DE5833" stroke-width="2.5" stroke-dasharray="5 7" stroke-linecap="round" opacity=".6"/><path d="M576 252 L756 340" stroke="#DE5833" stroke-width="2.5" stroke-dasharray="5 7" stroke-linecap="round" opacity=".6"/></g>
<g class="pkt"><circle cx="572" cy="238" r="14" fill="#DE5833"/><text x="572" y="243" text-anchor="middle" font-size="14" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">@</text></g>
<g class="pkt p2"><circle cx="572" cy="238" r="14" fill="#DE5833"/><text x="572" y="243" text-anchor="middle" font-size="14" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">@</text></g>
<g class="pkt p3"><circle cx="572" cy="238" r="14" fill="#DE5833"/><text x="572" y="243" text-anchor="middle" font-size="14" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">@</text></g>
<g class="burst"><circle cx="768" cy="258" r="62" fill="#fff" stroke="#1F1D1A" stroke-width="1.5" opacity=".95"/><circle cx="722" cy="222" r="22" fill="#fff" stroke="#1F1D1A" stroke-width="1.5"/><circle cx="818" cy="300" r="20" fill="#fff" stroke="#1F1D1A" stroke-width="1.5"/>
<path d="M696 170l18 22M840 168l-16 24M700 350l18-20M846 352l-18-20M760 168v-18M676 260h-18" stroke="#1F1D1A" stroke-width="2" stroke-linecap="round"/></g>
<g class="shield">{SHIELD(768, 258, 1.7)}</g>
<g class="coin c1">{COIN(872, 150, 'ads')}</g><text x="872" y="190" text-anchor="middle" font-size="12.5" fill="#6E675F" font-family="system-ui,sans-serif">Advertising</text>
<g class="coin c2">{COIN(884, 262, 'analytics')}</g><text x="884" y="302" text-anchor="middle" font-size="12.5" fill="#6E675F" font-family="system-ui,sans-serif">Analytics</text>
<g class="coin c3">{COIN(868, 372, 'collector')}</g><text x="868" y="412" text-anchor="middle" font-size="12.5" fill="#6E675F" font-family="system-ui,sans-serif">Data collector</text>
{MAIL(830, 40)}<text x="872" y="45" font-size="12.5" font-weight="600" fill="#1F6B40" font-family="system-ui,sans-serif">Newsletter</text>
<g class="done"><circle cx="850" cy="20" r="11" fill="#2E8A55"/><path d="M845 20l4 4 6.5-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>
<g class="env"><rect x="314" y="246" width="34" height="24" rx="4" fill="#2E8A55"/><path d="M316 249l15 10 15-10" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>
{PERSON}
</svg>'''

def scene_svg(n):
    page = FIELD(46, 86, 150, 'jane@example.test') + '<rect x="46" y="124" width="70" height="24" rx="6" fill="#355B3E"/><rect x="46" y="60" width="110" height="10" rx="5" fill="#E8E1D7"/>'
    base = '<svg viewBox="0 0 320 240" aria-hidden="true">' + mini_browser(26, 34, 200, 160, page)
    if n == 1:
        body = '<rect x="187" y="92" width="1.8" height="18" fill="#1F1D1A"/><g transform="translate(232 150)"><circle cx="20" cy="20" r="26" fill="#FFF0C2"/><path d="M8 28l20-20 4 4-20 20H8z" fill="#E7A33E"/><path d="M8 32h24" stroke="#B27A1C" stroke-width="2.4" stroke-linecap="round"/></g>'
    elif n == 2:
        body = ''.join(f'<path d="M198 101 L{x} {y}" stroke="#DE5833" stroke-width="2" stroke-dasharray="4 6"/><circle cx="{(198+x)/2+6}" cy="{(101+y)/2}" r="10" fill="#DE5833"/><text x="{(198+x)/2+6}" y="{(101+y)/2+4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" font-family="system-ui">@</text>' for x, y in [(282, 58), (290, 120), (282, 184)]) + COIN(286, 50, 'ads').replace('r="21"', 'r="15"') + COIN(294, 120, 'analytics').replace('r="21"', 'r="15"') + COIN(286, 190, 'collector').replace('r="21"', 'r="15"')
    else:
        body = ('<path d="M198 101 L238 101" stroke="#DE5833" stroke-width="2" stroke-dasharray="4 6"/>' + SHIELD(252, 112, 1.25) +
                ''.join(COIN(296, y, k).replace('r="21"', 'r="13"') for y, k in [(64, 'ads'), (118, 'analytics'), (172, 'collector')]).replace('#DE5833', '#C9BFB2') +
                '<path d="M120 136 C 150 200, 210 214, 256 206" fill="none" stroke="#2E8A55" stroke-width="2.4"/>' + MAIL(262, 206).replace('r="26"', 'r="18"') +
                '<circle cx="276" cy="190" r="8" fill="#2E8A55"/><path d="M272.5 190l2.6 2.6 4.4-4.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>')
    return base + body + '</svg>'

BAR = lambda lbl, w, val, cls='', vcls='': f'<div class="bar"><span class="lbl">{lbl}</span><span class="track"><span class="fill {cls}" data-w="{w}"></span></span><span class="val {vcls}">{val}</span></div>'

pages['index.html'] = page('index.html', 'Form Guard · You didn’t submit it. They shouldn’t get it.', 'An independent research prototype that stops website scripts from sending the email or phone number you type into a form before you press Submit.', f'''
<section class="hero"><div class="wrap">
<span class="chip"><i></i>Independent research · not affiliated with DuckDuckGo</span>
<h1>You didn’t submit it. They shouldn’t get it.</h1>
<p class="lede">Protecting what you type into everyday website forms.</p>
<div class="actions"><a class="btn primary" href="demo.html">{ico('play')}See how it works</a><a class="btn ghost" href="research.html">Read the research</a></div>
<div class="hero-stage">{HERO}<button class="pause-btn" aria-label="Pause illustration"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3h2v10H5zM9 3h2v10H9z" fill="currentColor"/></svg></button></div>
<p class="caption">Illustrative concept, not a recording. <a href="demo.html">See the recorded experiment →</a></p>
</div></section>

<section class="band"><div class="wrap">
<div class="sec-head"><h2>Submit should mean submit.</h2><p class="lede">Three moments decide where your email ends up.</p></div>
<div class="scenes">
<div class="scene"><div class="art">{scene_svg(1)}</div><span class="n">1</span><h3>You type.</h3><p>Your email sits in a newsletter form.</p></div>
<div class="scene"><div class="art">{scene_svg(2)}</div><span class="n">2</span><h3>They collect.</h3><p>Hidden scripts copy it before you press Submit.</p></div>
<div class="scene"><div class="art">{scene_svg(3)}</div><span class="n">3</span><h3>Form Guard steps in.</h3><p>The copies stop. Your signup still goes through.</p></div>
</div></div></section>

<section><div class="wrap">
<div class="sec-head"><h2>What we measured</h2><p class="lede">Full test matrix: controlled test pages with made-up identities, each scenario {RUNS} times in Chromium on Linux. Other browsers were compared in a smaller macOS pilot: see <a href="compare.html">Compare</a>.</p></div>
<div class="results">
<div class="metric"><h3>Leak attempts that reached a receiver</h3>{BAR('Without Form Guard', '100%', LK_OFF)}{BAR('With Form Guard', '0%', LK_ON, 'g', 'g')}<p class="small mute">Out of {NLK} case-runs each ({NLK_CASES} cases × {RUNS} runs, Linux).</p></div>
<div class="metric"><h3>Site features that still worked</h3>{BAR('Without Form Guard', '100%', f'{LG_OFF}/{NLG}', 'n')}{BAR('With Form Guard', f'{100*LG_ON/NLG:.1f}%', f'{LG_ON}/{NLG}', 'g', 'g')}<p class="small mute">One kind of button-only signup breaks. <a href="research.html#compat">Why →</a></p></div>
</div>
<p class="caption">Lab pages, not real websites. Other browsers: an 11-case macOS pilot, not a general comparison. Only emails and phone numbers typed into forms.</p>
</div></section>

<section class="tight-top"><div class="wrap duo">
<a class="tile" href="proposal.html"><span class="chip warn"><i></i>Concept</span><h3>How it could look in a browser</h3><p>A privacy panel that says what was stopped, in plain words.</p><span class="go">Open the concept →</span></a>
<a class="tile" href="research.html"><span class="chip"><i></i>Evidence</span><h3>Check every number</h3><p>Method, failures, known bypasses and raw logs.</p><span class="go">Read the research →</span></a>
</div></section>''', extra_head='<link rel="stylesheet" href="assets/home.css">', scripts='<script src="assets/home.js"></script>')

RCV_ICON = {
    'news': '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="#E1F2E7"/><rect x="7" y="9.5" width="16" height="11" rx="2" fill="#fff" stroke="#2E8A55" stroke-width="1.8"/><path d="M7.8 10.8l7.2 5.2 7.2-5.2" fill="none" stroke="#2E8A55" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    'ads': '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="#FCE9E1"/><path d="M8 13h4l7-5v14l-7-5H8z" fill="#DE5833"/><path d="M10.5 17.5l1.5 5" stroke="#DE5833" stroke-width="2" stroke-linecap="round"/></svg>',
    'analytics': '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="#FCE9E1"/><path d="M9.5 21v-5M15 21V9M20.5 21v-8" stroke="#DE5833" stroke-width="3" stroke-linecap="round"/></svg>',
    'collector': '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="#FCE9E1"/><ellipse cx="15" cy="9.5" rx="6.5" ry="2.6" fill="#DE5833"/><path d="M8.5 9.5v10c0 1.5 2.9 2.6 6.5 2.6s6.5-1.1 6.5-2.6v-10M8.5 14.5c0 1.5 2.9 2.6 6.5 2.6s6.5-1.1 6.5-2.6" fill="none" stroke="#DE5833" stroke-width="2"/></svg>'}
RCV_NAME = [('news', 'Newsletter service'), ('ads', 'Advertising company'), ('analytics', 'Analytics service'), ('collector', 'Website’s data collector')]
SHIELD_SM = '<svg class="shield" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6.2c0 5.4-3.5 9.2-8 10.8-4.5-1.6-8-5.4-8-10.8V5z" fill="currentColor"/><path d="M8.6 12l2.4 2.4 4.6-4.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
def pane(side, title):
    tiles = ''.join(f'<div class="rc" role="listitem" data-cat="{c}">{RCV_ICON[c]}<b>{n}</b><span class="cnt" aria-label="arrivals">0</span></div>' for c, n in RCV_NAME)
    return (f'<div class="pane" data-side="{side}"><div class="pane-head"><span class="dot"></span>{title}</div>'
            '<div class="mb" aria-hidden="true"><div class="mb-bar"><i></i><i></i><i></i><span class="mb-url">fernleaf.example/newsletter</span></div>'
            '<div class="mb-page"><div class="mb-brand"><svg viewBox="0 0 24 24"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16Z" fill="#8CC79C"/><path d="M4 20 15 9" stroke="#355B3E" stroke-width="2" stroke-linecap="round"/></svg>Fernleaf Supply</div>'
            '<h2>Join our newsletter</h2><div class="fld"></div><div class="sbtn">Subscribe</div><div class="thx">✓ You’re subscribed</div></div></div>'
            f'<div class="edge"><span>Edge of the browser</span>{SHIELD_SM if side == "on" else ""}</div>'
            f'<div class="rcvs" role="list" aria-label="Receivers">{tiles}</div><p class="sum" aria-live="polite"></p></div>')

pages['demo.html'] = page('demo.html', 'See how it works · Form Guard', 'Same email, two outcomes: a replay of one recorded experiment with and without Form Guard.', f'''
<div class="wrap"><div class="demo-head"><h1>Same email. Two outcomes.</h1>
<p class="lede">See what happens before you press Submit.</p>
<span class="chip warn"><i></i>Replay of a recorded experiment. Not active browser protection.</span>
<details class="more about"><summary>About this experiment</summary><div class="in">
<p>Both sides replay one real run of the Leak Lab newsletter scenario, recorded on {DATE} in {e(BROWSER)} (headless, Linux), commit <code>{COMMIT}</code>. The left side shows what the receiving servers logged without protection. The right side shows Form Guard’s own decision log for the same page; that log explains enforcement, while delivery outcomes on every results page come from the receivers.</p>
<p>The email is a made-up test identity, and you can’t type your own here: this page never handles personal information and sends nothing anywhere. The animation timing is stretched so you can follow it; the real requests happened within about 2 seconds.</p>
<p>To run the actual protection on your machine: <code>npm run demo</code>. Method and all {NSCEN} scenarios: <a href="research.html">Research</a>.</p></div></details></div>
<div class="replay-bar"><button class="btn primary" id="play">{ico('play')}<span>Replay</span></button>
<div class="seg" role="group" aria-label="Show side"><button data-side="off" aria-pressed="true">Without</button><button data-side="on" aria-pressed="false">With Form Guard</button></div>
<span class="status" id="status" aria-live="polite">Press Replay to start both recordings together.</span></div>
<div class="duo-demo" data-show="off">{pane('off', 'Without Form Guard')}{pane('on', 'With Form Guard')}</div>
<details class="more"><summary>Inspect every recorded request ({len(off_ev) + len(on_ev)})</summary><div class="in"><div class="ev-cols"><div><h3>Without Form Guard</h3><ol id="ev-off"></ol></div><div><h3>With Form Guard</h3><ol id="ev-on"></ol></div></div></div></details>
<div class="explain"><div><b>Intended submission</b><p>Pressing Subscribe sends this form’s data to this form’s own address.</p></div><div><b>Unintended disclosure</b><p>Any other copy, or one sent before you pressed Subscribe, even hashed.</p></div><div><b>What’s covered</b><p>Emails and phone numbers in website forms. Not searches, chats or other data.</p></div></div>
</div>''', extra_head='<link rel="stylesheet" href="assets/demo.css">', scripts='<script src="assets/demo-data.js"></script><script src="assets/demo.js"></script>')

pages['compare.html'] = page('compare.html', 'Browser comparison · Form Guard', 'Scenario-level results per browser. Untested browsers are marked Not tested.', f'''
<div class="wrap"><div class="pagehead center"><h1>How browsers handle what you type</h1>
<p class="lede narrow">Explore {NCASES} controlled test cases. Cross-browser pilot measurements are available for a representative subset.</p>
<span class="chip warn"><i></i>{UNTESTED_NOTE}</span></div>
<div class="ov-grid" id="overview"></div>
<div id="gaps" class="rows mt20"></div>
<div id="better" class="rows mt20"></div>
<div class="tabs scroll" id="scen-tabs" role="tablist" aria-label="Scenario"></div>
<div class="bsel scroll" id="bsel" role="group" aria-label="Compare Form Guard with"></div>
<div class="legend" aria-label="Legend"><span><span class="si ok"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>Protection confirmed / functionality preserved</span><span><span class="si leak"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></span>Disclosure observed / functionality broken</span><span><span class="si nt"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 8h7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>Not tested</span><span><span class="si uns"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 11.5l7-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>Unsupported</span><span><span class="si inc"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 6.3a2 2 0 1 1 2.7 1.9c-.5.2-.7.5-.7 1v.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="12" r="1.1" fill="currentColor"/></svg></span>Inconclusive</span><span><span class="si pol"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>Allowed by policy</span><span><span class="si ok lx"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>Dashed: from the full Linux matrix (Form Guard and Chromium only; not part of the Mac pilot)</span></div>
<div class="rows" id="scen-rows" role="tabpanel"></div>
<div class="rows"><details class="more"><summary>Full technical matrix ({NCASES} cases)</summary><div class="in" id="matrix"></div></details>
<p class="caption">Browser columns: macOS pilot on an M1 MacBook Air, 2 December 2026, 3 runs per case, real installed browsers (Chrome, Brave Standard and Aggressive automated with fresh profiles; DuckDuckGo by hand in its normal profile, lab on port 8443). Select a case to see each browser’s version, mode, commit and raw receiver evidence. The full {NCASES}-case matrix ({RUNS} runs, Linux) is on the <a href="research.html">Research</a> page. <a href="{GH}/blob/main/docs/browser-benchmark-2026-12-02.md">Method, conditions and caveats →</a></p></div>
<noscript><p class="center">This page needs JavaScript. The same numbers are in <a href="{RAWF}/summary.md">summary.md</a>.</p></noscript>
</div>''', extra_head='<link rel="stylesheet" href="assets/compare.css">', scripts='<script src="assets/compare-data.js"></script><script src="assets/compare.js"></script>')

CK = '<svg class="ck" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="11" fill="#2E8A55"/><path d="M6.5 11.3l3 3 6-6.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
CHEV = '<svg class="chev" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2.5 9.5 7 5 11.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
SHOP_ART = '''<svg viewBox="0 0 360 300" aria-hidden="true"><ellipse cx="180" cy="268" rx="150" ry="16" fill="#CFE3C9"/>
<path d="M120 268c-6-60 4-120 40-150" stroke="#355B3E" stroke-width="4" fill="none"/><path d="M160 118c-40-10-70 10-80 40 34 6 64-6 80-40Z" fill="#8CC79C"/><path d="M150 160c40-20 80-10 96 22-36 14-70 6-96-22Z" fill="#6FB585"/><path d="M134 210c-36-8-62 8-70 34 30 6 56-4 70-34Z" fill="#A9D6B4"/>
<rect x="196" y="190" width="84" height="78" rx="10" fill="#E7A33E"/><rect x="190" y="182" width="96" height="16" rx="6" fill="#D99530"/>
<path d="M238 182c-4-30 10-52 34-58-2 30-14 50-34 58Z" fill="#8CC79C"/><path d="M238 182c-8-22-26-34-48-34 6 22 22 34 48 34Z" fill="#A9D6B4"/></svg>'''
pages['proposal.html'] = page('proposal.html', 'Integration concept · Form Guard', 'A proposed integration concept: what Form Guard could look like inside a privacy-focused browser. Not a DuckDuckGo feature.', f'''
<div class="wrap"><div class="pagehead center"><h1>What it could feel like in a browser</h1>
<p class="lede narrow">Click the shield. One new line in the privacy panel tells you your email stayed yours.</p>
<span class="chip warn"><i></i>Proposed integration concept. Not an existing or implemented DuckDuckGo feature.</span></div>
<div class="cx-wrap"><div class="cx">
<div class="cx-tabs"><span class="dots"><i></i><i></i><i></i></span><span class="cx-tab"><svg viewBox="0 0 24 24"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16Z" fill="#8CC79C"/></svg>Fernleaf Supply</span></div>
<div class="cx-bar"><span class="cx-nav" aria-hidden="true"><svg viewBox="0 0 18 18"><path d="M11 4 6 9l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><svg viewBox="0 0 18 18"><path d="m7 4 5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>
<div class="cx-addr"><button class="shield-btn" aria-expanded="false" aria-controls="pp" aria-label="Privacy protections for this site"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6.2c0 5.4-3.5 9.2-8 10.8-4.5-1.6-8-5.4-8-10.8V5z" fill="currentColor"/><path d="M8.6 12l2.4 2.4 4.6-4.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span>fernleaf.example</span></div></div>
<div class="cx-page" aria-hidden="true"><div class="cx-art">{SHOP_ART}</div><div class="cx-copy"><span class="k">Fernleaf Supply</span><h2>10% off your first order</h2><p>Join the newsletter for seasonal planting tips.</p><div class="cx-fld">jane@example.test</div><div class="cx-sub">Subscribe</div><div class="cx-ok">{CK.replace('class="ck"', '')}You’re subscribed</div></div></div>
</div>
<span class="hint" aria-hidden="true">Click the shield</span>
<div class="pp" id="pp" role="dialog" aria-label="Privacy protections (concept)" hidden>
<div class="pp-top"><div class="pp-badges" aria-hidden="true"><span>{RCV_ICON['ads']}</span><span>{RCV_ICON['analytics']}</span><span>{RCV_ICON['collector']}</span></div>
<div class="site"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16Z" fill="#8CC79C"/></svg>fernleaf.example</div>
<p><b>Your email was protected.</b> Your signup still worked.</p></div>
<ul>
<li><div class="row">{CK}<span class="grow">Secure connection</span></div></li>
<li><div class="row">{CK}<span class="grow">Known trackers blocked</span></div></li>
<li><div class="row">{CK}<span class="grow">Cookies managed</span></div></li>
<li class="fg"><button id="fg-row" aria-expanded="false" aria-controls="fg-detail">{CK}<span class="grow"><b>Form Guard</b><span class="prop">Proposed</span><small>2 unintended sharing attempts stopped</small></span>{CHEV}</button>
<div class="pp-detail" id="fg-detail" hidden><div><span class="si ok"><svg viewBox="0 0 16 16"><path d="M4 8h8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>Analytics service, before you pressed Subscribe</div><div><span class="si ok"><svg viewBox="0 0 16 16"><path d="M4 8h8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></span>The site’s data collector, as a hashed copy</div><div><span class="si ok"><svg viewBox="0 0 16 16"><path d="M3.5 8.3l3 3L12.5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>Newsletter service: your signup was delivered</div></div></li>
</ul><div class="pp-foot">Concept with illustrative numbers · not a shipping interface</div></div>
</div>
<p class="caption cx-label">The other rows are generic placeholders, not copies of any browser’s interface.</p>

<section><div class="sec-head"><h2>Under the hood</h2><p class="lede">Form Guard would sit next to tracker blocking: one checks where requests go, the other checks what they carry.</p></div>
<div class="arch scroll" tabindex="0" role="region" aria-label="Architecture diagram">{ARCH}</div><p class="swipe-hint">Swipe sideways to see the whole diagram.</p>
<details class="more"><summary>Today’s research prototype vs. a production feature</summary><div class="in"><div class="scroll" tabindex="0" role="region" aria-label="Prototype vs production"><table class="tbl"><thead><tr><th>Aspect</th><th>This prototype (research)</th><th>A production implementation</th></tr></thead><tbody>
<tr><td>Where it runs</td><td>An external Node process driving Chromium over the DevTools Protocol</td><td>Inside the browser: content-scope-scripts plus native request hooks</td></tr>
<tr><td>Request interception</td><td>Fetch domain pauses each request across processes</td><td>In-process network interception</td></tr>
<tr><td>Field state</td><td>Pulled from an isolated world on each decision (about {PP['on']['guard_pull_ms_per_request']['median']} ms under load)</td><td>Pushed into shared browser state; microseconds</td></tr>
<tr><td>Failure mode</td><td>Fail-open if field state isn’t available within 250 ms</td><td>Designed fail-closed for pending submits</td></tr>
<tr><td>Coverage</td><td>Chromium only; WebSocket and WebRTC not covered</td><td>Per-platform engines (WebKit, Chromium/WebView2, Android WebView)</td></tr>
<tr><td>Breakage handling</td><td>Local JSON config</td><td>Remote Privacy Configuration, staged rollout, breakage reports</td></tr>
<tr><td>Evidence</td><td>Leak Lab on synthetic pages</td><td>Plus real-site crawls and privacy-respecting breakage reports</td></tr>
</tbody></table></div></div></details>
<details class="more"><summary>How each existing component would be used</summary><div class="in"><ul class="clean">
<li>{ico('check')}<span><b>Tracker Radar / Web Tracking Protections</b> keep deciding which domains may load. Form Guard doesn’t rely on them, because many form leaks go to first-party collectors those lists can’t cover.</span></li>
<li>{ico('check')}<span><b>Content Scope Scripts</b> would host the field observer, in an isolated world the page can’t read.</span></li>
<li>{ico('check')}<span><b>Privacy Configuration</b> would hold the flag, site exceptions and explicitly allowed endpoints.</span></li>
<li>{ico('check')}<span><b>Native network enforcement</b> would run the matcher and policy on each request.</span></li>
<li>{ico('check')}<span><b>Privacy Dashboard</b> would explain what was stopped, per site.</span></li></ul></div></details>
</section>
<section id="tracker-radar"><div class="sec-head"><h2>Discover the leak. Prevent the disclosure.</h2>
<p class="lede">The same matcher, plugged into DuckDuckGo’s open-source Tracker Radar Collector as a new collector, so a crawler can find these disclosures before a browser has to stop them.</p>
<span class="chip warn"><i></i>Research integration in a personal fork. Not a native DuckDuckGo integration, not submitted upstream, and Tracker Radar Detector does not read this data yet.</span></div>
<ol class="pipe" aria-label="How the pieces connect">
<li><b>Controlled test site</b><span>Synthetic email and phone, receivers that verify what they got</span></li>
<li><b>Tracker Radar Collector + FormLeakCollector</b><span>Opt-in: types into fields on allowed test hosts, never submits</span></li>
<li><b>Structured findings</b><span><code>data.formLeak</code>: same-origin, same-site or cross-site receiver, transform, transport. No values stored</span></li>
<li><b>Form Guard prototype</b><span>Stops those disclosures in the browser before submission</span></li></ol>
<div class="pipe-stats">
<div class="card"><b>20 / 20</b><span>fixture disclosures found across two concurrent crawls, 0 false positives (precision 1.0, recall 1.0 on our own test site)</span></div>
<div class="card"><b>0 new failures</b><span>in upstream lint, type-check and test suites; 5 upstream integration tests could not reach their public test site from our sandbox (same in baseline)</span></div>
<div class="card"><b>Off by default</b><span>no listeners, no typing, no output until <code>--form-leak-synthetic</code> and an allowed test host</span></div></div>
<details class="more"><summary>Implementation, tests and how to reproduce</summary><div class="in">
<p>Prior work: Senol et al., <i>Leaky Forms</i> (USENIX Security 2022) built a fork of an older version of this crawler with better field detection and a broader set of hash and encoding checks. What this adds: it runs in today’s collector lifecycle, covers phone numbers, classifies receivers against the page with the public suffix list, keeps identifiers out of the output, and ships with tests whose receivers check the ground truth independently.</p>
<ul class="links">
<li><a href="https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector">Fork branch <code>form-leak-collector</code></a> (based on upstream <code>fa45ed0</code>)</li>
<li><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/collectors/FormLeakCollector.js"><code>collectors/FormLeakCollector.js</code></a> and <a href="https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector/collectors/FormLeak"><code>collectors/FormLeak/</code></a></li>
<li><a href="https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector/tests/integration">Integration test and fixture</a>, <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/tests/collectors/FormLeakCollector.test.js">unit tests</a></li>
<li><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/DESIGN.md">Design document</a>: results, limitations, what is not done</li>
<li><a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/demo-output.json">Real CLI output</a> and its <a href="https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/demo-oracle.json">receiver-side ground truth</a></li></ul>
<pre>npm run crawl -- -u "http://shop.localhost:8765/leak?run=CLI" -o ./out -d formLeak -f \
  --form-leak-synthetic --form-leak-allowed-hosts "*.localhost" --form-leak-trackers trackers.txt</pre>
</div></details>
</section></div>''', extra_head='<link rel="stylesheet" href="assets/concept.css">', scripts='<script src="assets/concept.js"></script>')

DOCS = [('README.md', 'Project overview', 'What was built, how to run it, headline results.'), ('https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/DESIGN.md', 'Tracker Radar Collector: FormLeakCollector', 'Design, implementation, tests, CLI demo and measurements in the research fork.'), ('docs/roadmap.md', 'Where this research goes next', 'Proposed directions, not implemented: limitation, approach, benefit, challenge, success measure.'), ('docs/browser-benchmark-2026-12-02.md', 'macOS browser pilot', 'Chrome, Brave, DuckDuckGo and Form Guard on real installed browsers: results, conditions, caveats.'), ('docs/architecture.md', 'Architecture', 'Observer, matcher, policy rules, CDP plumbing.'),
        ('docs/threat-model.md', 'Threat model', 'Adversary, scope, assumptions and what is out of scope.'), ('docs/limitations.md', 'Limitations', 'Every known gap, with the case that shows it.'),
        ('docs/leakinspector-comparison.md', 'Prior art: LeakInspector', 'How this differs from the Leaky Forms extension.'), ('docs/mac-benchmark.md', 'macOS benchmark protocol', 'Step-by-step runs for Chrome, Brave and DuckDuckGo.'),
        ('docs/c11-button-fetch.md', 'Button-click signups (C11)', 'Why this failure is kept, and what could fix it.'), ('docs/review.md', 'Sceptical review', 'An adversarial read of the project’s own claims.'), ('READINESS.md', 'Readiness report', 'What is ready to show, what isn’t, and why.'),
        ('reference-tests/form-guard/tests.json', 'Reference tests', 'Shared matcher test vectors, in the style of DuckDuckGo’s privacy-reference-tests.')]
pages['docs.html'] = page('docs.html', 'Documentation · Form Guard', 'Architecture, threat model, limitations, benchmark protocol and reviews.', f'''
<div class="wrap"><div class="pagehead"><span class="eyebrow"><i></i>Documentation</span><h1>Documentation</h1>
<p class="lede">The written record of how Form Guard works and where it falls short. All documents live in the source repository.</p></div>
<div class="doclist">{''.join(f'<a href="{p if p.startswith("https://") else GH + "/blob/main/" + p}"><b>{e(t)}</b><span>{e(d)}</span></a>' for p, t, d in DOCS)}</div>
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
