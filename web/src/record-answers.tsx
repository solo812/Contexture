// The first question each kind of record answers, placed before the general connections.
// Screen: what can I do here? Rule: where does it matter, why, and how is it checked?
// Term: where is it used? Every derived row names the records it passed through.
import { ChevronRight, FlaskConical, ScreenShare, BookA, Scale } from 'lucide-react';
import type { ReactNode } from 'react';
import { kindName, type ContextIndex, type ContextRecord } from './context-model';
import { OriginBadge } from './context-neighborhood';
import { byTitle, connections, related, screenAnswer, screensOf, termsOf, termUsage, verification, viaText, type Connection, type Reached } from './navigation';
import { findingKind, type OntologyFinding, type OntologyView } from './ontology-data';

type Open = (record: ContextRecord) => void;

function Name({record, open}: {record: ContextRecord; open: Open}) {
  return <button type="button" className="text-button" onClick={() => open(record)}>{record.title || record.key}</button>;
}

function ReachedList({items, open, empty}: {items: Reached[]; open: Open; empty?: string}) {
  if (!items.length) return empty ? <p className="hb-note">{empty}</p> : null;
  return <ul className="hb-path-list">{items.map(item => <li key={item.record.id}>
    <Name record={item.record} open={open}/>
    {item.record.fields.Route && <code>{item.record.fields.Route}</code>}
    {viaText(item.via) && <small className="hb-via">{viaText(item.via)}</small>}
  </li>)}</ul>;
}

/** Screen: the tasks people do there, the features they use and the rules that apply. */
export function ScreenAnswer({record, index, open, showRules}: {record: ContextRecord; index: ContextIndex; open: Open; showRules?: () => void}) {
  const answer = screenAnswer(index, record);
  if (!answer.tasks.length && !answer.features.length && !answer.rules.length) return null;
  const count = (n: number) => n + (n === 1 ? ' rule' : ' rules');
  const business = answer.rules.filter(r => r.record.kind === 'business-rule').length;
  const ruleList = (rules: ContextRecord[], label: string) => rules.length > 0 && <details className="hb-answer-rules">
    <summary>{label}</summary>
    <ul>{rules.map(rule => <li key={rule.id}><Name record={rule} open={open}/></li>)}</ul>
  </details>;
  return <section className="hb-block hb-answer" aria-labelledby="hb-screen-answer">
    <h3 id="hb-screen-answer"><ScreenShare size={16} aria-hidden="true"/> What people do here</h3>
    {answer.tasks.length > 0 && <ul className="hb-answer-tasks">{answer.tasks.map(task => <li key={task.operation.id}>
      <Name record={task.operation} open={open}/>
      <ul>{task.features.map(({feature, rules}) => <li key={feature.id}>
        <span className="hb-answer-step"><ChevronRight size={13} aria-hidden="true"/><Name record={feature} open={open}/></span>
        {ruleList(rules, count(rules.length))}
      </li>)}
      {task.rules.length > 0 && <li>{ruleList(task.rules, count(task.rules.length) + ' on the task itself')}</li>}</ul>
    </li>)}</ul>}
    {answer.features.length > 0 && <>
      <h4>Features shown here</h4>
      <ul className="hb-answer-tasks">{answer.features.map(({feature, rules}) => <li key={feature.id}>
        <Name record={feature} open={open}/>{ruleList(rules, count(rules.length))}</li>)}</ul>
    </>}
    {business > 0 && <p className="hb-answer-total">{business} business {business === 1 ? 'rule applies' : 'rules apply'} on this screen{showRules && <> · <button type="button" className="text-button" onClick={showRules}>List all {business}</button></>}</p>}
  </section>;
}

/** Rule: the screens where it matters, the decision behind it and how it is checked. */
export function RuleAnswer({record, index, open}: {record: ContextRecord; index: ContextIndex; open: Open}) {
  const screens = screensOf(index, record);
  const decisions = related(index, record, 'decided-by', true, ['decision']);
  return <section className="hb-block hb-answer" aria-label="Where this rule matters">
    <h3><ScreenShare size={16} aria-hidden="true"/> Screens where it applies</h3>
    <ReachedList items={screens} open={open} empty="No screen is connected to this rule, its features or its operations."/>
    {decisions.length > 0 && <>
      <h3><Scale size={16} aria-hidden="true"/> Why</h3>
      <ul className="hb-path-list">{decisions.map(d => <li key={d.id}><Name record={d} open={open}/>
        {(d.fields.Decision || d.summary) && <small className="hb-via">{d.fields.Decision || d.summary}</small>}</li>)}</ul>
    </>}
  </section>;
}

function runState(test: ContextRecord): string {
  return test.fields.Execution?.trim() || test.fields['Last run']?.trim() || '';
}

/** How a record is checked. Authored tests and source analysis are separate lines, so one check is not counted twice. */
export function VerificationSummary({record, index, open}: {record: ContextRecord; index: ContextIndex; open: Open}) {
  const {authored, analysis, throughRules} = verification(index, record);
  if (!authored.length && !analysis.length && !throughRules.length) {
    return record.kind === 'business-rule' ? <section className="hb-block hb-answer" aria-label="Verification">
      <h3><FlaskConical size={16} aria-hidden="true"/> Verification</h3><p className="hb-note">No test is recorded as verifying this rule.</p></section> : null;
  }
  const n = (count: number, one: string, many: string) => count + ' ' + (count === 1 ? one : many);
  const parts = [authored.length && n(authored.length, 'authored test', 'authored tests'), analysis.length && n(analysis.length, 'source analysis', 'source analyses')].filter(Boolean);
  const runs = authored.map(runState).filter(Boolean);
  return <section className="hb-block hb-answer" aria-label="Verification">
    <h3><FlaskConical size={16} aria-hidden="true"/> Verification</h3>
    {parts.length > 0 && <p className="hb-answer-total">{parts.join(' · ')}{runs.length > 0 && runs.every(r => r === runs[0]) ? ' · ' + runs[0].replace(/\.$/, '') : ''}</p>}
    {(authored.length > 0 || analysis.length > 0) && <ul className="hb-path-list">
      {authored.map(t => <li key={t.id}><Name record={t} open={open}/><small className="hb-via">Authored{runState(t) ? ' · ' + runState(t) : ''}</small></li>)}
      {analysis.map(t => <li key={t.id}><Name record={t} open={open}/><small className="hb-via">Source analysis</small></li>)}
    </ul>}
    {throughRules.length > 0 && <details><summary>{n(throughRules.length, 'more test', 'more tests')} through its rules</summary>
      <ReachedList items={throughRules} open={open}/></details>}
  </section>;
}

/** Glossary words a record uses, its own first, then those its rules use. */
export function TermsRow({record, index, open}: {record: ContextRecord; index: ContextIndex; open: Open}) {
  const terms = termsOf(index, record);
  if (!terms.length) return null;
  return <section className="hb-block hb-terms-row" aria-label="Glossary words used">
    <h3><BookA size={16} aria-hidden="true"/> Words used</h3>
    <p>{terms.map(t => <button key={t.record.id} type="button" className="hb-tag hb-term-chip" title={(t.record.fields.Definition || t.record.summary || '') + (viaText(t.via) ? '\n' + viaText(t.via) : '')} onClick={() => open(t.record)}>{t.record.title}</button>)}</p>
  </section>;
}

/** Term: explicit uses, what they reach, the hierarchy and where the avoided words still appear. */
export function TermUsage({record, index, open, view}: {record: ContextRecord; index: ContextIndex; open: Open; view?: OntologyView | null}) {
  const usage = termUsage(index, record);
  const stats = view?.terms.find(t => t.id === record.id);
  const wording = (view?.findings ?? []).filter(f => f.code === 'avoided-wording' && f.term === record.id);
  const group = (title: string, body: ReactNode, when: boolean) => when && <div><h4>{title}</h4>{body}</div>;
  return <section className="hb-block hb-answer" aria-labelledby="hb-term-usage">
    <h3 id="hb-term-usage"><BookA size={16} aria-hidden="true"/> Where this word is used</h3>
    {stats && <p className="hb-answer-total">Used explicitly by {usage.uses.length} {usage.uses.length === 1 ? 'record' : 'records'} · mentioned in the wording of {stats.mentions} · {wording.length} {wording.length === 1 ? 'place still uses' : 'places still use'} an avoided word</p>}
    <div className="hb-answer-grid">
      {group('Used by', <ul className="hb-path-list">{usage.uses.map(u => <li key={u.id}><Name record={u} open={open}/><small className="hb-via">{kindName(u.kind)}</small></li>)}</ul>, usage.uses.length > 0)}
      {group('Features', <ReachedList items={usage.features} open={open}/>, usage.features.length > 0)}
      {group('Operations', <ReachedList items={usage.operations} open={open}/>, usage.operations.length > 0)}
      {group('Screens', <ReachedList items={usage.screens} open={open}/>, usage.screens.length > 0)}
      {group('A kind of', <ul className="hb-path-list">{usage.broader.map(t => <li key={t.id}><Name record={t} open={open}/></li>)}</ul>, usage.broader.length > 0)}
      {group('Narrower terms', <ul className="hb-path-list">{usage.narrower.map(t => <li key={t.id}><Name record={t} open={open}/></li>)}</ul>, usage.narrower.length > 0)}
    </div>
    {!usage.uses.length && <p className="hb-note">No record states that it uses this term yet.</p>}
    {wording.length > 0 && <>
      <h4>Still says an avoided word</h4>
      <ul className="hb-path-list">{wording.map((f, i) => {
        const target = index.byId.get(f.id);
        return <li key={f.id + i}>{target ? <Name record={target} open={open}/> : <code>{f.id}</code>}
          <small className="hb-via">“{f.word}”{f.field ? ' in ' + f.field : ''}</small></li>;
      })}</ul>
    </>}
  </section>;
}

/** Test: the records it checks, each by its own relation. No invented hierarchy. */
export function TestTargets({record, index, open}: {record: ContextRecord; index: ContextIndex; open: Open}) {
  const targets = related(index, record, 'covered-by', false).sort(byTitle);
  if (!targets.length) return null;
  return <section className="hb-block hb-answer" aria-label="What this test verifies">
    <h3><FlaskConical size={16} aria-hidden="true"/> Verifies</h3>
    <ul className="hb-path-list">{targets.map(t => <li key={t.id}><Name record={t} open={open}/><small className="hb-via">{kindName(t.kind)}</small></li>)}</ul>
  </section>;
}

/** The records an answer block on this page already shows, so the connections list does not repeat them. */
export function answered(index: ContextIndex, record: ContextRecord): Set<string> {
  const ids = new Set<string>();
  const add = (records: ContextRecord[]) => records.forEach(r => ids.add(r.id));
  const near = index.neighbors(record);
  if (record.kind === 'screen') {
    const a = screenAnswer(index, record);
    add(a.tasks.map(t => t.operation)); add(a.tasks.flatMap(t => t.features.map(f => f.feature))); add(a.features.map(f => f.feature));
    add(a.rules.filter(r => near.includes(r.record)).map(r => r.record));
  }
  if (record.kind === 'operation') add(near.filter(r => r.kind === 'business-rule' || r.kind === 'feature' || r.kind === 'gap'));
  if (record.kind === 'feature') add(near.filter(r => ['operation', 'business-rule', 'todo', 'gap'].includes(r.kind)));
  if (record.kind === 'business-rule') {
    add(near.filter(r => ['operation', 'feature', 'gap'].includes(r.kind)));
    add(screensOf(index, record).map(s => s.record)); add(related(index, record, 'decided-by', true));
  }
  if (record.kind === 'term') {
    const u = termUsage(index, record);
    add(u.uses); add(u.broader); add(u.narrower);
  }
  if (record.kind === 'test') add(related(index, record, 'covered-by', false));
  if (['business-rule', 'feature', 'operation', 'screen'].includes(record.kind)) {
    const v = verification(index, record);
    add(v.authored); add(v.analysis);
    add(termsOf(index, record).map(t => t.record));
  } else if (record.kind !== 'term') add(near.filter(r => r.kind === 'gap'));
  return ids;
}

/** Everything else this record connects to, grouped by what the relation means from its side. */
export function Connections({record, index, open, shown}: {record: ContextRecord; index: ContextIndex; open: Open; shown: Set<string>}) {
  const rows = connections(index, record).filter(c => !shown.has(c.other.id));
  if (!rows.length) return null;
  const groups = new Map<string, Connection[]>();
  for (const row of rows) {
    // Untyped links say nothing about meaning, so they are grouped by the kind of record instead.
    const label = row.edge.origin === 'link' ? 'Also linked: ' + kindName(row.other.kind).toLowerCase() : row.label;
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  const rank = (label: string) => label.startsWith('Also linked') ? 1 : 0;
  const ordered = [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  return <section className="hb-block" aria-labelledby="hb-connections-title">
    <h3 id="hb-connections-title">{shown.size ? 'Other connections' : 'Connections'} <span className="hb-count">{new Set(rows.map(r => r.other.id)).size}</span></h3>
    <dl className="hb-relationships">{ordered.map(([label, items]) => <div key={label}>
      <dt>{label.charAt(0).toUpperCase() + label.slice(1)}</dt>
      <dd>{items.sort((a, b) => byTitle(a.other, b.other)).map(({edge, other}) => <span key={other.id + edge.relation + edge.from}>
        <Name record={other} open={open}/>{' '}
        <small className="muted">{kindName(other.kind)}</small>{edge.origin !== 'link' && <> <OriginBadge origin={edge.origin}/></>}
      </span>)}</dd>
    </div>)}</dl>
  </section>;
}

/** The service's findings for one record. Hidden where the service could not be asked. */
export function RecordFindings({record, index, open, view}: {record: ContextRecord; index: ContextIndex; open: Open; view?: OntologyView | null}) {
  const findings: OntologyFinding[] = (view?.findings ?? []).filter(f => f.id === record.id);
  if (!findings.length) return null;
  return <section className="hb-block" aria-labelledby="hb-findings-title">
    <h3 id="hb-findings-title">Relationship findings <span className="hb-count">{findings.length}</span></h3>
    <ul className="hb-findings">{findings.map((f, i) => {
      const term = f.term ? index.byId.get(f.term) : undefined;
      return <li key={f.code + i} data-severity={f.severity}><strong>{findingKind(f)}:</strong> {f.message}
        {term && <> <button type="button" className="text-button" onClick={() => open(term)}>Open {term.title}</button></>}</li>;
    })}</ul>
  </section>;
}
