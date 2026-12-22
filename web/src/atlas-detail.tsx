import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Braces,
  ChevronRight,
  Download,
  FileSearch,
  GitBranch,
  GitFork,
  List,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  TriangleAlert,
} from 'lucide-react';
import { Diagram } from './diagram-reader';
import { Dialog } from './components';
import { clearedSelection } from './routes';
import { Art } from './atlas-art';
import { cardTitle, Pin, type Card, type Controls, type Projection } from './atlas';

interface Span {
  path: string;
  line: number;
  end: number;
  status: string;
  title: string;
  excerpt: string;
  usages: string[];
  total: number;
}
interface Step {
  title: string;
  role: string;
  failure: string;
  deferred: boolean;
  rules: string[];
  line: number | null;
  span: number | null;
}
interface Boundary {
  step: number;
  rule: string;
  version: number;
  operand: string;
  decision: '>' | '>=';
  observed: '>' | '>=';
  limit: number;
  unit: string;
  actor: string;
  exempt: string | null;
  matched: string;
  otherwise: string;
}
interface Branch {
  id: string;
  title: string;
  route: string;
  placement: string;
  condition: string;
  result: string;
  steps: Step[];
  boundary: Boundary | null;
}
type Releases = Record<string, { effect: string; revision: string }>;
export interface RecordDetail {
  releases: Releases;
  card: Card;
  summary: string;
  version: number;
  fields: Record<string, string>;
  linked: Card[];
  counts: Record<string, number>;
  branches: Branch[];
  spans: Span[];
  incomplete: boolean;
  history: { at: string; actor: string; reason: string; field: string }[];
  outcomes: { id: string; criterion: string; then: string; status: string; level: string; last_failure?: string }[];
  outcome_counts: Record<string, number>;
  cases: { id: string; state: string; version: number; effect?: string; revision?: string }[];
}

const presentations = ['Product owner', 'Developer', 'QA lead', 'Stakeholder', 'AI agent'];
const tabs = [
  ['overview', 'Overview'],
  ['rules', 'Business rules'],
  ['implementation', 'Implementation'],
  ['tests', 'Tests'],
  ['work', 'Work & notes'],
  ['docs', 'Documents'],
  ['history', 'History'],
];
const related: Record<string, string[]> = {
  rules: ['business-rule', 'architecture-rule', 'decision', 'agent-rule'],
  implementation: ['component', 'shared-code', 'symbol', 'job', 'screen', 'endpoint'],
  work: ['todo', 'gap', 'note', 'work', 'idea', 'design'],
  docs: ['document'],
  tests: ['test'],
  overview: ['operation', 'feature'],
};

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

type Open = (id: string) => void;
function ReleaseLabel({ releases, id }: { releases: Releases; id: string }) {
  const release = releases[id];
  return release && <small>Release · {release.effect} · {release.revision.slice(0, 12)}</small>;
}

function Impact({ boundary: b, span, open, releases }: { boundary: Boundary; span: Span; open: Open; releases: Releases }) {
  const format = (v: number) => (v / 100).toFixed(2);
  const [amount, setAmount] = useState(format(b.limit));
  const [exempt, setExempt] = useState(false);
  const [whole, fraction = ''] = amount.split('.');
  const proposed = /^\d{1,6}(\.\d{1,2})?$/.test(amount)
    ? Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
    : 0;
  const amounts = [...new Set([b.limit, ...(proposed ? [proposed] : [])].flatMap((v) => [v - 1, v, v + 1]))]
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  function outcome(v: number, limit: number, operator: Boundary['decision']) {
    return !exempt && (operator === '>' ? v > limit : v >= limit) ? b.matched : b.otherwise;
  }
  return (
    <details className="ax-impact">
      <summary>View impact</summary>
      <p>Static comparison from the captured path. Changing this limit only updates the examples below.</p>
      <div className="ax-actions">
        <label>
          Proposed limit ({b.unit})
          <input
            type="text" inputMode="decimal" maxLength={9} value={amount}
            aria-invalid={!proposed} onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {b.exempt ? (
          <label>
            Actor
            <select value={exempt ? 'exempt' : 'standard'} onChange={(e) => setExempt(e.target.value === 'exempt')}>
              <option value="standard">{b.actor}</option>
              <option value="exempt">{b.exempt}</option>
            </select>
          </label>
        ) : <span>{b.actor}</span>}
      </div>
      {!proposed && <p role="alert">Enter a positive amount up to 999999.99 with at most two decimal places.</p>}
      <table aria-label="Boundary comparison">
        <thead>
          <tr><th scope="col">Amount</th><th scope="col">Rule {b.decision}</th><th scope="col">Code {b.observed}</th><th scope="col">Proposal {b.decision}</th></tr>
        </thead>
        <tbody>
          {amounts.map((v) => {
            const rule = outcome(v, b.limit, b.decision);
            const code = outcome(v, b.limit, b.observed);
            const proposal = proposed ? outcome(v, proposed, b.decision) : '—';
            return (
              <tr key={v}>
                <th scope="row">{b.unit}{format(v)}</th>
                <td>{rule}</td>
                <td>{code}{rule !== code && <b>Mismatch</b>}</td>
                <td>{proposal}{!!proposed && rule !== proposal && <b>Changed</b>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>Recheck other uses of this source span. Their rules may differ.</p>
      {span.usages.map((id) => <button key={id} className="ax-link" onClick={() => open(id)}>{id} <ReleaseLabel releases={releases} id={id}/></button>)}
      {span.total > span.usages.length && <p>Showing {span.usages.length} of {span.total} related records.</p>}
      {!span.total && <p>No other mapped uses. Dynamic callers remain unknown.</p>}
    </details>
  );
}

function Evidence({ span, open, releases }: { span: Span; open: Open; releases: Releases }) {
  return (
    <section className="ax-clip">
      <div className="ax-actions">
        <code>
          {span.path}
          {span.line ? ':' + span.line + '–' + span.end : ''}
        </code>
        <span className={'ax-pill ' + (span.status === 'Current' ? '' : 'ax-warn')}>{span.status} source</span>
      </div>
      {span.status !== 'Current' && <p>Recheck this source before relying on its behavior.</p>}
      {span.excerpt ? (
        <>
          <pre>{span.excerpt}</pre>
          <button className="ax-link" onClick={() => download('excerpt.txt', span.excerpt)}>
            <Download size={14} />
            Download captured excerpt
          </button>
        </>
      ) : (
        <p>No excerpt was captured.</p>
      )}
      <h3>Where used · {span.total} other records with overlapping lines</h3>
      <div className="ax-actions">
        {span.usages.map((id) => (
          <button key={id} className="ax-link" onClick={() => open(id)}>
            {id} <ReleaseLabel releases={releases} id={id}/>
          </button>
        ))}
      </div>
      {span.total > span.usages.length && (
        <small>First {span.usages.length} shown. Search the filename for additional uses.</small>
      )}
    </section>
  );
}

function layer(role: string) {
  if (/front|screen|control|ui\b/i.test(role)) return 0;
  if (/api|endpoint|handler|server/i.test(role)) return 1;
  if (/database|storage|write|persist/i.test(role)) return 3;
  if (/job|event|worker|background|queue/i.test(role)) return 4;
  return 2;
}

function Trace({ route, navigate, detail, open, revision }: Controls & { detail: RecordDetail; open: Open; revision: string }) {
  const { branches, spans } = detail;
  const selected = route.path ? branches.find((b) => b.id === route.path) : branches[0];
  const diagram = route.diagram || (route.presentation === 'Developer' ? 'sequence' : 'map');
  const sequence = diagram === 'sequence';
  const graphical = sequence || diagram === 'mermaid';
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const step = selected?.steps[(route.step || 0) - 1];
  const focused = useRef<number | null>(null);
  useEffect(() => {
    if (step) focused.current = route.step || null;
    else if (focused.current) {
      buttons.current[focused.current - 1]?.focus({ preventScroll: true });
      focused.current = null;
    }
  }, [step, route.step]);
  if (!selected)
    return (
      <div className="ax-notice">
        {route.path ? 'The selected path is unavailable.' : 'No code path has been traced for this record yet.'}
        {route.path && (
          <button className="ax-link" onClick={() => navigate({ path: undefined, step: undefined })}>
            Show available paths
          </button>
        )}
      </div>
    );
  const path = selected;
  const show = (n: number) => navigate({ path: path.id, step: n + 1 });
  const close = () => navigate({ step: undefined }, true);
  const labels = path.steps.map((s, i) => i + 1 + '. ' + s.title + (s.deferred ? ' · asynchronous' : ''));
  // Generate Mermaid from a closed grammar. No record may add a directive,
  // edge, click handler, HTML label or node identifier.
  const safe = (label: string) => label.replace(/[^\p{L}\p{N} .,:_()·-]/gu, ' ');
  const mermaid = (
    sequence
      ? [
          'sequenceDiagram',
          ...path.steps.map((s, i) => 'participant S' + i + ' as ' + (safe(s.title).trim() || 'Step ' + (i + 1))),
          ...labels.map((label, i) =>
            i === 0
              ? 'Note over S0: ' + safe(label)
              : 'S' + (i - 1) + (path.steps[i].deferred ? '-->>' : '->>') + 'S' + i + ': ' + safe(label)
          ),
        ]
      : [
          'flowchart LR',
          ...labels.flatMap((label, i) => [
            'S' + i + '["' + safe(label) + '"]',
            ...(i ? ['S' + (i - 1) + (path.steps[i].deferred ? ' -.-> ' : ' --> ') + 'S' + i] : []),
          ]),
        ]
  ).join('\n');
  const status = (s: Step) => (s.span === null ? 'Untraced' : spans[s.span]?.status || 'Untraced');
  const stale = path.steps.some((s) => status(s) !== 'Current');
  return (
    <section className="ax-card ax-path">
      <header>
        <h2>Execution path</h2>
        <select aria-label="Branch" value={path.id} onChange={(e) => navigate({ path: e.target.value, step: undefined })}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title || b.id}
            </option>
          ))}
        </select>
        <div className="ax-segments">
          {(
            [
              ['map', 'Map', Network],
              ['mermaid', 'Mermaid', GitFork],
              ['list', 'List', List],
            ] as const
          ).map(([name, label, Icon]) => (
            <button
              key={name}
              aria-pressed={name === 'mermaid' ? graphical : diagram === name}
              onClick={() => navigate({ diagram: name, step: undefined })}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </header>
      <p className="ax-condition">{[path.condition, path.route, path.placement].filter(Boolean).join(' · ')}</p>
      <ReleaseLabel releases={detail.releases} id={detail.card.id}/>
      {graphical ? (
        <div className="ax-pad">
          <div className="ax-actions">
            <h3>{sequence ? 'Step sequence' : 'Flowchart'}</h3>
            <button className="ax-link" onClick={() => navigate({ diagram: sequence ? 'mermaid' : 'sequence', step: undefined })}>
              {sequence ? 'View flowchart' : 'View sequence'}
            </button>
          </div>
          <Diagram
            title={path.title}
            source={mermaid}
            revision={revision}
            steps={labels}
            links={labels.map((label, i) => ({ id: String(i), node: 'S' + i, label, open: () => show(i) }))}
          />
          <button className="ax-link" onClick={() => download('execution-path.mmd', mermaid)}>
            <Download size={14} />
            Download Mermaid
          </button>
          <details>
            <summary>Mermaid source</summary>
            <pre>{mermaid}</pre>
          </details>
        </div>
      ) : (
        <ol className={diagram === 'list' ? 'ax-list' : 'ax-map'} aria-label="Path steps">
          {path.steps.map((s, i) => (
            <li key={i} className={s.deferred ? 'ax-deferred' : ''}>
              <button
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                onClick={() => show(i)}
                aria-haspopup="dialog"
              >
                {diagram !== 'list' && <Art layer={layer(s.role)} />}
                <span>
                  <strong>{s.title}</strong>
                  <small>{[s.role, s.deferred ? 'Async' : ''].filter(Boolean).join(' · ')}</small>
                </span>
                {status(s) !== 'Current' && <span className="ax-pill ax-warn">{status(s)}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="ax-outcome">
        <span>
          <GitFork size={15} />
          Static analysis · {path.steps.length} steps
        </span>
        <strong>
          {stale ? 'Needs verification · ' : ''}
          {path.result || 'Result not recorded'}
        </strong>
      </div>
      {route.step && !step ? (
        <p className="ax-notice">
          This step no longer exists. <button onClick={close}>Clear selection</button>
        </p>
      ) : null}
      {step && (
        <Dialog title={step.title} busy={false} close={close}>
          <div className="ax-step">
            <p>
              {step.role} · {step.deferred ? 'Asynchronous' : 'Direct'} · {revision}
            </p>
            {step.failure && <p>Failure path · {step.failure}</p>}
            {step.rules.map((id) => (
              <button key={id} className="ax-link" onClick={() => open(id)}>
                <Scale size={15} />
                {(() => { const linked = detail.linked.find((x) => x.id === id); return linked ? cardTitle(linked) : id; })()}
              </button>
            ))}
            {step.span !== null ? (
              <Evidence span={spans[step.span]} open={open} releases={detail.releases}/>
            ) : (
              <p className="ax-notice">Untraced. This step has no matching source span.</p>
            )}
            <div className="ax-actions">
              <button className="button" disabled={route.step === 1} onClick={() => show(route.step! - 2)}>
                Previous
              </button>
              <button className="button" disabled={route.step === path.steps.length} onClick={() => show(route.step!)}>
                Next step
              </button>
              <button className="button" onClick={close}>
                Return to path
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

export function Detail({
  route,
  navigate,
  data,
  pin,
  pinned,
  owner,
  retry,
  embedded,
  agent = true,
}: Controls & {
  data: Projection;
  pin: (id: string) => void;
  pinned: boolean;
  owner: boolean;
  retry: () => void;
  /** Shown as one part of the record's page: no second heading, tabs or record actions. */
  embedded?: 'implementation' | 'tests' | 'related' | 'history';
  /** The session may prepare agent tasks. */
  agent?: boolean;
}) {
  const detail = data.detail!;
  const { card, linked, spans, outcomes } = detail;
  const perspectives = presentations.filter(p=>p!=='AI agent'||data.access==='agent'||owner);
  const selected = perspectives.find((p) => p === route.presentation) || perspectives[0];
  const tab = embedded ||
    (tabs.some(([key]) => key === route.only) ? route.only : undefined) ||
    ({ Developer: 'implementation', 'QA lead': 'tests', Stakeholder: 'docs' } as Record<string, string>)[selected] ||
    'overview';
  const open = (id: string) => navigate({ id, path: undefined, step: undefined, diagram: undefined, only: undefined });
  const tool = (section: string, edge?: string) => navigate({ ...clearedSelection, section, id: card.id, edge });
  const selectTab = (only: string) => navigate({ only, step: undefined });
  const groups = (group: string) => linked.filter((x) => related[group]?.includes(x.kind));
  const count = (group: string) => related[group]?.reduce((n, kind) => n + (detail.counts[kind] || 0), 0) ?? 0;
  const component = ['component', 'symbol', 'shared-code'].includes(card.kind);
  const calls = () => navigate({ ...clearedSelection, section: 'features', facets: { component: card.id } });
  const outcomeCounts = detail.outcome_counts;
  const totalOutcomes = Object.values(outcomeCounts).reduce((a, b) => a + b, 0);
  const urgent = ['conflict', 'failed', 'stale', 'missing'].filter((s) => outcomeCounts[s]);
  const concern = detail.fields['Coverage gap'] || card.risk;
  const selectedPath = route.path ? detail.branches.find((b) => b.id === route.path) : detail.branches[0];
  const boundary = selectedPath?.boundary;
  const ruleStep = boundary && selectedPath?.steps[boundary.step - 1];
  const rule = boundary && linked.find((r) => r.id === boundary.rule);
  const comparison = ruleStep?.span != null ? spans[ruleStep.span] : undefined;
  // Generated records are edited at their source or described in the Product guide.
  const canEdit = !card.generated && [
    'business-rule',
    'architecture-rule',
    'decision',
    'todo',
    'idea',
    'note',
    'agent-skill',
    'agent-rule',
    'feature',
    'test',
    'document',
  ].includes(card.kind);
  const showTrace = ['feature', 'operation', 'screen', 'job', 'endpoint'].includes(card.kind) || !!detail.branches.length;
  const revision = data.revision || data.inventory.slice(0, 12);
  const showAll = (kind?: string) =>
    navigate({ ...clearedSelection, section: 'search', facets: { linked: card.id, ...(kind ? { kind } : {}) } });
  const target = (item: Card) => (item.kind === 'test' ? 'coverage' : item.kind === 'document' ? 'guides' : 'studio');
  function panel(name: string, title: string) {
    const records = groups(name);
    return (
      <section className="ax-card" key={name}>
        <header>
          <h2>
            {title} <span className="ax-pill">{count(name)}</span>
          </h2>
          {count(name) > 0 && (
            <button className="ax-link" onClick={() => (tab !== name && tab !== 'related' ? selectTab(name) : showAll())}>
              {tab === name || tab === 'related' ? 'All related' : 'View all'}
              <ArrowRight size={14} />
            </button>
          )}
        </header>
        {records.length ? (
          records.map((item) => (
            <button className="ax-related" key={item.id} onClick={() => open(item.id)}>
              <span>
                <strong>{cardTitle(item)}</strong>
                <small>{[item.key, item.owner, item.scope].filter(Boolean).join(' · ')}</small>
                {item.summary && <span>{item.summary}</span>}
                <ReleaseLabel releases={detail.releases} id={item.id}/>
              </span>
              {(item.risk || item.status) && (
                <span className={'ax-pill' + (item.risk ? ' ax-warn' : '')}>{item.risk || item.status}</span>
              )}
              <ChevronRight size={16} />
            </button>
          ))
        ) : (
          <p className="ax-pad">No links in this section.</p>
        )}
        {count(name) > records.length && (
          <div className="ax-pad ax-actions">
            {related[name]
              .filter((k) => detail.counts[k])
              .map((kind) => (
                <button className="ax-link" key={kind} onClick={() => showAll(kind)}>
                  All {kind} ({detail.counts[kind]})
                </button>
              ))}
          </div>
        )}
      </section>
    );
  }
  const tests = (
    <section className="ax-card">
      <header>
        <h2>Test coverage</h2>
        <button className="ax-link" onClick={() => tool('coverage')}>
          Open run evidence <ArrowRight size={14} />
        </button>
      </header>
      <p className="ax-pad">
        {totalOutcomes
          ? (outcomeCounts.passed || 0) + ' of ' + totalOutcomes + ' criteria passed'
          : 'No outcome-level evidence recorded.'}
        {totalOutcomes > outcomes.length && ' · Showing 100 outcomes with failures and conflicts first. Open coverage for all criteria.'}
      </p>
      {outcomes.slice(0, tab === 'tests' ? 100 : 4).map((c) => (
        <button
          className="ax-related"
          key={c.id + c.criterion}
          onClick={() => navigate({ ...clearedSelection, section: 'coverage', id: c.id })}
        >
          <span>
            {c.then}
            <small>
              {c.level} · {c.criterion}
              {c.last_failure ? ' · Previous failure ' + c.last_failure : ''}
            </small>
          </span>
          <span className={'ax-pill ' + (c.status === 'passed' ? 'ax-good' : 'ax-warn')}>{c.status}</span>
        </button>
      ))}
    </section>
  );
  const related_ = ['rules', 'overview', 'implementation', 'work', 'docs'].filter((name) => count(name) > 0);
  return (
    <>
      {embedded && (
        <div className="ax-actions ax-embedded-actions">
          <Pin pinned={pinned} title={cardTitle(card)} toggle={() => pin(card.id)} />
          <button className="button" onClick={() => tool('cases')}>
            {data.access==='reader'?'View cases':'Report discrepancy'}
          </button>
          {owner && canEdit && (
            <button className="button" onClick={() => navigate({ ...clearedSelection, section: target(card), id: card.id, only: target(card) === 'studio' ? 'edit' : undefined })}>
              <Pencil size={15} />
              Edit in Record studio
            </button>
          )}
          {agent && (
            <button className="button" onClick={() => tool('tasks')}>
              <Braces size={15} />
              Agent brief
            </button>
          )}
        </div>
      )}
      {!embedded && <>
      <div className="ax-back">
        <button
          className="ax-link"
          onClick={() => navigate({ id: undefined, path: undefined, step: undefined, only: undefined, diagram: undefined })}
        >
          <ArrowLeft size={15} />
          Results
        </button>
        <small>
          {card.key} · v{detail.version}
        </small>
        <select
          aria-label="Reading perspective"
          value={selected}
          onChange={(e) => navigate({ presentation: e.target.value, only: undefined, step: undefined })}
        >
          {perspectives.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      <div className="page-heading ax-heading ax-detail-heading">
        <div>
          <h1>
            {cardTitle(card)} <Pin pinned={pinned} title={cardTitle(card)} toggle={() => pin(card.id)} />
          </h1>
          <p>{detail.summary}</p>
        </div>
        <div className="ax-actions">
          {card.kind === 'feature' && detail.counts.todo > 0 && (
            <button className="button" onClick={() => showAll('todo')}>
              To-dos ({detail.counts.todo})
            </button>
          )}
          {owner && canEdit && (
            <button className="button" onClick={() => tool(target(card))}>
              <Pencil size={15} />
              Edit
            </button>
          )}
          <button className="button primary" onClick={() => tool('cases')}>
            <Plus size={16} />
            {data.access==='reader'?'View cases':'Report discrepancy'}
          </button>
        </div>
      </div>
      <nav className="ax-tabs" aria-label="Record sections">
        {tabs.map(([id, label]) => (
          <button key={id} aria-current={id === tab ? 'page' : undefined} onClick={() => selectTab(id)}>
            {label}
            {id !== 'overview' && count(id) > 0 && <span className="ax-pill">{count(id)}</span>}
          </button>
        ))}
      </nav>
      </>}
      {(concern || !!urgent.length || !!detail.cases.length || detail.incomplete || boundary) && (
        <section className="ax-notice">
          <h3>
            <TriangleAlert size={16} />
            Needs attention
          </h3>
          {concern && <p>{concern}</p>}
          {boundary && ruleStep?.line && comparison && (
            <>
              <button className="ax-link" onClick={() => open(boundary.rule)}>
                <Scale size={15} /> {rule?.summary || boundary.rule} · v{boundary.version}
                {rule?.status && ' · Recorded status ' + rule.status}
              </button>
              <button
                className="ax-comparison"
                onClick={() => navigate({ only: 'overview', path: selectedPath?.id, step: boundary.step })}
              >
                <code>{comparison.excerpt.split('\n')[ruleStep.line - comparison.line]}</code>
                <span>
                  {comparison.status} · {comparison.path}:{ruleStep.line} · {revision.slice(0, 12)} <ChevronRight size={13} />
                </span>
              </button>
              <Impact key={selectedPath!.id} boundary={boundary} span={comparison} open={open} releases={detail.releases}/>
            </>
          )}
          {detail.incomplete && <p>Source analysis is incomplete. Overview and AI &amp; source data hold the complete captured fields.</p>}
          {!!urgent.length && (
            <button className="ax-link" onClick={() => selectTab('tests')}>
              {urgent.map((s) => outcomeCounts[s] + ' ' + s).join(' · ')} <ChevronRight size={15} />
            </button>
          )}
          {detail.cases.map((c) => (
            <button className="ax-link" key={c.id} onClick={() => tool('cases', c.id)}>
              Case · {c.effect || c.state} · v{c.version} {c.revision && <code>{c.revision.slice(0,12)}</code>}
              <ChevronRight size={15} />
            </button>
          ))}
        </section>
      )}
      {selected === 'AI agent' && (
        <div className="ax-card ax-pad">
          <button className="ax-link" onClick={() => tool('tasks')}>
            <Bot size={16} />
            Prepare agent brief
          </button>
          <details>
            <summary>Inspect scoped reader JSON</summary>
            <pre>{JSON.stringify(data, null, 2)}</pre>
          </details>
        </div>
      )}
      {component && (
        <div className="ax-actions">
          <button className="button" onClick={calls}>
            Compare {detail.counts.feature || 0} callers <ArrowRight size={15} />
          </button>
          <small>{detail.fields.Analysis || 'Incomplete analysis · Dynamic callers are unknown.'}</small>
          <button className="ax-link" onClick={() => tool('cases')}>
            Investigate
          </button>
        </div>
      )}
      {(tab === 'overview' || tab === 'implementation') && showTrace && (
        <Trace {...{ route, navigate, detail, open, revision }} />
      )}
      {tab === 'overview' && Object.keys(detail.fields).some((k) => k !== 'Coverage gap') && (
        <dl className="ax-facts">
          {Object.entries(detail.fields)
            .filter(([key]) => key !== 'Coverage gap')
            .map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      )}
      {tab === 'overview' && (
        <div className="ax-pair">
          {/* Empty panels stay hidden; the path notice above already says once that nothing is traced. */}
          <div className="ax-stack">
            {count('rules') > 0 && panel('rules', 'Rules & decisions')}
            {count('overview') > 0 && panel('overview', 'Where used')}
          </div>
          <div className="ax-stack">
            {totalOutcomes > 0 && tests}
            {count('implementation') > 0 && panel('implementation', 'Shared implementation')}
            {count('work') > 0 && panel('work', 'Work & notes')}
          </div>
        </div>
      )}
      {tab === 'tests' && tests}
      {(tab === 'implementation' || (tab === 'overview' && !showTrace)) && (
        <div className="ax-stack">
          {spans.length
            ? spans.map((span, i) => (
                <details key={i} className="ax-card ax-pad" open={(!!concern || component) && i === 0}>
                  <summary>
                    {span.title || span.path} · {span.status}
                  </summary>
                  <Evidence span={span} open={open} releases={detail.releases}/>
                </details>
              ))
            : tab === 'implementation' && <p>No accessible source excerpts.</p>}
        </div>
      )}
      {tab === 'related' && (
        <div className="ax-stack">
          {related_.length ? related_.map((name) =>
            panel(name, ({ rules: 'Rules & decisions', overview: 'Where used', implementation: 'Shared implementation', work: 'Work & notes', docs: 'Documents' } as Record<string, string>)[name]))
            : <p>No other records are linked to this one.</p>}
          <button className="ax-link" onClick={() => showAll()}>
            <FileSearch size={15} /> All related records
          </button>
        </div>
      )}
      {tab === 'related' ? null : tab === 'history' ? (
        <section className="ax-card ax-pad">
          <h2>Recent changes</h2>
          {detail.history.map((h, i) => (
            <div key={i} className="ax-pad">
              <strong>{h.field}</strong>
              <p>{h.reason}</p>
              <small>
                {h.actor} ·{' '}
                {Number.isFinite(Date.parse(h.at))
                  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'long' }).format(new Date(h.at))
                  : 'Time unavailable'}
              </small>
            </div>
          ))}
          {!detail.history.length && <p>No edits recorded.</p>}
        </section>
      ) : (
        tab !== 'overview' && panel(tab, tabs.find((t) => t[0] === tab)?.[1] || 'Related records')
      )}
      <footer className="ax-footer">
        <small>
          <GitBranch size={14} /> {revision} · snapshot {data.capture.slice(0, 10)} · {data.access}
        </small>
        <button className="ax-link" onClick={retry}>
          <RefreshCw size={14} />
          Reload
        </button>
        {!embedded && <>
        <button className="ax-link" onClick={() => showAll()}>
          <FileSearch size={15} />
          All related
        </button>
        {agent && <button className="ax-link" onClick={() => tool('tasks')}>
          <Braces size={15} />
          Agent brief
        </button>}
        <button className="ax-link" onClick={() => navigate({ ...clearedSelection, view: 'guide', section:'map', id: card.id })}>
          <Network size={15} /> View on map
        </button>
        </>}
      </footer>
    </>
  );
}
