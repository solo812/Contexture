import { useState } from 'react';
import { testCount } from './navigation';
import { isProtected } from './protection';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { isDocumented, listed, ruleCode } from './guide-model';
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
  // The rule's own feature and screens are listed with its wording; here it is the operations that apply it.
  const paths = rulePaths(index, record);
  if (!paths.length) return null;
  return <section className="hb-block"><h3>Where this rule applies</h3>
    {paths.length > 0 && <ul className="hb-path-list">{paths.map(({operation, feature}) =>
      <li key={operation.id + (feature?.id ?? '')}>
        <button className="text-button" onClick={() => open(operation)}>{operation.title}</button>
        {feature && <><ChevronRight size={14} aria-hidden="true"/>
          <button className="text-button" onClick={() => open(feature, operation)}>{feature.title}</button></>}
      </li>)}</ul>}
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

export type DirectoryOrder = 'az' | 'operation' | 'feature';
export const directoryOrders: Record<'feature' | 'business-rule', [DirectoryOrder, string][]> = {
  feature: [['az', 'A–Z'], ['operation', 'By operation']],
  'business-rule': [['feature', 'By feature'], ['operation', 'By operation'], ['az', 'A–Z']],
};
const pageSize = 150;

/** Features and rules for an owner: documented ones first, undocumented ones in one counted group. Stays light at about 900 rules. */
export function PathDirectory({index, records, kind, area, order, filtered, open}: {
  index: ContextIndex; records: ContextRecord[]; kind: 'feature' | 'business-rule';
  area?: string; order?: DirectoryOrder; filtered: boolean; open: OpenRecord;
}) {
  const [limit, setLimit] = useState(pageSize);
  const features = kind === 'feature';
  const mode = order ?? directoryOrders[kind][0][0];
  const operations = [...(index.byKind.get('operation') ?? [])]
    .sort((a,b) => areaOf(a).localeCompare(areaOf(b)) || byTitle(a,b));
  const inArea = area ? new Set(operations.filter(operation => areaOf(operation) === area).flatMap(operation =>
    governingRules(index, operation).flatMap(({feature, rules}) => [...(feature ? [feature] : []), ...rules]))) : undefined;
  const matches = new Set(records.filter(record => !inArea || inArea.has(record)));
  const documented = features ? [...matches].filter(isDocumented).sort(byTitle) : [...matches].sort(byTitle);
  const undocumented = features ? [...matches].filter(record => !isDocumented(record)).sort(byTitle) : [];
  const shown = new Set(documented);
  const placed = new Set<ContextRecord>();
  const groups = mode !== 'operation' ? [] : operations.filter(operation => !area || areaOf(operation) === area).map(operation => {
    const branches = governingRules(index, operation).flatMap(({feature, rules}) => {
      const visible = rules.filter(rule => shown.has(rule)).sort(byTitle);
      if (features ? !feature || !shown.has(feature) : !visible.length) return [];
      if (features && feature) placed.add(feature);
      else visible.forEach(rule => placed.add(rule));
      return [{feature, rules: visible}];
    });
    return {operation, branches};
  }).filter(group => group.branches.length);
  const unplaced = documented.filter(record => !placed.has(record));
  const row = (record: ContextRecord, operation?: ContextRecord, feature?: ContextRecord) => {
    const near = index.neighbors(record);
    const rules = features ? near.filter(item => item.kind === 'business-rule').length : 0;
    // Linked test records first; a scanned feature without them still counts its listed test files.
    const tests = features ? testCount(index, record) || listed(record.fields.tests).length : 0;
    const code = features ? '' : ruleCode(record);
    return <li key={record.id} className="hb-directory-row">
      <button className="text-button" onClick={() => open(record, operation, feature)}>{record.title}</button>
      {isProtected(record) && <span className="pr-label"><ShieldCheck size={13}/>Protected</span>}
      {code && <small className="hb-rule-id">{code}</small>}
      {features && isDocumented(record) && <small className="hb-directory-stats">{rules} {rules === 1 ? 'rule' : 'rules'} · {tests} {tests === 1 ? 'test' : 'tests'}</small>}
      {isDocumented(record) && record.summary && record.summary !== record.title && <p>{record.summary}</p>}
    </li>;
  };
  const byFeature = () => {
    const sets = new Map<string, {feature?: ContextRecord; rules: ContextRecord[]}>();
    for (const rule of documented) {
      const near = index.neighbors(rule).filter(item => item.kind === 'feature');
      const feature = index.byId.get(rule.fields.Scope) ?? near.find(isDocumented) ?? near[0];
      const key = feature?.id ?? '';
      if (!sets.has(key)) sets.set(key, {feature, rules: []});
      sets.get(key)!.rules.push(rule);
    }
    const list = [...sets.values()].sort((a, b) => Number(!a.feature) - Number(!b.feature) || (a.feature && b.feature ? byTitle(a.feature, b.feature) : 0));
    const expanded = filtered || list.length <= 3;
    return list.map(({feature, rules}) => <details key={feature?.id ?? 'none'} className="panel hb-directory-operation hb-directory-group" open={expanded || undefined}>
      <summary><h2>{feature ? feature.title : 'Without a feature'}</h2><span className="hb-count">{rules.length}</span></summary>
      {feature && <button className="text-button hb-directory-open" onClick={() => open(feature)}>Open feature</button>}
      <ul className="hb-directory-items">{rules.map(rule => row(rule, undefined, feature))}</ul>
    </details>);
  };
  const total = (index.byKind.get(kind) ?? []).length;
  return <>
    <p className="results-count" aria-live="polite">{documented.length + undocumented.length} of {total} {features ? 'features' : 'business rules'}</p>
    {!documented.length && !undocumented.length ? <p>No records match these filters.</p> : <>
      {mode === 'az' && documented.length > 0 && <>
        <ul className="hb-directory-items panel hb-directory-list">{documented.slice(0, limit).map(record => row(record))}</ul>
        {documented.length > limit && <button type="button" className="button small hb-more" onClick={() => setLimit(limit + pageSize)}>
          Show {Math.min(pageSize, documented.length - limit)} more of {documented.length}</button>}
      </>}
      {mode === 'feature' && byFeature()}
      {mode === 'operation' && <>
        {groups.map(({operation, branches}) => <section className="panel hb-directory-operation" key={operation.id}>
          <p className="hb-directory-area">{areaOf(operation)}</p>
          <h2><button className="text-button" onClick={() => open(operation)}>{operation.title}</button></h2>
          {features ? <ul className="hb-directory-items">{branches.map(({feature}) => row(feature!, operation))}</ul> :
            branches.map(({feature, rules}) => <section className="hb-directory-branch" key={feature?.id ?? 'direct'}>
              <h3>{feature ? <button className="text-button" onClick={() => open(feature, operation)}>{feature.title}</button> : 'Rules linked directly to this operation'}</h3>
              <ul className="hb-directory-items">{rules.map(rule => row(rule, operation, feature))}</ul>
            </section>)}
        </section>)}
        {!area && unplaced.length > 0 && <section className="panel hb-directory-operation">
          <h2>Without a linked operation</h2><ul className="hb-directory-items">{unplaced.map(record => row(record))}</ul>
        </section>}
      </>}
      {undocumented.length > 0 && <details className="panel hb-directory-operation hb-directory-group hb-undocumented">
        <summary><h2>Not documented yet</h2><span className="hb-count">{undocumented.length}</span></summary>
        <p className="hb-note">These parts of the code have no rule page yet, so nothing here describes what they do.</p>
        <ul className="hb-directory-items">{undocumented.map(record => row(record))}</ul>
      </details>}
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
