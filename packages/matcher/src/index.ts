// Form Guard matcher: turns a protected value into the published set of
// recognised variants, and scans an outgoing request for any of them.
//
// Privacy rule: nothing returned by this module contains a protected value
// or a variant of one. Matches carry only field id, field kind and the name
// of the transformation that matched.
import { createHash } from 'node:crypto';

export type FieldKind = 'email' | 'phone';

export interface Variant {
  needle: string;          // the string searched for (never logged)
  transform: string;       // e.g. "sha256-hex(normalised)"
  caseInsensitive: boolean;
}

export interface Match {
  fieldId: string;
  kind: FieldKind;
  transform: string;
  location: 'url' | 'body' | 'header';
  decodedLayer: 'none' | 'url' | 'base64';
}

const MIN_PHONE_DIGITS = 7;

export function isProtectable(value: string, kind: FieldKind): boolean {
  const v = value.trim();
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  return v.replace(/\D/g, '').length >= MIN_PHONE_DIGITS;
}

/** Normal forms of a value. Keys are stable names used in transform labels. */
export function normalise(value: string, kind: FieldKind, defaultCountry = '1'): Record<string, string> {
  const out: Record<string, string> = { raw: value };
  const t = value.trim();
  if (kind === 'email') {
    out.trim = t;
    out.norm = t.toLowerCase();
  } else {
    const digits = t.replace(/\D/g, '');
    out.digits = digits;
    // E.164 without and with '+'. If the user typed a leading '+', digits already
    // include the country code; otherwise prefix the default country when the
    // number looks national (10 digits for NANP).
    const intl = t.startsWith('+') || t.startsWith('00') ? digits.replace(/^00/, '')
      : (digits.length === 10 ? defaultCountry + digits : digits);
    out.norm = intl;            // Meta-style: digits incl. country code
    out.e164 = '+' + intl;      // Google-style
    out.national = intl.length > 10 ? intl.slice(-10) : digits;
  }
  return out;
}

const HASHES = ['sha256', 'sha1', 'md5'] as const;

function b64(s: string | Buffer): string { return Buffer.from(s).toString('base64'); }
function b64url(s: string | Buffer): string { return Buffer.from(s).toString('base64url'); }

/** The published, finite list of recognised transformations. */
export function variants(value: string, kind: FieldKind, defaultCountry = '1'): Variant[] {
  const forms = normalise(value, kind, defaultCountry);
  const seen = new Map<string, Variant>();
  const add = (needle: string, transform: string, caseInsensitive: boolean) => {
    if (!needle || needle.length < 6) return;           // too short to be a meaningful identifier
    const key = (caseInsensitive ? needle.toLowerCase() : needle) + '\u0000' + caseInsensitive;
    if (!seen.has(key)) seen.set(key, { needle: caseInsensitive ? needle.toLowerCase() : needle, transform, caseInsensitive });
  };
  for (const [name, s] of Object.entries(forms)) {
    if (kind === 'phone' && name === 'raw') continue;    // raw phone formatting is covered by digits/e164 plus raw-url below
    add(s, `plain(${name})`, kind === 'email');
    add(encodeURIComponent(s), `url(${name})`, kind === 'email');
    add(b64(s), `base64(${name})`, false);
    add(b64url(s), `base64url(${name})`, false);
  }
  if (kind === 'phone') { add(forms.raw.trim(), 'plain(raw)', false); add(encodeURIComponent(forms.raw.trim()), 'url(raw)', false); }
  // Hashes are computed over the normalised forms ad platforms specify.
  const hashInputs = kind === 'email' ? { norm: forms.norm } : { norm: forms.norm, e164: forms.e164 };
  for (const [name, s] of Object.entries(hashInputs)) {
    for (const h of HASHES) {
      const d = createHash(h).update(s).digest();
      add(d.toString('hex'), `${h}-hex(${name})`, true);
      add(d.toString('base64'), `${h}-base64(${name})`, false);
      add(d.toString('base64url'), `${h}-base64url(${name})`, false);
      add(encodeURIComponent(d.toString('base64')), `${h}-base64-url(${name})`, false);
      add(b64(d.toString('hex')), `base64(${h}-hex(${name}))`, false);
    }
  }
  return [...seen.values()];
}

export interface ProtectedEntry { fieldId: string; kind: FieldKind; variants: Variant[] }

export function protect(fieldId: string, value: string, kind: FieldKind, defaultCountry = '1'): ProtectedEntry | null {
  if (!isProtectable(value, kind)) return null;
  return { fieldId, kind, variants: variants(value, kind, defaultCountry) };
}

function safeDecodeURI(s: string): string { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } }

const B64_TOKEN = /[A-Za-z0-9+/_-]{16,}={0,2}/g;
function base64Layer(s: string): string {
  const parts: string[] = [];
  for (const tok of s.match(B64_TOKEN) ?? []) {
    try {
      const dec = Buffer.from(tok.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
      // keep only mostly-printable decodes to avoid noise
      if (dec && /^[\x20-\x7e\s]+$/.test(dec)) parts.push(dec);
    } catch { /* not base64 */ }
  }
  return parts.join('\n');
}

export interface RequestView { url: string; body?: string | null; headers?: Record<string, string> }

/** Reference implementation (substring search, first match per entry). Slow; kept
 *  for differential testing of the indexed scanner below. */
export function scanReference(req: RequestView, entries: ProtectedEntry[]): Match[] {
  if (!entries.length) return [];
  const layers: Array<{ text: string; location: Match['location']; decodedLayer: Match['decodedLayer'] }> = [];
  const push = (text: string | undefined | null, location: Match['location']) => {
    if (!text) return;
    layers.push({ text, location, decodedLayer: 'none' });
    const u = safeDecodeURI(text);
    if (u !== text) layers.push({ text: u, location, decodedLayer: 'url' });
    const b = base64Layer(u);
    if (b) layers.push({ text: b, location, decodedLayer: 'base64' });
  };
  push(req.url, 'url');
  push(req.body ?? undefined, 'body');
  if (req.headers) {
    for (const [k, v] of Object.entries(req.headers)) {
      if (/^(referer|cookie|x-.*|authorization)$/i.test(k)) push(v, 'header');
    }
  }
  const lowered = layers.map(l => l.text.toLowerCase());
  const out: Match[] = [];
  for (const e of entries) {
    let found = false;
    for (const v of e.variants) {
      for (let i = 0; i < layers.length && !found; i++) {
        const hay = v.caseInsensitive ? lowered[i] : layers[i].text;
        if (hay.includes(v.needle)) {
          out.push({ fieldId: e.fieldId, kind: e.kind, transform: v.transform, location: layers[i].location, decodedLayer: layers[i].decodedLayer });
          found = true;
        }
      }
      if (found) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Indexed scanner (production path).
//
// Instead of searching every variant in every decoding layer, extract candidate
// tokens with a few linear regex passes per layer (email-shaped, hex runs,
// base64 runs, phone-shaped digit runs) and look each up in a hash index built
// once per set of protected entries. Reports ALL matches (deduplicated by
// field, transformation and location), not just the first per field.
// ---------------------------------------------------------------------------
interface Hit { fieldId: string; kind: FieldKind; transform: string }
interface Index { ci: Map<string, Hit[]>; cs: Map<string, Hit[]>; phone: Map<string, Hit[]>; hexLens: Set<number>; csLens: Set<number> }
// Cache key = identity of the ProtectedEntry objects (never their ids or values:
// ids can repeat across values, which made an earlier version return stale indexes).
const indexCache = new Map<string, Index>();
const objIds = new WeakMap<ProtectedEntry, number>(); let nextObjId = 1;
const oid = (e: ProtectedEntry) => { let i = objIds.get(e); if (!i) { i = nextObjId++; objIds.set(e, i); } return i; };
const push2 = (m: Map<string, Hit[]>, k: string, h: Hit) => { const a = m.get(k); if (a) a.push(h); else m.set(k, [h]); };

export function buildIndex(entries: ProtectedEntry[], defaultCountry = '1'): Index {
  const key = entries.map(oid).join(',');
  const cached = indexCache.get(key); if (cached) return cached;
  const idx: Index = { ci: new Map(), cs: new Map(), phone: new Map(), hexLens: new Set(), csLens: new Set() };
  for (const e of entries) {
    for (const v of e.variants) {
      const h = { fieldId: e.fieldId, kind: e.kind, transform: v.transform };
      if (v.caseInsensitive) { push2(idx.ci, v.needle, h); if (/^[0-9a-f]+$/.test(v.needle)) idx.hexLens.add(v.needle.length); }
      else { push2(idx.cs, v.needle, h); const np = v.needle.replace(/=+$/, ''); push2(idx.cs, np, h); idx.csLens.add(v.needle.length); idx.csLens.add(np.length); }
    }
    if (e.kind === 'phone') {
      // digits-only keys for any formatting of the number
      for (const v of e.variants) if (/^\+?\d+$/.test(v.needle)) push2(idx.phone, v.needle.replace(/\D/g, ''), { fieldId: e.fieldId, kind: 'phone', transform: v.transform });
    }
  }
  if (indexCache.size > 64) indexCache.clear();
  indexCache.set(key, idx);
  return idx;
}

// Email candidates are found from each '@' outwards (linear time). A regex like
// /[chars]+@.../ backtracks quadratically on long runs without '@'.
const LOCAL_CH = /[A-Za-z0-9._%+\-]/, DOMAIN_CH = /[A-Za-z0-9.\-]/;
function* emailCandidates(text: string): Generator<string> {
  let at = text.indexOf('@');
  while (at !== -1) {
    let a = at; while (a > 0 && at - a < 128 && LOCAL_CH.test(text[a - 1])) a--;
    let b = at + 1; while (b < text.length && b - at < 256 && DOMAIN_CH.test(text[b])) b++;
    if (a < at && b > at + 3) yield text.slice(a, b).replace(/\.+$/, '');
    at = text.indexOf('@', at + 1);
  }
}
// Character-class tables for single-pass run extraction (regexes such as
// /[0-9a-f]{32,}/ backtrack on many short runs and cost O(n·32)).
const HEX = new Uint8Array(128), DIG = new Uint8Array(128), PHONE_SEP = new Uint8Array(128);
for (const c of '0123456789abcdefABCDEF') HEX[c.charCodeAt(0)] = 1;
for (const c of '0123456789') DIG[c.charCodeAt(0)] = 1;
for (const c of ' ().-') PHONE_SEP[c.charCodeAt(0)] = 1;
const B64 = new Uint8Array(128);
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/_-') B64[c.charCodeAt(0)] = 1;
/** Maximal runs of characters in `table` with length >= min, over a latin1 byte
 *  view of the text (same indexes as the string; tokens are ASCII). Single pass,
 *  no backtracking. If `pad`, up to two trailing '=' are included. */
function runs(text: string, bytes: Uint8Array, table: Uint8Array, min: number, pad = false): string[] {
  const out: string[] = []; const n = bytes.length; let i = 0;
  while (i < n) {
    if (table[bytes[i] & 127] === 1 && bytes[i] < 128) {
      let j = i + 1;
      while (j < n && bytes[j] < 128 && table[bytes[j]] === 1) j++;
      let e = j; if (pad && e < n && bytes[e] === 61) { e++; if (e < n && bytes[e] === 61) e++; }
      if (j - i >= min) out.push(text.slice(i, e));
      i = j + 1;
    } else i++;
  }
  return out;
}
/** Phone-shaped runs: digits with optional separators " ().-"; returns digits only. */
function phoneRuns(text: string, bytes: Uint8Array): string[] {
  const out: string[] = []; const n = bytes.length; let i = 0;
  while (i < n) {
    const c = bytes[i];
    if (c < 128 && DIG[c]) {
      let j = i, count = 0, lastDigit = i;
      while (j < n) { const d = bytes[j]; if (d < 128 && DIG[d]) { count++; lastDigit = j; j++; } else if (d < 128 && PHONE_SEP[d] && j - lastDigit <= 2) j++; else break; }
      if (count >= 7 && count <= 15) out.push(lastDigit - i + 1 === count ? text.slice(i, lastDigit + 1) : text.slice(i, lastDigit + 1).replace(/\D/g, ''));
      i = lastDigit + 1;
    } else i++;
  }
  return out;
}
const MAX_DECODE = 8192;
const BROWSER_HEADERS = /^(accept|accept-language|accept-encoding|user-agent|sec-[a-z-]+|content-type|content-length|origin|host|upgrade-insecure-requests|cache-control|pragma|connection|priority|dnt)$/i;

function scanLayer(text: string, location: Match['location'], decodedLayer: Match['decodedLayer'], idx: Index, out: Map<string, Match>, decodedOut?: string[]) {
  const add = (hits: Hit[] | undefined) => { if (!hits) return; for (const h of hits) { const k = `${h.fieldId}|${h.transform}|${location}`; if (!out.has(k)) out.set(k, { fieldId: h.fieldId, kind: h.kind, transform: h.transform, location, decodedLayer }); } };
  if (idx.ci.size) {
    for (const cand of emailCandidates(text)) {
      const t = cand.toLowerCase(); add(idx.ci.get(t));
      // tolerate trailing characters glued to the domain (e.g. "...@example.testabc"): try shorter domains
      const at = t.indexOf('@'); for (let i = t.length - 1; i > at + 3; i--) if (t[i] === '.') add(idx.ci.get(t.slice(0, i)));
      const lp = t.slice(0, at); for (let i = 0; i < lp.length; i++) if ('._%+-'.includes(lp[i])) add(idx.ci.get(t.slice(i + 1)));
    }
  }
  const bytes = Buffer.from(text, 'latin1');
  for (const tok of runs(text, bytes, B64, 8, true)) {
    // hex digests are a subset of the base64 alphabet: look for hex runs inside each token
    if (idx.ci.size && tok.length >= 32) {
      let i = 0;
      while (i < tok.length) {
        const c = tok.charCodeAt(i);
        if (c < 128 && HEX[c]) {
          let j = i + 1; while (j < tok.length) { const d = tok.charCodeAt(j); if (d < 128 && HEX[d]) j++; else break; }
          if (j - i >= 32) {
            const t = tok.slice(i, j).toLowerCase();
            if (idx.hexLens.has(t.length)) add(idx.ci.get(t));
            else if (t.length <= 4096) for (const L of idx.hexLens) for (let k = 0; k + L <= t.length; k++) add(idx.ci.get(t.slice(k, k + L)));
          }
          i = j;
        } else i++;
      }
    }
    if (idx.cs.size) {
      // Only look up strings whose length a base64 variant can have (cheap filter).
      const L = idx.csLens, n = tok.length;
      const pad = tok.charCodeAt(n - 1) === 61 ? (tok.charCodeAt(n - 2) === 61 ? 2 : 1) : 0;
      if (L.has(n)) add(idx.cs.get(tok));
      if (pad && L.has(n - pad)) add(idx.cs.get(tok.slice(0, n - pad)));
      // base64 values glued into a path ("/collect/<b64>") or after '_' / '-'
      for (let i = 0; i < n; i++) {
        const c = tok.charCodeAt(i);
        if (c === 47 || c === 95 || c === 45) {
          const m = n - i - 1;
          if (L.has(m)) add(idx.cs.get(tok.slice(i + 1)));
          if (pad && L.has(m - pad)) add(idx.cs.get(tok.slice(i + 1, n - pad)));
        }
      }
    }
    if (decodedOut && tok.length >= 16 && tok.length <= MAX_DECODE) {
      try {
        const dec = Buffer.from(tok.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        if (dec.length >= 6 && /^[\x20-\x7e\s]+$/.test(dec)) decodedOut.push(dec);
      } catch { /* not base64 */ }
    }
  }
  if (idx.phone.size) for (const d of phoneRuns(text, bytes)) {
    add(idx.phone.get(d));
    if (d.length > 10) add(idx.phone.get(d.slice(-10)));
  }
}

/** Scan one request against all protected entries. Pure, synchronous. Returns every match. */
export function scan(req: RequestView, entries: ProtectedEntry[]): Match[] {
  if (!entries.length) return [];
  const idx = buildIndex(entries);
  const out = new Map<string, Match>();
  // Decoding layers: as sent; URL-decoded up to twice (double-encoding is common
  // in nested query strings); base64-decoded tokens, themselves URL-decoded.
  // Bounded to MAX_LAYERS texts per request part.
  const MAX_LAYERS = 10;
  const doLayers = (text: string | null | undefined, location: Match['location']) => {
    if (!text) return;
    const seen = new Set<string>();
    const queue: Array<{ t: string; layer: Match['decodedLayer']; b64: boolean }> = [{ t: text, layer: 'none', b64: true }];
    while (queue.length && seen.size < MAX_LAYERS) {
      const { t, layer, b64 } = queue.shift()!;
      if (seen.has(t)) continue;
      seen.add(t);
      const decoded: string[] = [];
      scanLayer(t, location, layer, idx, out, b64 ? decoded : undefined);
      if (t.includes('%') || t.includes('+')) {
        const u = safeDecodeURI(t);                       // '+' as space (form encoding)
        let u2 = t; try { u2 = decodeURIComponent(t); } catch { /* malformed */ }   // '+' kept (base64 alphabet)
        for (const x of [u2, u]) if (x !== t && !seen.has(x)) queue.push({ t: x, layer: layer === 'base64' ? 'base64' : 'url', b64 });
      }
      for (const d of decoded) if (!seen.has(d)) queue.push({ t: d, layer: 'base64', b64: false });
    }
  };
  doLayers(req.url, 'url');
  doLayers(req.body, 'body');
  // Every request header except a fixed list of browser-controlled ones (a tracker
  // can put a value in any custom header name, not only X-*).
  if (req.headers) for (const [k, v] of Object.entries(req.headers)) if (!BROWSER_HEADERS.test(k)) doLayers(v, 'header');
  return [...out.values()];
}
