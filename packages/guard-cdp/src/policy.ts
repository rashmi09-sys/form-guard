// Form Guard disclosure policy (pure, synchronous, no I/O).
// See docs/spec.md §4: P1 (pre-submit), P2 (post-submit, not the bound
// submission), FC1 (bound submission), FC2 (field-owner frame), FC3 (declared
// functional endpoint), site exceptions, and uninspectable bodies.
import { scan, type Match, type ProtectedEntry } from '../../matcher/src/index.ts';

export interface Entry { key: string; frameOrigin: string; formKey: string | null; kind: 'email' | 'phone'; prot: ProtectedEntry; current: boolean }
export interface Authorization {
  id: string; frameOrigin: string; formKey: string; action: string; method: string;
  fieldKeys: Set<string>;          // every entry key (any value version) belonging to this form
  currentKeys: string[];           // entry keys of the values in the form at submit time
  armedAt: number; consumed: boolean;
}
export interface FunctionalControl { id: string; site: string; method: string; pathPattern: string; kinds: string[]; transforms: string[] }
export interface Config {
  mode: 'enforce' | 'observe';
  submissionWindowMs: number;
  uninspectableBody: 'block' | 'allow';
  exceptions: string[];            // top-level hosts
  functionalControls: FunctionalControl[];
}
export interface Req {
  url: string; method: string; resourceType: string;
  requesterOrigin: string; isSubframe: boolean; topHost: string;
  body: string | null; bodyStatus: 'none' | 'inline' | 'entries' | 'uninspectable';
  headers?: Record<string, string>;
}
export interface Decision { decision: 'allow' | 'block'; rule: string; matches: Match[]; consumed?: string }

const originOf = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };
const originPath = (u: string) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return u; } };
const isPlain = (t: string) => t.startsWith('plain(') || t.startsWith('url(');

export function decide(req: Req, entries: Entry[], auths: Authorization[], cfg: Config, now: number): Decision {
  if (cfg.exceptions.includes(req.topHost)) return { decision: 'allow', rule: 'EXCEPTION', matches: [] };
  if (!entries.length) return { decision: 'allow', rule: 'NO_PROTECTED_VALUES', matches: [] };

  const matches = scan({ url: req.url, body: req.body, headers: req.headers }, entries.map(e => e.prot));
  if (!matches.length) {
    if (req.bodyStatus === 'uninspectable' && cfg.uninspectableBody === 'block') return { decision: 'block', rule: 'UNINSPECTABLE_BODY', matches: [] };
    return { decision: 'allow', rule: 'NO_MATCH', matches: [] };
  }
  const byKey = new Map(entries.map(e => [e.key, e]));
  const matched = matches.map(m => byKey.get(m.fieldId)!).filter(Boolean);

  // FC1: the bound submission. One request per trusted submit gesture.
  for (const a of auths) {
    if (a.consumed || now - a.armedAt > cfg.submissionWindowMs) continue;
    if (originPath(req.url) !== originPath(a.action)) continue;
    if (req.requesterOrigin !== a.frameOrigin) continue;
    const navigation = req.resourceType === 'Document';
    if (navigation ? req.method !== a.method : !['Fetch', 'XHR'].includes(req.resourceType)) continue;
    if (!matched.every(e => a.fieldKeys.has(e.key))) continue;                      // only this form's values
    const plainKeys = new Set(matches.filter(m => isPlain(m.transform)).map(m => m.fieldId));
    if (!a.currentKeys.every(k => plainKeys.has(k))) continue;                      // carries the form's data as submitted
    a.consumed = true;
    return { decision: 'allow', rule: 'FC1_BOUND_SUBMISSION', matches, consumed: a.id };
  }

  // FC2: a subframe sending values typed in that same subframe to its own origin.
  if (req.isSubframe && originOf(req.url) === req.requesterOrigin && matched.every(e => e.frameOrigin === req.requesterOrigin)) {
    return { decision: 'allow', rule: 'FC2_FIELD_OWNER_FRAME', matches };
  }

  // FC3: declared functional endpoint from remote config (plaintext only).
  let path = ''; try { path = new URL(req.url).pathname; } catch { /* ignore */ }
  for (const fc of cfg.functionalControls) {
    if (fc.site !== req.topHost || fc.method !== req.method || !new RegExp(fc.pathPattern).test(path)) continue;
    if (originOf(req.url) !== `https://${fc.site}`) continue;
    if (!matched.every(e => fc.kinds.includes(e.kind))) continue;
    if (!matches.every(m => fc.transforms.includes('plain') && isPlain(m.transform))) continue;
    return { decision: 'allow', rule: `${fc.id}_FUNCTIONAL_CONTROL`, matches };
  }

  const submitted = auths.some(a => matched.some(e => a.fieldKeys.has(e.key)));
  const rule = submitted ? 'P2_POST_SUBMIT_UNBOUND' : 'P1_PRE_SUBMIT';
  return { decision: cfg.mode === 'enforce' ? 'block' : 'allow', rule: cfg.mode === 'enforce' ? rule : `OBSERVE_${rule}`, matches };
}
