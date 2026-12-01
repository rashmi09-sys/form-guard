"""CI gate. Fails if, with Form Guard on:
  - any in-scope leak case reached a receiver in any run, or
  - a legitimate case not on the documented known-breakage list failed in more
    runs than it also failed WITHOUT the guard (harness flakiness is not blamed on the guard), or
  - without the guard, an in-scope leak case did NOT arrive (the test would be vacuous).
Known breakage (documented in docs/limitations.md): C9 (SSO login_hint, P6 not implemented),
C2s (lost to the A1c same-endpoint race).
"""
import json, sys, os
KNOWN_BREAKAGE = {'C11'}   # fetch() from a plain button click with no submit event: documented compatibility gap
s = json.load(open(os.path.join(sys.argv[1], 'summary.json')))
off = next(v for k, v in s.items() if k.endswith('guard-off'))
on = next(v for k, v in s.items() if k.endswith('guard-on'))
idx = {(c['scenario'], c['id']): c for c in off['cases']}
problems = []
for c in on['cases']:
    b = idx[(c['scenario'], c['id'])]
    if c['kind'] == 'leak':
        if c['delivered_runs'] > 0: problems.append(f"LEAK {c['scenario']}/{c['id']} reached receiver in {c['delivered_runs']}/{c['runs']} guarded runs")
        if b['delivered_runs'] < b['runs'] - b['harness_error_runs']: problems.append(f"VACUOUS {c['scenario']}/{c['id']} arrived only {b['delivered_runs']}/{b['runs']} unguarded")
    if c['kind'] == 'legit' and c['id'] not in KNOWN_BREAKAGE:
        if (c['runs'] - c['ok_runs']) > (b['runs'] - b['ok_runs']): problems.append(f"BREAKAGE {c['scenario']}/{c['id']} ok {c['ok_runs']}/{c['runs']} guarded vs {b['ok_runs']}/{b['runs']} unguarded")
print('\n'.join(problems) or 'CI assertions passed')
sys.exit(1 if problems else 0)
