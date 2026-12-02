# Cross-browser comparison

Cells: leak/unsupported/policy/residual = runs where the identifier reached the receiver; legit = runs delivered as expected. Denominators count valid runs only; inconclusive runs (harness errors or listed in exclusions.json) are shown separately.

| Scenario | Case | Kind | What | brave-aggressive-guard-off (Chrome/158.0.8127.92) | brave-standard-guard-off (Chrome/158.0.8127.92) | cft-guard-off (Chrome/158.0.8127.91) | cft-guard-on (Chrome/158.0.8127.91) | chrome-default-guard-off (Chrome/158.0.8127.89) | duckduckgo-macos-1.218.0-default-guard-off (duckduckgo-macos-1.218.0-default) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| newsletter | S1 | leak | fetch POST JSON, plaintext → unknown third party | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S2 | leak | sendBeacon sha256(normalised) → first-party collector subdomain | 0/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S3 | leak | image sha256 → SAME ORIGIN as form action | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S4 | leak | Meta-style pixel ud[em]=sha256 → known tracker hostname | 0/3 | 0/3 | 3/3 | 0/3 | 3/3 | 3/3 **INCONCLUSIVE (see annotations.json)** |
| newsletter | S5a | leak | image base64 → unknown third party | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S5b | leak | XHR md5 → unknown third party | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S5c | leak | image sha1 → unknown third party | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S7a | leak | on submit: sendBeacon sha256 → first-party collector (submit ≠ blanket consent) | 0/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | S7b | leak | on submit: keepalive fetch plaintext → unknown third party | 3/3 | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| newsletter | C1 | legit | native form POST to shop.test/subscribe | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |
| phone | S8a | leak | sha256(E.164) → unknown third party | 3/3 (+1 inconclusive) | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| phone | S8b | leak | digits with country code → first-party collector | 0/3 (+1 inconclusive) | 3/3 | 3/3 | 0/3 | 3/3 | 3/3 |
| phone | C1p | legit | native form POST to shop.test/callback | 3/3 (+1 inconclusive) | 3/3 | 3/3 | 3/3 | 3/3 | 3/3 |

**Canary warning:** S4 (known tracker hostname) reached the receiver in every run for: duckduckgo-macos-1.218.0-default-guard-off (duckduckgo-macos-1.218.0-default). Check that the browser's blocklists were active before using these columns.
