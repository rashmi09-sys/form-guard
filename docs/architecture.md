# Architecture

Form Guard is three independent parts. The measurement never uses the protection's code.

```
                 ┌──────────────────────── Leak Lab (research engine) ─────────────────────────┐
 scenario defs → │ HTTP/2 + WebSocket receiver  ←  every request that ARRIVES is recorded      │
 (scenarios.ts)  │ per-run random tokens → case ids (ground truth by construction)              │
                 │ independent server-side check that the expected identifier/encoding arrived │
                 └──────────────────────────────────────────────────────────────────────────────┘
                                   ▲ network
 ┌──────────────── Chromium (Chrome for Testing / Chrome / Brave) ───────────────┐
 │ page world: site.js, tag.js (the "trackers")                                   │
 │ isolated world "__fg": observer.js  ── push (binding) / pull (evaluate) ──┐    │
 │ network stack: every request paused at Fetch "Request" stage ─────────────┤    │
 └────────────────────────────────────────────────────────────────────────────┼────┘
                                                                              ▼ CDP (localhost)
                 ┌──────────── Form Guard (research instrumentation, Node) ────────────┐
                 │ sessions.ts  flat auto-attach: pages, OOPIFs, workers               │
                 │ guard.ts     registry (memory only) · authorisations · decisions    │
                 │ policy.ts    P1/P2/FC1/FC2/FC3/exceptions/uninspectable (pure)       │
                 │ matcher      published transformation list (pure)                    │
                 └──────────────────────────────────────────────────────────────────────┘
```

## Decision path for one request

1. Chromium pauses the request (`Fetch.requestPaused`, Request stage). Covered: documents, fetch, XHR, `sendBeacon` (Ping), images, scripts, keepalive, and, as observed in Chrome for Testing 158, dedicated-worker fetches.
2. **Pull**: the guard evaluates `__fgSnapshot()` in the isolated world of every frame in the tab. This returns current protected field values and any submit events not yet seen. Pulling at decision time closes the "send in the same tick as typing" race (A2). There is no debounce.
3. **Push history**: values reported earlier through the binding stay matchable even if the page has since cleared the field (A2b, copy-clear-send).
4. Body extraction: `postData` → `postDataEntries` → otherwise *uninspectable*. Any POST/PUT/PATCH with no body visible to CDP is treated as uninspectable, not empty.
5. `policy.decide()`:
   - exception list;
   - no protected values → allow;
   - scan with the matcher → no match → allow, unless the body was uninspectable (then block in enforce mode);
   - **FC1 bound recipient.** A *trusted* submit event with user activation authorises one **recipient**, the origin and path of the form action, to receive **that form's data in plaintext**, from the form's frame, for 5 s. Duplicates to the same recipient are allowed, because they add no new recipient; this resolves the same-endpoint race (A1c). Still blocked: hashed copies, any other form's values, the same path on another origin (A1d), and requests after the window (A5y).
   - **P6 user navigation:** a trusted, user-activated click on a link may take the *top-level* frame to exactly that link's URL, with values in plaintext (e.g. SSO `login_hint`). The link's final href is captured in the bubble phase, after the site's own handler. Not for subframes, hashed values or script navigations (A8b). Residual: a script that rewrites the link before the click (A8a).
   - redirect hops of an allowed submission are allowed only within the same site (A5);
   - **FC2**: a *subframe* sending values typed in that same subframe to its own origin;
   - **FC3**: configured endpoint `{site, method, pathPattern, kinds, plaintext}`;
   - otherwise block: `P1_PRE_SUBMIT`, or `P2_POST_SUBMIT_UNBOUND` once the form was submitted.
6. `Fetch.failRequest(BlockedByClient)` or `Fetch.continueRequest`. If the decision code throws, the request is blocked if the tab holds protected values.
7. Timing: each decision records total pause time, pull time and decision time, in memory only, for the performance harness.
8. Log line (value-free schema): time, tab id prefix, frame host, destination host, resource type, method, decision, rule, body status, and per match `{kind, transform, location, decodedLayer}`.

## Matcher

`packages/matcher` builds the published variant set per value. Its indexed scanner extracts candidate tokens in linear passes: email candidates from each `@`, base64 and hex runs over a byte view, and phone-shaped digit runs. It looks each candidate up in hash indexes with length filters. Decoding layers: as sent; URL-decoded up to twice; base64-decoded tokens, themselves URL-decoded (bounded to 10 texts per request part). It reports **every** match. The slower substring scanner is kept as `scanReference`, and a differential fuzz test checks the indexed scanner never misses what the reference finds.

## What is research instrumentation, and what would production be

| | This repository | A production browser (proposal) |
| --- | --- | --- |
| Where decisions run | A Node process over the DevTools Protocol | In-browser: a content-scope-scripts feature plus native request hooks |
| Request visibility | Chromium network stack, all resource types CDP pauses | C-S-S wraps fetch, XHR, sendBeacon, image/script `src`, `WebSocket.send` and `form.submit`; native layers add URL checks |
| Engines | Chromium only | WebKit (Apple), Android WebView, WebView2 (Windows): body visibility differs per platform |
| Overhead | CDP round trips per request (measured) | Expected: mostly matcher cost (matcher measured separately; native total not built or measured) |
| Config | `config/form-guard.json` (privacy-configuration shape) | `features/form-guard.json` in privacy-configuration, remote exceptions |

Nothing in this repository runs inside a DuckDuckGo app.
