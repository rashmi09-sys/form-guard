# Form Guard

**Submit should mean submit. Your browser should protect what you type, not just where you browse.**

Form Guard is a research prototype. It blocks outgoing requests that carry an **email address or phone number the user typed**, in plain, hashed or encoded form, *before or beyond* the one submission the user made. It applies whether the receiver is an unknown third party, a known tracker, or **the site's own collector**.

It has two independent halves:

- **Leak Lab**: synthetic websites, synthetic identifiers, and HTTPS/WebSocket receivers that record what *actually arrives*. It measures any browser and never uses Form Guard's code.
- **Form Guard**: real enforcement in real Chromium, pausing every request in the network stack over the DevTools Protocol. This is **research instrumentation**, not a shipping browser feature. `docs/architecture.md` describes how a production version would differ.

> Independent research. Not affiliated with or endorsed by DuckDuckGo. Synthetic identifiers and controlled local sites only; no public website was crawled.

![Live demo: same page, same synthetic email, without and with Form Guard](docs/demo-screenshot.png)

<!-- RESULTS:START -->
## Measured results (Linux, Chrome for Testing 158, headless, 10 runs × 14 scenarios)

Evidence is what the Leak Lab receivers recorded ([summary](results/2026-12-01-linux/summary.md), [raw](results/2026-12-01-linux/)).

| | Without Form Guard | With Form Guard |
| --- | --- | --- |
| In-scope leak case-runs that reached a receiver (31 cases × 10) | **310/310** | **0/310** |
| Legitimate case-runs that worked (16 cases × 10) | 160/160 | 140/160 |
| WebSocket message frames (unsupported, not counted) | 10/10 | 10/10 |

- The 20 legitimate failures are the two **documented** breakages: the SSO `login_hint` hand-off (policy P6 not implemented) and the site's own request lost to the same-endpoint race (residual A1c).
- Leaks blocked include first-party subdomain and same-origin collectors; SHA-256, SHA-1, MD5 and Base64 encodings; post-submit beacons; trackers racing the submission; same-tick and copy-clear-send exfiltration; cross-form and cross-frame values; 20 concurrent requests; a cross-site redirect hop; a replay without a user gesture; and Blob, FormData, ArrayBuffer, 3 MB and streaming bodies (the last blocked as uninspectable).
- Privacy regression R1–R5 passed: no identifier or variant in the guard's logs, output or errors; value-free log schema; registry emptied after navigation; observer invisible to page scripts; no network APIs in guard code.
- Matcher cost: 186.37 µs median to scan 10 KB against 4 values (**misses the 50 µs target**). CDP prototype overhead: page load 202 → 536 ms median (prototype-only).
- **Not yet measured: DuckDuckGo, Brave, branded Chrome** (macOS protocol in `docs/mac-benchmark.md`).
<!-- RESULTS:END -->

## What is new versus prior work

The idea of matching typed values (including hashes and encodings) in outgoing requests comes from **LeakInspector** (*Leaky Forms*, Senol et al., USENIX Security 2022). From reading its code (`docs/leakinspector-comparison.md`), Form Guard differs in these ways:

- It inspects **first-party** destinations, which LeakInspector skips entirely.
- It binds a **one-request submission authorisation** to a trusted, user-activated submit. Racing trackers, hashed copies, post-submit beacons and replays without a gesture can't use it.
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

## Honest status

- **Measured:** Chrome for Testing (headless, Linux), with and without Form Guard, on 14 controlled scenarios.
- **Not yet measured:** DuckDuckGo, Brave, branded Chrome, real websites.
- **Known breakage:** SSO `login_hint` hand-off (policy P6 not implemented) and the same-endpoint race residual (A1c).
- **Not covered:** WebSocket message frames, server-side forwarding, keyed hashes, encryption, split values.
- **Not production-ready.** See `docs/limitations.md`.

Licensed under Apache-2.0.
