# Readiness report

Date: 1 December 2026 · Code: commit `024e3e0` (measured) plus documentation commits after it.

## Verdict

**Ready to share as an engineering work sample. Not yet ready for a competitive pitch to DuckDuckGo leadership.**

- **Engineering work sample (ready once the repo is public):** the mechanism works in a real browser; the evidence comes from the receivers, is reproducible and has an independent oracle; failures, residuals and test bugs are documented, not hidden; and there is a privacy self-test.
- **Competitive pitch (not ready):** the central question, *do DuckDuckGo and Brave already stop these disclosures?*, is **unanswered**. They have not been measured. Presenting before that invites the first question we cannot answer. Run `docs/mac-benchmark.md` first.

## Measured results (Linux, Chrome for Testing 158.0.8127.88 headless, 10 runs per scenario)

| | Without Form Guard | With Form Guard |
| --- | --- | --- |
| In-scope leak case-runs reaching a receiver (36 cases) | 360/360 | **0/360** |
| Legitimate case-runs working (18 cases) | 180/180 | 170/180 (C11 only) |
| Policy-allowed cases reaching their receiver (A1c, A4c, A5x) | 30/30 | 30/30 (by design) |
| Unsupported: WebSocket frames (A7a) | 10/10 | 10/10 |
| Residual: link rewritten before click (A8a) | 10/10 | 10/10 |
| Harness errors | 0 | 0 |

- **Privacy regression R1–R5:** all passed (no identifier or any of 396 variants in guard logs, output or errors; value-free log schema; registry emptied after navigation; observer invisible to the page; no network APIs in guard code).
- **Unit, reference and differential tests:** 51 passing.
  - 29 reference cases are generated independently in Python.
  - The differential fuzz test covers 3,000 cases with 0 misses against the reference scanner, plus 2,000 noise cases with 0 false positives.
- **Performance:**
  - Matcher: 130 µs median for a realistic 10 KB body with 4 values (reference 258 µs); 15 µs at ≤ 1 KB. **The 50 µs target is missed at 10 KB.**
  - The guard's decision takes 6 µs per request (28 µs with values).
  - Prototype page-load overhead is 182 → 497 ms (CDP, prototype-only).

## What changed in this round

| Item | Before | After | Evidence |
| --- | --- | --- | --- |
| SSO `login_hint` navigation | Blocked (C9 0/10) | Works (C9 10/10) via P6, user-clicked links only | `sso`; script navigation A8b still blocked |
| Same-endpoint race | Site's submission broken (C2s 0/10) | Works (C2s 10/10); FC1 now authorises a recipient for 5 s | New negatives A1d and A5y stay blocked |
| Plaintext and hash in one request | Seen as plaintext only | All matches reported; blocked | Unit and policy tests |
| Custom header names | Not scanned | Scanned | T3 |
| `<input type=text name=email/phone>` | Not protected | Protected | T1, T2 |
| Matcher | 186–258 µs per 10 KB, first match only | 105–130 µs, all matches, recursive decoding | perf-matcher.json, differential test |

## Unresolved issues (do not hide these)

1. **C11, the compatibility gap (high).** Sites that send with `fetch()` from a plain button click, without a `<form>` submit event, are blocked. This is probably common in single-page apps. Fixing it needs a weaker authorisation signal and real-site observe-mode data first.
2. **A8a, the link-rewrite residual (medium).** A script that rewrites a link on `mousedown` can carry a plaintext value through the user's navigation.
3. **No real-website measurement (high).** All scenarios are synthetic pages written by the same author as the guard, so breakage and coverage on real sites are unknown.
4. **No competitor measurement (high for the pitch).** DuckDuckGo, Brave and branded Chrome are not yet run.
5. **Prototype architecture.** Chromium over CDP only. The pull adds latency and has a fail-open timeout path (not observed). Same-site child iframes are untested. WebSocket frames and WebRTC are not covered.
6. **Matcher misses its 10 KB target.** It is 2× faster than the reference but still about 130 µs.
7. **Out of scope by design.** Server-side forwarding, keyed or salted hashes, encryption and split values.

## URLs

- **Results page (recorded evidence, not an active protection):** https://form-guard-bittercandy-tokens.vercel.app/
- **GitHub:** https://github.com/rashmi09-sys/form-guard (pending: the empty repository must be created by the owner; then the full history is pushed)
- **Live demo:** local only, `npm run demo` (real network-level enforcement in Chromium)

## Recommended next steps, in order

1. Create the GitHub repo and push.
2. Run the macOS benchmark (Chrome, Brave Standard and Aggressive, DuckDuckGo, Chrome for Testing ± Form Guard) and commit the results.
3. Only then decide the pitch. If DuckDuckGo or Brave already block most cases, the honest story becomes "the residual they miss" (first-party collectors and unknown destinations), with numbers.
4. Address C11 with an observe-mode study on a small set of real sign-up flows (synthetic identities only).
