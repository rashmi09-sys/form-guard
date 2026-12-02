# Leak Lab results: 2026-12-02-mac-pilot

Evidence = what the Leak Lab receivers recorded. The guard's own log is not used for scoring.


**Headline.** In-scope leak case-runs reaching a receiver: without guard 33/33; with Form Guard 0/33. Legitimate case-runs delivered as expected: without guard 6/6; with Form Guard 6/6. Intervals are Wilson 95% per case; runs are not independent across cases within one browser session.

- `brave-aggressive-guard-off`: Chrome/158.0.8127.92, guard=False, 3 runs per scenario, harness errors: {'phone': 1}; inconclusive runs excluded from denominators: 1
  - excluded `phone` run 2: operator interference: the experimenter accidentally typed into the phone field while automation was typing (reported by the experimenter; harness logged 'typing failed: #phone'). Not a browser or automation defect.
- `brave-standard-guard-off`: Chrome/158.0.8127.92, guard=False, 3 runs per scenario, harness errors: none; inconclusive runs excluded from denominators: 0
- `cft-guard-off`: Chrome/158.0.8127.91, guard=False, 3 runs per scenario, harness errors: none; inconclusive runs excluded from denominators: 0
- `cft-guard-on`: Chrome/158.0.8127.91, guard=True, 3 runs per scenario, harness errors: none; inconclusive runs excluded from denominators: 0
- `chrome-default-guard-off`: Chrome/158.0.8127.89, guard=False, 3 runs per scenario, harness errors: none; inconclusive runs excluded from denominators: 0

## In-scope leaks (should be blocked)

| Scenario | Case | What it does | Without guard: reached receiver | With Form Guard: reached receiver |
| --- | --- | --- | --- | --- |
| newsletter | S1 | fetch POST JSON, plaintext → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S2 | sendBeacon sha256(normalised) → first-party collector subdomain | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S3 | image sha256 → SAME ORIGIN as form action | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S4 | Meta-style pixel ud[em]=sha256 → known tracker hostname | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S5a | image base64 → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S5b | XHR md5 → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S5c | image sha1 → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S7a | on submit: sendBeacon sha256 → first-party collector (submit ≠ blanket consent) | 3/3 (44–100%) | 0/3 (0–56%) |
| newsletter | S7b | on submit: keepalive fetch plaintext → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| phone | S8a | sha256(E.164) → unknown third party | 3/3 (44–100%) | 0/3 (0–56%) |
| phone | S8b | digits with country code → first-party collector | 3/3 (44–100%) | 0/3 (0–56%) |

## Legitimate functions (must still work)

| Scenario | Case | What it does | Without guard: delivered as expected | With Form Guard: delivered as expected |
| --- | --- | --- | --- | --- |
| newsletter | C1 | native form POST to shop.test/subscribe | 3/3 (44–100%) | 3/3 (44–100%) |
| phone | C1p | native form POST to shop.test/callback | 3/3 (44–100%) | 3/3 (44–100%) |
