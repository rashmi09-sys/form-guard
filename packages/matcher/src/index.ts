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

/** Scan one request against all protected entries. Pure, synchronous. */
export function scan(req: RequestView, entries: ProtectedEntry[]): Match[] {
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
