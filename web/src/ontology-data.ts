// One read of the service's relationship view per workspace snapshot, shared by every page.
// Captures and previews have no ontology route: they pass no path and get no findings, which
// pages show as "not checked here", never as zero findings.
import { useEffect, useState } from 'react';
import { getJson } from './api';

export interface OntologyFinding {
  id: string;
  code: string;
  severity: 'error' | 'warning';
  message: string;
  constraint?: string;
  team?: boolean;
  term?: string;
  word?: string;
  field?: string;
}

export interface OntologyConstraint {id: string; kind: string; relation: string; message: string; severity: 'error' | 'warning'; team: boolean}

export interface OntologyTerm {id: string; title: string; mentions: number; usedBy: number}

export interface OntologyView {
  findings: OntologyFinding[];
  constraints: OntologyConstraint[];
  terms: OntologyTerm[];
  summary?: {records: number; edges: number; errors: number; warnings: number};
}

// Keyed by the loaded context snapshot: a reload builds a new index even when the revision is unchanged.
const cache = new WeakMap<object, Promise<OntologyView | null>>();

function load(path: string, snapshot: object): Promise<OntologyView | null> {
  let pending = cache.get(snapshot);
  if (!pending) {
    pending = getJson<OntologyView>(path + '/context/ontology')
      .then(view => view ? {findings: view.findings ?? [], constraints: view.constraints ?? [], terms: view.terms ?? [], summary: view.summary} : null)
      // An older service has no ontology view. Nothing on the page depends on it.
      .catch(() => null);
    cache.set(snapshot, pending);
  }
  return pending;
}

/**
 * The live relationship view for one loaded snapshot of a workspace.
 * undefined while loading or where no path is given; null when the service could not provide it.
 */
export function useOntology(path: string | undefined, snapshot: object | undefined): OntologyView | null | undefined {
  const [view, setView] = useState<{snapshot: object; path: string; value: OntologyView | null}>();
  useEffect(() => {
    if (!path || !snapshot) return;
    let live = true;
    void load(path, snapshot).then(value => { if (live) setView({snapshot, path, value}); });
    return () => { live = false; };
  }, [path, snapshot]);
  return view && path && view.snapshot === snapshot && view.path === path ? view.value : undefined;
}

/** Findings by record. */
export function findingsById(view: OntologyView | null | undefined): Map<string, OntologyFinding[]> {
  const map = new Map<string, OntologyFinding[]>();
  for (const f of view?.findings ?? []) map.set(f.id, [...(map.get(f.id) ?? []), f]);
  return map;
}

/** A short name for a finding type, used for filters and counts. */
export function findingKind(f: OntologyFinding): string {
  if (f.code === 'constraint' || f.code === 'relation-constraint') {
    return ({'rule-verified': 'No verifying test', 'rule-governs': 'Rule governs nothing', 'test-verifies': 'Test verifies nothing', 'term-broader': 'More than one broader term'} as Record<string, string>)[f.constraint ?? '']
      ?? (f.team ? 'Team rule: ' + f.constraint : 'Constraint: ' + f.constraint);
  }
  return ({'technical-rule-wording': 'Technical rule wording', 'avoided-wording': 'Avoided wording', 'invalid-relation': 'Invalid relation', 'term-missing-definition': 'Term without definition'} as Record<string, string>)[f.code] ?? f.code;
}
