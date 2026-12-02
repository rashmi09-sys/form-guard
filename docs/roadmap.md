# Where this research goes next

**Everything here is proposed, not implemented.** No item has been built, and no performance figure below is a measurement. Each direction comes from a limitation that the current evidence shows. Priority order reflects how much each one limits the project's usefulness today.

## 1. Smarter submission authorisation for JavaScript-driven forms

- **Current limitation.** Sites that send form data with `fetch()` from a plain button click, with no form submit event, are blocked (case C11: 10 of 180 legitimate case-runs in the Linux matrix). The guard has no submission to authorise.
- **Proposed approach.** Accept a declared destination (`form action` or `formaction`) or a per-site exception in remote configuration, and study real sign-up flows in observe mode before choosing. Optionally ask the person once per site.
- **User benefit.** Modern single-page sign-ups keep working without weakening protection for everyone.
- **Main challenge.** A tracker reacting to the same click looks identical to the site's own request; any heuristic can be imitated by page script.
- **Success measure.** C11-style flows pass while every Leak Lab leak case still reaches 0 receivers, and a breakage rate measured on authorised real sign-up flows.

## 2. Native browser integration and lower overhead

- **Current limitation.** Enforcement runs out of process over the Chrome DevTools Protocol: page load rose from 182 to 497 ms on a 120-resource page. Chromium only.
- **Proposed approach.** A value registry in the content-scope layer (as Content Scope Scripts does for other protections) and checks in each platform's native request path where bodies are visible; WebKit needs a different design because native code doesn't see request bodies.
- **User benefit.** Protection without noticeable slowdown, on every engine the browser ships.
- **Main challenge.** Per-engine differences in body visibility, and page scripts that obtain un-wrapped APIs before injection.
- **Success measure.** Measured page-load overhead on the same 120-resource page and on real pages (the expectation that it would be near matcher cost is a hypothesis until measured), and the full Leak Lab matrix passing on each engine.

## 3. WebSocket, worker, iframe and other transports

- **Current limitation.** WebSocket message frames are observed but not enforced (A7a delivered 10/10). Dedicated workers were stopped in one case but coverage isn't claimed. Service workers, WebRTC and same-site child iframes are untested.
- **Proposed approach.** Inspect outgoing WebSocket frames where the engine allows; add fixtures for each worker type and same-site iframes; report anything unenforceable as unsupported.
- **User benefit.** Fewer ways around the protection.
- **Main challenge.** Frames can't be paused in CDP as requests can; binary payloads.
- **Success measure.** New Leak Lab cases per transport, each with receiver-side evidence, moving from "unsupported" to "protection confirmed" without new functionality failures.

## 4. Navigation integrity, race hardening and timeouts

- **Current limitation.** A link rewritten just before the person's click carries a value (A8a, 10/10 delivered). If field state can't be fetched within 250 ms, the request continues (fail-open).
- **Proposed approach.** Freeze a link's target at pointerdown and compare at navigation; make the timeout path fail closed for requests carrying values, with measured breakage.
- **User benefit.** Closes the measured bypass and removes the fail-open path.
- **Main challenge.** Legitimate sites that rewrite links (analytics redirects, SSO) and slow pages.
- **Success measure.** A8a delivered 0/10, no new legitimate failures, and timeout frequency measured under load.

## 5. Tracker Radar Detector integration

- **Current limitation.** `FormLeakCollector` writes per-site findings (`data.formLeak`), but Tracker Radar Detector doesn't read them.
- **Proposed approach.** A per-domain signal such as "receives typed identifiers before submission on N sites", with first-party and same-origin findings kept out of third-party scores, behind the detector's `minSites` threshold.
- **User benefit.** Receivers that collect typed data can be found at scale and reviewed for blocking rules.
- **Main challenge.** Separating observed transmission from tracking purpose; avoiding false accusations of first parties.
- **Success measure.** Detector output validated against the collector's fixture ground truth, and maintainers' review of the field design.

## 6. Authorised observe-mode research and broader validation

- **Current limitation.** All results come from our own test pages; the macOS pilot covered 2 scenarios; Chrome memory wasn't measured; DuckDuckGo's known-tracker case is inconclusive.
- **Proposed approach.** Observe-mode crawls (never blocking, synthetic identities, authorised sites only), fixtures written by someone other than the guard's author, memory profiling, the full matrix on other browsers, and a representative known-tracker test.
- **User benefit.** Evidence about real sites rather than lab pages.
- **Main challenge.** Doing this ethically and within site terms; real-site variability.
- **Success measure.** Disclosure prevalence and breakage rates with confidence intervals from authorised real-site data, and independently written fixtures passing.

## 7. More identifiers, partial values and information flow

- **Current limitation.** Only email and phone; keyed or salted hashes, encryption, values split across requests and partial keystrokes aren't detected.
- **Proposed approach.** Add identifier types one at a time with their own normalisation, detect partial-value streams by timing, and study taint-style information flow in the engine as an alternative to value matching.
- **User benefit.** Protection for more of what people type.
- **Main challenge.** False positives grow with every new identifier type; information flow is costly and engine-specific.
- **Success measure.** Per-identifier precision and recall on fixtures, and value-free noise tests with zero matches.
