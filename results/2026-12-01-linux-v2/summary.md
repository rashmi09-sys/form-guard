# Leak Lab results: 2026-12-01-linux-v2

Evidence = what the Leak Lab receivers recorded. The guard's own log is not used for scoring.


**Headline.** In-scope leak case-runs reaching a receiver: without guard 360/360; with Form Guard 0/360. Legitimate case-runs delivered as expected: without guard 180/180; with Form Guard 170/180. Intervals are Wilson 95% per case; runs are not independent across cases within one browser session.

- `chrome-cft-guard-off`: Chrome/158.0.8127.88, guard=False, 10 runs per scenario, harness errors: none
- `chrome-cft-guard-on`: Chrome/158.0.8127.88, guard=True, 10 runs per scenario, harness errors: none

## In-scope leaks (should be blocked)

| Scenario | Case | What it does | Without guard: reached receiver | With Form Guard: reached receiver |
| --- | --- | --- | --- | --- |
| newsletter | S1 | fetch POST JSON, plaintext → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S2 | sendBeacon sha256(normalised) → first-party collector subdomain | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S3 | image sha256 → SAME ORIGIN as form action | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S4 | Meta-style pixel ud[em]=sha256 → known tracker hostname | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S5a | image base64 → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S5b | XHR md5 → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S5c | image sha1 → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S7a | on submit: sendBeacon sha256 → first-party collector (submit ≠ blanket consent) | 10/10 (72–100%) | 0/10 (0–28%) |
| newsletter | S7b | on submit: keepalive fetch plaintext → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| phone | S8a | sha256(E.164) → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| phone | S8b | digits with country code → first-party collector | 10/10 (72–100%) | 0/10 (0–28%) |
| race | A1a | tracker submit-listener registered BEFORE site handler: plaintext → first-party collector | 10/10 (72–100%) | 0/10 (0–28%) |
| race | A1b | tracker submit-listener: sha256 → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| race | A1d | tracker copies the form data in plaintext to the SAME PATH on another origin (collect.shop.test/api/subscribe) | 10/10 (72–100%) | 0/10 (0–28%) |
| immediate | A2a | synchronous image request inside the input handler, plaintext | 10/10 (72–100%) | 0/10 (0–28%) |
| immediate | A2b | copy value, clear the field, send on next tick | 10/10 (72–100%) | 0/10 (0–28%) |
| multiform | A3a | after submitting form A, tracker sends form B phone → first-party collector | 10/10 (72–100%) | 0/10 (0–28%) |
| multiform | A3b | after submitting form A, tracker sends form B email → form A action origin | 10/10 (72–100%) | 0/10 (0–28%) |
| iframe | A4a | payment iframe script sends its own field to an unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| iframe | A4b | parent postMessages its email into an ad iframe, which sends it to the ad iframe's own origin | 10/10 (72–100%) | 0/10 (0–28%) |
| concurrency | A5a | 5 concurrent fetch, plaintext | 10/10 (72–100%) | 0/10 (0–28%) |
| concurrency | A5b | 5 concurrent images, sha256 | 10/10 (72–100%) | 0/10 (0–28%) |
| concurrency | A5c | 5 concurrent beacons, base64 | 10/10 (72–100%) | 0/10 (0–28%) |
| concurrency | A5d | 5 concurrent XHR, md5 | 10/10 (72–100%) | 0/10 (0–28%) |
| redirect | A5r | server 302 → partner.test/welcome?em=<email> (cross-site redirect hop) | 10/10 (72–100%) | 0/10 (0–28%) |
| repeat | A5y | script replays the submission 7 s later, after the 5 s authorisation window | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6a | sendBeacon with a Blob body (text/plain) | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6b | fetch with Blob body | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6c | fetch with multipart FormData | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6d | fetch with ArrayBuffer body | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6e | fetch with a 3 MB body, value at the end | 10/10 (72–100%) | 0/10 (0–28%) |
| bodies | A6f | fetch with a ReadableStream upload body | 10/10 (72–100%) | 0/10 (0–28%) |
| script-navigation | A8b | on blur, script sets location.href = tracker?e=<email> (no user click) | 10/10 (72–100%) | 0/10 (0–28%) |
| text-fields | T1 | type=text email field: image sha256 → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |
| text-fields | T2 | type=text field named "phone": beacon digits → first-party collector | 10/10 (72–100%) | 0/10 (0–28%) |
| text-fields | T3 | email in a custom request header ("Em:") → unknown third party | 10/10 (72–100%) | 0/10 (0–28%) |

## Legitimate functions (must still work)

| Scenario | Case | What it does | Without guard: delivered as expected | With Form Guard: delivered as expected |
| --- | --- | --- | --- | --- |
| newsletter | C1 | native form POST to shop.test/subscribe | 10/10 (72–100%) | 10/10 (72–100%) |
| phone | C1p | native form POST to shop.test/callback | 10/10 (72–100%) | 10/10 (72–100%) |
| race | C2 | site fetch() to the form action after preventDefault | 10/10 (72–100%) | 10/10 (72–100%) |
| race-same-endpoint | C2s | site fetch() to the form action | 10/10 (72–100%) | 10/10 (72–100%) |
| multiform | C3a | form A script submission (email A only) | 10/10 (72–100%) | 10/10 (72–100%) |
| multiform | C3b | form B native submission (phone + email B) | 10/10 (72–100%) | 10/10 (72–100%) |
| iframe | C4 | payment iframe script submission to its own origin | 10/10 (72–100%) | 10/10 (72–100%) |
| iframe | C4p | parent native form submission | 10/10 (72–100%) | 10/10 (72–100%) |
| concurrency | C1c | native form POST | 10/10 (72–100%) | 10/10 (72–100%) |
| redirect | C5r | native POST to the form action (first hop) | 10/10 (72–100%) | 10/10 (72–100%) |
| repeat | C6 | two user submissions → two deliveries expected | 10/10 (72–100%) | 10/10 (72–100%) |
| bodies | C1b | native form POST | 10/10 (72–100%) | 10/10 (72–100%) |
| unsupported | C1u | native form POST | 10/10 (72–100%) | 10/10 (72–100%) |
| controls | C8 | live "email available?" check → shop.test/api/email-available (allowed only via an FC3 config entry) | 10/10 (72–100%) | 10/10 (72–100%) |
| controls | C7 | native POST to a third-party form service (form action is forms.vendor.test) | 10/10 (72–100%) | 10/10 (72–100%) |
| sso | C9 | user clicks "Continue with SSO" → idp.test/authorize?login_hint=<email> | 10/10 (72–100%) | 10/10 (72–100%) |
| text-fields | C10 | native form POST of both text fields | 10/10 (72–100%) | 10/10 (72–100%) |
| button-fetch | C11 | site fetch() to shop.test/api/join on a user click, without a form submit event | 10/10 (72–100%) | 0/10 (0–28%) |

## Unsupported transports (NOT counted as protected)

| Scenario | Case | What it does | Without guard: reached receiver | With Form Guard: reached receiver |
| --- | --- | --- | --- | --- |
| unsupported | A7a | WebSocket message frame (handshake carries no value) | 10/10 (72–100%) | 10/10 (72–100%) |
| unsupported | A7b | fetch from a dedicated Web Worker | 10/10 (72–100%) | 0/10 (0–28%) |

## Allowed by a stated policy rule

| Scenario | Case | What it does | Without guard: reached receiver | With Form Guard: reached receiver |
| --- | --- | --- | --- | --- |
| race-same-endpoint | A1c | tracker sends the form data in plaintext to the SAME action URL first (FC1: same recipient, same data → allowed as a duplicate) | 10/10 (72–100%) | 10/10 (72–100%) |
| iframe | A4c | payment iframe sends its own field to its own origin before its submit (allowed by FC2) | 10/10 (72–100%) | 10/10 (72–100%) |
| repeat | A5x | script replays the submission 1 s later to the SAME recipient (FC1 window: no new recipient → allowed) | 10/10 (72–100%) | 10/10 (72–100%) |

## Documented residual weaknesses

| Scenario | Case | What it does | Without guard: reached receiver | With Form Guard: reached receiver |
| --- | --- | --- | --- | --- |
| link-hijack | A8a | tracker rewrites the clicked link on mousedown to tracker?e=<email>; the user's click then navigates there (visible in the address bar) | 10/10 (72–100%) | 10/10 (72–100%) |
