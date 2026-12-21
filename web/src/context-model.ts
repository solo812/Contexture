import { oneEdit, normalize } from './catalog-model';
import type { Scope } from './api';
import { recordTitle } from './guide-model';

export const businessRuleHint = 'Use the words your team uses. Who is affected, when does the rule apply, and what happens? Include limits and exceptions. Keep technical details in Implementation.';

export interface ContextEdit {
  field: string;
  previous: string;
  value: string;
  reason: string;
  at: string;
  actor: string;
}

export interface ContextRecord {
  beforeCommit?: string;
  ruleLock?: {locked:boolean; history:{at:string;locked:boolean}[]};
  id: string;
  kind: string;
  key: string;
  title: string;
  summary: string;
  fields: Record<string, string>;
  source: string;
  row: number;
  links: string[];
  version?: number;
  editable?: string[];
  history?: ContextEdit[];
  evidence?: { path?: string; role?: string }[];
  /** Written by the refresh from the rule pages and source map. The wording is kept in the repository, not here. */
  generated?: boolean;
}

export interface ContextPayload {
  records: ContextRecord[];
  source: string;
  revision: string;
  capture?: string;
}

export interface Section {
  id: string;
  kind: string;
  label: string;
  singular: string;
  group: string;
  about: string;
}

export const sections: Section[] = [
  { id: 'start', kind: 'start', label: 'Start here', singular: 'Guidance', group: 'Product', about: 'How this workspace is organised, what takes precedence and where to look first.' },
  { id: 'coverage', kind: 'coverage', label: 'Documentation coverage', singular: 'Discovery ledger', group: 'Needs attention', about: 'How much of the product is documented: features, rules with code and tests, and screens.' },
  { id: 'operations', kind: 'operation', label: 'Business operations', singular: 'Business operation', group: 'Product', about: 'What the product does, with the features involved and the rules that govern each operation.' },
  { id: 'screens', kind: 'screen', label: 'Screens', singular: 'Screen', group: 'Product', about: 'Entry routes, placed components and the actions they start.' },
  { id: 'features', kind: 'feature', label: 'Features', singular: 'Feature', group: 'Product', about: 'Browse product capabilities by business operation or find a feature by name or ID.' },
  { id: 'tests', kind: 'test', label: 'Tests', singular: 'Test', group: 'Product', about: 'Read what each test checks, where it can fail and what still needs verification.' },
  { id: 'business-rules', kind: 'business-rule', label: 'Business rules', singular: 'Business rule', group: 'Rules', about: 'Find the decisions that govern a business operation and the features they apply to.' },
  { id: 'decisions', kind: 'decision', label: 'Decisions', singular: 'Decision', group: 'Rules', about: 'Understand what changed, who owns the decision and which records it affects.' },
  { id: 'architecture-rules', kind: 'architecture-rule', label: 'Architecture rules', singular: 'Architecture rule', group: 'Rules', about: 'Engineering constraints and design rules, kept separate from business logic.' },
  { id: 'agent-rules', kind: 'agent-rule', label: 'Agent rules', singular: 'Agent rule', group: 'Rules', about: 'Operating guidance for agents, by trigger and scope.' },
  { id: 'work', kind: 'todo', label: 'Work', singular: 'To-do', group: 'Work and maintenance', about: 'To-dos by feature, including deferred changes, bugs and questions.' },
  { id: 'in-flight', kind: 'work', label: 'In flight', singular: 'In-flight plan', group: 'Work and maintenance', about: 'Active plans with checkpoints, verification notes and branch handoff.' },
  { id: 'ideas', kind: 'idea', label: 'Ideas', singular: 'Idea', group: 'Work and maintenance', about: 'Future ideas and parked work.' },
  { id: 'gaps', kind: 'gap', label: 'Gaps', singular: 'Gap', group: 'Work and maintenance', about: 'Known gaps with the affected behaviour and impact.' },
  { id: 'glossary', kind: 'term', label: 'Glossary', singular: 'Term', group: 'Reference', about: 'The product’s shared vocabulary: preferred words, accepted aliases, words to avoid and the names used in code.' },
  { id: 'tags', kind: 'tag', label: 'Tags', singular: 'Tag', group: 'Reference', about: 'The tag vocabulary and the records each tag is attached to.' },
  { id: 'notes', kind: 'note', label: 'Notes', singular: 'Note', group: 'Reference', about: 'Internal notes attached to the scope they affect.' },
  { id: 'design', kind: 'design', label: 'Design library', singular: 'Design entry', group: 'Reference', about: 'Design and product planning entries. Drafts here are not released behaviour.' },
  { id: 'jobs', kind: 'job', label: 'Jobs & triggers', singular: 'Job', group: 'Reference', about: 'Scheduled work, repository events, manual commands and long-running services.' },
  { id: 'documents', kind: 'document', label: 'Repository documents', singular: 'Document', group: 'Reference', about: 'Documents indexed from the repository.' },
];

export const searchSection = 'search';
export const defaultSection = 'operations';

const sectionById = new Map(sections.map(section => [section.id, section]));
const sectionByKind = new Map(sections.map(section => [section.kind, section]));

export function sectionFor(id?: string): Section | undefined {
  return id ? sectionById.get(id) : undefined;
}

export function sectionOfKind(kind: string): Section | undefined {
  return sectionByKind.get(kind);
}

export function kindName(kind: string): string {
  return sectionByKind.get(kind)?.singular ?? kind.replace(/-/g, ' ').replace(/^./, letter => letter.toUpperCase());
}

export function recordKind(record: Pick<ContextRecord, 'kind'|'generated'>) {
  return record.kind==='test' && record.generated ? 'Source analysis' : kindName(record.kind);
}

export interface ContextIndex {
  records: ContextRecord[];
  byId: Map<string, ContextRecord>;
  byKind: Map<string, ContextRecord[]>;
  byKey: Map<string, ContextRecord[]>;
  source: string;
  revision: string;
  capture?: string;
  neighbors: (record: ContextRecord) => ContextRecord[];
  text: (record: ContextRecord) => SearchText;
}

interface SearchText {
  key: string;
  title: string;
  lead: string;
  all: string;
  source:string;
}

export function buildIndex(payload: ContextPayload): ContextIndex {
  // Rule titles are read without their codes everywhere. The Rule ID stays in its own field.
  const records = payload.records.map(record => {
    const title = recordTitle(record);
    return title === record.title ? record : { ...record, title };
  });
  const byId = new Map(records.map(record => [record.id, record]));
  const byKind = new Map<string, ContextRecord[]>();
  const byKey = new Map<string, ContextRecord[]>();
  const linked = new Map<string, Set<string>>();
  const connect = (from: string, to: string) => {
    const set = linked.get(from) ?? new Set<string>();
    set.add(to);
    linked.set(from, set);
  };
  for (const record of records) {
    byKind.set(record.kind, [...(byKind.get(record.kind) ?? []), record]);
    if (record.key) byKey.set(record.key, [...(byKey.get(record.key) ?? []), record]);
    // A link is a relationship whichever side recorded it. Links to records outside this payload are dropped.
    for (const target of record.links ?? []) {
      if (target === record.id || !byId.has(target)) continue;
      connect(record.id, target);
      connect(target, record.id);
    }
  }
  const neighborCache = new Map<string, ContextRecord[]>();
  const textCache = new Map<string, SearchText>();
  return {
    records, byId, byKind, byKey, source: payload.source, revision: payload.revision, capture: payload.capture,
    neighbors(record) {
      let found = neighborCache.get(record.id);
      if (!found) {
        found = [...(linked.get(record.id) ?? [])].map(id => byId.get(id)!);
        neighborCache.set(record.id, found);
      }
      return found;
    },
    text(record) {
      let found = textCache.get(record.id);
      if (!found) {
        const title = normalize(record.title);
        const key = normalize(record.key);
        found = {
          key, title,
          lead: normalize([record.title, record.key, record.summary, canonicalText(record)].join(' ')),
          source:normalize([record.source,record.fields['Source excerpts'],record.fields['Inventory']].join(' ')),
          all: normalize([record.title, record.key, record.summary, kindName(record.kind), ...fieldEntries(record).filter(([k])=>!['Source excerpts','Source fingerprint','Inventory','Entry paths','Behavior scenarios','Document body','Detail document','Image attachments'].includes(k)).map(([,v])=>v)].join(' ')),
        };
        textCache.set(record.id, found);
      }
      return found;
    },
  };
}

export function fieldEntries(record: ContextRecord): [string, string][] {
  return Object.entries(record.fields ?? {});
}

function named(record: ContextRecord, name: string): string {
  const wanted = name.toLowerCase();
  const entry = fieldEntries(record).find(([field]) => field.trim().toLowerCase() === wanted);
  return entry?.[1]?.trim() ?? '';
}

export function fieldValue(record: ContextRecord, name: string): string {
  if (Object.hasOwn(record.fields ?? {}, name)) return record.fields[name];
  if (name === 'title') return record.title;
  if (name === 'summary') return record.summary;
  return '';
}

export function canonicalText(record: ContextRecord): string {
  return named(record, 'Canonical text');
}

export function canonicalSource(record: ContextRecord): string {
  return named(record, 'Canonical source');
}

export function statusOf(record: ContextRecord): string {
  const raw=named(record, 'Status');
  if (raw==='source_contract_preserved_proof_pending') return 'Documented · awaiting verification';
  if (raw==='implemented_browser_proof_pending') return 'Awaiting browser verification';
  return raw.replace(/_/g,' ');
}

export type FieldRole = 'canonical' | 'rationale' | 'test' | 'code' | 'imported-history' | 'other';

export function fieldRole(name: string): FieldRole {
  const field = name.trim().toLowerCase();
  if (field.startsWith('workbook count · ') || field.endsWith('(source formula)')) return 'other';
  if (field === 'implementation references') return 'code';
  if (field === 'canonical text' || field === 'canonical source') return 'canonical';
  if (/^(reason|rationale)\b/.test(field)) return 'rationale';
  if (/\btests?\b/.test(field)) return 'test';
  if (/^code refs?\b|^code references?\b/.test(field)) return 'code';
  if (/\bupdated\b|^created\b|\bhash\b/.test(field)) return 'imported-history';
  return 'other';
}

export function fieldsWithRole(record: ContextRecord, role: FieldRole): [string, string][] {
  return fieldEntries(record).filter(([name, value]) => fieldRole(name) === role && value.trim());
}

/** A recorded test value counts as evidence only when it says something other than zero or none. */
export function recordedTests(record: ContextRecord): [string, string][] {
  return fieldsWithRole(record, 'test').filter(([, value]) => !/^(0|none|n\/a|-|—|no)$/i.test(value.trim()));
}

export function isRule(record: ContextRecord): boolean {
  return record.kind === 'business-rule' || record.kind === 'architecture-rule';
}

export interface RuleGroup {
  feature?: ContextRecord;
  rules: ContextRecord[];
}

/** A rule governs a task only when explicitly linked to the operation. */
export function governingRules(index: ContextIndex, operation: ContextRecord): RuleGroup[] {
  const near = index.neighbors(operation);
  const rules = near.filter(record => record.kind === 'business-rule');
  const groups = near.filter(record => record.kind === 'feature').map(feature => ({
    feature, rules: rules.filter(rule => index.neighbors(feature).includes(rule)),
  }));
  const grouped = new Set(groups.flatMap(group => group.rules));
  const direct = rules.filter(rule => !grouped.has(rule));
  return direct.length ? [...groups, {rules: direct}] : groups;
}

export interface KindGroup {
  kind: string;
  label: string;
  records: ContextRecord[];
}

const kindOrder = ['operation', 'feature', 'business-rule', 'test', 'architecture-rule', 'gap', 'todo', 'work', 'idea', 'note', 'design', 'agent-rule', 'term', 'tag', 'job', 'document', 'start'];

export function groupByKind(records: ContextRecord[]): KindGroup[] {
  const groups = new Map<string, ContextRecord[]>();
  for (const record of records) groups.set(record.kind, [...(groups.get(record.kind) ?? []), record]);
  const rank = (kind: string) => {
    const position = kindOrder.indexOf(kind);
    return position < 0 ? kindOrder.length : position;
  };
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([kind, items]) => ({ kind, label: sectionOfKind(kind)?.label ?? kindName(kind), records: items }));
}

export interface Hit {
  record: ContextRecord;
  reason: string;
  rank: number;
}

function matchedField(record: ContextRecord, query: string, terms: string[]): string {
  const entries = fieldEntries(record).map(([name, value]) => [name, normalize(value)] as const);
  const whole = entries.find(([, value]) => value.includes(query)) ?? entries.find(([, value]) => terms.some(term => value.includes(term)));
  return whole ? whole[0] : 'Record fields';
}

export function searchRecords(index: ContextIndex, pool: ContextRecord[], query: string, includeSource=false): Hit[] {
  const wanted = normalize(query);
  if (!wanted) return pool.map(record => ({ record, reason: '', rank: 0 }));
  const terms = wanted.split(' ');
  const hits: Hit[] = [];
  for (const record of pool) {
    const text = index.text(record);
    if (wanted === text.key || wanted === normalize(record.id)) hits.push({ record, reason: 'Exact ID', rank: 120 });
    else if (wanted === text.title) hits.push({ record, reason: 'Exact title', rank: 110 });
    else if (text.title.startsWith(wanted)) hits.push({ record, reason: 'Title', rank: 100 });
    else if (text.title.includes(wanted) || text.key.includes(wanted)) hits.push({ record, reason: 'Title or ID', rank: 95 });
    else if (terms.every(term => (text.title + ' ' + text.key).split(' ').some(word => oneEdit(term, word) || word.startsWith(term)))) hits.push({record, reason: 'Similar title', rank: 80});
    else if (terms.every(term => text.lead.includes(term))) hits.push({ record, reason: 'Summary or canonical wording', rank: 70 });
    else if (terms.every(term => text.all.includes(term))) hits.push({ record, reason: matchedField(record, wanted, terms), rank: 50 });
    else if(includeSource && terms.every(term=>text.source.includes(term))) hits.push({record,reason:'Source evidence',rank:30});
  }
  // The pool is already in source order and the sort is stable, so equal ranks keep that order.
  return hits.sort((a, b) => b.rank - a.rank);
}

const facetFields = ['Status', 'Type', 'Priority', 'Module', 'Feature ID', 'Owner', 'Audience', 'Business area', 'Environment', 'Product', 'Namespace', 'Area'];

export interface Facet {
  field: string;
  values: [string, number][];
}

/** Workbook columns worth filtering on: present in the section, with a small set of repeated values. */
export function facetsFor(records: ContextRecord[]): Facet[] {
  const facets: Facet[] = [];
  for (const wanted of facetFields) {
    const counts = new Map<string, number>();
    let field = '';
    for (const record of records) {
      const entry = fieldEntries(record).find(([name]) => name.trim().toLowerCase() === wanted.toLowerCase());
      if (!entry) continue;
      field = entry[0];
      const value = entry[1].trim();
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    if (field && counts.size > 1 && counts.size <= 60 && counts.size < records.length) {
      facets.push({ field, values: [...counts.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })) });
    }

  }
  return facets;
}

export function applyFacets(records: ContextRecord[], facets?: Record<string, string>): ContextRecord[] {
  const active = Object.entries(facets ?? {});
  if (!active.length) return records;
  return records.filter(record => active.every(([field, value]) => (record.fields?.[field] ?? '').trim() === value));
}

/** Things a reader would expect on this record that the source does not hold. Stated as absences, never as failures. */
export function missingEvidence(index: ContextIndex, record: ContextRecord): string[] {
  const missing: string[] = [];
  if (isRule(record)) {
    if (!canonicalText(record)) missing.push('No canonical wording is recorded for this rule.');
    if (!recordedTests(record).length) missing.push('No test evidence is recorded for this rule.');
    if (!index.neighbors(record).some(item => item.kind === 'operation')) missing.push('This rule is not mapped to any operation.');
  }
  if (record.kind === 'operation') {
    const near = index.neighbors(record);
    if (!near.some(item => item.kind === 'feature')) missing.push('No features are mapped to this operation.');
    if (!near.some(isRule)) missing.push('No governing rules are mapped to this operation.');
  }
  if (record.kind === 'feature' && !index.neighbors(record).some(item => item.kind === 'operation')) {
    missing.push('This feature is not mapped to any operation.');
  }
  return missing;
}

export function taskContext(index: ContextIndex, record: ContextRecord, scope: Scope, link: string): string {
  const neighbors = index.neighbors(record);
  const rules = neighbors.filter(item => item.kind === 'business-rule');
  const gaps = neighbors.filter(item => item.kind === 'gap').sort((a,b)=>a.id.localeCompare(b.id));
  const guidance = (index.byKind.get('agent-rule') || []).filter(item=>neighbors.includes(item) || item.fields['Applies when']==='Every request');
  const next = record.fields['Next verification'] || gaps.find(item=>item.fields['Next verification'])?.fields['Next verification'];
  let anchors: string[] = [];
  let candidateCount = 0;
  if(record.kind==='operation'){
    try {
      const decisions=JSON.parse(record.fields['Candidate decisions'] || '{}');
      candidateCount=JSON.parse(record.fields['Rule candidates'] || '[]').filter((c:{id:string;fingerprint:string})=>decisions[c.id]?.observation?.fingerprint!==c.fingerprint).length;
    } catch { /* Invalid candidates cannot contribute to a review count. */ }
  }
  const pinned=new URL(link);
  if(index.capture && record.source!=='Contexture'){
    const [view,params='']=pinned.hash.slice(1).split('?');
    const query=new URLSearchParams(params);
    query.set('capture',index.capture);
    pinned.hash=view+'?'+query.toString();
  }
  try {
    const entries = JSON.parse(record.fields['Source excerpts'] || '[]');
    if (Array.isArray(entries)) anchors = entries.slice(0,4).map((ref,i)=>'Excerpt '+i+' · '+ref.path+':'+(ref.line || ref.start));
  } catch { /* Do not emit references from malformed excerpt data. */ }
  return [
    record.title, record.summary, record.fields.Requirement, record.fields.Decision, record.fields.Instruction,
    record.fields['Review status'], record.fields['Workbook status'], record.fields['Source reconciliation'],
    record.fields['Agent context'],
    'Record: ' + record.id,
    'Workspace: ' + [scope.repo, scope.worktree, scope.product].join(' / '),
    'Revision: ' + index.revision,
    index.capture && 'Capture: ' + index.capture,
    'Source: ' + record.source + (record.row ? ':' + record.row : ''),
    record.kind==='operation' && 'Governing rules: '+rules.length+' · '+(rules.length ? 'mapped' : record.fields['Rule mapping status']==='reviewed none' ? 'reviewed none' : 'needs review'),
    candidateCount>0 && 'Candidates awaiting review: '+candidateCount,
    ...rules.map(item => 'Rule: ' + item.id),
    ...guidance.map(item => 'Agent instruction: '+item.id+' · '+(item.fields.Instruction || item.summary)),
    ...gaps.map(item => 'Open issue: ' + item.title + ' (' + item.id + ')'),
    record.fields.Consequence || record.fields.Discrepancy,
    record.fields['Verification status'],
    record.fields['Workbook counts'] && 'Workbook counts: '+record.fields['Workbook counts'],
    next && 'Next check: '+next,
    ...anchors,
    'Current record: ' + link,
    index.capture && record.source!=='Contexture' && 'Pinned source baseline: '+pinned.href,
  ].filter(Boolean).join('\n');
}
