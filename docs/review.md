# Sceptical engineering review

Written from the position of a senior privacy engineer reviewing this repository for adoption. Every item is either **fixed** (with the evidence that it's fixed), **mitigated**, or **open**. Nothing here is hidden from the results.

## Correctness of the protection

| # | Concern | Severity | Status | Evidence / note |
| --- | --- | --- | --- | --- |
| 1 | Matcher stopped at the first match per field, so a request with plaintext *and* a hashed copy looked "plaintext only" to the submission rule | High | **Fixed** | Indexed scanner reports all matches; unit test `reports ALL matches`; policy test `plaintext AND a hashed copy is blocked` |
| 2 | One-request submission authorisation could be consumed by a tracker copy to the same endpoint, breaking the site (A1c/C2s) | Medium (availability) | **Fixed** by redefining FC1 as a 5 s *recipient* authorisation | `race-same-endpoint` scenario; new negative cases A1d (same path, other origin) and A5y (after window) must stay blocked |
| 3 | Legitimate SSO `login_hint` navigation blocked (C9) | Medium (breakage) | **Fixed** (P6), with a measured residual | `sso` C9 delivered; A8b (script navigation) blocked; **A8a (link rewritten before click) leaks**, documented |
| 4 | P6 first version captured the link's href before the site's click handler set the final URL | High (P6 non-functional) | **Fixed** (bubble-phase capture) | Found by Leak Lab, not by unit tests; regression covered by `sso` |
| 5 | Values in custom request headers (non `X-*`) were not scanned | High (bypass) | **Fixed** | Unit test; Leak Lab T3 |
| 6 | `<input type=text name=email>` not protected | High (coverage on real sites) | **Fixed** (value-shape + name hints) | Leak Lab T1/T2 |
| 7 | Sites that POST with `fetch()` from a button click without a form `submit` event get **blocked** | **High (compatibility)** | **Open** | `button-fetch` C11 blocked in every guarded run. Probably common in single-page apps. Any fix needs a weaker authorisation signal (user activation + data shape); needs real-site observe-mode data first |
| 8 | Pull timeout (250 ms) falls back to pushed history only (fail-open for a same-tick race) | Medium | **Open** | Not observed in any run; a production in-page implementation would not need a pull |
| 9 | Same-site (same-process) child iframes: values attributed to the session's main frame; pull only reads main frames | Medium | **Open** | Not tested; cross-site iframes are tested (A4a/b/c) |
| 10 | Uninspectable bodies fail closed when values exist (e.g. streaming uploads) | Low–Medium (breakage) | By design | A6f blocked; real-site impact unmeasured |
| 11 | WebSocket frames, WebRTC, service-worker requests not covered | Medium | **Open**, reported | A7a reaches the receiver with the guard on; never counted as protected |
| 12 | Keyed/salted hashes, encryption, value splitting defeat matching | Inherent | **Out of scope** | Reference tests assert these are *not* matched |
| 13 | Server-side forwarding after the legitimate submission | Inherent | **Out of scope** | No browser can observe it |

## Race conditions

- **Same-tick send:** handled by pulling field state while the request is paused, plus push history (A2a/A2b blocked in every guarded run). See #8 for the timeout fallback.
- **Submit event vs. submission request ordering:** the pull also returns submit records not yet pushed, so the authorisation exists at decision time.
- **Unload beacons after navigation:** a 10 s grace keeps the previous document's values matchable. Measured indirectly (S7 post-submit beacons blocked).
- **Concurrent requests:** decisions are independent per paused request; 20 concurrent leaks blocked (A5).

## Privacy of the guard itself

- Values live only in process memory; registry cleared after navigation plus grace (R3).
- Log schema has no values, URLs or paths (R1, R4); the CI privacy regression greps for every value *and every recognised variant* (396 needles).
- The observer runs in an isolated world; page scripts can't read or call it (R5).
- **Open:** the in-memory index cache keys on object identity and holds variant strings (hashes of values) until evicted (64 entries). That's acceptable for a research process, but a production design should zeroise on navigation.
- Chromium itself stores typed values (autofill "Web Data", session restore). That's outside Form Guard's control and is reported.

## Performance

- **Algorithm:** a median 21 µs per request without protected values in the request, and 39 µs with values (in-guard measurement, 120-resource page). Matcher micro-benchmarks: 5–12 µs for requests ≤ 1 KB; **105 µs for a realistic 10 KB analytics body with 4 values: misses the 50 µs target**, though 1.9× faster than the reference scanner. Adversarial digit-heavy 10 KB bodies: 136 µs, *slower* than the reference's 106 µs, because the indexed scanner decodes more layers and reports every match.
- **Prototype transport:** each request costs about 2.7 ms in the guard. Roughly half is the pull (about 1.4 ms) and the rest is DevTools Protocol pause/resume. Page load on a 120-resource page goes from about 0.2 s to about 0.5–0.6 s. **This is the research instrument's cost, not the algorithm's.**

## Test integrity

- The receiver oracle is independent of the matcher: ground truth comes from per-run random receiver tokens, plus a server-side content check computed with Node's crypto, not with the matcher.
- Reference vectors are generated by a separate Python implementation (`tools/gen_reference_tests.py`); CI checks they're reproducible.
- Differential fuzz: the indexed scanner vs the reference scanner, 3,000 seeded cases (0 misses) plus 2,000 noise cases (0 false positives).
- Scenario reclassifications are recorded in commit messages and the results README: A1c and A5x moved from `residual`/`leak` to `policy` when FC1 changed to a recipient authorisation. New negative cases were added *at the same time* so the change can't hide a regression.
- Harness defects found and fixed: dropped clicks into out-of-process iframes, a typing check that misfired when a tracker cleared the field, an oracle content-check bug (C8), and a ~5 s input stall from a background tab. All are documented in commits; earlier result sets are kept as `results/*-v1`.
- **Weakness:** all scenarios are synthetic pages written by the same author as the guard. Real-site behaviour (breakage, coverage) is **unmeasured**.

## Compatibility and maintainability

- Chromium-only research instrumentation over CDP. Nothing runs in WebKit/Gecko or in DuckDuckGo's apps.
- Config follows privacy-configuration's feature shape (`state`, `exceptions`, `settings`); reference tests follow privacy-reference-tests' layout.
- Code size is small (matcher about 450 lines, guard about 300, policy about 110). Node ≥ 22.18 runs TypeScript directly; the only runtime dependency is `ws` (Leak Lab only).

## Verdict

Reported in `READINESS.md` together with the final measured numbers.
