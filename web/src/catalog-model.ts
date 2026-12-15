import { kindLabels, type Catalog, type CatalogEdge, type CatalogNode, type Kind, type RecordRef } from './api';

export const singularKind: Record<Kind, string> = {
  'business-operation': 'Operation',
  feature: 'Feature',
  'business-rule': 'Business rule',
  screen: 'Screen',
  endpoint: 'Endpoint',
  test: 'Test',
  document: 'Document',
};

export const catalogLabels: Record<string, string> = {
  operations: 'Business Operations',
  features: 'Features',
  rules: 'Business Rules',
  explorer: 'Concept Explorer',
  search: 'Search the catalog',
  record: 'Record',
};

export const defaultFilters: Record<string, Kind | undefined> = {
  operations: 'business-operation',
  features: 'feature',
  rules: 'business-rule',
};

export const filters: { id: Kind | ''; title: string }[] = [
  { id: '', title: 'All' },
  { id: 'business-operation', title: 'Operations' },
  { id: 'feature', title: 'Features' },
  { id: 'business-rule', title: 'Rules' },
  { id: 'screen', title: 'Screens' },
  { id: 'endpoint', title: 'Endpoints' },
  { id: 'test', title: 'Tests' },
  { id: 'document', title: 'Documents' },
];

export function recordId(node: RecordRef): string {
  return node.kind + ':' + node.key;
}

export function sameRecord(ref?: RecordRef | null, other?: RecordRef | null): boolean {
  return Boolean(ref && other && ref.kind === other.kind && ref.key === other.key);
}

export function edgeId(edge: CatalogEdge): string {
  return JSON.stringify([recordId(edge.from), edge.relation, recordId(edge.to)]);
}

export function isKind(value: string | null): value is Kind {
  return value !== null && Object.hasOwn(kindLabels, value);
}

export function lead(node: CatalogNode): string {
  return node.outcome || node.summary;
}

export function domainName(node: CatalogNode): string {
  return node.domain?.trim() || 'General';
}

export function workspaceName(key: string): string {
  if (key === 'contoso-air') return 'Contoso Air';
  return key.split('-').filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export function normalize(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function oneEdit(a: string, b: string): boolean {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let index = 0;
  while (a[index] === b[index] && index < a.length) index++;
  if (a.length < b.length) return a.slice(index) === b.slice(index + 1);
  if (a.length > b.length) return a.slice(index + 1) === b.slice(index);
  return a.slice(index + 1) === b.slice(index + 1)
    || (a[index] === b[index + 1] && a[index + 1] === b[index] && a.slice(index + 2) === b.slice(index + 2));
}

export interface SearchHit {
  node: CatalogNode;
  reason: string;
  rank: number;
}

function score(node: CatalogNode, query: string): SearchHit | undefined {
  const key = normalize(node.key);
  const title = normalize(node.title);
  const text = normalize([node.outcome, node.summary, node.domain, singularKind[node.kind]].join(' '));
  const evidence = normalize(node.evidence.map(item => [item.path, item.anchor].join(' ')).join(' '));
  if (!query) return { node, reason: '', rank: 0 };
  if (query === key) return { node, reason: 'Exact record ID', rank: 120 };
  if (query === title) return { node, reason: 'Exact title', rank: 110 };
  if (title.startsWith(query)) return { node, reason: 'Title', rank: 100 };
  if (title.includes(query) || key.includes(query)) return { node, reason: 'Title or ID', rank: 95 };
  const terms = query.split(' ');
  const titleWords = title.split(' ');
  if (terms.every(term => titleWords.some(word => word.startsWith(term) || oneEdit(term, word)))) {
    return { node, reason: 'Matching title words', rank: 85 };
  }
  if (terms.every(term => (title + ' ' + text).includes(term))) return { node, reason: 'Description', rank: 60 };
  if (terms.every(term => (title + ' ' + evidence).includes(term))) return { node, reason: 'Linked source evidence', rank: 50 };
}

export function search(catalog: Catalog, query: string): SearchHit[] {
  const term = normalize(query);
  return catalog.nodes.flatMap(node => {
    const match = score(node, term);
    return match ? [match] : [];
  }).sort((a, b) => b.rank - a.rank || a.node.title.localeCompare(b.node.title));
}

export interface Connection {
  edge: CatalogEdge;
  node: CatalogNode;
  outgoing: boolean;
}

export function connections(catalog: Catalog, focus: RecordRef): Connection[] {
  const records = new Map(catalog.nodes.map(node => [recordId(node), node]));
  return catalog.edges.flatMap(edge => {
    const outgoing = sameRecord(edge.from, focus);
    if (!outgoing && !sameRecord(edge.to, focus)) return [];
    const node = records.get(recordId(outgoing ? edge.to : edge.from));
    return node ? [{ edge, node, outgoing }] : [];
  });
}
