# C11: signups sent by `fetch()` from a plain button click

**Status:** known compatibility failure, kept on purpose. 0/10 runs work with Form Guard (10/10 without).

## What the page does

A "Join" button that is *not* inside a `<form>` submit flow. Its click handler reads the email field
and calls `fetch('/api/join', {body: email})`. No `submit` event fires, so Form Guard has no
"the user pressed Submit for this form, to this destination" moment to authorise, and the request is
blocked by the pre-submit rule (P1), like any other request carrying the typed value.

## Can the intended request be told apart from a tracker on the same click?

We looked at every signal the browser exposes at that moment. None separates them reliably.

| Signal | Why it fails |
|---|---|
| **User activation** (`isTrusted` click, transient activation) | A tracker that registered its own click listener on the same button runs inside the *same* activation. Case A1a shows trackers already do this for submit. |
| **Destination** (same origin as the page) | First-party collectors and server-side tag managers live on the site's own origin or subdomain (cases S2, S3, A3b). "Same origin" is exactly what they rely on. |
| **Request shape** (all fields of the form, plaintext) | Tracker copies of the whole form in plaintext exist (case A1d). A hashed single field is a tracker tell, but a plaintext full copy is not a signup tell. |
| **Initiating script** (CDP `initiator.stack` URL) | Scripts are commonly bundled into one first-party file, and self-hosted tag managers serve tracker code from the site's origin. A script URL is not an intent. |
| **First request wins** | Listener order is controlled by the page; A1a registers the tracker first. |
| **Element semantics** (button text "Subscribe", `type=button`) | Trivially copied by the tracker; also language-dependent. |

Allowing any of these would re-open the same-click and first-party bypasses that the current rules
block (A1a, A1d, S2, S3). That trades a measured protection for a compatibility percentage, so we
didn't do it.

## What could work (not implemented)

1. **Declared destination.** If the page declares where the field goes (`<form action>` or a
   `formaction` attribute on the button), a trusted click on that button can be treated like a submit
   bound to that destination (FC1 rules: same data, that recipient, 5 s). Sites that declare nothing
   keep today's behaviour. This is safe because it adds no new trust, but it only helps sites that
   declare a destination.
2. **Per-site exceptions in Privacy Configuration** (the FC3 mechanism already used by case C8). This is
   breakage-driven, reviewable and reversible, and it's how browser privacy features usually handle the long tail.
3. **Ask the person** once per site ("Send your email to shop.example?"). This is the most honest option, but it has a UX
   cost and needs research.
4. **Measure first.** We don't know how common button-fetch signups are on real sites. A crawl of real
   signup forms, sending synthetic emails only, should come before choosing between 1–3.

## Other known bypasses (unchanged)

- **WebSocket message frames** (A7a): CDP's Fetch domain doesn't pause WebSocket frames. A native
  implementation could inspect `WebSocket.send` in the content-scope layer, but we haven't built or measured that.
- **Link rewrite on mousedown** (A8a): the user-clicked-link rule allows the clicked URL. A fix is to
  freeze the link's `href` at `pointerdown` in the isolated world and compare it with the navigation, but
  we haven't built or measured that.
- **Keyed or salted hashes, encryption, splitting a value across requests**: can't be caught by value
  matching at all.
- **Fail-open** if field state can't be pulled within 250 ms (prototype only).
