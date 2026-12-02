# Form Guard

**Submit should mean submit. Your browser should protect what you type, not just where you browse.**

Form Guard is a research prototype. It blocks outgoing requests that carry an **email address or phone number the user typed**, in plain, hashed or encoded form, *before or beyond* the one submission the user made. It applies whether the receiver is an unknown third party, a known tracker, or **the site's own collector**.

It has two independent halves:

- **Leak Lab**: synthetic websites, synthetic identifiers, and HTTPS/WebSocket receivers that record what *actually arrives*. It measures any browser and never uses Form Guard's code.
- **Form Guard**: real enforcement in real Chromium, pausing every request in the network stack over the DevTools Protocol. This is **research instrumentation**, not a shipping browser feature. `docs/architecture.md` describes how a production version would differ.

> Independent research. Not affiliated with or endorsed by DuckDuckGo. Synthetic identifiers and controlled local sites only; no public website was crawled.
>
> Built with extensive AI assistance: most code, documents and commits were written with Claude (commits are authored as Claude). Experiment design decisions, every macOS browser run and the result reviews were done by the author.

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
  - The CDP prototype adds substantial page-load overhead (182 → 497 ms on a 120-resource page). That cost comes from the out-of-process prototype; a native implementation is expected to avoid most of it, but this has not been built or measured.
<!-- RESULTS:END -->

## macOS browser pilot (2 December 2026, MacBook Air M1, real installed browsers)

Newsletter and phone scenarios only: 11 disclosure cases and 2 legitimate submissions, 3 runs each. Full method, conditions and caveats: [`docs/browser-benchmark-2026-12-02.md`](docs/browser-benchmark-2026-12-02.md). Raw receiver evidence: [`results/2026-12-02-mac-pilot/`](results/2026-12-02-mac-pilot/), [`results/2026-12-02-mac-pilot-ddg/`](results/2026-12-02-mac-pilot-ddg/).

| Browser and configuration | Disclosures stopped | Legitimate submissions worked |
| --- | --- | --- |
| Chromium + Form Guard (research build) | 33/33 | 6/6 |
| Chromium baseline (Chrome for Testing 158) | 0/33 | 6/6 |
| Chrome 158, default | 0/33 | 6/6 |
| Brave 1.100.59, Shields Standard | 3/33 (known tracker only) | 6/6 |
| Brave 1.100.59, Shields Aggressive | 12/33 (known tracker + first-party collector cases) | 6/6 |
| DuckDuckGo 1.218.0, default (manual) | 0/30, 1 case inconclusive | 6/6 |

- **Measured gap:** a SHA-256 of the typed email sent to the form's *own origin* before submission reached the receiver in every run in Chrome, both Brave modes and DuckDuckGo; Form Guard stopped it in every run. Destination lists cannot see this by design. A value-based rule is one way to address it; consent-aware or information-flow approaches are others.
- **DuckDuckGo's known-tracker case (S4) is inconclusive, not a failure:** its list blocks only specific `facebook.net` paths, which our test URL did not use, and the explicit `:8443` port in that run would also stop its path rules from matching.
- A pilot with synthetic identities on controlled local pages. It does not measure overall browser privacy, and it does not show Form Guard is better overall.

## Tracker Radar Collector integration (research fork)

The matcher also runs as **`FormLeakCollector`** in a fork of DuckDuckGo's open-source [Tracker Radar Collector](https://github.com/duckduckgo/tracker-radar-collector): branch [`rashmi09-sys/tracker-radar-collector@form-leak-collector`](https://github.com/rashmi09-sys/tracker-radar-collector/tree/form-leak-collector), design and results in [`docs/form-leak/DESIGN.md`](https://github.com/rashmi09-sys/tracker-radar-collector/blob/form-leak-collector/docs/form-leak/DESIGN.md). Opt-in, never submits, authorised test hosts only, no identifiers in its output. On its own fixture it found 20/20 disclosures across two concurrent crawls with no false positives, and it adds no new failures to upstream's lint, type-check or test suites. It builds on Leaky Forms (2022), which detects more fields and more transformations. It is not submitted upstream, and Tracker Radar Detector does not consume its output.

## What is new versus prior work

The idea of matching typed values (including hashes and encodings) in outgoing requests comes from **LeakInspector** (*Leaky Forms*, Senol et al., USENIX Security 2022). From reading its code (`docs/leakinspector-comparison.md`), Form Guard differs in these ways:

- It inspects **first-party** destinations, which LeakInspector skips entirely.
- A trusted, user-activated submit authorises **one recipient** (the form action) to receive **that form's plaintext data** for 5 s. Racing trackers to other destinations, hashed copies, other forms' values and late replays stay blocked. A user's click on a link may carry a plaintext value in a top-level navigation (SSO `login_hint`).
- It isolates values **per form and per frame**.
- It closes the **same-tick** race by pulling field state while the request is paused.
- It **fails closed** on bodies it can't inspect (but if field state can't be fetched within 250 ms the request continues: a documented fail-open path).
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

**DuckDuckGo, Brave and branded Chrome** are compared on macOS with `docs/mac-benchmark.md`. Brave and Chrome are automated; DuckDuckGo uses a scripted manual protocol. The pilot results are committed and summarised above; they cover 2 scenarios and are not a general comparison.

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

- **Measured:** Chrome for Testing (headless, Linux), with and without Form Guard, on 18 controlled scenarios (full matrix); and a macOS pilot (newsletter and phone scenarios) on Chrome, Brave Standard and Aggressive, DuckDuckGo and Chromium ± Form Guard.
- **Not measured:** real websites; the full 18-scenario matrix on the competitor browsers (deferred); DuckDuckGo's known-tracker case under representative conditions (port 443, listed path); it stays inconclusive.
- **Known breakage:** sites that send form data with `fetch()` from a plain button click without a form submit event (C11): blocked. This is the main compatibility risk.
- **Known residual:** a script that rewrites a link just before the user clicks it can send a plaintext value through that navigation (A8a).
- **Not covered:** WebSocket message frames, server-side forwarding, keyed hashes, encryption, split values.
- **Not production-ready.** See `docs/limitations.md`.

Licensed under Apache-2.0.
