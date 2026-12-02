# Limitations, non-guarantees and known bypasses

Form Guard is a **research prototype**. It is not production-ready and makes no claim beyond what the measurements in `results/` show.

## What it does not protect (by design)

| Gap | Why | Measured as |
| --- | --- | --- |
| Server-side forwarding after the legitimate submission (e.g. Meta CAPI from the merchant's server) | No browser can observe server-to-server traffic | Not testable in a browser |
| Keyed or salted hashes, encryption, custom ciphers, ROT13 | Not in the published transformation list | Matcher reference tests (negative cases) |
| A value split across several requests or parameters | Substring matching sees no complete value | Matcher reference tests (negative case) |
| Partial values sent on every keystroke (prefixes) | A prefix is not the identifier | Reference test; Leak Lab `immediate` sends only complete values |
| WebSocket **message frames** | CDP `Fetch` intercepts the handshake, not frames | `unsupported` scenario, case A7a: **reported, never counted as protected** |
| WebRTC data channels, `navigator.sendBeacon` from service workers, CSS-only exfiltration | Not implemented or tested | — |
| Names, postal addresses, other personal data | v1 protects email and phone only | — |
| Sites that send form data with `fetch()` from a plain button click, **without a form submit event** | FC1 only arms on a trusted `submit` event; nothing authorises such a request | `button-fetch` scenario, case C11: counted as **breakage**. Likely common on real sites (single-page apps); the main compatibility risk |

## Documented residuals

- **FC1 allows duplicates to the authorised recipient within 5 s.** A tracker that copies the form data, in plaintext, to the *exact* form action URL within the window is allowed (A1c, A5x, reported as `policy`). No new recipient gets the data, but the recipient may receive it twice. Earlier versions used a one-request authorisation; a tracker could consume it and break the site's own submission.
- **P6 link-rewrite residual (A8a).** A script can rewrite a link's address just before the user clicks it (e.g. on `mousedown`). The user's click then navigates to the tracker with the value in the URL. The navigation is visible in the address bar, but it is not prevented.
- **FC2 (frame-owner) is a trust decision.** A payment iframe may send values typed inside it to its own origin, even before its own submit (case A4c). We report this, not hide it.
- **Uninspectable bodies are blocked** (fail-closed) when protected values exist, e.g. streaming uploads (A6f). This can break legitimate uploads on pages where the user typed an email; that breakage risk is unmeasured on real sites.
- **The 10-second grace window** after a top-level navigation keeps the previous page's values matchable, to catch beacons fired during unload. A value can be matched slightly longer than the page lived. It is never written anywhere.

- **Field classification is heuristic.** Protected: `type=email`/`tel`, matching `autocomplete`, text inputs whose value is email-shaped, and text inputs named or labelled phone/mobile/tel. Missed: custom widgets (contenteditable, canvas), values split across several inputs (e.g. phone in 3 boxes), non-English labels.
- **Same-site child frames.** Values typed in a same-site (same-process) iframe are pushed to the guard but attributed to the session's main frame, and the pull reads only each session's main frame. Cross-site iframes (separate processes) are handled; same-site ones are not specifically tested.
- **If the pull times out** (250 ms per frame), the decision uses the pushed history only. A value typed and sent in the same tick, where the push also arrived late, would then be missed (fail-open). It wasn't observed in any run.

## Measurement limitations

- All results come from **controlled synthetic pages** with synthetic identifiers. No public website was crawled. Real-site breakage is unknown.
- Linux results use **Chrome for Testing in headless mode**, with `--ignore-certificate-errors` and `--host-resolver-rules`. Branded Chrome, Brave and DuckDuckGo were measured only in a 2-scenario macOS pilot (`docs/browser-benchmark-2026-12-02.md`), under different conditions: Chrome and Brave automated in visible windows, DuckDuckGo by hand in its normal profile on port 8443. DuckDuckGo's known-tracker case is inconclusive.
- Each run uses a fresh profile, but cases within one run share a browser session, so per-case intervals are not independent.
- The driver uses CDP trusted input. Typing into out-of-process iframes is verified and retried. Remaining harness failures are recorded per run and shown in the summary.

## Production limitations (if DuckDuckGo built this)

1. Page-world wrappers can be bypassed by code that obtains un-wrapped APIs (fresh `about:blank` iframes before injection, workers) unless each is hardened.
2. WebKit does not expose request bodies to native code for web content, so on Apple platforms body checks depend entirely on injected wrappers.
3. Encryption raises collectors' cost but defeats matching.
4. Real-world breakage (validation, multi-step draft saving, autocomplete providers) must be measured in observe mode before enforcement.
5. Chromium itself stores typed form values (autofill "Web Data", session restore). The privacy regression run found the synthetic identifiers there. The browser writes these, not Form Guard.
