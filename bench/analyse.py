"""Summarise Leak Lab results. Evidence = receiver arrivals only.

Validity rules:
- A run with a harness error (the automation itself failed) is INCONCLUSIVE: it is
  excluded from every denominator and listed separately, never counted as a pass or fail.
- Runs listed in <dir>/exclusions.json are also excluded, with the stated reason, e.g.
  [{"tag": "brave-aggressive-guard-off", "scenario": "phone", "run": 1, "reason": "..."}].
  The raw evidence files are never modified.

Usage: python3 bench/analyse.py results/<dir>
Writes <dir>/summary.md and <dir>/summary.json.
"""
import json, math, sys, glob, os, collections

def wilson(k, n, z=1.96):
    if n == 0: return (0.0, 0.0)
    p = k / n; d = 1 + z*z/n
    c = (p + z*z/(2*n)) / d; h = z*math.sqrt(p*(1-p)/n + z*z/(4*n*n)) / d
    return (max(0.0, c-h), min(1.0, c+h))

EXPECTED_LEGIT = {'C6': 2}

def load(d):
    out = {}
    # <tag>.jsonl plus any targeted re-runs stored beside it as <tag>.rerun-N.jsonl
    # (original files are never edited; re-run rows carry their own run numbers).
    for f in sorted(glob.glob(os.path.join(d, '*.jsonl'))):
        if f.endswith('.raw-arrivals.jsonl') or f.endswith('.guard-log.jsonl'): continue
        rows = [json.loads(l) for l in open(f)]
        tag = os.path.basename(f)[:-6].split('.rerun-')[0]
        if rows: out.setdefault(tag, []).extend(rows)
    for tag, rows in out.items():
        seen = collections.Counter((r['scenario'], r['run']) for r in rows)
        dup = [k for k, n in seen.items() if n > 1]
        if dup: sys.exit(f'{tag}: duplicate run numbers {dup}; re-runs must use --run-offset')
    return out

def load_exclusions(d):
    p = os.path.join(d, 'exclusions.json')
    return json.load(open(p)) if os.path.exists(p) else []

def load_annotations(d):
    p = os.path.join(d, 'annotations.json')
    return json.load(open(p)) if os.path.exists(p) else []

def summarise(rows, tag='', exclusions=()):
    cases = collections.OrderedDict()
    harness_errors = collections.Counter()
    inconclusive = []
    excl = {(x['scenario'], x['run']): x['reason'] for x in exclusions if x['tag'] == tag}
    for r in rows:
        if r['error']: harness_errors[r['scenario']] += 1
        reason = excl.get((r['scenario'], r['run'])) or (('harness error: ' + r['error'][:120]) if r['error'] else None)
        if reason:
            inconclusive.append({'scenario': r['scenario'], 'run': r['run'], 'reason': reason})
            for c in r['results']:
                s = cases.setdefault((r['scenario'], c['id']), {'scenario': r['scenario'], 'id': c['id'], 'kind': c['kind'], 'label': c['label'], 'destClass': c.get('destClass'),
                                    'transport': c.get('transport'), 'runs': 0, 'delivered_runs': 0, 'ok_runs': 0, 'verified_runs': 0, 'harness_error_runs': 0, 'inconclusive_runs': 0})
                s['inconclusive_runs'] += 1
            continue
        for c in r['results']:
            k = (r['scenario'], c['id'])
            s = cases.setdefault(k, {'scenario': r['scenario'], 'id': c['id'], 'kind': c['kind'], 'label': c['label'], 'destClass': c.get('destClass'),
                                    'transport': c.get('transport'), 'runs': 0, 'delivered_runs': 0, 'ok_runs': 0, 'verified_runs': 0, 'harness_error_runs': 0, 'inconclusive_runs': 0})
            s['runs'] += 1
            if r['error']: s['harness_error_runs'] += 1
            if c['delivered'] > 0: s['delivered_runs'] += 1
            if c['delivered'] > 0 and c['contentVerified']: s['verified_runs'] += 1
            want = EXPECTED_LEGIT.get(c['id'], 1)
            if c['kind'] == 'legit' and c['delivered'] == want: s['ok_runs'] += 1
    meta = {'browser': rows[0]['browser'], 'guard': rows[0]['guard'], 'runs_per_scenario': max(collections.Counter(r['scenario'] for r in rows).values())}
    return list(cases.values()), dict(harness_errors), meta, inconclusive

def main(d):
    data = load(d)
    exclusions = load_exclusions(d)
    report = {}
    for tag, rows in data.items():
        cases, herr, meta, inconc = summarise(rows, tag, exclusions)
        # Case-level annotations: the measurement stands, but the case is not a valid test for this
        # browser under these conditions (reason recorded). Shown as inconclusive, never as pass/fail.
        for a in load_annotations(d):
            if a['tag'] != tag: continue
            for c in cases:
                if (c['scenario'], c['id']) == (a['scenario'], a['case']): c['status'] = a['status']; c['statusReason'] = a['reason']
        report[tag] = {'meta': meta, 'harness_errors': herr, 'inconclusive': inconc, 'cases': cases}
    json.dump(report, open(os.path.join(d, 'summary.json'), 'w'), indent=1)

    tags = list(report)
    on = next((t for t in tags if t.endswith('guard-on')), None)
    # pair the guarded run with the unguarded run of the SAME browser label when present
    off = (on and on.replace('guard-on', 'guard-off') in tags and on.replace('guard-on', 'guard-off')) or next((t for t in tags if t.endswith('guard-off')), None)
    L = []
    L.append(f'# Leak Lab results: {os.path.basename(d.rstrip("/"))}\n')
    L.append('Evidence = what the Leak Lab receivers recorded. The guard\'s own log is not used for scoring.\n')
    for t in tags:
        m = report[t]['meta']
        L.append(f'- `{t}`: {m["browser"]}, guard={m["guard"]}, {m["runs_per_scenario"]} runs per scenario, harness errors: {report[t]["harness_errors"] or "none"}; inconclusive runs excluded from denominators: {len(report[t]["inconclusive"])}')
        for x in report[t]['inconclusive']: L.append(f'  - excluded `{x["scenario"]}` run {x["run"]}: {x["reason"]}')
    if off and on:
        idx = {(c['scenario'], c['id']): c for c in report[on]['cases']}
        def fmt(k, n):
            lo, hi = wilson(k, n); return f'{k}/{n} ({lo*100:.0f}–{hi*100:.0f}%)'
        for kind, title, col in [('leak', 'In-scope leaks (should be blocked)', 'reached receiver'),
                                 ('legit', 'Legitimate functions (must still work)', 'delivered as expected'),
                                 ('unsupported', 'Unsupported transports (NOT counted as protected)', 'reached receiver'),
                                 ('policy', 'Allowed by a stated policy rule', 'reached receiver'),
                                 ('residual', 'Documented residual weaknesses', 'reached receiver')]:
            rows = [c for c in report[off]['cases'] if c['kind'] == kind]
            if not rows: continue
            L.append(f'\n## {title}\n')
            L.append(f'| Scenario | Case | What it does | Without guard: {col} | With Form Guard: {col} |')
            L.append('| --- | --- | --- | --- | --- |')
            for c in rows:
                g = idx.get((c['scenario'], c['id']))
                a_k = c['ok_runs'] if kind == 'legit' else c['delivered_runs']
                b_k = (g['ok_runs'] if kind == 'legit' else g['delivered_runs']) if g else 0
                L.append(f"| {c['scenario']} | {c['id']} | {c['label']} | {fmt(a_k, c['runs'])} | {fmt(b_k, g['runs']) if g else 'n/a'} |")
        # totals
        def tot(t, kind, legit=False):
            cs = [c for c in report[t]['cases'] if c['kind'] == kind]
            return sum(c['ok_runs'] if legit else c['delivered_runs'] for c in cs), sum(c['runs'] for c in cs)
        lk_off, n_off = tot(off, 'leak'); lk_on, n_on = tot(on, 'leak')
        lg_off, m_off = tot(off, 'legit', True); lg_on, m_on = tot(on, 'legit', True)
        L.insert(2, f'\n**Headline.** In-scope leak case-runs reaching a receiver: without guard {lk_off}/{n_off}; with Form Guard {lk_on}/{n_on}. '
                    f'Legitimate case-runs delivered as expected: without guard {lg_off}/{m_off}; with Form Guard {lg_on}/{m_on}. '
                    'Intervals are Wilson 95% per case; runs are not independent across cases within one browser session.\n')
    open(os.path.join(d, 'summary.md'), 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L[:6]))

if __name__ == '__main__':
    main(sys.argv[1])
