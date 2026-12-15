import { D } from './data.mjs';
import { useState } from 'react';
import {
  Inbox,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  History,
  ArrowRight,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  FileText,
  Lightbulb,
  NotebookPen,
  Scale,
  GitPullRequest,
  TestTubeDiagonal,
  SquareCheckBig,
  Check,
  Search,
  Eye,
  CodeXml,
  ListChecks,
  Blocks,
  Bookmark,
  Layers3,
  Workflow,
  FolderOpen,
  Save,
  ChevronDown,
  Download,
  X,
  Users,
  CalendarDays,
  Package,
  Smartphone,
  FlaskConical,
  ClipboardCheck,
  ReceiptText,
  ChartColumn,
  Bell,
  KeyRound,
  BookOpen,
  GraduationCap,
  Cable,
  Filter,
  Copy,
  Network,
  Bot,
  TriangleAlert,
  ClipboardList,
  FolderTree,
} from 'lucide-react';
import {
  Btn,
  Icon,
  Row,
  Section,
  Seg,
  PageHead,
  Empty,
  Badge,
  Pick,
  useApp,
  Source,
  download,
  fuzzy,
} from './main.jsx';
import {
  buildLibrary,
  ruleEvidence,
  documentWarnings,
  applies,
  areasFor,
  active,
  isFD,
  number,
  kinds,
  dateCT,
} from './model.mjs';
import { Sequence } from './diagrams.jsx';
import { workerCode } from './cycle.mjs';

export const library = buildLibrary(D);
const { features, parts, all } = library,
  scopeMap = new Map(all.map((f) => [f.id, f]));
const glyphs = {
  'To-do': SquareCheckBig,
  Enhancement: Lightbulb,
  'Agent note': NotebookPen,
  Rule: Scale,
  Decision: GitPullRequest,
  Test: TestTubeDiagonal,
  Document: FileText,
};
const palette = {
  'To-do': 'blue',
  Enhancement: 'amber',
  'Agent note': 'purple',
  Rule: 'neutral',
  Decision: 'coral',
  Test: 'green',
  Document: 'blue',
};
const plurals = {
  'To-do': 'Immediate to-dos',
  Enhancement: 'Future enhancements',
  'Agent note': 'Agent notes',
  Rule: 'Business rules',
  Decision: 'Decisions',
  Test: 'Test cases',
  Document: 'Documents',
};
const roleNames = ['Product owner', 'Developer', 'QA lead', 'Stakeholder', 'AI agent'];
const areaIcons = {
  Users,
  CalendarDays,
  Package,
  Smartphone,
  FlaskConical,
  ClipboardCheck,
  ListChecks,
  ReceiptText,
  ChartColumn,
  FolderOpen,
  Bell,
  KeyRound,
  BookOpen,
  GraduationCap,
  Cable,
};
const project = (id) => (isFD(id) ? 'FD Maintain' : 'Northstar');
const label = (id) => scopeMap.get(id)?.title || id?.split(':')[1] || project(id);
const fdPages = [
  'fd',
  'fdinbox',
  'fdindex',
  'feature',
  'shared',
  'fdrules',
  'fdwork',
  'fddocs',
  'fdhistory',
  'fdtests',
  'fdsearch',
  'case',
  'visit',
];
export const inFD = (page) => fdPages.includes(page);
export const extraPages = {
  fd: 'Feature explorer',
  case: 'FD-218 · Visit confirmation',
  visit: 'Service visit',
  fdinbox: 'Review inbox',
  fdindex: 'Indexing',
  feature: 'Feature',
  shared: 'Shared code',
  fdrules: 'Rules & decisions',
  fdwork: 'Work & notes',
  fddocs: 'Documents',
  fdhistory: 'Change history',
  fdtests: 'Test cases',
  fdsearch: 'Search',
  work: 'Work & notes',
  documents: 'Documents',
  journal: 'Change history',
};
const scopeFeature = (id, op) => scopeMap.get(id) || all.find((f) => areasFor(f).includes(id)) || op;
const typeList = ['To-do', 'Enhancement', 'Agent note'];
const fields = {
  title: 'Title',
  body: 'Description',
  rule: 'Linked rule',
  category: 'Type',
  level: 'Test level',
  why: 'Rationale',
  commit: 'Verified revision',
  owner: 'Owner',
  status: 'Status',
  priority: 'Priority',
  scope: 'Scope',
  audience: 'Audience',
  size: 'Size',
  source: 'Source',
  tags: 'Tags',
  blocks: 'Document content',
  assertion: 'Assertion',
  given: 'Given',
  when: 'When',
  answer: 'Answer',
  branch: 'Branch',
  deleted: 'Deleted',
  actual: 'Observed result',
  run: 'Run',
  also: 'Also used in',
};
const changed = (a, b) => Object.keys(fields).filter((k) => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));
const plain = (k, v) =>
  k === 'scope' && v
    ? label(v)
    : k === 'blocks' && v
      ? v.map(([type, s]) => type + ' · ' + s).join('\n')
      : Array.isArray(v)
        ? v.map(label).join(', ')
        : String(v ?? '');
function relatedTo(r, id) {
  return (
    r.rule === id ||
    r.origin === id ||
    r.blocks?.some(([kind, key]) => ['Rule', 'Test'].includes(kind) && key === id)
  );
}
export function ChangeLog({ feature, id, inline }) {
  const { state, open, page, records } = useApp();
  const entries = [...(state.changes || []), ...(state.cycle?.changes || []), ...library.history].filter(
    (item) =>
      id
        ? item.after.id === id
        : feature
          ? applies(item.after, feature) || (item.before && applies(item.before, feature))
          : isFD(item.after.scope) === inFD(page),
  );
  const base = library.history.find((e) => e.after.id === id)?.before || library.byId.get(id);
  return (
    <section className="box revisions">
      <div className="sect">
        <h3>
          <History />
          Change history
        </h3>
        <small>Central time</small>
      </div>
      {entries.map((e, i) => (
        <details key={i} open={id && i === 0 ? true : undefined}>
          <summary>
            <div className="grow">
              <strong>{e.after.title}</strong>
              <small>
                {e.actor} · {e.at} · v{e.after.version}
                {e.sample ? ' · Sample' : ''}
              </small>
            </div>
            <Badge tone={e.after.deleted ? 'red' : 'blue'}>{e.action}</Badge>
            <ChevronDown />
          </summary>
          <div className="pad">
            <p>{e.reason}</p>
            <Diff before={e.before} after={e.after} />
            <div className="actions">
              {!id && <Btn onClick={() => open('entry', e.after.id)}>View record</Btn>}
              {!id && e.before && !e.before.deleted && (
                <Btn
                  icon={RotateCcw}
                  onClick={() => open('entry', e.after.id, { mode: 'restore', snapshot: e.before })}
                >
                  Restore v{e.before.version}
                </Btn>
              )}
              {records.byId.get(e.after.id)?.version !== e.after.version && !e.after.deleted && (
                <Btn
                  icon={RotateCcw}
                  onClick={() => open('entry', e.after.id, { mode: 'restore', snapshot: e.after })}
                >
                  Restore version {e.after.version}
                </Btn>
              )}
            </div>
          </div>
        </details>
      ))}
      {base && (
        <div className="pad">
          <b>Original snapshot · v{base.version || 1}</b>
          <p>
            {base.source || project(base.scope)} ·{' '}
            {base.commit || (isFD(base.scope) ? D.scale.revision : D.workspace.revision)}
          </p>
          <p>{base.body}</p>
          {!!entries.length && (
            <Btn icon={RotateCcw} onClick={() => open('entry', base.id, { mode: 'restore', snapshot: base })}>
              Restore original
            </Btn>
          )}
        </div>
      )}
      {!entries.length && !base && (
        <Empty>
          {inline
            ? 'No local edits for this feature.'
            : 'Your local edits, deletions and restores will appear here.'}
        </Empty>
      )}
    </section>
  );
}
function Diff({ before, after }) {
  return (
    <div className="diffset">
      {changed(before, after).map((k) => (
        <div key={k}>
          <small>{fields[k]}</small>
          {before?.[k] != null && <div className="diff before">− {plain(k, before[k])}</div>}
          {after?.[k] != null && <div className="diff after">+ {plain(k, after[k])}</div>}
        </div>
      ))}
    </div>
  );
}
export function NewRecord({ scope, kind, text, rule, mode, small = false }) {
  const { open } = useApp();
  return (
    <Btn
      kind={small ? '' : 'primary'}
      icon={Plus}
      onClick={() => open('entry', null, { mode: mode || 'edit', recordScope: scope, recordKind: kind, rule })}
    >
      {text || 'New ' + (kind?.toLowerCase() || 'record')}
    </Btn>
  );
}
export function RecordActions({ id }) {
  const { open, records } = useApp(),
    r = records.byId.get(id);
  if (!r) return null;
  return (
    <div className="actions editbar">
      {!r.deleted ? (
        <>
          <Btn icon={Pencil} onClick={() => open('entry', id, { mode: 'edit' })}>
            Edit
          </Btn>
          <Btn icon={History} onClick={() => open('entry', id, { mode: 'history' })}>
            History
          </Btn>
          <Btn icon={Trash2} kind="danger" onClick={() => open('entry', id, { mode: 'delete' })}>
            Delete
          </Btn>
        </>
      ) : (
        <Btn icon={RotateCcw} onClick={() => open('entry', id, { mode: 'restore' })}>
          Restore
        </Btn>
      )}
    </div>
  );
}
export function EvidenceBadge({ id }) {
  const { records } = useApp(),
    evidence = ruleEvidence(records, id);
  return <Badge tone={evidence.tone}>{evidence.label}</Badge>;
}
function EvidenceLabels({ r }) {
  const { records } = useApp();
  if (r.kind === 'Document') {
    const problems = documentWarnings(records, r);
    return problems.length ? (
      <Badge tone={problems.some((p) => p.label === 'Failing') ? 'red' : 'amber'}>Check evidence</Badge>
    ) : null;
  }
  return r.kind === 'Rule' ? <EvidenceBadge id={r.id} /> : null;
}
function RecordRow({ record: r, compact = false, context = true }) {
  const { open, records, state } = useApp();
  const stale =
    r.kind === 'Agent note' &&
    r.commit !==
      (state.cycle?.released && r.scope === 'F001'
        ? D.workflow.revision
        : isFD(r.scope)
          ? D.scale.revision
          : D.workspace.revision);
  return (
    <div className="recordrow">
      <button type="button" onClick={() => open('entry', r.id)} className="recordmain">
        <Icon as={glyphs[r.kind]} tone={palette[r.kind]} />
        <span className="grow">
          <strong>{r.title}</strong>
          <small>
            {[r.id, context && label(r.scope), r.priority, r.category, r.level, r.audience || r.owner]
              .filter(Boolean)
              .join(' · ')}
          </small>
          {!compact && r.kind === 'Rule' && <span className="linecopy">{r.body}</span>}
        </span>
        <span className="statepair">
          <Badge tone={stale || r.needsReview ? 'amber' : r.kind === 'Rule' ? 'gray' : undefined}>
            {r.deleted ? 'Deleted' : stale || r.needsReview ? 'Recheck' : r.status}
          </Badge>
          <EvidenceLabels r={r} />
        </span>
        <ChevronRight className="chev" />
      </button>
      {!compact && !r.deleted && (
        <Btn
          icon={Pencil}
          kind="ghost"
          title={'Edit ' + r.title}
          aria-label={'Edit ' + r.title}
          onClick={() => open('entry', r.id, { mode: 'edit' })}
        />
      )}
    </div>
  );
}
function LinkBlock({ id }) {
  const { records } = useApp(),
    r = records.byId.get(id);
  return active(r) ? (
    <div className="linked">
      <RecordRow record={r} compact context={false} />
      <p>{r.body}</p>
    </div>
  ) : (
    <div className="notice">Reference {id} is unavailable. Review this document.</div>
  );
}
function DocBody({ r }) {
  const { op, records, open } = useApp();
  const warnings = documentWarnings(records, r),
    failing = warnings.find((w) => w.label === 'Failing');
  return (
    <article className="article">
      {warnings.length > 0 && (
        <div className={'docwarn ' + (failing ? 'fail' : '')}>
          <b>
            <TriangleAlert />
            {failing
              ? 'The current build disagrees with this guide'
              : 'Some instructions still need verification'}
          </b>
          <p>
            {failing
              ? records.byId.get(failing.test)?.actual ||
                'A linked test failed. Check the result before relying on these steps.'
              : 'Read the linked evidence before using this as a confirmed outcome.'}
          </p>
          <div className="actions">
            {warnings.map((w) => (
              <button
                type="button"
                key={w.id}
                className="textlink"
                onClick={() => open('entry', w.test || w.id)}
              >
                {w.test || w.id} · {w.label}
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="lead">{r.body}</p>
      {(r.blocks || []).map(([kind, v], i) =>
        kind === 'Heading' ? (
          <h3 key={i}>{v}</h3>
        ) : kind === 'Checklist' ? (
          <ul key={i}>
            {v
              .split('\n')
              .filter(Boolean)
              .map((t, j) => (
                <li key={j}>{t}</li>
              ))}
          </ul>
        ) : kind === 'Diagram' ? (
          <Sequence key={i} feature={scopeFeature(r.scope, op)} />
        ) : kind === 'Code' ? (
          <pre key={i}>{v}</pre>
        ) : kind === 'Rule' || kind === 'Test' ? (
          <LinkBlock key={i} id={v} />
        ) : (
          <p key={i}>{v}</p>
        ),
      )}
    </article>
  );
}
function BlocksEditor({ value = [], set, options, feature }) {
  const change = (i, next) => set(value.map((entry, j) => (j === i ? next : entry)));
  const move = (i, to) => {
    const a = value.slice();
    a.splice(to, 0, a.splice(i, 1)[0]);
    set(a);
  };
  const types = ['Heading', 'Paragraph', 'Checklist', 'Rule', 'Test', 'Code', ...(feature ? ['Diagram'] : [])];
  return (
    <div className="stack blockeditor">
      <h3>Document sections</h3>
      {value.map(([kind, v], i) => {
        const refs = options.filter((r) => r.kind === kind);
        return (
          <div className="block" key={i}>
            <div className="flex">
              <strong>
                {i + 1}. {kind}
              </strong>
              <div className="grow" />
              <Btn
                type="button"
                icon={ArrowUp}
                kind="ghost"
                disabled={i === 0}
                aria-label="Move up"
                onClick={() => move(i, i - 1)}
              />
              <Btn
                type="button"
                icon={ArrowDown}
                kind="ghost"
                disabled={i === value.length - 1}
                aria-label="Move down"
                onClick={() => move(i, i + 1)}
              />
              <Btn
                type="button"
                icon={Trash2}
                kind="ghost"
                aria-label="Remove section"
                onClick={() => set(value.filter((_, j) => j !== i))}
              />
            </div>
            {['Rule', 'Test'].includes(kind) ? (
              <select
                required
                value={v}
                aria-label={kind + ' reference'}
                onChange={(e) => change(i, [kind, e.target.value])}
              >
                <option value="">Choose a {kind.toLowerCase()}</option>
                {refs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.title}
                  </option>
                ))}
              </select>
            ) : kind === 'Diagram' ? (
              <small>Mermaid sequence generated from the selected feature.</small>
            ) : kind === 'Heading' ? (
              <input
                required
                aria-label="Heading"
                value={v}
                onChange={(e) => change(i, [kind, e.target.value])}
              />
            ) : (
              <textarea
                required
                value={v}
                aria-label={kind}
                placeholder={kind === 'Checklist' ? 'One item per line' : 'Write here…'}
                onChange={(e) => change(i, [kind, e.target.value])}
              />
            )}
          </div>
        );
      })}
      <div className="actions">
        {types.map((t) => (
          <Btn
            key={t}
            icon={Plus}
            type="button"
            disabled={['Rule', 'Test'].includes(t) && !options.some((r) => r.kind === t)}
            onClick={() => set([...value, [t, '']])}
          >
            {t}
          </Btn>
        ))}
      </div>
    </div>
  );
}
export function Criteria({ r }) {
  if (!r) return null;
  return (
    <div className="criteria">
      {[
        ['Given', r.given],
        ['When', r.when],
        ['Then', r.body],
        ['Observed', r.actual],
      ].map(([label, v]) =>
        v ? (
          <div key={label}>
            <b>{label}</b>
            <span>{v}</span>
          </div>
        ) : null,
      )}
    </div>
  );
}
function RecordView({ r }) {
  const { open, go, records } = useApp(),
    feature = scopeMap.get(r.scope);
  const refs = records.current.filter((x) => relatedTo(x, r.id));
  return (
    <div className="stack">
      <div className="flex">
        <Badge tone={palette[r.kind]}>{r.kind}</Badge>
        <small>
          {r.id} · v{r.version || 1}
        </small>
        <div className="grow" />
        <Badge tone={r.kind === 'Rule' ? 'gray' : undefined}>{r.deleted ? 'Deleted' : r.status}</Badge>
        <EvidenceLabels r={r} />
      </div>
      <div>
        <h2>{r.title}</h2>
        <button
          className="textlink wrap"
          onClick={() =>
            feature
              ? go(isFD(r.scope) ? 'feature' : 'overview', isFD(r.scope) ? { fid: r.scope } : { op: r.scope })
              : go(isFD(r.scope) ? 'fd' : 'catalog')
          }
        >
          {project(r.scope)} · {label(r.scope)}
          <ArrowUpRight />
        </button>
      </div>
      <RecordActions id={r.id} />
      {Object.values(D.scale.investigations[r.scope] || {}).includes(r.id) && (
        <button className="textlink" onClick={() => go('feature', { fid: r.scope, view: 'trace' })}>
          <Workflow />
          Investigate missing site contact
          <ArrowRight />
        </button>
      )}
      {r.deleted && <div className="notice">Deleted locally. Its history and references are retained.</div>}
      {r.needsReview && (
        <div className="notice">{r.needsReview}. Recheck this record against the current requirement.</div>
      )}
      {r.kind === 'Document' ? (
        <DocBody r={r} />
      ) : r.kind === 'Test' ? (
        <>
          <Criteria r={r} />
          {r.checks?.length > 0 && (
            <section className="box evidencebreak">
              <div className="sect">
                <h3>What the test checks</h3>
                <small>{r.run || 'No recorded run'}</small>
              </div>
              {r.checks.map(([text, result]) => (
                <div key={text}>
                  <span>{text}</span>
                  <Badge tone={result === 'Passed' ? 'green' : result === 'Failed' ? 'red' : 'amber'}>
                    {result}
                  </Badge>
                </div>
              ))}
            </section>
          )}
          {r.assertion ? (
            <Source file={r.source || 'Example assertion'} code={r.assertion} />
          ) : (
            <div className="notice">No assertion recorded. Execution remains unverified.</div>
          )}
        </>
      ) : (
        <p className="lead prose">{r.body}</p>
      )}
      {r.why && (
        <div>
          <h4>Reason</h4>
          <p className="prose">{r.why}</p>
        </div>
      )}
      {r.answer && (
        <div className="note">
          <b>Answer</b>
          <p>{r.answer}</p>
        </div>
      )}
      <dl className="properties">
        {[
          'owner',
          'audience',
          'priority',
          'category',
          'size',
          'tags',
          'source',
          'commit',
          'run',
          'level',
          'branch',
          'also',
        ].map((k) =>
          r[k]?.length ? (
            <div key={k}>
              <dt>{fields[k]}</dt>
              <dd>{plain(k, r[k])}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {r.rule && !r.blocks?.some(([k, id]) => k === 'Rule' && id === r.rule) && <LinkBlock id={r.rule} />}
      {r.origin && <LinkBlock id={r.origin} />}
      {r.kind === 'Enhancement' && !r.deleted && !refs.some((x) => x.origin === r.id) && (
        <Btn
          icon={ArrowRight}
          onClick={() =>
            open('entry', null, { mode: 'edit', recordKind: 'To-do', recordScope: r.scope, origin: r })
          }
        >
          Promote to immediate to-do
        </Btn>
      )}
      {refs.length > 0 && (
        <Section title={'Linked records · ' + refs.length}>
          {refs.map((x) => (
            <RecordRow key={x.id} record={x} compact />
          ))}
        </Section>
      )}
      {!r.deleted && (
        <div className="actions">
          {r.kind === 'Rule' && (
            <NewRecord small scope={r.scope} kind="Test" rule={r.id} text="Add test case" />
          )}
          <NewRecord
            small
            scope={r.scope}
            kind="To-do"
            rule={r.kind === 'Rule' ? r.id : r.rule}
            text="Add to-do"
          />
          <Btn icon={Download} onClick={() => download(r, r.id)}>
            Export JSON
          </Btn>
        </div>
      )}
    </div>
  );
}
const statusByType = {
  'To-do': ['Open', 'In progress', 'Blocked', 'Done'],
  Enhancement: ['Open', 'Parked', 'Planned'],
  Document: ['Draft', 'Review', 'Published'],
  Decision: ['Proposed', 'Approved', 'Superseded'],
  Rule: ['Draft', 'Approved', 'Retired'],
  Test: ['Gap', 'Not run', 'Stale', 'Passed', 'Failed'],
  'Agent note': ['Active', 'Open', 'Needs review'],
};
function makeRecord(kind, scope, entry) {
  const origin = entry.origin;
  return {
    id: 'LOCAL-' + crypto.randomUUID().slice(0, 8),
    scope,
    kind,
    title: origin?.title || '',
    body: origin?.body || '',
    owner: 'Ava Morgan',
    status: statusByType[kind][0],
    rule: entry.rule || origin?.rule || '',
    origin: origin?.id,
    ...(kind === 'Document'
      ? { audience: 'Stakeholders', blocks: [] }
      : kind === 'Test'
        ? { level: 'Integration' }
        : kind === 'To-do'
          ? { category: 'Task', priority: origin?.priority || 'P2' }
          : kind === 'Enhancement'
            ? { category: 'Idea', priority: 'P3', size: 'M' }
            : kind === 'Agent note'
              ? { category: 'Finding' }
              : {}),
  };
}
export function Entry({ entry }) {
  const { records, op, state, save, close, tip, route, page, open } = useApp();
  const prev = records.byId.get(entry.id);
  const [mode, setMode] = useState(entry.mode || 'view');
  const [draft, setDraft] = useState(
    () =>
      entry.snapshot ||
      (prev?.kind === 'Document' && prev.status === 'Published' && entry.mode === 'edit'
        ? { ...prev, status: 'Review' }
        : prev) ||
      makeRecord(
        entry.recordKind || 'To-do',
        entry.recordScope || route.fid || (inFD(page) ? 'F001' : op.id),
        entry,
      ),
  );
  const [reason, why] = useState(''),
    [preview, show] = useState(false),
    [error, fail] = useState('');
  const [scopeQuery, findScope] = useState('');
  const kind = draft.kind,
    fd = isFD(draft.scope),
    root = fd ? 'fd' : 'north';
  const options = all.filter((f) => isFD(f.id) === fd),
    target = scopeMap.get(draft.scope);
  const available = target
    ? records.perFeature.get(target.id)
    : records.current.filter((r) => r.scope === draft.scope || r.scope === root);
  const links = available.filter((r) => r.kind === 'Rule' && r.id !== draft.id);
  const field = (k, v) => {
    fail('');
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const goMode = (v) => {
    setMode(v);
    fail('');
    document.querySelector('dialog[open]:last-of-type .dialogbody')?.scrollTo(0, 0);
  };
  const text = (k, name, required = false, area = false, placeholder = '') => {
    const Component = area ? 'textarea' : 'input';
    return (
      <label>
        {name}
        <Component
          placeholder={placeholder}
          required={required}
          value={draft[k] || ''}
          onChange={(e) => field(k, e.target.value)}
        />
      </label>
    );
  };
  const pick = (k, name, values) => (
    <label>
      {name}
      <select value={draft[k] || ''} onChange={(e) => field(k, e.target.value)}>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  const governed =
    ['Rule', 'Decision'].includes(kind) ||
    (kind === 'Test' && !!prev?.run && mode === 'delete') ||
    (kind === 'Document' && draft.status === 'Published' && mode !== 'delete');
  const deletion = mode === 'delete',
    restoring = mode === 'restore';
  const related = records.current.filter((x) => relatedTo(x, draft.id));
  function apply() {
    if (governed && !reason.trim()) {
      fail('Explain this change before confirming.');
      return;
    }
    if (
      kind === 'Agent note' &&
      !deletion &&
      available.filter((r) => r.id !== draft.id && r.scope === draft.scope && r.kind === kind).length >= 7
    ) {
      fail('Seven notes already exist here. Update or remove an older note first.');
      return;
    }
    const at = dateCT(),
      action = deletion ? 'Deleted' : restoring ? 'Restored' : prev ? 'Edited' : 'Created';
    const next = { ...draft, deleted: deletion, version: prev ? (prev.version || 1) + 1 : 1, modified: at };
    delete next.needsReview;
    if (
      next.kind === 'Test' &&
      !deletion &&
      (!prev ||
        changed(prev, next).some((k) =>
          ['body', 'given', 'when', 'rule', 'level', 'assertion', 'source'].includes(k),
        ))
    ) {
      delete next.checks;
      delete next.actual;
      next.status = next.assertion?.trim() ? (next.run ? 'Stale' : 'Not run') : 'Gap';
      if (!next.assertion?.trim()) {
        delete next.run;
        delete next.commit;
      }
    }
    const decisions = { ...state.decisions };
    if (kind === 'Rule') delete decisions[next.id];
    const changes = [
      { after: next, before: prev, at, action, reason: reason.trim(), actor: 'Ava Morgan' },
      ...(state.changes || []),
    ];
    save({ edits: { ...state.edits, [next.id]: next }, decisions, changes });
    close();
    tip(action + ' · ' + next.title);
  }
  function review(e) {
    e.preventDefault();
    if (preview) return;
    if (!draft.title.trim() || !draft.body.trim()) {
      fail('Enter a title and description.');
      return;
    }

    if (
      draft.blocks?.some(
        ([t, v]) =>
          (['Rule', 'Test'].includes(t) && !available.some((x) => x.id === v)) || (t === 'Diagram' && !target),
      )
    ) {
      fail('Choose links and diagrams that belong to this scope.');
      return;
    }
    if (prev && !changed(prev, draft).length) {
      fail('No changes to save.');
      return;
    }
    if (governed) goMode('review');
    else apply();
  }
  if (mode === 'history') return <ChangeLog id={entry.id} />;
  if (mode === 'view') return prev ? <RecordView r={prev} /> : <Empty>Record unavailable</Empty>;
  if (deletion || restoring || mode === 'review')
    return (
      <div className="stack">
        <div>
          <h2>
            {deletion
              ? 'Delete ' + kind.toLowerCase() + '?'
              : restoring
                ? 'Restore this version?'
                : 'Review ' + kind.toLowerCase()}
          </h2>
          <p>
            {draft.title} · {label(draft.scope)}
          </p>
        </div>
        {deletion ? (
          <>
            <div className="notice">
              This removes the record from active views. You can restore it from Change history.{' '}
              {related.length} linked records will retain the reference.
            </div>
            {related.length > 0 && (
              <section className="box">
                {related.map((r) => (
                  <RecordRow key={r.id} record={r} compact />
                ))}
              </section>
            )}
          </>
        ) : (
          <Diff before={prev} after={draft} />
        )}
        {prev?.also?.length > 0 && <p>Also applies to {prev.also.map(label).join(', ')}.</p>}
        <label>
          Reason for change{governed ? '' : ' (optional)'}
          <textarea value={reason} onChange={(e) => why(e.target.value)} placeholder="Why is this necessary?" />
        </label>
        <small>Local demo only. This does not change the host, release or test evidence.</small>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <Btn onClick={() => (mode === 'review' ? goMode('edit') : close())}>Cancel</Btn>
          <Btn kind={deletion ? 'remove' : 'primary'} onClick={apply} disabled={governed && !reason.trim()}>
            {deletion ? 'Confirm deletion' : restoring ? 'Confirm restore' : 'Apply to demo'}
          </Btn>
        </div>
      </div>
    );
  return (
    <form className="stack author" onSubmit={review}>
      <div className="flex">
        <Icon as={glyphs[kind]} tone={palette[kind]} />
        <h3>
          {prev ? 'Edit ' : 'New '}
          {kind.toLowerCase()}
        </h3>
        <div className="grow" />
        {kind === 'Document' && (
          <Btn type="button" icon={preview ? Pencil : Eye} onClick={() => show(!preview)}>
            {preview ? 'Write' : 'Preview'}
          </Btn>
        )}
      </div>
      {kind === 'Document' && prev?.status === 'Published' && !preview && (
        <div className="notice">
          Edited guides return to review. To publish locally, choose Published and confirm the changes.
        </div>
      )}
      {preview && (
        <>
          <h2>{draft.title || 'Untitled document'}</h2>
          <DocBody r={draft} />
        </>
      )}
      <fieldset className="stack editorfields" disabled={preview} hidden={preview}>
        {!prev && !entry.recordKind && (
          <label>
            Record type
            <select
              value={kind}
              onChange={(e) =>
                setDraft(
                  makeRecord(
                    e.target.value,
                    ['Rule', 'Test'].includes(e.target.value) && !target
                      ? scopeFeature(draft.scope, op).id
                      : draft.scope,
                    entry,
                  ),
                )
              }
            >
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        )}
        {!prev && fd && (
          <div>
            <SearchBox hint="Narrow scope by feature, ID or area" value={scopeQuery} set={findScope} />
            {scopeQuery && (
              <div className="box scopehits">
                {options
                  .filter((o) => fuzzy(scopeQuery, o.title + ' ' + o.id + ' ' + o.area))
                  .slice(0, 5)
                  .map((o) => (
                    <button
                      type="button"
                      key={o.id}
                      onClick={() => {
                        setDraft({ ...draft, scope: o.id, rule: '' });
                        findScope('');
                      }}
                    >
                      {o.title}
                      <small>
                        {o.id} · {o.area}
                      </small>
                    </button>
                  ))}
                {!options.some((o) => fuzzy(scopeQuery, o.title + ' ' + o.id + ' ' + o.area)) && (
                  <Empty>No matching features</Empty>
                )}
              </div>
            )}
          </div>
        )}
        <label>
          Applies to
          <select
            value={draft.scope}
            disabled={!!prev}
            onChange={(e) => setDraft({ ...draft, scope: e.target.value, rule: '' })}
          >
            {!['Rule', 'Test'].includes(kind) && (
              <>
                <option value={root}>{project(root)} · Entire product</option>
                <optgroup label="Business areas">
                  {[...new Set(options.map((o) => o.area))].map((a) => (
                    <option value={root + ':' + a} key={a}>
                      {a}
                    </option>
                  ))}
                </optgroup>
              </>
            )}
            <optgroup label="Features">
              {options.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.title}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {text('title', 'Title', true)}
        {kind === 'Test' && (
          <>
            {text('given', 'Given', true, false, 'Starting state')}
            {text('when', 'When', true, false, 'Action under test')}
          </>
        )}
        {text(
          'body',
          {
            Document: 'Summary',
            Rule: 'Plain-English rule',
            Test: 'Then · expected outcome',
            Decision: 'Decision',
            'Agent note': 'Note',
          }[kind] || 'Description',
          true,
          true,
        )}
        {['Rule', 'Decision'].includes(kind) && text('why', 'Why this matters', true, true)}
        {kind !== 'Rule' && (
          <label>
            Linked rule
            <select value={draft.rule || ''} onChange={(e) => field('rule', e.target.value)}>
              <option value="">No linked rule</option>
              {links.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="formgrid">
          {kind !== 'Test' && pick('status', 'Status', statusByType[kind])}
          {kind === 'Test' && pick('level', 'Test level', ['Unit', 'Integration', 'Browser', 'Manual'])}
          {kind === 'Document'
            ? pick('audience', 'Audience', ['Stakeholders', 'Developers', 'QA', 'Support', 'Customers'])
            : text('owner', 'Owner')}
          {kind === 'To-do' && pick('category', 'Type', ['Task', 'Bug', 'Question', 'Test', 'Chore'])}
          {kind === 'Enhancement' && pick('category', 'Kind', ['Idea', 'Future'])}
          {kind === 'Agent note' && pick('category', 'Kind', ['Finding', 'Gotcha', 'Handoff'])}
          {['To-do', 'Enhancement'].includes(kind) && pick('priority', 'Priority', ['P1', 'P2', 'P3', 'P4'])}
          {kind === 'Enhancement' && pick('size', 'Size', ['S', 'M', 'L', 'XL'])}
          {kind === 'To-do' && text('branch', 'Branch')}
          {kind !== 'Document' && text('audience', 'Audience')}
        </div>
        {kind === 'To-do' && text('answer', 'Answer or resolution', false, true)}
        {kind === 'Test' && (
          <>
            {text('assertion', 'Assertion', false, true, 'Leave blank for a coverage gap')}
            <small>
              Saving a new assertion marks it unrun. Editing a previously run expectation makes that result
              stale.
            </small>
          </>
        )}
        {['Rule', 'Agent note', 'Test', 'Decision'].includes(kind) &&
          text('source', 'Source or verified path', false, false, 'File and line or decision reference')}
        {kind === 'Agent note' && text('commit', 'Verified revision')}
        {text('tags', 'Tags', false, false, 'scheduling, notifications')}
        {kind === 'Document' && (
          <BlocksEditor
            value={draft.blocks}
            options={available}
            feature={target}
            set={(v) => field('blocks', v)}
          />
        )}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions editfooter">
        <Btn type="button" onClick={close}>
          Cancel
        </Btn>
        <span className="grow" />
        {!preview && (
          <Btn kind="primary" icon={Save}>
            {governed ? 'Review change' : 'Save ' + kind.toLowerCase()}
          </Btn>
        )}
      </div>
    </form>
  );
}

function Pages({ total, current, pick, size = 12 }) {
  const start = current * size;
  if (total <= size) return null;
  return (
    <div className="pager">
      <small>
        {number(start + 1)}–{number(Math.min(start + size, total))} of {number(total)}
      </small>
      <div className="grow" />
      <Btn
        aria-label="Previous page"
        icon={ChevronLeft}
        disabled={!current}
        onClick={() => pick(current - 1)}
      />
      <Btn
        aria-label="Next page"
        icon={ChevronRight}
        disabled={start + size >= total}
        onClick={() => pick(current + 1)}
      />
    </div>
  );
}
function SearchBox({ value, set, hint }) {
  return (
    <div className="searchline grow">
      <Search />
      <input aria-label={hint} placeholder={hint} value={value} onChange={(e) => set(e.target.value)} />
      {value && <Btn kind="ghost" icon={X} type="button" aria-label="Clear" onClick={() => set('')} />}
    </div>
  );
}
export function RecordList({ feature, allowed = typeList, collection, title, initial, limit = 12 }) {
  const { records, page, route, replace, open, op } = useApp();
  const fd = inFD(page);
  const [businessArea, filterArea] = useState('');
  const [query, search] = useState(''),
    [status, pick] = useState(''),
    [audience, choose] = useState(''),
    [pageNum, pageTo] = useState(0),
    [filter, setFilter] = useState('');
  const scope =
    feature?.id ||
    filter ||
    (businessArea ? features.find((f) => f.area === businessArea)?.id : null) ||
    (fd ? 'F001' : op.id);
  const selected = allowed.includes(route.kind) ? route.kind : initial || allowed[0];
  const from =
    collection ||
    (feature ? records.perFeature.get(feature.id) : records.current.filter((r) => isFD(r.scope) === fd));
  const totalFor = (k) => from.filter((r) => r.kind === k).length;
  const base = from.filter((r) => r.kind === selected);
  const list = base
    .filter(
      (r) =>
        (!businessArea ||
          r.scope === 'fd:' + businessArea ||
          scopeMap.get(r.scope)?.area === businessArea ||
          r.scope === 'fd') &&
        (!status || r.status === status) &&
        (!audience || r.audience === audience) &&
        (!filter || applies(r, scopeMap.get(filter))) &&
        (!query ||
          fuzzy(
            query,
            [
              r.title,
              r.body,
              r.id,
              r.rule,
              r.owner,
              r.tags,
              label(r.scope),
              r.answer,
              r.source,
              r.blocks?.flat().join(' '),
            ].join(' '),
          )),
    )
    .sort(
      (a, b) =>
        Number(!!b.modified) - Number(!!a.modified) || (a.priority || '').localeCompare(b.priority || ''),
    );
  const pos = Math.min(pageNum, Math.max(0, Math.ceil(list.length / limit) - 1));
  const change = (set, v) => {
    set(v);
    pageTo(0);
  };
  const grouped = fd ? features : D.operations;
  return (
    <div className="stack recordlist">
      <div className="recordtabs">
        {allowed.length > 1 && (
          <div className="pills">
            {allowed.map((kind) => {
              const I = glyphs[kind];
              return (
                <button
                  key={kind}
                  aria-pressed={selected === kind}
                  onClick={() => {
                    replace(page, { ...route, page: undefined, kind });
                    search('');
                    pick('');
                    choose('');
                    pageTo(0);
                  }}
                >
                  <I />
                  {plurals[kind]}
                  <em>{number(totalFor(kind))}</em>
                </button>
              );
            })}
          </div>
        )}
        {allowed.length === 1 && (
          <h3>
            {title || plurals[selected]} <em>{number(base.length)}</em>
          </h3>
        )}
        <NewRecord kind={selected} scope={scope} />
      </div>
      <div className="recordtools">
        <SearchBox
          hint={'Search ' + plurals[selected].toLowerCase()}
          value={query}
          set={(v) => change(search, v)}
        />
        {!feature && fd && (
          <Pick
            label="All areas"
            value={businessArea}
            set={(v) => {
              change(filterArea, v);
              setFilter('');
            }}
            options={D.scale.areas.map((g) => g.name)}
          />
        )}
        {!feature && (
          <select
            aria-label="Filter by feature"
            value={filter}
            onChange={(e) => change(setFilter, e.target.value)}
          >
            <option value="">All features</option>
            {grouped
              .filter((f) => !businessArea || f.area === businessArea)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
          </select>
        )}
        {selected === 'Document' && (
          <Pick
            label="All audiences"
            value={audience}
            set={(v) => change(choose, v)}
            options={base.map((x) => x.audience).filter(Boolean)}
          />
        )}
        <Pick
          label="All statuses"
          value={status}
          set={(v) => change(pick, v)}
          options={base.map((x) => x.status)}
        />
      </div>
      <section className="box">
        {list.slice(pos * limit, (pos + 1) * limit).map((r) => (
          <RecordRow record={r} key={r.id} context={!feature || r.scope !== feature.id} />
        ))}
        {!list.length && (
          <Empty>
            {query || filter || businessArea || status || audience
              ? 'No matches. Try fewer filters.'
              : 'No ' + plurals[selected].toLowerCase() + ' yet. Add one above.'}
          </Empty>
        )}
        <Pages total={list.length} current={pos} pick={pageTo} size={limit} />
      </section>
    </div>
  );
}
export function StudioHome() {
  const { page, op, route } = useApp(),
    fd = inFD(page);
  if (page === 'fd' || page === 'fdsearch') return <Explorer />;
  if (page === 'feature') return <Feature />;
  if (page === 'fdinbox') return <FDInbox />;
  if (page === 'fdindex') return <FDIndex />;
  if (page === 'shared') return <Shared />;
  const history = ['journal', 'fdhistory'].includes(page);
  const types = ['documents', 'fddocs'].includes(page)
    ? ['Document']
    : page === 'fdrules'
      ? ['Rule', 'Decision']
      : page === 'fdtests'
        ? ['Test']
        : typeList;
  return (
    <>
      <PageHead
        title={extraPages[page]}
        desc={
          history
            ? 'Compare revisions and recover deleted records.'
            : types[0] === 'Document'
              ? 'Write once and link live rules, test cases and Mermaid diagrams for each audience.'
              : types[0] === 'To-do'
                ? 'Keep immediate work, longer-term ideas and technical discoveries in their own queues.'
                : types[0] === 'Test'
                  ? 'Inspect each assertion, its last run and what it leaves unknown.'
                  : 'Follow the policy from the owner’s intent to the affected features.'
        }
      />
      {history ? <ChangeLog /> : <RecordList key={page} allowed={types} />}
    </>
  );
}
export function SwitchProduct() {
  const { go, page } = useApp();
  return (
    <div className="stack">
      <h3>Switch product</h3>
      <section className="box">
        <Row
          icon={Layers3}
          tone="coral"
          title="FD Maintain"
          sub="Scale demo · 300 features across 15 areas"
          right={inFD(page) ? <Badge>Current</Badge> : null}
          onClick={() => go('fd')}
        />
        <Row
          icon={Blocks}
          tone="green"
          title="Northstar"
          sub="Commerce · 6 operations and embedded app"
          right={!inFD(page) ? <Badge>Current</Badge> : null}
          onClick={() => go('overview', { op: 'refund' })}
        />
      </section>
      <small>Independent sample products. Feature names and behavior in the scale demo are illustrative.</small>
    </div>
  );
}
export function FDNav() {
  const { go, page, route, state, records } = useApp();
  const links = [
    ['fd', FolderTree],
    ['fdinbox', Inbox],
    ['fdrules', Scale],
    ['shared', CodeXml],
    ['fdtests', TestTubeDiagonal],
    ['fdwork', ClipboardList],
    ['fddocs', BookOpen],
    ['fdhistory', History],
    ['fdindex', Layers3],
  ];
  return (
    <>
      <div className="navgroup">
        <button className="switchfd incidentlink" onClick={() => go(state.cycle ? 'case' : 'visit')}>
          <Workflow />
          {state.cycle ? 'Case FD-218' : 'Visit walkthrough'} <ArrowUpRight />
        </button>
        {links.map(([id, I]) => (
          <button
            key={id}
            className={'nav ' + (page === id || (page === 'feature' && id === 'fd') ? 'active' : '')}
            onClick={() => go(id)}
          >
            <I />
            {extraPages[id]}
            {id === 'fdinbox' &&
              records.current.some((r) => isFD(r.scope) && r.kind === 'Test' && r.status === 'Failed') && (
                <span className="dot red" />
              )}
          </button>
        ))}
        <button
          className="nav"
          onClick={() => go('feature', { fid: route.fid || state.fdPins?.[0] || 'F001', persona: 'AI agent' })}
        >
          <Bot />
          Agent memory
        </button>
      </div>
      <div className="navgroup pins">
        <h5>Pinned features</h5>
        {(state.fdPins || []).map((id) => (
          <button
            className={'nav ' + (route.fid === id ? 'current' : '')}
            key={id}
            onClick={() => go('feature', { fid: id })}
          >
            <span className="dot blue" />
            {label(id)}
          </button>
        ))}
      </div>
      <div className="push" />
      <div className="navgroup foot">
        <button className="nav" onClick={() => go('overview', { op: 'refund' })}>
          <Blocks />
          Northstar demo
          <ArrowUpRight className="end" />
        </button>
        <button className="nav" onClick={() => go('settings')}>
          <Layers3 />
          Demo settings
        </button>
      </div>
    </>
  );
}
function openFeature(go, f, view, params = {}) {
  go('feature', { fid: f.id, view, ...params });
}
const findPart = (id) => parts.find((p) => p.id === id) || parts[0];
function AreaMark({ group }) {
  return (
    <Icon
      tone={['blue', 'purple', 'green', 'coral', 'amber'][group % 5]}
      as={areaIcons[D.scale.areas[group].icon]}
    />
  );
}
const issuesFor = (rs) =>
  rs
    .filter((r) => r.kind === 'Test' && (r.status !== 'Passed' || r.needsReview))
    .sort((a, b) => Number(b.status === 'Failed') - Number(a.status === 'Failed'));
function FeatureLine({ f, reason }) {
  const { records, go } = useApp(),
    items = records.perFeature.get(f.id),
    count = (k) => items.filter((r) => r.kind === k).length;
  const flags = issuesFor(items),
    work = items.filter((r) => r.kind === 'To-do' && r.status !== 'Done');
  return (
    <button className="featline" onClick={() => openFeature(go, f)}>
      <span>
        <AreaMark group={f.group} />
        <span className="grow">
          <strong>{f.title}</strong>
          <small>{reason || f.area + ' · ' + f.role}</small>
        </span>
      </span>
      <span>{count('Rule')}</span>
      <span>{f.parts.length}</span>
      <span>
        {flags.length ? (
          <Badge tone={flags[0].status === 'Failed' ? 'red' : 'amber'}>
            {flags[0].status === 'Failed'
              ? 'Failing test'
              : flags[0].status === 'Stale'
                ? 'Stale run'
                : flags[0].status === 'Not run'
                  ? 'Not run'
                  : flags[0].needsReview
                    ? 'Recheck'
                    : 'Test gap'}
          </Badge>
        ) : work.length ? (
          <Badge tone="blue">{work.length + ' open'}</Badge>
        ) : (
          <small>—</small>
        )}
      </span>
      <ChevronRight className="chev" />
    </button>
  );
}
function Explorer() {
  const { go, route, replace, state, save, records, open, page } = useApp();
  const { q = '', area = '', lens = '', role = '', part = '', sort = '' } = route;
  const [more, toggle] = useState(!!(role || part || sort));
  const [saveAs, rename] = useState(false),
    [title, name] = useState('');
  const views = state.views || [];
  const update = (next) => replace('fd', { ...route, page: undefined, p: 0, ...next });
  const byFeature = records.perFeature;
  const scopes = features
    .filter((f) => (!role || f.role === role) && (!part || f.parts.includes(parts.indexOf(findPart(part)))))
    .flatMap((f) => {
      const items = byFeature.get(f.id);
      if (
        (lens === 'watch' && !issuesFor(items).length) ||
        (lens === 'todo' && !items.some((x) => x.kind === 'To-do' && x.status !== 'Done')) ||
        (lens === 'pinned' && !state.fdPins?.includes(f.id))
      )
        return [];
      const query = q.trim().toLowerCase();
      if (!query) return [{ f }];
      const keys = [
        f.title,
        f.id,
        f.area,
        f.role,
        f.control,
        f.endpoint,
        f.job,
        f.event,
        f.policy,
        f.team,
        'Portal/' + f.slug + '.tsx',
        'Services/' + f.slug + '.cs',
        ...f.parts.map((i) => parts[i].title + ' ' + parts[i].path),
      ].join(' ');
      if (keys.toLowerCase().includes(query)) return [{ f, weight: 0 }];
      const record =
        items.find((r) => r.id.toLowerCase() === query) ||
        items.find((r) =>
          [r.id, r.title, r.body, r.source, r.rule, r.tags, r.answer].join(' ').toLowerCase().includes(query),
        );
      if (record) return [{ f, record, weight: 1 }];
      if (fuzzy(query, keys)) return [{ f, weight: 2 }];
      return [];
    });
  const results = scopes
    .filter(({ f }) => !area || f.area === area)
    .sort((a, b) =>
      sort === 'Name'
        ? a.f.title.localeCompare(b.f.title)
        : sort === 'Most shared code'
          ? b.f.parts.length - a.f.parts.length
          : (a.weight || 0) - (b.weight || 0),
    );
  const count = (key) => scopes.filter(({ f }) => f.area === key).length;
  const pos = Math.min(Math.max(0, Number(route.p) || 0), Math.max(0, Math.ceil(results.length / 12) - 1));
  const rules = records.current.filter((r) => isFD(r.scope) && r.kind === 'Rule');
  const partMatch = parts.filter((c) => q.length > 2 && c.title.toLowerCase().includes(q.toLowerCase()));
  const primary = results[0];
  function launch() {
    if (primary?.record) open('entry', primary.record.id);
    else if (primary) openFeature(go, primary.f);
  }
  return (
    <div className="explorer">
      <PageHead
        title="Feature explorer"
        desc={
          <>
            {features.length} features · {number(rules.length)} rules · {D.scale.areas.length} areas{' '}
            <span className="demolabel">Synthetic scale demo</span>
          </>
        }
      >
        <Btn
          icon={Bookmark}
          onClick={() => {
            rename(!saveAs);
            name(area || q || 'My view');
          }}
        >
          Save view
        </Btn>
        <Btn
          kind="primary"
          icon={Plus}
          onClick={() => open('entry', null, { recordScope: primary?.f.id || 'F001', mode: 'edit' })}
        >
          New record
        </Btn>
      </PageHead>
      {saveAs && (
        <form
          className="saveview"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) {
              save({ views: [...views, { title: title.trim(), params: { area, q, lens, role, part, sort } }] });
              rename(false);
            }
          }}
        >
          <input aria-label="View name" value={title} onChange={(e) => name(e.target.value)} required />
          <Btn kind="primary">Save filters</Btn>
        </form>
      )}
      <div
        className="fdsearch"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
            e.preventDefault();
            launch();
          }
        }}
      >
        <SearchBox
          hint="Find a feature, rule, screen, file or shared method"
          value={q}
          set={(q) => update({ q })}
        />
        <Btn icon={Filter} kind={more ? 'tinted' : ''} onClick={() => toggle(!more)}>
          Filters
        </Btn>
      </div>
      {more && (
        <div className="actions filterrow">
          <Pick
            label="All roles"
            value={role}
            options={features.map((f) => f.role)}
            set={(role) => update({ role })}
          />
          <select value={part} aria-label="Shared component" onChange={(e) => update({ part: e.target.value })}>
            <option value="">All shared code</option>
            {parts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <Pick
            label="Relevance"
            value={sort}
            options={['Name', 'Most shared code']}
            set={(sort) => update({ sort })}
          />
        </div>
      )}
      <div className="pills lens">
        {[
          ['', 'All features'],
          ['watch', 'Test risks'],
          ['todo', 'Open to-dos'],
          ['pinned', 'Pinned'],
        ].map(([k, t]) => (
          <button key={k} aria-pressed={lens === k} onClick={() => update({ lens: k })}>
            {t}
          </button>
        ))}
        {views.map((v, i) => (
          <span className="savedview" key={i}>
            <button onClick={() => update(v.params)}>
              <Bookmark />
              {v.title}
            </button>
            <button
              aria-label={'Remove ' + v.title}
              onClick={() => save({ views: views.filter((_, j) => i !== j) })}
            >
              <X />
            </button>
          </span>
        ))}
        {(area || q || lens || role || part || sort) && (
          <button className="textlink" onClick={() => replace('fd', {})}>
            Clear all
          </button>
        )}
      </div>
      {!q && !area && !lens && !role && !part && !pos && (
        <div className="launchpad">
          <button onClick={() => openFeature(go, features[0])}>
            <Icon as={CalendarDays} tone="blue" />
            <span>
              <small>Follow a workflow</small>
              <strong>Schedule a service visit</strong>
            </span>
            <ArrowRight />
          </button>
          <button onClick={() => go('shared', { part: 'part0' })}>
            <Icon as={Network} tone="purple" />
            <span>
              <small>Explore shared behavior</small>
              <strong>Notification policy</strong>
            </span>
            <ArrowRight />
          </button>
          <button onClick={() => go(state.cycle ? 'case' : 'visit')}>
            <Icon
              as={state.cycle?.released ? Check : Workflow}
              tone={state.cycle?.released ? 'green' : 'coral'}
            />
            <span>
              <small>
                {state.cycle?.released
                  ? 'Review released fix'
                  : state.cycle
                    ? 'Continue FD-218'
                    : 'From bug to release'}
              </small>
              <strong>Missing site contact</strong>
            </span>
            <ArrowRight />
          </button>
        </div>
      )}
      {partMatch.map((c) => (
        <section className="box" key={c.id}>
          <Row
            icon={Network}
            tone="purple"
            title={c.title}
            sub={'See all callers · ' + c.path}
            onClick={() => go('shared', { part: c.id })}
          />
        </section>
      ))}
      <div className="browse">
        <nav className="areas">
          <h5>Business areas</h5>
          <button aria-pressed={!area} onClick={() => update({ area: '' })}>
            <Blocks />
            All areas<small>{scopes.length}</small>
          </button>
          {D.scale.areas.map((g) => {
            const I = areaIcons[g.icon];
            return (
              <button key={g.name} aria-pressed={area === g.name} onClick={() => update({ area: g.name })}>
                <I />
                {g.name}
                <small>{count(g.name)}</small>
              </button>
            );
          })}
        </nav>
        <div className="results">
          <div className="flex">
            <h3>
              {area || 'All areas'} <em>{results.length}</em>
            </h3>
            <div className="grow" />
            <Pick
              label="All areas"
              value={area}
              options={D.scale.areas.map((g) => g.name)}
              set={(area) => update({ area })}
            />
          </div>
          <section className="box">
            <div className="featline labels">
              <span>Feature</span>
              <span>Rules</span>
              <span>Shared</span>
              <span>Attention</span>
              <span />
            </div>
            {results.slice(pos * 12, pos * 12 + 12).map(({ f, record }) => (
              <div className="featunit" key={f.id}>
                <FeatureLine f={f} />
                {record && (
                  <button className="matched" onClick={() => open('entry', record.id)}>
                    <Search />
                    {record.id} · {record.title}
                    <ArrowUpRight />
                  </button>
                )}
              </div>
            ))}
            {!results.length && (
              <Empty>
                No matching features.{' '}
                <button className="textlink" onClick={() => replace('fd', {})}>
                  Clear filters
                </button>
              </Empty>
            )}
            <Pages
              total={results.length}
              current={pos}
              pick={(p) => {
                update({ p });
                window.scrollTo(0, 0);
              }}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
function Shared() {
  const { route, go, records, replace, open } = useApp(),
    component = findPart(route.part),
    key = parts.indexOf(component);
  const { q = '', area = '', expectation = '', evidence = '' } = route,
    pos = Math.max(0, Number(route.p) || 0);
  const update = (values) =>
    replace('shared', { part: component.id, q, area, expectation, evidence, p: 0, ...values });
  const priority = key === 0 ? ['F001', 'F002', 'F003', 'F144'] : [];
  const order = (f) => (priority.indexOf(f.id) < 0 ? priority.length : priority.indexOf(f.id));
  const callers = features.filter((o) => o.parts.includes(key)).sort((a, b) => order(a) - order(b));
  const linked = (f) =>
    records.perFeature
      .get(f.id)
      .filter((r) => r.kind === 'Rule' && r.id === f.rules[{ 0: 6, 1: 1, 2: 0, 3: 7, 4: 3, 5: 4, 6: 8 }[key]]);
  const expectGroup = (f) =>
    key === 0
      ? { F001: 'Site contact', F002: 'Site contact', F003: 'Suppress delivery', F144: 'Billing contact' }[
          f.id
        ] || 'Inherited preferences'
      : 'Shared behavior';
  const proof = (f) => {
    const ref = linked(f)[0];
    const details = ref ? ruleEvidence(records, ref.id) : { label: 'Unlinked', tone: 'amber' };
    if (key === 0 && f.id === 'F001') {
      const missing = ruleEvidence(records, 'SV-011');
      if (missing.tone === 'red' || details.tone === 'green') return missing;
    }
    return details;
  };
  const risks = callers.filter((f) => proof(f).tone !== 'green');
  const unknown = callers.filter((f) => ['Untested', 'Unlinked', 'Removed'].includes(proof(f).label));
  const list = callers.filter(
    (f) =>
      (!evidence || (evidence === 'risk' ? risks : unknown).includes(f)) &&
      (!expectation || expectGroup(f) === expectation) &&
      (!area || area === f.area) &&
      fuzzy(q, [f.title, f.role, f.area, f.id, ...linked(f).flatMap((r) => [r.id, r.body])].join(' ')),
  );
  return (
    <>
      <PageHead
        title="Shared code"
        desc="See which features use a component and which behavior each one expects."
      />
      <div className="sharedlayout">
        <section className="box">
          {parts.map((c, i) => (
            <Row
              key={c.id}
              icon={i === 0 ? Network : CodeXml}
              tone={i === key ? 'purple' : 'neutral'}
              title={c.title}
              sub={features.filter((f) => f.parts.includes(i)).length + ' features'}
              active={i === key}
              onClick={() => {
                replace('shared', { part: c.id });
              }}
            />
          ))}
        </section>
        <div className="stack">
          <div>
            <Badge tone="purple">{component.kind}</Badge>
            <h2>{component.title}</h2>
            <p>{component.summary}</p>
          </div>
          <Source file={component.path} code={component.source} line={38} />
          <div className="flex">
            <h3>
              {callers.length} features · {new Set(callers.map((f) => f.area)).size} areas
            </h3>
            {key === 0 && (
              <button
                className="textlink"
                onClick={() => go('feature', { fid: 'F001', view: 'trace', option: 2 })}
              >
                What if line 38 changes?
                <ArrowRight />
              </button>
            )}
          </div>
          <div className="pills">
            {[
              ['', 'All callers', callers.length],
              ['risk', 'Needs attention', risks.length],
              ['unverified', 'No assertion', unknown.length],
            ].map(([value, name, count]) => (
              <button key={name} aria-pressed={value === evidence} onClick={() => update({ evidence: value })}>
                {name}
                <em>{count}</em>
              </button>
            ))}
          </div>
          <div className="recordtools">
            {key === 0 && (
              <Pick
                label="All expectations"
                value={expectation}
                options={callers.map(expectGroup)}
                set={(v) => update({ expectation: v })}
              />
            )}
            <SearchBox hint="Find a caller" value={q} set={(v) => update({ q: v })} />
            <Pick
              label="All areas"
              value={area}
              options={callers.map((f) => f.area)}
              set={(v) => update({ area: v })}
            />
          </div>
          <section className="box">
            {list.slice(pos * 8, pos * 8 + 8).map((f) => (
              <div key={f.id} className="caller">
                <div className="flex">
                  <button className="grow" onClick={() => openFeature(go, f, 'implementation')}>
                    <b>{f.title}</b>
                    <ArrowUpRight />
                  </button>
                  <Badge tone={proof(f).tone}>{proof(f).label}</Badge>
                </div>
                <small>
                  {f.area} · {expectGroup(f)}
                </small>
                {linked(f).map((r) => (
                  <button className="callerRule" key={r.id} onClick={() => open('entry', r.id)}>
                    <span>{r.id}</span>
                    {r.body}
                  </button>
                ))}
                {key === 0 && f.id === 'F001' && (
                  <button
                    className="textlink relatedfailure"
                    onClick={() => go('feature', { fid: f.id, view: 'trace' })}
                  >
                    Inspect missing contact <ArrowRight />
                  </button>
                )}
              </div>
            ))}
            {!list.length && <Empty>No matching callers.</Empty>}
            <Pages total={list.length} current={pos} pick={(p) => update({ p })} size={8} />
          </section>
        </div>
      </div>
    </>
  );
}

function Feature() {
  const { route, go, replace, state, save, records, open } = useApp();
  const f = features.find((f) => f.id === route.fid) || features[0],
    items = records.perFeature.get(f.id);
  const perspective = route.persona || 'Product owner';
  const view = route.view || 'summary',
    pins = state.fdPins || [],
    pinned = pins.includes(f.id);
  const select = (view, extra = {}) => replace('feature', { fid: f.id, view, persona: perspective, ...extra });
  const of = (kind) => items.filter((r) => r.kind === kind);
  const risk = issuesFor(items);
  const trace = D.scale.investigations[f.id];
  const shipped = state.cycle?.released && f.id === 'F001';
  const revision = shipped ? D.workflow.revision : D.scale.revision;
  const tabs = [
    ['summary', 'Overview'],
    ...(trace ? [['trace', 'Investigation']] : []),
    ['rules', 'Rules & decisions'],
    ['implementation', 'Implementation'],
    ['tests', 'Tests'],
    ['work', 'Work & notes'],
    ['docs', 'Documents'],
    ['history', 'History'],
  ];
  const allRules = of('Rule'),
    criteria = of('Test');
  const missing = allRules.filter((r) => !criteria.some((t) => t.rule === r.id && t.assertion));
  const brief = {
    product: D.scale.name,
    revision,
    feature: f.id,
    title: f.title,
    actor: f.role,
    outcome: f.summary,
    scope: f.area,
    endpoint: f.endpoint,
    rules: allRules
      .filter((r) => r.status === 'Approved')
      .map((r) => ({ id: r.id, body: r.body, version: r.version, source: r.source, owner: r.owner })),
    decisions: of('Decision').filter((r) => r.status === 'Approved' && !r.needsReview),
    agent_notes: of('Agent note').filter(
      (r) => r.commit === revision && !r.needsReview && r.status !== 'Needs review',
    ),
    notes_to_recheck: of('Agent note')
      .filter((r) => r.commit !== revision || r.needsReview || r.status === 'Needs review')
      .map((r) => r.id),
    shared: f.parts.map((i) => parts[i].path),
    tests: criteria,
    open_work: of('To-do').filter((r) => r.status !== 'Done'),
  };
  const more = (v, t, extra) => (
    <button className="textlink" onClick={() => select(v, extra)}>
      {t}
      <ArrowRight />
    </button>
  );
  const related = (
    <Section title="Shared implementation" action={more('implementation', 'See calls')}>
      {f.parts
        .slice()
        .sort((a, b) => a - b)
        .map((i) => (
          <Row
            key={i}
            icon={Network}
            tone="purple"
            title={parts[i].title}
            sub={features.filter((o) => o.parts.includes(i)).length + ' features · ' + parts[i].kind}
            onClick={() => go('shared', { part: parts[i].id })}
          />
        ))}
    </Section>
  );
  const evidence = (
    <Section title="Test evidence" action={more('tests', 'View all')}>
      <div className="quality">
        <strong>
          {criteria.filter((t) => t.status === 'Passed' && !t.needsReview).length} of {criteria.length} cases
          passed against current rules
        </strong>
        <div className="meter">
          {criteria.map((t) => (
            <button
              key={t.id}
              aria-label={t.title}
              className={
                t.status === 'Passed' && !t.needsReview ? 'green' : t.status === 'Failed' ? 'red' : 'amber'
              }
              onClick={() => open('entry', t.id)}
            />
          ))}
        </div>
        <small>
          {missing.length} of {allRules.length} rules have no linked assertion.
        </small>
      </div>
      {risk.map((r) => (
        <RecordRow key={r.id} record={r} context={false} compact />
      ))}
    </Section>
  );
  const work = (
    <Section title="Immediate to-dos" action={more('work', 'Open work')}>
      {of('To-do')
        .filter((r) => r.status !== 'Done')
        .slice(0, 3)
        .map((r) => (
          <RecordRow key={r.id} record={r} context={false} compact />
        ))}
      {!of('To-do').some((r) => r.status !== 'Done') && (
        <div className="pad">
          <NewRecord small scope={f.id} kind="To-do" />
        </div>
      )}
    </Section>
  );
  const docs = (
    <Section title="Documents" action={more('docs', 'View all')}>
      {of('Document')
        .filter((r) => perspective !== 'Stakeholder' || r.audience === 'Stakeholders')
        .map((r) => (
          <RecordRow key={r.id} record={r} compact context={false} />
        ))}
      {!of('Document').some((r) => perspective !== 'Stakeholder' || r.audience === 'Stakeholders') && (
        <div className="pad">
          <NewRecord small scope={f.id} kind="Document" />
        </div>
      )}
    </Section>
  );
  const policy = (
    <Section title="Business rules" action={more('rules', 'All ' + allRules.length)}>
      {[...allRules]
        .sort(
          (a, b) =>
            Number(ruleEvidence(records, b.id).label === 'Failing') -
              Number(ruleEvidence(records, a.id).label === 'Failing') ||
            Number(b.id.endsWith('007')) - Number(a.id.endsWith('007')),
        )
        .slice(0, 4)
        .map((r) => (
          <button className="policysummary" key={r.id} onClick={() => open('entry', r.id)}>
            <span>
              <b>{r.title}</b>
              <small>{r.body}</small>
              <span className="stateline">
                <Badge tone="gray">{r.status}</Badge>
                <EvidenceBadge id={r.id} />
              </span>
            </span>
            <ChevronRight />
          </button>
        ))}
    </Section>
  );
  const visual = (
    <Section title="Call sequence" action={trace ? more('trace', 'Step 9 · worker line 54') : null}>
      <Sequence feature={f} />
    </Section>
  );
  return (
    <>
      <div className="featurecrumb">
        <button onClick={() => go('fd', { area: f.area })}>
          <ChevronLeft />
          {f.area}
        </button>{' '}
        / {f.id} · {f.team}
      </div>
      <PageHead
        title={
          <>
            {f.title}{' '}
            <button
              className={'bookmark ' + (pinned ? 'on' : '')}
              aria-label={pinned ? 'Unpin feature' : 'Pin feature'}
              onClick={() => save({ fdPins: pinned ? pins.filter((p) => p !== f.id) : [...pins, f.id] })}
            >
              <Bookmark />
            </button>
          </>
        }
        desc={f.summary}
      >
        <select
          className="lenspick"
          aria-label="View as"
          value={perspective}
          onChange={(e) => {
            replace('feature', { fid: f.id, view: 'summary', persona: e.target.value });
          }}
        >
          {roleNames.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <NewRecord scope={f.id} />
      </PageHead>
      {f.id === 'F001' && <IncidentBanner />}
      <div className="tabs">
        <nav>
          {tabs.map(([k, v]) => (
            <button key={k} aria-current={view === k ? 'page' : undefined} onClick={() => select(k)}>
              {v}
            </button>
          ))}
        </nav>
      </div>
      {view === 'trace' && trace ? (
        <Investigation feature={f} />
      ) : view === 'summary' ? (
        perspective === 'AI agent' ? (
          <AgentBrief feature={f} data={brief} items={items} risk={risk} more={more} select={select} />
        ) : (
          <>
            <div className="metrics">
              {[
                [allRules.length, 'Business rules', 'rules', Scale],
                [f.parts.length, 'Shared components', 'implementation', Network],
                [criteria.length, 'Test cases', 'tests', TestTubeDiagonal],
                [of('Agent note').length, 'Agent notes', 'work', NotebookPen],
                [of('Enhancement').length, 'Enhancements', 'work', Lightbulb],
              ].map(([count, t, v, I]) => (
                <button
                  key={t}
                  onClick={() =>
                    select(v, v === 'work' ? { kind: t === 'Agent notes' ? 'Agent note' : 'Enhancement' } : {})
                  }
                >
                  <I />
                  <span>{t}</span>
                  <strong>{count}</strong>
                </button>
              ))}
            </div>
            {risk.length > 0 && (
              <button
                className="warning risk"
                onClick={() => (trace?.test === risk[0].id ? select('trace') : open('entry', risk[0].id))}
              >
                <TriangleAlert />
                <span className="grow">
                  <b>
                    {perspective === 'Stakeholder'
                      ? 'What could go wrong'
                      : risk[0].title + ' · ' + (risk[0].needsReview || risk[0].status)}
                  </b>
                  <p>{risk[0].actual || risk[0].body}</p>
                </span>
                {trace?.test === risk[0].id && <b>Investigate</b>}
                <ChevronRight />
              </button>
            )}
            {perspective === 'Developer' ? (
              <div className="stack">
                {visual}
                <div className="split">
                  {related}
                  {evidence}
                </div>
              </div>
            ) : perspective === 'QA lead' ? (
              <div className="split">
                <div className="stack">
                  {evidence}
                  {work}
                </div>
                {policy}
              </div>
            ) : perspective === 'Stakeholder' ? (
              <div className="split">
                {docs}
                {policy}
              </div>
            ) : (
              <div className="split">
                <div className="stack">
                  {policy}
                  {docs}
                </div>
                <div className="stack">
                  {work}
                  {evidence}
                  {related}
                </div>
              </div>
            )}
          </>
        )
      ) : view === 'implementation' ? (
        <div className="stack">
          {visual}
          <div className="split">
            {related}
            <Section title="Call stack">
              <div className="pad">
                <p>
                  {f.role} → {f.control}
                </p>
                <Source file={'Portal/' + f.slug + '.tsx'} code={'await post("' + f.endpoint + '", request)'} />
                <p>
                  {f.policy} → {f.event}
                </p>
                <Source
                  file={'Services/' + f.slug + '.cs'}
                  code={'await Validate(request);' + '\nawait SaveAndEnqueue("' + f.event + '");'}
                />
                <p>{f.job}</p>
                {f.id === 'F001' && (
                  <>
                    <Source
                      file={trace.file}
                      line={trace.line}
                      code={shipped ? workerCode(D.workflow) : trace.scenarios[0].code}
                    />
                    <p>
                      {shipped
                        ? 'The worker flags the missing contact and stops before sending. Verified in ' +
                          D.workflow.finalRun +
                          '.'
                        : 'The fallback on line 54 can send a site confirmation to the billing contact.'}
                    </p>
                    {more('trace', shipped ? 'Review original incident' : 'Compare fixes')}
                    {criteria
                      .filter((t) => t.id === 'CASE-003' || t.id === 'CASE-005')
                      .map((t) => (
                        <RecordRow key={t.id} record={t} compact context={false} />
                      ))}
                  </>
                )}
              </div>
            </Section>
          </div>
        </div>
      ) : view === 'history' ? (
        <ChangeLog feature={f} inline />
      ) : (
        <div className="stack">
          <RecordList
            key={f.id + view}
            feature={f}
            allowed={
              view === 'rules'
                ? ['Rule', 'Decision']
                : view === 'tests'
                  ? ['Test']
                  : view === 'docs'
                    ? ['Document']
                    : typeList
            }
          />
          {view === 'tests' && (
            <CoverageMatrix rules={allRules} criteria={criteria} missing={missing} feature={f} />
          )}
        </div>
      )}
    </>
  );
}
export function ScopedCards({ feature }) {
  const { records, go } = useApp(),
    items = records.perFeature.get(feature.id) || [];
  return (
    <div className="contextstrip">
      {[...typeList, 'Document'].map((k) => {
        const I = glyphs[k];
        return (
          <button key={k} onClick={() => go(k === 'Document' ? 'docs' : 'notes', { op: feature.id, kind: k })}>
            <I />
            {plurals[k]}
            <em>{items.filter((r) => r.kind === k).length}</em>
          </button>
        );
      })}
    </div>
  );
}
export function FindFD() {
  const { go, open, records } = useApp(),
    [query, set] = useState('');
  const q = query.trim().toLowerCase();
  const matches = [...features, ...parts, ...records.current.filter((r) => isFD(r.scope))]
    .filter(
      (x) => !q || [x.title, x.id, x.area, x.body, x.path, x.endpoint].join(' ').toLowerCase().includes(q),
    )
    .slice(0, 10);
  return (
    <div className="stack">
      <SearchBox value={query} set={set} hint="Search FD Maintain" />
      <Btn kind="primary" onClick={() => go('fd', { q: query })}>
        Explore matching features <ArrowRight />
      </Btn>
      <section className="box">
        {matches.map((m) => (
          <Row
            key={m.id}
            title={m.title}
            sub={m.id + ' · ' + (m.area || m.kind)}
            onClick={() =>
              m.area ? openFeature(go, m) : m.path ? go('shared', { part: m.id }) : open('entry', m.id)
            }
          />
        ))}
        {!matches.length && <Empty>No direct matches. Try the feature explorer for fuzzy search.</Empty>}
      </section>
    </div>
  );
}

function Investigation({ feature: f }) {
  const { records, open, go, route, replace, copy, state } = useApp();
  const trace = D.scale.investigations[f.id],
    component = findPart(trace.part);
  const audience = features.filter((feature) => feature.parts.includes(parts.indexOf(component)));
  const index = [1, 2].includes(+route.option) ? +route.option : 0;
  const choice = trace.scenarios[index];
  const archived = state.cycle?.released;
  const record = (id) => (archived ? library : records).byId.get(id);
  const live = record(trace.test),
    other = scopeMap.get(trace.counterexample),
    exception = record(other.rules[6]);
  const handoff = {
    task: trace.title,
    scenario: trace.subtitle,
    revision: D.scale.revision,
    feature: f.id,
    option: choice.title,
    observed_build: trace.scenarios[0].outcome,
    proposal: index ? choice : null,
    caller_count: index === 2 ? audience.length : 1,
    other_usage: active(exception) ? exception : null,
    evidence: [trace.rule, trace.decision, trace.test, trace.work].map(record).filter(active),
    review_before_release: [
      'Verify the visit is saved',
      'Confirm the email queue stays empty',
      'Check for a visible follow-up warning',
    ],
  };
  return (
    <div className="stack investigate">
      {archived && (
        <div className="notice">
          Historical comparison · {D.scale.revision}.{' '}
          <button className="textlink" onClick={() => go('case')}>
            Review released evidence <ArrowRight />
          </button>
        </div>
      )}
      <div>
        <h2>{trace.title}</h2>
        <p>{trace.subtitle}</p>
      </div>
      <div className="split">
        <section className="stack">
          <Section title="Expected behavior" action={<Badge>Owner policy</Badge>}>
            <div className="policycase">
              {[trace.rule, trace.decision].map((id) => (
                <LinkBlock key={id} id={id} />
              ))}
            </div>
          </Section>
          <Section title="Observed path" action={<small>{D.scale.revision} · Sample</small>}>
            <ol className="observed">
              {trace.steps.map(([title, body], i) => (
                <li key={i}>
                  <b>{title}</b>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
            <Row
              icon={Workflow}
              tone="blue"
              title="View Mermaid sequence"
              sub="Save visit → API → worker"
              onClick={() => go('feature', { fid: f.id, view: 'implementation' })}
            />
          </Section>
        </section>
        <section className="stack">
          <Section
            title="Compare fixes"
            action={
              <Badge tone={index ? 'blue' : 'red'}>
                {archived && index === 0 ? 'Original build' : choice.status}
              </Badge>
            }
          >
            <div className="stack tryfix">
              <Seg
                label="Change scope"
                value={index}
                set={(option) => replace('feature', { fid: f.id, view: 'trace', option })}
                values={trace.scenarios.map((s, i) => [i, s.title])}
              />
              <div>
                <h3>{choice.outcome}</h3>
                <p>{choice.detail}</p>
              </div>
              <Source
                file={index === 2 ? component.path : trace.file}
                line={index === 2 ? 38 : trace.line}
                code={choice.code}
              />
              <button className="blast" onClick={() => go('shared', { part: component.id })}>
                <Icon as={Network} tone="purple" />
                <span className="grow">
                  <b>{index === 2 ? audience.length + ' callers to check' : '1 visit workflow'}</b>
                  <small>
                    {component.title} · {audience.length} uses in {new Set(audience.map((a) => a.area)).size}{' '}
                    areas
                  </small>
                </span>
                <ChevronRight />
              </button>
              {index === 2 && active(exception) && (
                <div className="exception">
                  <button className="textlink" onClick={() => go('feature', { fid: other.id })}>
                    <ReceiptText />
                    {other.title}
                    <ArrowUpRight />
                  </button>
                  <p>{exception.body}</p>
                  <button className="textlink" onClick={() => open('entry', exception.id)}>
                    View {exception.id}
                    <ChevronRight />
                  </button>
                </div>
              )}
              {index > 0 && <small>Simulation only. No code was changed and no tests ran.</small>}
            </div>
          </Section>
          <Section
            title="Verification & follow-up"
            action={
              <Btn icon={Copy} kind="ghost" onClick={() => copy(JSON.stringify(handoff, null, 2))}>
                Copy brief
              </Btn>
            }
          >
            {live?.checks?.map(([name, status]) => (
              <div className="checkline" key={name}>
                <span>{name}</span>
                <Badge tone={status === 'Failed' ? 'red' : status === 'Passed' ? 'green' : 'amber'}>
                  {status}
                </Badge>
              </div>
            ))}
            {[trace.test, trace.work, trace.doc].map((id) =>
              active(record(id)) ? (
                <RecordRow key={id} record={record(id)} compact context={false} />
              ) : (
                <div className="pad" key={id}>
                  <LinkBlock id={id} />
                </div>
              ),
            )}
          </Section>
        </section>
      </div>
    </div>
  );
}

function AgentBrief({ feature: f, data, items, risk, more, select }) {
  const { copy } = useApp();
  const [intent, choose] = useState(risk.length ? 'Investigate a failure' : 'Understand behavior');
  const [expanded, expand] = useState(false);
  const investigation = intent === 'Investigate a failure',
    change = intent === 'Plan a change';
  const focus = new Set(risk.map((t) => t.rule));
  const selectedRules = data.rules.filter((r) => !investigation || focus.has(r.id));
  const blocked = items.filter(
    (r) =>
      r.needsReview ||
      data.notes_to_recheck.includes(r.id) ||
      (['Decision', 'Rule'].includes(r.kind) && r.status !== 'Approved'),
  );
  const testList = (investigation ? risk : data.tests).map((r) =>
    r.needsReview ? { id: r.id, rule: r.rule, needsReview: r.needsReview, last_status: r.status } : r,
  );
  const counter = D.scale.investigations[f.id]?.counterexample;
  const related = counter ? scopeMap.get(counter) : null;
  const packet = {
    ...data,
    intent,
    authority:
      'Only approved rules and decisions govern behavior. Notes are leads. Request owner review before changing intent.',
    rules: selectedRules,
    tests: testList,
    open_work: data.open_work.filter((r) => !investigation || focus.has(r.rule)),
    ...(change
      ? {
          dependencies: f.parts.map((i) => ({
            path: parts[i].path,
            callers: features.filter((v) => v.parts.includes(i)).length,
          })),
          review_also: related?.title,
          enhancements: items.filter((r) => r.kind === 'Enhancement'),
        }
      : {}),
    ...(investigation
      ? {
          unverified: testList.flatMap(
            (t) =>
              t.checks?.filter((c) => c[1] === 'Unchecked').map((c) => c[0]) || (!t.assertion ? [t.title] : []),
          ),
        }
      : {}),
    held_for_review: blocked.map((r) => r.id),
    ...(expanded
      ? {
          references: items
            .filter((r) => r.kind === 'Document')
            .map((r) => ({ id: r.id, title: r.title, audience: r.audience })),
          call_sequence: [f.control, f.endpoint, f.policy, f.event, f.job],
          other_rules: data.rules.filter((r) => !selectedRules.includes(r)),
        }
      : {}),
  };
  const json = JSON.stringify(packet, null, 2);
  return (
    <div className="stack">
      <div className="recordtabs">
        <div className="actions">
          <select aria-label="Agent objective" value={intent} onChange={(e) => choose(e.target.value)}>
            {['Understand behavior', 'Plan a change', 'Investigate a failure'].map((t) => (
              <option key={t} disabled={t === 'Investigate a failure' && !risk.length}>
                {t}
              </option>
            ))}
          </select>
          <Seg
            label="Context size"
            value={expanded}
            values={[
              [false, 'Focused'],
              [true, 'Expanded'],
            ]}
            set={expand}
          />
        </div>
        <div className="actions">
          <Btn icon={Copy} onClick={() => copy(json)}>
            Copy JSON
          </Btn>
          <Btn icon={Download} onClick={() => download(packet, f.id)}>
            Download context
          </Btn>
        </div>
      </div>
      <div className="split agentreceipt">
        <div className="stack">
          <Section title="What the agent receives" action={<small>{data.revision}</small>}>
            <div className="pad">
              <b>
                {intent} · {f.id}
              </b>
              <p>
                {investigation
                  ? 'Start with unresolved cases and the rules they exercise.'
                  : change
                    ? 'Include shared callers and enhancement ideas to check before proposing a change.'
                    : 'Read approved behavior, decisions and current notes first.'}{' '}
                {expanded ? 'Add document references, other rules and the call sequence.' : ''}
              </p>
            </div>
            <Row
              icon={Scale}
              title={
                (expanded ? data.rules.length : selectedRules.length) +
                ' approved rule' +
                ((expanded ? data.rules.length : selectedRules.length) === 1 ? '' : 's')
              }
              sub={data.decisions.length + ' owner decision' + (data.decisions.length === 1 ? '' : 's')}
              onClick={() => select('rules')}
            />
            <Row
              icon={TestTubeDiagonal}
              tone="green"
              title={testList.length + ' test case' + (testList.length === 1 ? '' : 's')}
              sub={risk.length + (risk.length === 1 ? ' needs attention' : ' need attention')}
              onClick={() => select('tests')}
            />
            {data.agent_notes.map((n) => (
              <RecordRow key={n.id} record={n} compact />
            ))}
          </Section>
          <Section title="Held for review" action={more('work', 'Review notes', { kind: 'Agent note' })}>
            <div className="pad">
              <p>
                This brief omits unverified notes and unapproved policies. Their IDs let a human check the
                originals.
              </p>
            </div>
            {blocked.map((n) => (
              <RecordRow key={n.id} record={n} compact />
            ))}
            {!blocked.length && <Empty>No records need review.</Empty>}
          </Section>
        </div>
        <Section
          title="JSON preview"
          action={
            <small>
              <span title="Estimate at four characters per token. Actual counts depend on the model.">
                ~{number(Math.ceil(json.length / 4))} tokens · estimate
              </span>
            </small>
          }
        >
          <Source file={f.id + '.json'} code={json} />
        </Section>
      </div>
    </div>
  );
}

function CoverageMatrix({ rules, criteria, missing, feature }) {
  const { open, records } = useApp();
  const [chosen, choose] = useState('');
  const unlinked = missing.filter((r) => !criteria.some((t) => t.rule === r.id));
  const target = unlinked.find((r) => r.id === chosen) || unlinked[0];
  const rows = rules
    .filter((r) => criteria.some((t) => t.rule === r.id))
    .sort(
      (a, b) =>
        Number(ruleEvidence(records, b.id).tone === 'red') - Number(ruleEvidence(records, a.id).tone === 'red'),
    );
  return (
    <Section title="Acceptance criteria" action={<small>{missing.length} rules without assertions</small>}>
      {rows.map((r) => (
        <div className="matrixrow" key={r.id}>
          <button onClick={() => open('entry', r.id)}>
            {r.id} · {r.title}
          </button>
          <div>
            {criteria
              .filter((t) => t.rule === r.id)
              .map((t) => (
                <button key={t.id} onClick={() => open('entry', t.id)}>
                  <Badge>{t.needsReview ? 'Recheck' : t.status}</Badge>
                  {t.title}
                </button>
              ))}
          </div>
        </div>
      ))}
      {target && (
        <div className="gapchooser">
          <h4>{unlinked.length} rules have no test case</h4>
          <label>
            Choose a rule
            <select value={target.id} onChange={(e) => choose(e.target.value)}>
              {unlinked.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.id} · {r.title}
                </option>
              ))}
            </select>
          </label>
          <NewRecord small kind="Test" text="Add criterion" scope={feature.id} rule={target.id} />
          <button className="textlink" onClick={() => open('entry', target.id)}>
            {target.body}
            <ChevronRight />
          </button>
        </div>
      )}
    </Section>
  );
}

function FDInbox() {
  const { go, open, records, route, replace } = useApp();
  const allCases = records.current.filter((r) => isFD(r.scope) && r.kind === 'Test');
  const problems = issuesFor(allCases);
  const { queue = '', area = '' } = route;
  const match = (r) => !area || scopeMap.get(r.scope)?.area === area;
  const scoped = problems.filter(match);
  const filtered = scoped.filter((t) => !queue || (queue === 'Recheck' ? t.needsReview : t.status === queue));
  const keys = ['', 'Failed', 'Gap', 'Stale', 'Not run', 'Recheck'];
  const pos = Math.max(0, Number(route.p) || 0);
  const rule = records.byId.get('SV-011'),
    test = records.byId.get('CASE-003'),
    task = records.byId.get('TODO-003');
  const show = active(rule) && active(test) && test.status === 'Failed' && filtered.includes(test);
  const update = (params) => replace('fdinbox', { area, queue, ...params });
  return (
    <>
      <PageHead
        title="Review inbox"
        desc="Start with a disagreement between a decision, the implementation and a test run. Then review missing or outdated evidence."
      >
        <Pick
          label="All areas"
          options={D.scale.areas.map((g) => g.name)}
          value={area}
          set={(area) => update({ area })}
        />
      </PageHead>
      <IncidentBanner />
      {show && (
        <section className="inboxtop">
          <div className="sectiontitle">
            <TriangleAlert />
            <strong>
              Schedule a service visit · {test.status} at {test.commit}
            </strong>
          </div>
          <h2>Who gets the visit confirmation?</h2>
          <div className="witnesses">
            <button onClick={() => open('entry', rule.id)}>
              <small>
                Owner rule · {rule.id} · {rule.status}
              </small>
              <p>{rule.body}</p>
            </button>
            <button onClick={() => go('feature', { fid: 'F001', view: 'implementation' })}>
              <small>Worker · VisitConfirmation.cs:54</small>
              <p>When the worker finds no site contact, it substitutes the billing contact.</p>
            </button>
            <button onClick={() => open('entry', test.id)}>
              <small>
                Integration test · {test.run} · {test.id}
              </small>
              <p>{test.actual}</p>
              <p>The warning has no assertion.</p>
            </button>
          </div>
          <div className="recordtabs">
            <div className="actions">
              <Btn kind="primary" onClick={() => go('feature', { fid: 'F001', view: 'trace' })}>
                Compare fixes <ArrowRight />
              </Btn>
              {active(task) ? (
                <Btn onClick={() => open('entry', task.id)}>Review fix · {task.owner}</Btn>
              ) : (
                <NewRecord kind="To-do" rule={rule.id} scope="F001" small text="Request fix" />
              )}
              <Btn kind="ghost" onClick={() => open('entry', rule.id, { mode: 'edit' })}>
                Revise rule
              </Btn>
            </div>
            <button className="textlink" onClick={() => go('feature', { fid: 'F001', view: 'history' })}>
              See history
              <ArrowRight />
            </button>
          </div>
        </section>
      )}
      <div className="stack">
        <div className="pills">
          {keys.map((k) => {
            const count = scoped.filter((t) => !k || (k === 'Recheck' ? t.needsReview : t.status === k)).length;
            return count || !k || queue === k ? (
              <button key={k} aria-pressed={queue === k} onClick={() => update({ queue: k })}>
                {k === 'Gap' ? 'Missing assertions' : k || 'All test risks'} <em>{count}</em>
              </button>
            ) : null;
          })}
        </div>
        <section className="box">
          {filtered.slice(pos * 10, pos * 10 + 10).map((t) => (
            <RecordRow record={t} key={t.id} />
          ))}
          {!filtered.length && <Empty>No recorded test concerns in this selection.</Empty>}
          <Pages size={10} current={pos} total={filtered.length} pick={(p) => update({ p })} />
        </section>
        <small>
          This queue covers recorded test cases. A rule with no case is marked Untested on the rule itself.
        </small>
      </div>
    </>
  );
}
function FDIndex() {
  const { records, go, state, save } = useApp();
  return (
    <>
      <PageHead
        title="Indexing"
        desc={
          'FD Maintain · ' +
          (state.cycle?.released ? D.workflow.revision : D.scale.revision) +
          ' · Simulated source inventory'
        }
      >
        <Btn onClick={() => save({ fdPaused: !state.fdPaused })}>
          {state.fdPaused ? 'Resume queue' : 'Pause queue'}
        </Btn>
      </PageHead>
      <div className="stack">
        <Section
          title="Evidence review"
          action={
            <Badge tone={state.fdPaused ? 'amber' : 'blue'}>
              {state.fdPaused ? 'Paused' : 'Sample snapshot'}
            </Badge>
          }
        >
          <div className="pad">
            <p>
              Review service and job code first. Map each UI action back to the same rule. The bar counts rules
              with at least one linked assertion, including failed and stale results.
            </p>
          </div>
          {D.scale.areas.map((a) => {
            const featuresHere = features.filter((f) => f.area === a.name);
            const rules = featuresHere.flatMap((f) =>
              records.perFeature.get(f.id).filter((r) => r.kind === 'Rule'),
            );
            const n = rules.filter((r) => records.testsByRule.get(r.id)?.some((t) => t.assertion)).length;
            return (
              <button className="row queue" key={a.name} onClick={() => go('fd', { area: a.name })}>
                <span className="grow">
                  <strong>{a.name}</strong>
                  <small>
                    {a.team} · {featuresHere.length} features
                  </small>
                </span>
                <progress value={n} max={rules.length || 1} />
                <small>
                  {n} / {rules.length}
                </small>
                <ChevronRight />
              </button>
            );
          })}
        </Section>
        <Section title="Recurring checks" action={<small>Simulated schedules</small>}>
          {D.maintenanceJobs.map((j) => (
            <details key={j.title} className="scheduled">
              <summary>
                {j.title}
                <Badge>{state.fdPaused ? 'Paused' : j.status}</Badge>
              </summary>
              <p>
                {j.schedule} · {j.detail}
              </p>
            </details>
          ))}
        </Section>
      </div>
    </>
  );
}

function IncidentBanner() {
  const { state, go } = useApp();
  const c = state.cycle;
  return (
    <button
      className={'incidentbanner ' + (c?.released ? 'shipped' : '')}
      onClick={() => go(c ? 'case' : 'visit')}
    >
      {c?.released ? <Check /> : <Workflow />}
      <span className="grow">
        <b>FD-218 · {c?.released ? 'Visit routing fixed' : 'Visit confirmation sent to billing'}</b>
        <small>
          {!c
            ? 'Open the embedded blade and follow a fix through release.'
            : c.released
              ? 'Released at ' + D.workflow.revision + ' · Open the evidence and change history.'
              : 'Resume the simulated workflow · ' + D.workflow.steps[c.stage]}
        </small>
      </span>
      <ArrowRight />
    </button>
  );
}
