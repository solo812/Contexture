// Plain-language helpers for what an owner reads: product names, rule titles, role filters, agent notes and coverage.
// Keep this module free of runtime imports so web/src/guide-model.test.mjs can load it on its own.
import type { ContextRecord } from './context-model';

/** Short vowel-less tokens such as "fd" or "crm" are initialisms. A title from the data always wins. */
export function productName(key: string, title?: string): string {
  if (title?.trim()) return title.trim();
  return key.split(/[-_\s]+/).filter(Boolean).map(word =>
    /^[b-df-hj-np-tv-xz0-9]{1,4}$/i.test(word) && /[a-z]/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1),
  ).join(' ');
}

interface ScopeLike { repo: string; worktree: string }
/** The checkout code only tells two checkouts of one repository apart. */
export function checkoutShown(scope: ScopeLike, scopes: ScopeLike[]): boolean {
  return scopes.some(other => other.repo === scope.repo && other.worktree !== scope.worktree);
}

const codeToken = '[A-Z][A-Z0-9]*(?:[-_.][A-Z0-9]+)+|[A-Z]+[0-9][A-Z0-9]*';
const leadingCode = new RegExp('^\\s*(?:' + codeToken + ')\\s*(?:[—–:·|]|-(?=\\s))\\s*');
// A code with a separator and a digit, such as SM-009, needs no punctuation after it.
const leadingNumbered = /^\s*(?=[A-Z0-9_.-]*[0-9])[A-Z][A-Z0-9]*(?:[-_.][A-Z0-9]+)+\s+(?=\p{L})/u;
const trailingCode = new RegExp('\\s*[([]\\s*(?:' + codeToken + ')\\s*[)\\]]\\s*$');
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A rule title without its code: "MISSED-APPOINTMENT — Missed appointments come up" reads "Missed appointments come up". */
export function plainTitle(title: string, code = ''): string {
  let plain = title.trim();
  if (code.trim()) plain = plain.replace(new RegExp('^\\s*' + escape(code.trim()) + '\\s*(?:[—–:·|-]\\s*)?', 'i'), '');
  plain = plain.replace(leadingCode, '').replace(leadingNumbered, '').replace(trailingCode, '').trim();
  if (!plain) return title.trim();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** The Rule ID of a rule record, from its field or from the code its title starts with. */
export function ruleCode(record: Pick<ContextRecord, 'title' | 'fields'>): string {
  const field = record.fields?.['Rule ID']?.trim();
  if (field) return field;
  const match = record.title.match(new RegExp('^\\s*(' + codeToken + ')\\s*(?:[—–:·|]|-\\s)'));
  return match?.[1] ?? '';
}

/** The title to show for any record. Only rules carry codes in their titles. */
export function recordTitle(record: Pick<ContextRecord, 'title' | 'key' | 'kind' | 'fields'>): string {
  const title = record.title || record.key;
  return record.kind.endsWith('-rule') ? plainTitle(title, ruleCode({ title, fields: record.fields })) : title;
}

const qualifier = /^(?:signed[- ]in|any|every|all|only|a|an|the)\s+/i;
function withoutParentheses(value: string): string {
  let out = '';
  let depth = 0;
  for (const char of value) {
    if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (!depth) out += char;
  }
  return out;
}
function roleName(part: string): string {
  let text = part.trim().replace(/[\s:,]+$/, '');
  while (qualifier.test(text)) text = text.replace(qualifier, '');
  const words = text.split(/\s+/).filter(Boolean);
  const capital = (word: string) => /^\p{Lu}/u.test(word) && !/\p{Ll}\p{Lu}/u.test(word) && !/[=<>{}]/.test(word);
  if (!words.length || !capital(words[0])) return '';
  if (words.length <= 3 && words.every((word, i) => !i || /^[\p{L}-]+$/u.test(word))) return words.join(' ');
  const lead: string[] = [];
  for (const word of words) { if (capital(word)) lead.push(word); else break; }
  return lead.length && lead.length <= 3 && /^(?:of|at|for|in|on|with|from)$/i.test(words[lead.length] ?? '') ? lead.join(' ') : '';
}

/** Short role names in a free-text role value. Sentences and code names yield nothing; callers group those under "Other". */
export function roleNames(raw: string): string[] {
  const names = new Map<string, string>();
  for (const line of withoutParentheses(raw).split(/\n+/))
    for (const sentence of line.split(/[.;!?]+(?:\s+|$)/))
      for (const part of sentence.replace(/^[^:]*:\s*/, '').split(/,|\s+(?:or|and|&)\s+|\s*\/\s*/)) {
        const name = roleName(part);
        if (name) names.set(name.toLowerCase(), name);
      }
  return [...names.values()];
}
export const otherChoice = 'Other';
/** Filter choices for a role or audience value: its short names, or "Other". */
export function roleChoices(raw: string): string[] {
  if (!raw.trim()) return [];
  const names = roleNames(raw);
  return names.length ? names : [otherChoice];
}

// Bookkeeping kept by documentation agents. An owner never needs it to understand the product.
const agentFields = new Set(['verification status', 'conditions checked', 'coverage gap', 'next verification', 'source reconciliation',
  'checked', 'verification evidence', 'last verified', 'agent context', 'rule mapping status', 'candidate decisions', 'rule candidates',
  'hash check', 'weak check', 'also unverified', 'not covered at all', 'workbook counts', 'source excerpts', 'source fingerprint']);
const agentNote = /\btracers?\b|\bthis (?:trace|tracing|pass)\b|\bnot opened\b|\bopened in a browser\b|\bfiles not (?:opened|read)\b|\bwas not read\b|\bwere not read\b|\bnot read in\b|^read in code\b|\bverification bookkeeping\b/i;

export function agentField(name: string): boolean {
  return agentFields.has(name.trim().toLowerCase());
}

/** The value with notes between agents removed, sentence by sentence. Empty when nothing is left for an owner. */
export function ownerText(value: string): string {
  return value.split('\n').map(line => line.split(/(?<=[.!?])\s+(?=[\p{Lu}0-9"“(])/u).filter(sentence => !agentNote.test(sentence.trim())).join(' ').trim())
    .filter(Boolean).join('\n');
}

const placeholder = /^source map for .+ the feature behavio(?:u)?r needs review\.?$/i;
/** A feature, screen or rule is documented unless its status says otherwise or it only holds a placeholder. */
export function isDocumented(record: Pick<ContextRecord, 'summary' | 'fields'>): boolean {
  const status = record.fields?.['Documentation status']?.trim();
  if (status) return !/^undocumented$/i.test(status);
  const summary = record.summary.trim();
  return Boolean(summary) && summary !== 'Not documented yet.' && !placeholder.test(summary);
}

export function isGenerated(record: Pick<ContextRecord, 'generated'>): boolean {
  return record.generated === true;
}

/** Newline lists such as "Implemented in" and "Tests". */
export function listed(value: string | undefined): string[] {
  return [...new Set((value ?? '').split('\n').map(line => line.trim()).filter(Boolean))];
}

/** "path · test name" splits into the test's name and its file. */
export function testEntry(value: string): { path: string; name: string } {
  const at = value.indexOf(' · ');
  return at < 0 ? { path: value, name: '' } : { path: value.slice(0, at).trim(), name: value.slice(at + 3).trim() };
}

/** Where the product and the rule disagree. A rule flagged without a place still disagrees, as the service counts it. */
export function disagreement(record: Pick<ContextRecord, 'fields'>): string {
  const where = record.fields?.['Where the product differs']?.trim();
  if (where) return where;
  return /product differs/i.test(record.fields?.['Verification status'] ?? '') ? 'The record does not say where.' : '';
}

export interface Coverage {
  features: { documented: number; undocumented: number };
  rules: { total: number; implemented: number; tested: number };
  screens: { total: number; described: number; withRules: number };
  undocumented: string[];
}
export interface Drift { id: string; rule: string; source: string; text: string }
/** agentFields: fields the service marks as notes for agents, shown only in the agent view. */
export interface GuideStatus { coverage?: Coverage; drift: Drift[]; agentFields: string[] }

const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
function validCoverage(value: unknown): value is Coverage {
  const c = value as Coverage | undefined;
  return Boolean(c && count(c.features?.documented) && count(c.features?.undocumented) && count(c.rules?.total) && count(c.rules?.implemented)
    && count(c.rules?.tested) && count(c.screens?.total) && count(c.screens?.described) && count(c.screens?.withRules) && Array.isArray(c.undocumented));
}
function validDrift(value: unknown): Drift[] | undefined {
  return Array.isArray(value) ? value.filter((row): row is Drift => row && typeof row.id === 'string' && typeof row.text === 'string')
    .map(row => ({ id: row.id, rule: String(row.rule ?? ''), source: String(row.source ?? ''), text: row.text })) : undefined;
}

/** The one place that reads the service's coverage and drift. Each source may be a plan or context response, or nothing (older service). */
export function guideStatus(...sources: unknown[]): GuideStatus {
  let coverage: Coverage | undefined;
  let drift: Drift[] | undefined;
  let agentFields: string[] | undefined;
  // The service sends them under "reference" in the plan; a payload may also carry them at the top level.
  for (const source of sources.flatMap(item => [item, (item as { reference?: unknown } | null)?.reference])) {
    if (!source || typeof source !== 'object') continue;
    const value = source as { coverage?: unknown; drift?: unknown };
    if (!coverage && validCoverage(value.coverage)) coverage = value.coverage;
    drift ??= validDrift(value.drift);
    const fields = (source as { agent_fields?: unknown }).agent_fields;
    if (!agentFields && Array.isArray(fields)) agentFields = fields.filter((name): name is string => typeof name === 'string');
  }
  return { coverage, drift: drift ?? [], agentFields: agentFields ?? [] };
}

/** The same numbers counted from the records, for a service that does not send them. */
export function countCoverage(records: ContextRecord[], neighbors: (record: ContextRecord) => ContextRecord[]): Coverage {
  const of = (kind: string) => records.filter(record => record.kind === kind);
  const features = of('feature');
  const rules = of('business-rule');
  const screens = of('screen');
  const undocumented = features.filter(feature => !isDocumented(feature));
  return {
    features: { documented: features.length - undocumented.length, undocumented: undocumented.length },
    rules: { total: rules.length,
      implemented: rules.filter(rule => listed(rule.fields['Implemented in']).length || rule.fields['Source excerpts']?.trim().startsWith('[{')).length,
      tested: rules.filter(rule => listed(rule.fields.Tests).length).length },
    screens: { total: screens.length, described: screens.filter(isDocumented).length,
      withRules: screens.filter(screen => neighbors(screen).some(item => item.kind === 'business-rule')).length },
    undocumented: undocumented.map(feature => feature.id).sort(),
  };
}
