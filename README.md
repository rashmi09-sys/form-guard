# Form Guard

**Submit should mean submit. Your browser should protect what you type, not just where you browse.**

Form Guard is a research prototype. It blocks outgoing requests that carry an **email address or phone number the user typed**, in plain, hashed or encoded form, *before or beyond* the one submission the user made. It applies whether the receiver is an unknown third party, a known tracker, or **the site's own collector**.

It has two independent halves:

- **Leak Lab**: synthetic websites, synthetic identifiers, and HTTPS/WebSocket receivers that record what *actually arrives*. It measures any browser and never uses Form Guard's code.
- **Form Guard**: real enforcement in real Chromium, pausing every request in the network stack over the DevTools Protocol. This is **research instrumentation**, not a shipping browser feature. `docs/architecture.md` describes how a production version would differ.

> Independent research. Not affiliated with or endorsed by DuckDuckGo. Synthetic identifiers and controlled local sites only; no public website was crawled.

![Live demo: same page, same synthetic email, without and with Form Guard](docs/demo-screenshot.png)

<!-- RESULTS:START -->
## Measured results (Linux, Chrome for Testing 158, headless, 10 runs × 18 scenarios, commit `024e3e0`)

Evidence is what the Leak Lab receivers recorded ([summary](results/2026-12-01-linux-v2/summary.md), [notes](results/2026-12-01-linux-v2/README.md), [raw](results/2026-12-01-linux-v2/)).

| | Without Form Guard | With Form Guard |
| --- | --- | --- |
| In-scope leak case-runs that reached a receiver (36 cases × 10) | **360/360** | **0/360** |
| Legitimate case-runs that worked (18 cases × 10) | 180/180 | 170/180 |
| WebSocket message frames (unsupported, not counted) | 10/10 | 10/10 |
| Link rewritten just before the user's click (residual A8a) | 10/10 | 10/10 |

- **The 10 legitimate failures** are all one case (C11): a site that sends its form data with `fetch()` from a plain button click, without a form submit event. This is the main open compatibility risk.
- **Blocked leaks** cover:
  - first-party subdomain and same-origin collectors;
  - SHA-256/SHA-1/MD5 and Base64 encodings;
  - post-submit beacons, and trackers racing the submission (including the same path on another origin);
  - same-tick and copy-clear-send exfiltration;
  - cross-form and cross-frame values;
  - `type=text` email and phone fields, and values in custom headers;
  - 20 concurrent requests, a cross-site redirect hop, a replay after the authorisation window, and a script-initiated navigation;
  - Blob, FormData, ArrayBuffer, 3 MB and streaming bodies (streaming is blocked as uninspectable).
- **Fixed since v1:**
  - SSO `login_hint` navigation now works (policy P6, user-clicked links);
  - a tracker duplicating the submission to the same address no longer breaks the site (FC1 now authorises a *recipient* for 5 s).
- **Privacy regression R1–R5: all passed.**
- **Performance:**
  - Matcher: 130 µs median for a realistic 10 KB analytics body with 4 values (reference scanner 258 µs) and 15 µs at ≤1 KB. **It misses the 50 µs target at 10 KB.**
  - The guard's decision takes 6 µs per request (28 µs with values).
  - The CDP prototype adds substantial page-load overhead (182 → 497 ms on a 120-resource page). That is prototype-only.
- **Not yet measured: DuckDuckGo, Brave, branded Chrome.** Run [`docs/mac-benchmark.md`](docs/mac-benchmark.md).
<!-- RESULTS:END -->

## What is new versus prior work

The idea of matching typed values (including hashes and encodings) in outgoing requests comes from **LeakInspector** (*Leaky Forms*, Senol et al., USENIX Security 2022). From reading its code (`docs/leakinspector-comparison.md`), Form Guard differs in these ways:

- It inspects **first-party** destinations, which LeakInspector skips entirely.
- A trusted, user-activated submit authorises **one recipient** (the form action) to receive **that form's plaintext data** for 5 s. Racing trackers to other destinations, hashed copies, other forms' values and late replays stay blocked. A user's click on a link may carry a plaintext value in a top-level navigation (SSO `login_hint`).
- It isolates values **per form and per frame**.
- It closes the **same-tick** race by pulling field state while the request is paused.
- It **fails closed** on bodies it can't inspect.
- It is evaluated for **breakage and block rate**, with receiver-side evidence and an independent oracle.

## Quick start

Requirements: Node ≥ 22.18 (runs TypeScript directly), Python 3, and Chrome or Chromium.

```bash
npm ci
npm test                                   # matcher reference tests + policy unit tests
npm run demo                               # 3 windows: live receiver dashboard, no protection, Form Guard
node bench/run.ts --guard off --runs 3     # Leak Lab, all scenarios, no protection
node bench/run.ts --guard on  --runs 3     # same, with Form Guard
python3 bench/analyse.py results/<dir>     # summary.md from receiver evidence
npm run privacy                            # R1–R5: the guard must not become a collector
```

Set `CHROME=/path/to/chrome` if Chrome isn't at `/usr/bin/google-chrome`.

**DuckDuckGo, Brave and branded Chrome** are compared on macOS with `docs/mac-benchmark.md`. Brave and Chrome are automated; DuckDuckGo uses a scripted manual protocol. No competitive claim is made before those results are committed.

## Layout

```
packages/matcher       published transformation list + scanner (pure TS)
packages/leak-lab      scenarios, synthetic site, tracker tag, receivers, oracle, dashboard, manual protocol
packages/guard-cdp     CDP client, sessions, isolated-world observer, policy, guard, trusted-input driver
reference-tests/       privacy-reference-tests-style suite, generated independently in Python
config/form-guard.json privacy-configuration-style feature file (exceptions, FC3 functional controls)
bench/                 runner, analysis, CI assertions, privacy regression, perf, macOS scripts
demo/live.ts           60-second live demo
docs/                  architecture, threat model, limitations, LeakInspector comparison, macOS protocol, hosted results page
results/               raw receiver logs + summaries, committed as produced
```

## Engineering review and readiness

- `docs/review.md`: a sceptical review (correctness, races, bypasses, privacy of the guard, performance, test integrity), with each item marked fixed, mitigated or open.
- `READINESS.md`: final measured results, unresolved issues, and whether the project is ready to present.

## Honest status

- **Measured:** Chrome for Testing (headless, Linux), with and without Form Guard, on 18 controlled scenarios.
- **Not yet measured:** DuckDuckGo, Brave, branded Chrome, real websites.
- **Known breakage:** sites that send form data with `fetch()` from a plain button click without a form submit event (C11): blocked. This is the main compatibility risk.
- **Known residual:** a script that rewrites a link just before the user clicks it can send a plaintext value through that navigation (A8a).
- **Not covered:** WebSocket message frames, server-side forwarding, keyed hashes, encryption, split values.
- **Not production-ready.** See `docs/limitations.md`.

Licensed under Apache-2.0.
