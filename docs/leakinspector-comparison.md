# Form Guard versus LeakInspector

LeakInspector is the proof-of-concept add-on from *Leaky Forms* (Senol, Acar, Humbert, Zuiderveen Borgesius, USENIX Security 2022). Form Guard builds directly on that paper's idea of matching typed values, including encodings and hashes, in outgoing requests. **The measurement idea and the encoding/hash approach are theirs.**

Source read: <https://github.com/leaky-forms/leak-inspector>, commit `d013ab7` (7 Jan 2026).

## What LeakInspector's code does

- Manifest V2 extension; `webRequest.onBeforeRequest` with `["requestBody","blocking"]` (`background_scripts/background.js`).
- `if (!isThirdParty(requestHost, tabHost)) return { cancel: false }`: **first-party requests are never inspected**.
- Only values longer than 5 characters are searched. Unless a "third-party control" toggle is on, only destinations in DuckDuckGo's tracker list (`data/ddg_tds.js`) are checked.
- A new `LeakDetector` is built per request (3 hash layers, 3 encoding layers) over the **raw typed strings**, without normalisation.
- Only `requestBody.raw` is decoded. Chrome's parsed `requestBody.formData` is not checked.
- Uses a global `activeTabId` rather than the request's `tabId`.
- Blocks only when `window.requestControl` (a user toggle) is on. **No notion of submission.**
- The page script redefines `value` on detected inputs, records a stack trace per read, and still returns the real value. Reads are reported, not prevented.
- Leak details, including field values, are stored in `chrome.storage.local`.

## Differences

| | LeakInspector | Form Guard (this repo) |
| --- | --- | --- |
| First-party collectors (same origin, subdomain) | Never inspected | Inspected; no origin is trusted by default (cases S2, S3, A3b, A5d) |
| Unknown third parties | Only with a manual toggle | Default (S1, S5, A5) |
| Submission semantics | None | A trusted, user-activated submit authorises one recipient (form action origin+path) to receive that form's plaintext data for 5 s; other destinations (A1a/b/d), hashed copies, other forms' values and late replays (A5y) stay blocked |
| Post-submit disclosures | Not distinguished | Blocked unless they go to the bound recipient (S7, A5y) |
| Multiple forms | Not distinguished | An authorisation releases only its own form's values (A3) |
| Cross-origin iframes | Not handled specifically | Per-frame value ownership; FC2 frame-owner rule; parent values smuggled into a frame are blocked (A4b) |
| Same-tick exfiltration | Not addressed | Pull at decision time plus push history (A2a/b) |
| Normalisation | None | Email trim and lowercase; phone digits and E.164, as ad platforms specify |
| Bodies | Raw only | Inline, entries, multipart, Blob, ArrayBuffer and large bodies inspected; uninspectable bodies fail closed (A6) |
| Unsupported transports | Not reported | Measured and reported separately; never counted as protected (A7) |
| Logs | Stores values | Value-free schema, tested by privacy regression R1–R5 |
| Evaluation | Crawl measurement of leaks | Receiver-side measurement of block rate *and* breakage, with and without the guard |
| Platform | MV2 extension | Chromium research instrumentation over CDP; production path proposed for content-scope-scripts |

## What Form Guard does *not* add

- No new detection primitive: matching known encodings and hashes of typed values is the same family of technique (the indexed scanner is an implementation improvement, not a new idea).
- No production deployment, and no measurement on real websites.
