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
# Blocklist canary: S4 sends to connect.facebook.net (a known tracker). A browser whose
# tracker blocklist is active should stop it; if a 'brave' or 'duckduckgo' column shows
# S4 delivered in every run, its lists were probably not loaded: treat that run as invalid.
warn = [c for c in cols if any(k in c for k in ('brave', 'duckduckgo')) and cases.get(('newsletter', 'S4'), {}).get(c, '').split('/')[0] == cases.get(('newsletter', 'S4'), {}).get(c, '/').split('/')[-1]]
if warn: md += '\n**Canary warning:** S4 (known tracker hostname) reached the receiver in every run for: ' + ', '.join(warn) + '. Check that the browser\'s blocklists were active before using these columns.\n'
open(os.path.join(sys.argv[1], 'comparison.md'), 'w').write(md); print(md)
