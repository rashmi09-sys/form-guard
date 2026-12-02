"""Cross-browser table from one or more results directories (receiver evidence only).
Usage: python3 bench/compare.py results/<dir> [results/<dir> ...]  → prints Markdown, writes comparison.md in the first dir."""
import json, sys, os
cols, cases = [], {}
for d in sys.argv[1:]:
    s = json.load(open(os.path.join(d, 'summary.json')))
    for tag, v in s.items():
        col = f"{tag} ({v['meta']['browser']})"; cols.append(col)
        for c in v['cases']:
            k = (c['scenario'], c['id']); cases.setdefault(k, {'kind': c['kind'], 'label': c['label']})
            n = c['runs']; x = c['ok_runs'] if c['kind'] == 'legit' else c['delivered_runs']; inc = c.get('inconclusive_runs', 0)
            cases[k][col] = f"{x}/{n}" + (f" (+{inc} inconclusive)" if inc else '') + (' **INCONCLUSIVE (see annotations.json)**' if c.get('status') == 'inconclusive' else '')
            cases[k][col + '#'] = (x, n) if c.get('status') != 'inconclusive' else (0, 0)
L = ['| Scenario | Case | Kind | What | ' + ' | '.join(cols) + ' |', '| --- | --- | --- | --- | ' + ' | '.join('---' for _ in cols) + ' |']
for (sc, cid), v in cases.items():
    L.append(f"| {sc} | {cid} | {v['kind']} | {v['label']} | " + ' | '.join(v.get(c, '—') for c in cols) + ' |')
md = '# Cross-browser comparison\n\nCells: leak/unsupported/policy/residual = runs where the identifier reached the receiver; legit = runs delivered as expected. Denominators count valid runs only; inconclusive runs (harness errors or listed in exclusions.json) are shown separately.\n\n' + '\n'.join(L) + '\n'
# Known-tracker check: S4 sends to connect.facebook.net. If a 'brave' or 'duckduckgo' column shows
# S4 delivered in every run, do NOT invalidate it automatically: check list readiness
# independently and whether S4 is representative for that browser's list (it may be a real gap).
s4 = cases.get(('newsletter', 'S4'), {})
warn = [c for c in cols if any(k in c for k in ('brave', 'duckduckgo')) and (c + '#') in s4 and s4[c + '#'][1] > 0 and s4[c + '#'][0] == s4[c + '#'][1]]
if warn: md += '\n**Canary warning:** S4 (known tracker hostname) reached the receiver in every run for: ' + ', '.join(warn) + '. Check list readiness independently and whether S4 is representative for that browser before interpreting it; this alone does not invalidate the column.\n'
open(os.path.join(sys.argv[1], 'comparison.md'), 'w').write(md); print(md)
