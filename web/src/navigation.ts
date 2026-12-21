// Answers to the questions people bring to a record: where it happens, what governs it,
// how it is checked and which words it uses. Every answer keeps the records it passed
// through, so a reader sees "via Private showings" instead of an unexplained link.
// Built on the typed reading in ontology.ts; the service stays the authority for findings.
import { edgesBetween, labelFrom, ontology, type TypedEdge } from './ontology';
import type { ContextIndex, ContextRecord } from './context-model';

export interface Connection {
  edge: TypedEdge;
  other: ContextRecord;
  /** The edge starts at the record being read. */
  outgoing: boolean;
  /** The relation in words from the record's own side. */
  label: string;
}

const cache = new WeakMap<ContextIndex, Map<string, Connection[]>>();

/** Every typed relation of a record. A pair keeps each direction it has, so mutual dependencies stay visible. */
export function connections(index: ContextIndex, record: ContextRecord): Connection[] {
  let byRecord = cache.get(index);
  if (!byRecord) cache.set(index, byRecord = new Map());
  let found = byRecord.get(record.id);
  if (!found) {
    found = index.neighbors(record).flatMap(other => edgesBetween(ontology, record, other)
      .map(edge => ({edge, other, outgoing: edge.from === record.id, label: labelFrom(edge, record.id)})));
    byRecord.set(record.id, found);
  }
  return found;
}

/** Records joined to this one by a relation, read in its canonical direction. Untyped links are left out. */
export function related(index: ContextIndex, record: ContextRecord, relation: string, outgoing: boolean, kinds?: string[]): ContextRecord[] {
  const seen = new Set<string>();
  return connections(index, record)
    .filter(c => c.edge.relation === relation && c.outgoing === outgoing && (!kinds || kinds.includes(c.other.kind)))
    .map(c => c.other)
    .filter(other => !seen.has(other.id) && !!seen.add(other.id));
}

export const byTitle = (a: ContextRecord, b: ContextRecord) => (a.title || a.key).localeCompare(b.title || b.key);

/** A record reached through others. `via` lists each distinct route, in reading order; an empty route means direct. */
export interface Reached {
  record: ContextRecord;
  via: ContextRecord[][];
}

class Reach {
  private items = new Map<string, Reached>();
  add(record: ContextRecord, via: ContextRecord[]) {
    const item = this.items.get(record.id) ?? {record, via: []};
    const key = via.map(r => r.id).join('>');
    if (!item.via.some(path => path.map(r => r.id).join('>') === key)) item.via.push(via);
    this.items.set(record.id, item);
  }
  list(): Reached[] {
    return [...this.items.values()].sort((a, b) => byTitle(a.record, b.record));
  }
}

/** Rules that govern a record directly. */
export const rulesOf = (index: ContextIndex, record: ContextRecord) =>
  related(index, record, 'governed-by', true, ['business-rule', 'architecture-rule', 'agent-rule']);

/** Operations and features a rule governs. */
export const governedBy = (index: ContextIndex, rule: ContextRecord) =>
  related(index, rule, 'governed-by', false, ['operation', 'feature']);

/**
 * Screens where a record matters. A rule reaches a screen directly, or through an
 * operation or feature it governs that appears there. The operation and feature
 * routes are a union: neither is a required step.
 */
export function screensOf(index: ContextIndex, record: ContextRecord): Reached[] {
  const reach = new Reach();
  const direct = (r: ContextRecord, via: ContextRecord[]) => {
    for (const screen of related(index, r, 'appears-on', true, ['screen'])) reach.add(screen, via);
  };
  if (record.kind === 'screen') return [];
  direct(record, []);
  if (record.kind === 'business-rule' || record.kind === 'architecture-rule' || record.kind === 'agent-rule') {
    // A screen may name the rule itself, as well as reach it through what the rule governs.
    for (const screen of related(index, record, 'governed-by', false, ['screen'])) reach.add(screen, []);
    for (const target of governedBy(index, record)) direct(target, [target]);
  }
  if (record.kind === 'term') {
    for (const rule of usesOf(index, record)) for (const item of screensOf(index, rule))
      for (const path of item.via) reach.add(item.record, [rule, ...path]);
  }
  return reach.list();
}

/** Records that explicitly use a term. */
export const usesOf = (index: ContextIndex, term: ContextRecord) => related(index, term, 'uses-term', false).sort(byTitle);

export interface ScreenTask {
  operation: ContextRecord;
  features: {feature: ContextRecord; rules: ContextRecord[]}[];
  /** Rules on the operation that no listed feature carries. */
  rules: ContextRecord[];
}

export interface ScreenAnswer {
  tasks: ScreenTask[];
  /** Features shown on the screen that no task on it uses. */
  features: {feature: ContextRecord; rules: ContextRecord[]}[];
  /** Every rule associated with the screen, each with the records that connect it. */
  rules: Reached[];
}

/** What a person can do on a screen, and the rules that apply there. */
export function screenAnswer(index: ContextIndex, screen: ContextRecord): ScreenAnswer {
  const on = related(index, screen, 'appears-on', false);
  const operations = on.filter(r => r.kind === 'operation').sort(byTitle);
  const shown = on.filter(r => r.kind === 'feature');
  const reach = new Reach();
  for (const rule of related(index, screen, 'governed-by', true)) reach.add(rule, []);
  // The same direct link written from the rule's side: the rule appears on this screen.
  for (const rule of on.filter(r => ['business-rule', 'architecture-rule', 'agent-rule'].includes(r.kind))) reach.add(rule, []);
  const placed = new Set<string>();
  const tasks = operations.map(operation => {
    const governing = rulesOf(index, operation);
    const features = related(index, operation, 'has-feature', true, ['feature']).sort(byTitle).map(feature => {
      placed.add(feature.id);
      // A feature's other rules belong to its other tasks. Here only rules that govern this task count.
      return {feature, rules: governing.filter(rule => rulesOf(index, feature).includes(rule)).sort(byTitle)};
    });
    const carried = new Set(features.flatMap(f => f.rules.map(r => r.id)));
    for (const rule of governing) reach.add(rule, [operation]);
    return {operation, features, rules: governing.filter(rule => !carried.has(rule.id)).sort(byTitle)};
  });
  const features = shown.filter(f => !placed.has(f.id)).sort(byTitle).map(feature => {
    return {feature, rules: rulesOf(index, feature).sort(byTitle)};
  });
  for (const feature of shown) for (const rule of rulesOf(index, feature)) reach.add(rule, [feature]);
  return {tasks, features, rules: reach.list()};
}

export interface Verification {
  /** Tests written by people that verify the record. */
  authored: ContextRecord[];
  /** Tests Contexture read from source assertions. */
  analysis: ContextRecord[];
  /** Tests reached through the rules that govern a feature or operation. Never added to the direct count. */
  throughRules: Reached[];
}

/** How a record is checked. Authored tests and source analysis are told apart, so one check is not counted twice. */
export function verification(index: ContextIndex, record: ContextRecord): Verification {
  const tests = related(index, record, 'covered-by', true, ['test']).sort(byTitle);
  const reach = new Reach();
  if (record.kind === 'operation' || record.kind === 'feature' || record.kind === 'screen') {
    for (const rule of rulesOf(index, record)) for (const test of related(index, rule, 'covered-by', true, ['test'])) reach.add(test, [rule]);
  }
  const authored = tests.filter(t => !t.generated);
  const through = reach.list().filter(item => !tests.includes(item.record));
  // A source analysis of a check already listed by title describes that check, not another one.
  const known = new Set([...authored, ...through.filter(i => !i.record.generated).map(i => i.record)].map(checkName));
  return {
    authored,
    analysis: tests.filter(t => t.generated),
    throughRules: through.filter(item => !item.record.generated || !known.has(checkName(item.record))),
  };
}

const checkName = (test: ContextRecord) => (test.title || test.key).trim().toLowerCase();

/** Direct tests. Every authored test counts; a source analysis counts only when no authored test names the same check. */
export function testCount(index: ContextIndex, record: ContextRecord): number {
  const {authored, analysis} = verification(index, record);
  const named = new Set(authored.map(checkName));
  return authored.length + new Set(analysis.map(checkName).filter(name => !named.has(name))).size;
}

/** Glossary terms a record uses: its own, then those of the rules that govern it. */
export function termsOf(index: ContextIndex, record: ContextRecord): Reached[] {
  const reach = new Reach();
  for (const term of related(index, record, 'uses-term', true, ['term'])) reach.add(term, []);
  if (record.kind === 'feature' || record.kind === 'operation' || record.kind === 'screen') {
    const rules = record.kind === 'screen' ? screenAnswer(index, record).rules.map(r => r.record) : rulesOf(index, record);
    for (const rule of rules) for (const term of related(index, rule, 'uses-term', true, ['term'])) reach.add(term, [rule]);
  }
  return reach.list();
}

export interface TermUsage {
  uses: ContextRecord[];
  features: Reached[];
  operations: Reached[];
  screens: Reached[];
  broader: ContextRecord[];
  narrower: ContextRecord[];
}

/** Where a term is used and what that reaches in the product. */
export function termUsage(index: ContextIndex, term: ContextRecord): TermUsage {
  const uses = usesOf(index, term);
  const features = new Reach();
  const operations = new Reach();
  for (const user of uses) {
    if (user.kind === 'feature') features.add(user, []);
    if (user.kind === 'operation') operations.add(user, []);
    for (const target of governedBy(index, user)) (target.kind === 'feature' ? features : operations).add(target, [user]);
  }
  return {
    uses, features: features.list(), operations: operations.list(), screens: screensOf(index, term),
    broader: related(index, term, 'broader', true, ['term']),
    narrower: related(index, term, 'broader', false, ['term']).sort(byTitle),
  };
}

/** A glossary term whose title, alias or avoided word matches a query, for search to suggest. */
export function preferredTerm(index: ContextIndex, query: string): {term: ContextRecord; matched: string; avoided: boolean} | undefined {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return undefined;
  const words = (value?: string) => String(value ?? '').split(/[\n,]/).map(s => s.trim().toLowerCase()).filter(Boolean);
  // The same whole-word reading as the wording check: a word, or its plural with "s" or "es".
  const same = (a: string) => [a, a + 's', a + 'es'].includes(q) || [q, q + 's', q + 'es'].includes(a);
  for (const term of index.byKind.get('term') ?? []) {
    const avoid = words(term.fields.Avoid).find(same);
    if (avoid) return {term, matched: avoid, avoided: true};
  }
  for (const term of index.byKind.get('term') ?? []) {
    const alias = [term.title.toLowerCase(), ...words(term.fields.Aliases)].find(same);
    if (alias) return {term, matched: alias, avoided: false};
  }
  return undefined;
}

/** The connecting records in words: "via Private showings" or "via Private showings or Schedule a showing". */
export function viaText(paths: ContextRecord[][]): string {
  const named = paths.filter(p => p.length).map(p => p.map(r => r.title || r.key).join(' › '));
  if (!named.length) return '';
  return 'via ' + (named.length > 2 ? named.slice(0, 2).join(', ') + ' and ' + (named.length - 2) + ' more' : named.join(' or '));
}
