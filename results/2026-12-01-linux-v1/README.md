# Results: 2026-12-01, Linux, Chrome for Testing 158.0.8127.88 (headless)

Produced by `RUNS=10 ./bench/linux-matrix.sh` at commit `dbef688`. Meta files say `+dirty` because `packages/leak-lab/static/dashboard.html` (used only by the live demo, never by the benchmark) was edited while the matrix ran. No code exercised by the benchmark differed from `dbef688`.

| File | What |
| --- | --- |
| `chrome-cft-guard-{off,on}.jsonl` | one row per scenario run: per-case deliveries recorded by the receivers |
| `*.raw-arrivals.jsonl` | every request that arrived (synthetic identifiers only; bodies truncated to 2 KB) |
| `chrome-cft-guard-on.guard-log.jsonl` | the guard's own value-free decision log (never used for scoring) |
| `summary.md`, `summary.json` | `python3 bench/analyse.py` output |
| `privacy-regression.json` | R1–R5 |
| `perf-matcher.json`, `perf-pageload.json` | performance |

## Notes on this run

- **Oracle bug, fixed afterwards:** case C8 (the FC3 email-availability check) shows `verified_runs = 0` in `summary.json` because the oracle looked up C8's expected value incorrectly. Delivery counts are unaffected. Re-verified offline from `chrome-cft-guard-on.raw-arrivals.jsonl`: 10/10 C8 arrivals contain the synthetic email in plaintext. Fixed in the commit that adds this note.
- **Matcher performance missed its target.** The spec's budget was < 50 µs median to scan a 10 KB body with 4 protected values; measured 186 µs (p95 228 µs). Optimisation (single-pass multi-pattern matching) is open work.
- **CDP overhead is prototype-only and large:** page-load median 202 ms without, 536 ms with the guard (120-resource page, 30 runs each), because every request is paused and resolved over the DevTools Protocol.
- An earlier 10-run matrix was discarded before analysis was published: it ran before two harness fixes (the `immediate` scenario's typing check; dropped clicks into out-of-process iframes). See the commit message of `dbef688`.
