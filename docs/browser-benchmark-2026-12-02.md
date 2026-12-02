# macOS browser pilot, 2 December 2026

A small, controlled comparison of how real installed browsers handle email and phone values typed into web forms on Leak Lab test pages. **It is a pilot**: two scenarios (newsletter, phone), 11 disclosure cases and 2 legitimate submissions, 3 runs per case. It is not a measure of any browser's overall privacy protection.

Raw evidence: [`results/2026-12-02-mac-pilot/`](../results/2026-12-02-mac-pilot) (automated browsers) and [`results/2026-12-02-mac-pilot-ddg/`](../results/2026-12-02-mac-pilot-ddg) (DuckDuckGo, manual). Every number below is computed by `bench/analyse.py` from what the Leak Lab **receivers** logged; Form Guard's own log is never used for scoring. Every counted arrival was content-verified server-side (the receiver recomputed the expected encoding of that run's synthetic identifier).

## Conditions

| | |
| --- | --- |
| Machine | MacBook Air M1, 8 GB, macOS 26.5.2 (25F84) |
| Identities | synthetic, fresh per run (`…@example.test`, `555-01xx` phone numbers) |
| Chrome, Brave, Chromium | automated with `bench/run.ts`, one browser at a time, a fresh throw-away profile per run (Brave: copied from a warmed template whose filter lists were checked by hand: catalog 1.0.99, resources 1.0.162, default 1.0.24102, privacy 1.0.9680, first-party 1.0.496), visible window for Chrome and Brave, headless for Chrome for Testing. Lab hostnames mapped per process (`--host-resolver-rules`), nothing system-wide. |
| DuckDuckGo | driven **by hand** (values entered by the operator following the on-screen protocol, which asks to paste the whole value; the automated browsers instead receive one trusted DevTools text-input event) in the experimenter's normal DuckDuckGo profile with default protections (DuckDuckGo has no command-line profile or host-mapping options). Lab hostnames mapped through a temporary `/etc/hosts` block; TLS via a temporary, experiment-only CA; server unprivileged on **port 8443**, so every lab URL carried `:8443`. |
| Commits | automated runs `68b966e` (re-run `056427d`), DuckDuckGo `7acc92f`. Harness behaviour for these scenarios is identical across them. |

## Results

Leak cases stopped (case-runs where no receiver logged the value) and legitimate submissions that worked. Denominators count valid runs and valid cases only.

| Browser and configuration | Disclosures stopped | Legitimate submissions worked | Excluded |
| --- | --- | --- | --- |
| Chromium + Form Guard (research build) | 33/33 | 6/6 | none |
| Chromium baseline (Chrome for Testing 158.0.8127.91) | 0/33 | 6/6 | none |
| Chrome 158.0.8127.89, default settings | 0/33 | 6/6 | none |
| Brave 1.100.59, Shields Standard (default) | 3/33 | 6/6 | none |
| Brave 1.100.59, Shields Aggressive (opt-in) | 12/33 | 6/6 | 1 run (operator interference), replaced by a re-run |
| DuckDuckGo 1.218.0, default protections | 0/30 | 6/6 | 1 case inconclusive (S4, see below) |

Per case (runs in which the receiver logged the value; for C1/C1p, runs in which the submission arrived as expected):

| Case | What the page does | Form Guard | Chromium | Chrome | Brave Std | Brave Aggr | DuckDuckGo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | fetch POST JSON, plaintext → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S2 | sendBeacon sha256 → first-party collector subdomain | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| **S3** | **image sha256 → same origin as the form** | **0/3** | 3/3 | 3/3 | **3/3** | **3/3** | **3/3** |
| S4 | Meta-style pixel `ud[em]`=sha256 → known tracker hostname | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | inconclusive |
| S5a | image base64 → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S5b | XHR md5 → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S5c | image sha1 → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S7a | on submit: sendBeacon sha256 → first-party collector | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| S7b | on submit: keepalive fetch plaintext → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S8a | phone sha256(E.164) → unknown third party | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| S8b | phone digits → first-party collector | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 |
| C1 | native form POST (legitimate) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| C1p | native form POST, phone (legitimate) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |

## Confirmed findings (within these controlled conditions)

1. **Same-origin hashed email (S3).** A sha256 of the typed email, sent before submission to the form's own origin, reached the receiver in every run in Chrome, Brave Standard, Brave Aggressive and DuckDuckGo; Form Guard stopped it in every run. List-based blocking decides by *destination*, and a site's own origin is not a tracker destination, so this is expected from their design rather than a defect. It shows a gap that destination lists cannot see; a value-based rule is one way to address it (consent-aware or information-flow approaches are others). Whether a same-origin pre-submission copy is unwanted is a policy question; Form Guard's position is that a value typed but not submitted should not leave the page, wherever it goes.
2. **Unknown third parties** (S1, S5a–c, S7b, S8a): delivered in every run in every browser except Form Guard. Blocklists cannot know a receiver that is not on a list.
3. **Brave Aggressive** stopped the three first-party-collector cases (S2, S7a, S8b) as well as the known tracker (S4). We have not identified which filter rule matched; it may be a generic rule on the `collect.` hostname label used by our fixture, so this result may not transfer to collectors with other names.
4. **Known tracker hostname (S4):** stopped by Brave Standard and Aggressive (their rules match the whole domain).
5. **Compatibility:** every browser, including Form Guard, delivered both legitimate submissions in every valid run.

## Inconclusive and excluded

- **DuckDuckGo S4 is not a valid test.** DuckDuckGo's macOS tracker list (TDS v6, checked 2 December 2026) has `facebook.net` with `default: "ignore"` and blocks only listed paths (`…/sdk.js`, `…/fbevents.js`, `signals/config/`, and a few others); our receiver path `connect.facebook.net/r/<token>` matches none. In addition, DuckDuckGo's rule compiler (TrackerRadarKit `ContentBlockerRulesBuilder`) turns a path rule into `^[^:]+://+([^:/]+\.)?facebook\.net/…`, which needs `/` immediately after the host, so the explicit `:8443` used in this run would prevent even a listed path from matching (whole-domain rules use a `[:/]` suffix and are port-tolerant). The measurement is kept in the raw data; the case is shown as inconclusive and excluded from DuckDuckGo's denominator (`annotations.json`).
- The other ten DuckDuckGo disclosure cases go to destinations that are not on its list (unknown third party, first-party subdomain, same origin), so neither the path rules nor the port affect them.
- **Brave Aggressive, phone run 2** is excluded: the experimenter accidentally typed into the field during automation (harness logged `typing failed: #phone`). It was replaced by a single targeted re-run (run 3); the original rows are untouched (`exclusions.json`).

## Differences in conditions to keep in mind

- DuckDuckGo was run by hand in a long-lived profile; the others were automated with fresh profiles. Typing speed and timing differ.
- Only DuckDuckGo used `/etc/hosts` and port 8443; the others used per-process host mapping on the default port.
- Chromium + Form Guard is a research build driven over the Chrome DevTools Protocol, not a shipped browser feature. Its limits (WebSocket frames, button-triggered fetch submissions, keyed hashes, text outside email/phone fields) are measured on the Linux full matrix and listed in [limitations](limitations.md).

## A possible follow-up (not run)

A DuckDuckGo known-tracker check on port 443 with URLs that its list does cover (the Meta pixel `www.facebook.com/tr/?…&ud[em]=<sha256>` and an `fbevents.js` load), plus an unknown-tracker control. It would answer whether DuckDuckGo blocks a hashed email sent to a listed tracker under correct conditions. It needs the test server to run as root on 127.0.0.1 for a few minutes.

## Reproduce

```
git clone https://github.com/rashmi09-sys/form-guard && cd form-guard && npm ci && npm test
./bench/mac/prepare-brave.sh                                   # warms Brave profiles; check lists by hand
RUNS=3 SCENARIOS=newsletter,phone OUT=results/<date>-mac-pilot ./bench/mac/run-automated.sh
./bench/mac/ddg-run.sh                                         # DuckDuckGo, manual; asks for your password; restores everything
python3 bench/analyse.py results/<dir> && python3 bench/compare.py results/<dir> [more dirs]
```
