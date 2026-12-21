// Owner-facing pieces of the product guide: coverage, rule references and the notices that need a decision.
import { useEffect, useState } from 'react';
import { FileCode2, Scale, ScreenShare, TestTube2, TriangleAlert, Boxes } from 'lucide-react';
import { formatDate, getJson } from './api';
import { governingRules, type ContextIndex, type ContextPayload, type ContextRecord } from './context-model';
import {
  countCoverage, disagreement, guideStatus, isGenerated, listed, ownerText, testEntry,
  type Drift, type GuideStatus,
} from './guide-model';
import { excerpts } from './reader-evidence';
import { AuditOverride } from './audit-override';
import { CoverageFindings } from './coverage-findings';
import { useOntology } from './ontology-data';
import { screenAnswer } from './navigation';

type Open = (record: ContextRecord) => void;

/** Coverage and drift from the service: with the records when it sends them there, otherwise with the plan. */
export function useGuideStatus(path: string | undefined, payload: ContextPayload | undefined, capture?: string): GuideStatus {
  const [plan, setPlan] = useState<{path: string; value: unknown}>();
  const inline = guideStatus(payload);
  const needPlan = Boolean(path && !capture && !inline.coverage);
  useEffect(() => {
    if (!path || !needPlan) return;
    const controller = new AbortController();
    getJson<unknown>(path + '/plan', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setPlan({ path, value }); })
      .catch(() => { /* An older service has no plan data for the guide. The page counts the records instead. */ });
    return () => controller.abort();
  }, [path, needPlan, payload]);
  return guideStatus(payload, plan && plan.path === path ? plan.value : undefined);
}

function driftFor(status: GuideStatus, record: ContextRecord): Drift | undefined {
  return status.drift.find(row => row.id === record.id);
}

/** Rules that need an owner decision, shown at the top of the rule, its feature and its operation. */
export function DecisionNotices({ record, index, status, open }: { record: ContextRecord; index: ContextIndex; status: GuideStatus; open: Open }) {
  if (record.kind === 'business-rule') {
    const differs = ownerText(disagreement(record));
    const drift = driftFor(status, record);
    if (!differs && !drift) return null;
    return <section className="hb-decisions" aria-label="Needs a decision">
      {differs && <div className="feedback warning"><h3><TriangleAlert size={16} aria-hidden="true" /> Product and rule disagree</h3><p>{differs}</p>
        <p className="hb-note">The owner decides which is right: change the product, or change the rule.</p></div>}
      {drift && <div className="feedback warning"><h3><TriangleAlert size={16} aria-hidden="true" /> Rule page wording has changed</h3>
        <p>The rule page now reads:</p><blockquote className="hb-wording">{drift.text}</blockquote>
        {drift.source && <p className="hb-note">Rule page <code>{drift.source}</code></p>}</div>}
    </section>;
  }
  if (record.kind !== 'feature' && record.kind !== 'operation') return null;
  const rules = record.kind === 'operation'
    ? [...new Set(governingRules(index, record).flatMap(group => group.rules))]
    : index.neighbors(record).filter(item => item.kind === 'business-rule');
  const differs = rules.filter(rule => disagreement(rule));
  const drifted = rules.filter(rule => driftFor(status, rule));
  if (!differs.length && !drifted.length) return null;
  const list = (items: ContextRecord[]) => <ul>{items.map(rule => <li key={rule.id}><button className="text-button" onClick={() => open(rule)}>{rule.title}</button></li>)}</ul>;
  return <section className="hb-decisions" aria-label="Needs a decision">
    {differs.length > 0 && <div className="feedback warning"><h3><TriangleAlert size={16} aria-hidden="true" /> Product and rule disagree ({differs.length})</h3>{list(differs)}</div>}
    {drifted.length > 0 && <div className="feedback warning"><h3><TriangleAlert size={16} aria-hidden="true" /> Rule page wording has changed ({drifted.length})</h3>{list(drifted)}</div>}
  </section>;
}

const scenarioScopes = new WeakMap<ContextIndex, Set<string>>();
/** Whether any trace, entry path or behavior scenario reaches this record. Counted once per loaded guide. */
export function traced(index: ContextIndex, record: ContextRecord): boolean {
  let scoped = scenarioScopes.get(index);
  if (!scoped) {
    scoped = new Set();
    for (const item of index.records) {
      const raw = item.fields['Behavior scenarios'];
      if (!raw) continue;
      try {
        for (const scenario of JSON.parse(raw)) for (const id of [item.id, ...(scenario?.scope ?? [])]) scoped.add(id);
      } catch { /* Malformed scenarios trace nothing. */ }
    }
    scenarioScopes.set(index, scoped);
  }
  return excerpts(record).length > 0 || Boolean(record.fields['Entry paths']?.trim()) || scoped.has(record.id);
}

function PathList({ title, icon: Icon, items }: { title: string; icon: typeof Scale; items: { path: string; name: string }[] }) {
  return <section className="hb-block hb-path-refs"><h3><Icon size={16} aria-hidden="true" /> {title} <span className="hb-count">{items.length}</span></h3>
    <ul>{items.map(({ path, name }) => <li key={path + name}>{name && <span>{name}</span>}<code>{path}</code></li>)}</ul>
  </section>;
}

/** What a rule says and where it lives: wording, feature, screens, code, tests and its rule page. */
export function RuleReference({ record, index, open, technical=false }: { technical?:boolean; record: ContextRecord; index: ContextIndex; open: Open }) {
  const wording = record.fields['Canonical text']?.trim();
  const near = index.neighbors(record);
  const features = near.filter(item => item.kind === 'feature');
  const scope = index.byId.get(record.fields.Scope);
  if (scope && !features.includes(scope)) features.unshift(scope);
  const code = listed(record.fields['Implemented in']).map(path => ({ path, name: '' }));
  const tests = listed(record.fields.Tests).map(testEntry);
  const source = record.fields['Canonical source']?.trim();
  if (!technical) return <>
    {wording && <section className="hb-block"><h3>Rule wording</h3><blockquote className="hb-wording hb-wording-full">{wording}</blockquote></section>}
    <section className="hb-block hb-rule-where">
      <h3><Boxes size={16} aria-hidden="true" /> Feature</h3>
      {features.length ? <ul className="hb-path-list">{features.map(feature => <li key={feature.id}>
        <button className="text-button" onClick={() => open(feature)}>{feature.title}</button></li>)}</ul> : <p className="hb-note">No feature is linked to this rule.</p>}
    </section>
  </>;
  return <>
    {code.length > 0 && <PathList title="Implemented in" icon={FileCode2} items={code} />}
    {tests.length > 0 && <PathList title="Tests" icon={TestTube2} items={tests} />}
    {!code.length && !tests.length && !traced(index, record) && <p className="hb-note">No code or test cites this rule yet.</p>}
    {source && <p className="hb-note hb-rule-source">{isGenerated(record)
      ? <>The wording is kept on its rule page, <code>{source}</code>. Change it there; the next refresh brings it in.</>
      : <>Rule page <code>{source}</code></>}</p>}
  </>;
}

function Meter({ label, part, whole, note, action }: { label: string; part: number; whole: number; note?: string; action?: { label: string; run: () => void } }) {
  const share = whole ? Math.round(part / whole * 100) : 0;
  return <div className="metric hb-coverage-metric">
    <div>
      <strong>{part.toLocaleString()} <small>of {whole.toLocaleString()}</small></strong>
      <span>{label}{note ? ' · ' + note : ''}</span>
      <progress max={whole || 1} value={part} aria-label={label + ': ' + share + '%'} />
      {action && <button type="button" className="text-button hb-meter-action" onClick={action.run}>{action.label}</button>}
    </div>
  </div>;
}

/** One page with the honest share of features, rules and screens that are documented. */
export function CoveragePage({ index, status, open, ledgers, path, ownerProduct, ontologyPath, showRecords }: { index: ContextIndex; status: GuideStatus; open: Open; ledgers: ContextRecord[]; path?: string; ownerProduct?: string;
  /** Where relationship findings are read. Absent for captures and previews. */
  ontologyPath?: string;
  /** Opens Search filtered to one kind of record. */
  showRecords?: (kind: string) => void }) {
  const view = useOntology(ontologyPath, index);
  const [findingKind, setFindingKind] = useState('');
  const showFindings = (kind: string) => {
    setFindingKind(kind);
    requestAnimationFrame(() => document.getElementById('hb-coverage-findings')?.focus());
  };
  const allScreens = index.byKind.get('screen') ?? [];
  const associated = allScreens.filter(screen => screenAnswer(index, screen).rules.length > 0).length;
  const untested = view?.findings.filter(f => f.constraint === 'rule-verified').length;
  const coverage = status.coverage ?? countCoverage(index.records, index.neighbors);
  const { features, rules, screens } = coverage;
  const undocumented = coverage.undocumented.map(id => index.byId.get(id)).filter((r): r is ContextRecord => Boolean(r))
    .sort((a, b) => a.title.localeCompare(b.title));
  const allRules = index.byKind.get('business-rule') ?? [];
  const differs = allRules.filter(rule => disagreement(rule));
  const drifted = status.drift.map(row => index.byId.get(row.id)).filter((r): r is ContextRecord => Boolean(r));
  const links = (items: ContextRecord[]) => <ul className="hb-coverage-links">{items.map(item =>
    <li key={item.id}><button className="text-button" onClick={() => open(item)}>{item.title}</button></li>)}</ul>;
  return <div className="hb-coverage">
    <div className="metrics hb-coverage-metrics">
      <Meter label="Features documented" part={features.documented} whole={features.documented + features.undocumented}
        action={undocumented.length ? { label: undocumented.length + ' not documented yet', run: () => document.getElementById('hb-undocumented')?.focus() } : undefined} />
      <Meter label="Rules linked to code" part={rules.implemented} whole={rules.total} />
      <Meter label="Rules linked to tests" part={rules.tested} whole={rules.total}
        action={untested ? { label: untested + (untested === 1 ? ' rule has' : ' rules have') + ' no verifying test relation', run: () => showFindings('No verifying test') } : undefined} />
      <Meter label="Screens described" part={screens.described} whole={screens.total} />
      <Meter label="Screens with rules linked directly" part={screens.withRules} whole={screens.total}
        action={showRecords && allScreens.length ? { label: 'Browse screens', run: () => showRecords('screen') } : undefined} />
      <Meter label="Screens with rules through their tasks and features" part={associated} whole={allScreens.length}
        action={showRecords && allScreens.length ? { label: 'Browse screens', run: () => showRecords('screen') } : undefined} />
    </div>
    <CoverageFindings index={index} view={view} available={!!ontologyPath} kind={findingKind} setKind={setFindingKind} open={open} />
    {path && ownerProduct && <AuditOverride key={path} path={path} product={ownerProduct} />}
    {(differs.length > 0 || drifted.length > 0) && <section className="panel hb-block"><h2>Needs a decision</h2>
      {differs.length > 0 && <><h3>Product and rule disagree ({differs.length})</h3>{links(differs)}</>}
      {drifted.length > 0 && <><h3>Rule page wording has changed ({drifted.length})</h3>{links(drifted)}</>}
    </section>}
    {path && <UsageSection path={path} />}
    <section className="panel hb-block" id="hb-undocumented" tabIndex={-1}><h2>Not documented yet <span className="hb-count">{undocumented.length}</span></h2>
      {undocumented.length ? <><p className="hb-note">These parts of the code have no rule page yet.</p>{links(undocumented)}</>
        : <p className="hb-note">No features are flagged as undocumented. Run Audit product to check the evidence.</p>}
    </section>
    {ledgers.length > 0 && <section className="panel hb-block"><h2>Capture records</h2>{links(ledgers)}</section>}
  </div>;
}

interface UsageItem { kind: string; page: string; shape: string; count: number; last: string; state: 'open' | 'gap' | 'excluded'; reason?: string }
interface UsageReport { items: UsageItem[]; closed: number }

const usageKinds: Record<string, string> = {
  page: 'Page', action: 'Server request', link: 'Request from this page', control: 'Control', script: 'Script', thin: 'Page missing',
};

function UsageRows({ items }: { items: UsageItem[] }) {
  return <div className="hb-rule-scroll"><table className="rule-table hb-usage-table" aria-label="Used but not profiled">
    <thead><tr><th>What</th><th>Address</th><th>Used on</th><th>Times seen</th><th>Last seen</th></tr></thead>
    <tbody>{items.map(item => <tr key={item.kind + ' ' + item.page + ' ' + item.shape}>
      <td>{usageKinds[item.kind] ?? item.kind}{item.state === 'gap' && <small className="hb-note">Contexture could not find this in the source</small>}
        {item.state === 'excluded' && item.reason && <small className="hb-note">{item.reason}</small>}</td>
      <td><code>{item.shape}</code></td>
      <td>{item.kind === 'page' ? '' : <code>{item.page}</code>}</td>
      <td>{item.count.toLocaleString()}</td>
      <td>{formatDate(item.last)}</td>
    </tr>)}</tbody>
  </table></div>;
}

/** What real use of the application reached that the guide does not account for yet. */
function UsageSection({ path }: { path: string }) {
  const [report, setReport] = useState<{ path: string; value: UsageReport }>();
  useEffect(() => {
    const controller = new AbortController();
    getJson<UsageReport>(path + '/usage', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setReport({ path, value }); })
      .catch(() => { /* An older service or a preview has no usage list. The section stays hidden. */ });
    return () => controller.abort();
  }, [path]);
  if (!report || report.path !== path) return null;
  const { items, closed } = report.value;
  const listed = items.filter(item => item.state !== 'excluded');
  const excluded = items.filter(item => item.state === 'excluded');
  return <section className="panel hb-block"><h2>Used but not profiled <span className="hb-count">{listed.length}</span></h2>
    {listed.length ? <><p className="hb-note">Pages of the application used these, and the guide does not account for them yet.</p><UsageRows items={listed} /></>
      : <p className="hb-note">{items.length || closed ? 'Everything used so far is accounted for.' : 'No page has reported yet.'}</p>}
    {excluded.length > 0 && <details className="hb-block"><summary>Not ours ({excluded.length})</summary><UsageRows items={excluded} /></details>}
  </section>;
}

/** Feature records list their own files. Shown once, collapsed, instead of empty trace panels. */
export function FeatureFiles({ record }: { record: ContextRecord }) {
  const groups = [['frontend', 'Screens and scripts'], ['backend', 'Server code'], ['tests', 'Tests'], ['documentation', 'Documentation']]
    .map(([field, label]) => [label, listed(record.fields[field])] as const).filter(([, paths]) => paths.length);
  if (!groups.length) return null;
  return <details className="hb-block"><summary>Files ({groups.reduce((n, [, paths]) => n + paths.length, 0)})</summary>
    {groups.map(([label, paths]) => <div key={label} className="hb-path-refs"><h4>{label}</h4><ul>{paths.map(path => <li key={path}><code>{path}</code></li>)}</ul></div>)}
  </details>;
}

