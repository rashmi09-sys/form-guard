# Threat model

**Asset:** an email address or phone number the user typed into a form, and the user's intent about where it goes.

**Boundary defended:** the browser-to-network boundary of the tab. Form Guard decides, per outgoing request, whether the request carries a protected value in a recognised form, and whether that disclosure is the one the user asked for.

## Adversaries

| ID | Adversary | Assumed capabilities | In scope |
| --- | --- | --- | --- |
| A1 | Third-party tag (pixel, analytics, session replay) | Full DOM access in the page world; reads fields; hashes and encodes; sends via fetch, XHR, beacon, image, keepalive, worker, WebSocket, frames | Yes for page and iframe requests; dedicated workers paused but coverage not claimed (one case); WebSocket frames: no, reported |
| A2 | First-party collector (server-side tagging, tag gateway, the site's own analytics) | As A1, plus same-origin and same-site endpoints | Yes |
| A3 | Unknown or new tracker domain | On no blocklist | Yes |
| A4 | Adaptive adversary aware of Form Guard | Keyed hashes, encryption, splitting, racing the submission to the action URL | Documented bypasses (see limitations) |
| A5 | The site's server after the legitimate submission | Server-to-server forwarding | Out of scope for any browser |
| A6 | Malicious extension or compromised browser | Higher privilege than Form Guard | Out of scope |

## Properties claimed for the prototype, and how each is tested

1. A request carrying a recognised variant of a protected value is blocked, unless it is the bound submission (FC1), a frame-owner request (FC2) or a configured functional endpoint (FC3). Tested by Leak Lab S1–S8, A1–A6, plus policy unit tests.
2. A trusted, user-activated submit releases the form's own plaintext data to **one recipient** (the form action's origin and path), from the form's frame, for 5 s. It doesn't release hashed copies, other forms' values, other origins or late replays. Tested by A1a/b/d, A3, A5y, the `repeat` scenario and policy unit tests.
4. A trusted click on a link may take the top-level frame to exactly that link's URL with plaintext values (P6). Script navigations are blocked. Tested by C9 and A8b; residual A8a measured.
3. Form Guard stores no protected value outside memory, sends nothing, and logs no values. Tested by privacy regression R1–R5.

## Explicit non-guarantees

See `docs/limitations.md`. In particular: no protection after the legitimate submission leaves the browser; no recognition of keyed hashes, encryption or split values; WebSocket message frames are not covered.
