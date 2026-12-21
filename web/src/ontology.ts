// Typed relationships for the portal. The shared vocabulary lives in
// plugins/contexture/skills/contexture-maintain/ontology.json; the service
// (src/ontology.rs) and scripts/ontology.mjs implement the same reading. The
// service stays the authority: these helpers only label and pre-check.
import definition from '../../plugins/contexture/skills/contexture-maintain/ontology.json';

export interface Relation {
  key: string;
  inverse: string;
  label: string;
  inverseLabel: string;
  from: string[];
  to: string[];
  sameKind?: boolean;
}

export interface Ontology {
  kinds: Record<string, string>;
  relations: Relation[];
  byKey: Map<string, {relation: Relation; forward: boolean}>;
}

export type Origin = 'authored' | 'inferred' | 'link';

export interface TypedEdge {
  from: string;
  to: string;
  relation: string;
  label: string;
  inverseLabel: string;
  origin: Origin;
}

/** The parts of a record these helpers read. */
export interface Linked {
  id: string;
  kind: string;
  links: string[];
  fields: Record<string, string>;
}

export function ontologyFrom(value: {kinds: Record<string, string>; relations: Relation[]}): Ontology {
  const byKey = new Map<string, {relation: Relation; forward: boolean}>();
  for (const relation of value.relations) {
    byKey.set(relation.key, {relation, forward: true});
    if (relation.inverse !== relation.key) byKey.set(relation.inverse, {relation, forward: false});
  }
  return {kinds: value.kinds, relations: value.relations, byKey};
}

export const ontology: Ontology = ontologyFrom(definition as {kinds: Record<string, string>; relations: Relation[]});

export const kindOf = (id: string) => id.split(':')[0];
const allows = (list: string[], kind: string) => list.includes('*') || list.includes(kind);

export function permits(relation: Relation, from: string, to: string): boolean {
  return allows(relation.from, from) && allows(relation.to, to) && (!relation.sameKind || from === to);
}

export interface RelationRow {key: string; target: string; line: number}

/** One relation per line: "<relation> <kind:key>". Blank lines are ignored. */
export function parseRelations(text: string | undefined): {rows: RelationRow[]; errors: {line: number; message: string}[]} {
  const rows: RelationRow[] = [];
  const errors: {line: number; message: string}[] = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const match = /^([a-z][a-z-]*)\s+([a-z][a-z-]*:[^\s]+)$/.exec(line);
    if (match) rows.push({key: match[1], target: match[2], line: i + 1});
    else errors.push({line: i + 1, message: `Line ${i + 1} must read "<relation> <kind:key>".`});
  });
  return {rows, errors};
}

/** The edge one authored line describes, read in the relation's forward direction. */
export function edgeFor(o: Ontology, source: string, row: {key: string; target: string}): {edge?: Omit<TypedEdge, 'origin'>; error?: string} {
  const hit = o.byKey.get(row.key);
  if (!hit) return {error: `"${row.key}" is not a known relation.`};
  const [from, to] = hit.forward ? [source, row.target] : [row.target, source];
  if (!permits(hit.relation, kindOf(from), kindOf(to)))
    return {error: `"${row.key}" cannot connect ${kindOf(source)} to ${kindOf(row.target)}.`};
  const {key, label, inverseLabel} = hit.relation;
  return {edge: {from, to, relation: key, label, inverseLabel}};
}

/** The single relation two kinds allow, ignoring the catch-all and same-kind relations, else related-to. */
export function infer(o: Ontology, a: string, b: string): {from: string; to: string; relation: string} {
  const found: {from: string; to: string; relation: string}[] = [];
  for (const r of o.relations) {
    if (r.key === 'related-to' || r.sameKind) continue;
    if (permits(r, kindOf(a), kindOf(b))) found.push({from: a, to: b, relation: r.key});
    if (a !== b && permits(r, kindOf(b), kindOf(a))) found.push({from: b, to: a, relation: r.key});
  }
  return found.length === 1 ? found[0] : {from: a, to: b, relation: 'related-to'};
}

/** Problems with a Relations field that can be found without the server: format, unknown keys, kinds and self links. */
export function checkRelations(o: Ontology, id: string, text: string | undefined): {line: number; message: string}[] {
  const {rows, errors} = parseRelations(text);
  const out = errors.slice();
  for (const row of rows) {
    if (row.target === id) out.push({line: row.line, message: `Line ${row.line}: a record cannot relate to itself.`});
    else if (!o.kinds[kindOf(row.target)]) out.push({line: row.line, message: `Line ${row.line}: "${kindOf(row.target)}" is not a record kind.`});
    else {
      const {error} = edgeFor(o, id, row);
      if (error) out.push({line: row.line, message: `Line ${row.line}: ${error}`});
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

export interface RelationChoice {key: string; label: string; targets: string[]}

/** The relation keys a record of this kind may write, in both directions, with the kinds each may point to. */
export function relationChoices(o: Ontology, kind: string): RelationChoice[] {
  const all = Object.keys(o.kinds);
  const expand = (list: string[]) => list.includes('*') ? all : list;
  const out: RelationChoice[] = [];
  for (const r of o.relations) {
    if (allows(r.from, kind)) {
      const targets = expand(r.to).filter(t => !r.sameKind || t === kind);
      if (targets.length) out.push({key: r.key, label: r.label, targets});
    }
    if (r.inverse !== r.key && allows(r.to, kind)) {
      const targets = expand(r.from).filter(t => !r.sameKind || t === kind);
      if (targets.length) out.push({key: r.inverse, label: r.inverseLabel, targets});
    }
  }
  return out;
}

function labelled(o: Ontology, edge: {from: string; to: string; relation: string}, origin: Origin): TypedEdge {
  const r = o.relations.find(item => item.key === edge.relation)!;
  return {...edge, label: r.label, inverseLabel: r.inverseLabel, origin};
}

/** Every relation between two records: authored lines on either side, else the reading of a plain link. */
export function edgesBetween(o: Ontology, a: Linked, b: Linked): TypedEdge[] {
  const edges: TypedEdge[] = [];
  const seen = new Set<string>();
  for (const [source, target] of [[a, b], [b, a]] as const) {
    for (const row of parseRelations(source.fields?.Relations).rows) {
      if (row.target !== target.id) continue;
      const {edge} = edgeFor(o, source.id, row);
      if (!edge) continue;
      const k = edge.from + '\n' + edge.relation + '\n' + edge.to;
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push({...edge, origin: 'authored'});
    }
  }
  if (edges.length) return edges;
  if (!(a.links ?? []).includes(b.id) && !(b.links ?? []).includes(a.id)) return [];
  // The side that listed the link is the source when nothing else decides the direction.
  const [first, second] = (a.links ?? []).includes(b.id) ? [a, b] : [b, a];
  const edge = infer(o, first.id, second.id);
  return [labelled(o, edge, edge.relation === 'related-to' ? 'link' : 'inferred')];
}

/** The label read from one record's side of an edge. */
export function labelFrom(edge: TypedEdge, focal: string): string {
  return edge.from === focal ? edge.label : edge.inverseLabel;
}

export const originLabels: Record<Origin, string> = {
  authored: 'Recorded',
  inferred: 'Inferred',
  link: 'Untyped link',
};

export function termList(value: string | undefined): string[] {
  return String(value ?? '').split(/[\n,]/).map(s => s.trim()).filter(Boolean);
}
