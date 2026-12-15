import { ChevronRight } from 'lucide-react';
import { governingRules, type ContextIndex, type ContextRecord } from './context-model';
import type { Route } from './routes';

export type OpenRecord = (record: ContextRecord, operation?: ContextRecord, feature?: ContextRecord) => void;

const byTitle = (a: ContextRecord, b: ContextRecord) => a.title.localeCompare(b.title);
const areaOf = (operation: ContextRecord) => operation.fields['Business area'] || 'Area awaiting review';

export function rulePaths(index: ContextIndex, rule: ContextRecord) {
  return index.neighbors(rule).filter(record => record.kind === 'operation').sort(byTitle)
    .flatMap(operation => governingRules(index, operation)
      .filter(group => group.rules.includes(rule))
      .map(group => ({operation, feature: group.feature})));
}

export function recordPath(index: ContextIndex, record: ContextRecord, route: Route) {
  const paths = record.kind === 'business-rule' ? rulePaths(index, record) : record.kind === 'feature'
    ? index.neighbors(record).filter(item => item.kind === 'operation').map(operation => ({operation, feature: undefined}))
    : [];
  return paths.find(path => path.operation.id === route.handbookOperation &&
    (record.kind === 'feature' || path.feature?.id === route.handbookFeature))
    ?? (paths.length === 1 ? paths[0] : undefined);
}

export function RecordPath({record, index, route, open}: {
  record: ContextRecord; index: ContextIndex; route: Route; open: OpenRecord;
}) {
  const path = recordPath(index, record, route);
  if (!path) return null;
  return <nav className="hb-record-path" aria-label="Product guide path">
    <button className="text-button" onClick={() => open(path.operation)}>{path.operation.title}</button>
    <ChevronRight size={14} aria-hidden="true"/>
    {path.feature && <>
      <button className="text-button" onClick={() => open(path.feature!, path.operation)}>{path.feature.title}</button>
      <ChevronRight size={14} aria-hidden="true"/>
    </>}
    <span aria-current="page">{record.title}</span>
  </nav>;
}

export function RuleApplicability({record, index, open}: {
  record: ContextRecord; index: ContextIndex; open: OpenRecord;
}) {
  const paths = rulePaths(index, record);
  const shown = new Set(paths.map(path => path.feature));
  const features = index.neighbors(record).filter(item => item.kind === 'feature' && !shown.has(item));
  return <section className="hb-block"><h3>Where this rule applies</h3>
    {paths.length > 0 && <ul className="hb-path-list">{paths.map(({operation, feature}) =>
      <li key={operation.id + (feature?.id ?? '')}>
        <button className="text-button" onClick={() => open(operation)}>{operation.title}</button>
        {feature && <><ChevronRight size={14} aria-hidden="true"/>
          <button className="text-button" onClick={() => open(feature, operation)}>{feature.title}</button></>}
      </li>)}</ul>}
    {features.length > 0 && <ul className="hb-path-list">{features.map(feature =>
      <li key={feature.id}><button className="text-button" onClick={() => open(feature)}>{feature.title}</button></li>)}</ul>}
    {!paths.length && <p className="hb-note">No business operation is linked to this rule.</p>}
  </section>;
}

export function FeatureRules({record, index, route, open}: {
  record: ContextRecord; index: ContextIndex; route: Route; open: OpenRecord;
}) {
  const near = index.neighbors(record);
  const operations = near.filter(item => item.kind === 'operation').sort(byTitle);
  const active = recordPath(index, record, route)?.operation;
  const rules = near.filter(item => item.kind === 'business-rule').sort(byTitle);
  const applicable = active ? rules.filter(rule => index.neighbors(rule).includes(active)) : rules;
  const other = rules.filter(rule => !applicable.includes(rule));
  return <section className="hb-block">
    {operations.length > 0 && <><h3>Used in business operations</h3>
      <ul className="hb-path-list">{operations.map(operation => <li key={operation.id}>
        <button className="text-button" onClick={() => open(operation)}>{operation.title}</button>
      </li>)}</ul></>}
    <h3>{active ? 'Rules for ' + active.title : 'Business rules'}</h3>
    {applicable.length ? <ul>{applicable.map(rule => <li key={rule.id}>
      <button className="text-button" onClick={() => open(rule, active, active && record)}>{rule.title}</button>
    </li>)}</ul> : <p>No business rules are linked {active ? 'to this feature for this operation.' : 'to this feature.'}</p>}
    {other.length > 0 && <details><summary>Other rules linked to this feature ({other.length})</summary>
      <ul>{other.map(rule => <li key={rule.id}><button className="text-button" onClick={() => open(rule)}>{rule.title}</button></li>)}</ul>
    </details>}
  </section>;
}

export function PathDirectory({index, records, kind, area, order, open}: {
  index: ContextIndex; records: ContextRecord[]; kind: 'feature' | 'business-rule';
  area?: string; order?: 'az'; open: OpenRecord;
}) {
  const features = kind === 'feature';
  const matches = new Set(records);
  const placed = new Set<ContextRecord>();
  const operations = [...(index.byKind.get('operation') ?? [])]
    .sort((a,b) => areaOf(a).localeCompare(areaOf(b)) || byTitle(a,b));
  const groups = operations.map(operation => {
    const branches = governingRules(index, operation).flatMap(({feature, rules}) => {
      const visible = rules.filter(rule => matches.has(rule)).sort(byTitle);
      if (features ? !feature || !matches.has(feature) : !visible.length) return [];
      if (features && feature) placed.add(feature);
      else visible.forEach(rule => placed.add(rule));
      return [{feature, rules: visible}];
    });
    return {operation, branches};
  }).filter(group => group.branches.length);
  const visible = groups.filter(group => !area || areaOf(group.operation) === area);
  const unplaced = area ? [] : records.filter(record => !placed.has(record)).sort(byTitle);
  const flat = [...new Set([...visible.flatMap(({branches}) => branches.flatMap(({feature, rules}) =>
    features && feature ? [feature] : rules)), ...unplaced])].sort(byTitle);
  const row = (record: ContextRecord, operation?: ContextRecord, feature?: ContextRecord) =>
    <li key={record.id} className="hb-directory-row">
      <button className="text-button" onClick={() => open(record, operation, feature)}>{record.title}</button>
      {record.summary && record.summary !== record.title && <p>{record.summary}</p>}
    </li>;
  return <>
    <p className="results-count" aria-live="polite">{flat.length} of {index.byKind.get(kind)?.length ?? 0} {features ? 'features' : 'business rules'}</p>
    {!flat.length ? <p>No records match these filters.</p> : order === 'az' ? <ul className="hb-directory-items">{flat.map(record => row(record))}</ul> : <>
      {visible.map(({operation, branches}) => <section className="panel hb-directory-operation" key={operation.id}>
        <p className="hb-directory-area">{areaOf(operation)}</p>
        <h2><button className="text-button" onClick={() => open(operation)}>{operation.title}</button></h2>
        {features ? <ul className="hb-directory-items">{branches.map(({feature}) => row(feature!, operation))}</ul> :
          branches.map(({feature, rules}) => <section className="hb-directory-branch" key={feature?.id ?? 'direct'}>
            <h3>{feature ? <button className="text-button" onClick={() => open(feature, operation)}>{feature.title}</button> : 'Rules linked directly to this operation'}</h3>
            <ul className="hb-directory-items">{rules.map(rule => row(rule, operation, feature))}</ul>
          </section>)}
      </section>)}
      {unplaced.length > 0 && <section className="panel hb-directory-operation">
        <h2>Without a linked operation</h2><ul className="hb-directory-items">{unplaced.map(record => row(record))}</ul>
      </section>}
    </>}
  </>;
}

export function RuleDecisions({record}: {record: ContextRecord}) {
  let rows: {condition: string; outcome: string}[] = [];
  try {
    const value: unknown = JSON.parse(record.fields['Rule decisions'] || '[]');
    if (Array.isArray(value)) rows = value.filter(row =>
      row && typeof row.condition === 'string' && typeof row.outcome === 'string');
  } catch { return null; }
  if (!rows.length) return null;
  return <section className="hb-block"><h3>Decision by condition</h3>
    <dl className="hb-decision-list">{rows.map(({condition, outcome}, i) =>
      <div key={i}><dt>{condition}</dt><dd>{outcome}</dd></div>)}</dl>
  </section>;
}
