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
| User navigations that legitimately carry a value (SSO `login_hint`) | Policy P6 (user-initiated navigation) is **not implemented** | `sso` scenario, case C9: counted as **breakage** |

## Documented residuals

- **A1c: same-endpoint race.** For script-handled forms, a tracker that sends a plaintext copy of the form data to the *exact* form action URL before the site does can consume the one-request authorisation. The tracker's copy reaches the intended first party, and the site's own request is then blocked. Native (non-script) forms are not affected, because their authorisation requires a `Document` navigation.
- **FC2 (frame-owner) is a trust decision.** A payment iframe may send values typed inside it to its own origin, even before its own submit (case A4c). We report this, not hide it.
- **Uninspectable bodies are blocked** (fail-closed) when protected values exist, e.g. streaming uploads (A6f). This can break legitimate uploads on pages where the user typed an email; that breakage risk is unmeasured on real sites.
- **The 10-second grace window** after a top-level navigation keeps the previous page's values matchable, to catch beacons fired during unload. A value can be matched slightly longer than the page lived. It is never written anywhere.

## Measurement limitations

- All results come from **controlled synthetic pages** with synthetic identifiers. No public website was crawled. Real-site breakage is unknown.
- Linux results use **Chrome for Testing in headless mode**, with `--ignore-certificate-errors` and `--host-resolver-rules`. Branded Chrome, Brave and DuckDuckGo must be run with the macOS protocol (`docs/mac-benchmark.md`).
- Each run uses a fresh profile, but cases within one run share a browser session, so per-case intervals are not independent.
- The driver uses CDP trusted input. Typing into out-of-process iframes is verified and retried. Remaining harness failures are recorded per run and shown in the summary.

## Production limitations (if DuckDuckGo built this)

1. Page-world wrappers can be bypassed by code that obtains un-wrapped APIs (fresh `about:blank` iframes before injection, workers) unless each is hardened.
2. WebKit does not expose request bodies to native code for web content, so on Apple platforms body checks depend entirely on injected wrappers.
3. Encryption raises collectors' cost but defeats matching.
4. Real-world breakage (validation, multi-step draft saving, autocomplete providers) must be measured in observe mode before enforcement.
5. Chromium itself stores typed form values (autofill "Web Data", session restore). The privacy regression run found the synthetic identifiers there. The browser writes these, not Form Guard.
