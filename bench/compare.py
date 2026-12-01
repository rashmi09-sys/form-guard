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
            n = c['runs']; x = c['ok_runs'] if c['kind'] == 'legit' else c['delivered_runs']
            cases[k][col] = f"{x}/{n}"
L = ['| Scenario | Case | Kind | What | ' + ' | '.join(cols) + ' |', '| --- | --- | --- | --- | ' + ' | '.join('---' for _ in cols) + ' |']
for (sc, cid), v in cases.items():
    L.append(f"| {sc} | {cid} | {v['kind']} | {v['label']} | " + ' | '.join(v.get(c, '—') for c in cols) + ' |')
md = '# Cross-browser comparison\n\nCells: leak/unsupported/policy/residual = runs where the identifier reached the receiver; legit = runs delivered as expected.\n\n' + '\n'.join(L) + '\n'
open(os.path.join(sys.argv[1], 'comparison.md'), 'w').write(md); print(md)
