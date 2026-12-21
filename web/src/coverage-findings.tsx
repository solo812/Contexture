// The service's relationship findings as one work list on Coverage, filterable by type.
// Absent where the service could not be asked (captures, previews, older services): that is
// stated, never shown as zero findings.
import { useState } from 'react';
import { kindName, type ContextIndex, type ContextRecord } from './context-model';
import { findingKind, type OntologyView } from './ontology-data';

const pageSize = 25;

export function CoverageFindings({index, view, available, kind, setKind, open}: {
  index: ContextIndex;
  view?: OntologyView | null;
  /** The workspace has an ontology route. */
  available: boolean;
  kind: string;
  setKind: (kind: string) => void;
  open: (record: ContextRecord) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  if (!available) return <section className="panel hb-block" id="hb-coverage-findings"><h2>Relationship findings</h2>
    <p className="hb-note">Relationship findings are checked on the current workspace only, not on captures or previews.</p></section>;
  if (view === null) return <section className="panel hb-block" id="hb-coverage-findings"><h2>Relationship findings</h2>
    <p className="hb-note">This service did not return relationship findings. Reload to try again; the rest of Coverage does not depend on them.</p></section>;
  if (!view) return <section className="panel hb-block" id="hb-coverage-findings"><h2>Relationship findings</h2><p className="hb-note" role="status">Checking relationships…</p></section>;
  const findings = view.findings;
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(findingKind(f), (counts.get(findingKind(f)) ?? 0) + 1);
  const shown = kind ? findings.filter(f => findingKind(f) === kind) : findings;
  const ordered = [...shown].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)
    || (index.byId.get(a.id)?.title ?? a.id).localeCompare(index.byId.get(b.id)?.title ?? b.id));
  const records = new Set(findings.map(f => f.id)).size;
  return <section className="panel hb-block" id="hb-coverage-findings" tabIndex={-1} aria-labelledby="hb-coverage-findings-title">
    <h2 id="hb-coverage-findings-title">Relationship findings <span className="hb-count">{findings.length}</span></h2>
    <p className="hb-note">{findings.length ? findings.length + ' across ' + records + (records === 1 ? ' record' : ' records') + ', from the shared vocabulary and team rules.' : 'No relationship findings. Every checked rule and relation holds.'}</p>
    {counts.size > 0 && <div className="catalog-filters" role="group" aria-label="Finding type">
      <button type="button" aria-pressed={!kind} onClick={() => { setKind(''); setLimit(pageSize); }}>All <span>{findings.length}</span></button>
      {[...counts].sort(([, a], [, b]) => b - a).map(([name, count]) => <button type="button" key={name} aria-pressed={kind === name}
        onClick={() => { setKind(name); setLimit(pageSize); }}>{name} <span>{count}</span></button>)}
    </div>}
    {ordered.length > 0 && <ul className="hb-findings hb-coverage-findings">{ordered.slice(0, limit).map((f, i) => {
      const record = index.byId.get(f.id);
      const term = f.term ? index.byId.get(f.term) : undefined;
      return <li key={f.id + f.code + i} data-severity={f.severity}>
        {record ? <button type="button" className="text-button" onClick={() => open(record)}>{record.title || record.key}</button> : <code>{f.id}</code>}
        {record && <small className="muted"> {kindName(record.kind)}</small>}
        <span> · {findingKind(f)}{f.word ? ': “' + f.word + '”' + (f.field ? ' in ' + f.field : '') : ''}</span>
        {term && <> · <button type="button" className="text-button" onClick={() => open(term)}>Use {term.title}</button></>}
      </li>;
    })}</ul>}
    {ordered.length > limit && <button type="button" className="button small" onClick={() => setLimit(ordered.length)}>Show all {ordered.length}</button>}
  </section>;
}
