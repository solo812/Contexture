import { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, Download, Plus, Trash2, Search, X, TriangleAlert } from 'lucide-react';
import { getJson, errorText } from './api';
import { Diagram } from './diagram-reader';
import { businessRuleHint, type ContextRecord } from './context-model';
import { checkRelations, ontology, relationChoices } from './ontology';

export type Connection = { path: string; };
export type Fields = Record<string, string>;
export type Outcome = {
  id: string;
  title: string;
  criterion: string;
  level: string;
  then: string;
  status: string;
  mapped: boolean;
  rule?: string;
  last_failure?: string;
};
export type Entry = {
  id: string;
  kind: string;
  title: string;
  owner: string;
  scope: string;
  audience: string;
  state: string;
  status: string;
  version: number;
  stale: boolean;
  published: boolean;
  outcome?: Outcome;
  summary?: string;
  evidence?: Outcome[];
};
export type Criterion = {
  key: string;
  rule?: string;
  then: string;
  level: string;
  path?: string;
  line?: number;
  end?: number;
  setup?: string;
  assertion?: string;
};
export type Block = { kind: string; text: string };
export type Draft = { kind: string; key: string; fields: Fields };
export const names: Fields = {
  'business-rule': 'Business rule',
  'architecture-rule': 'Architecture rule',
  decision: 'Decision',
  todo: 'To-do',
  idea: 'Enhancement',
  note: 'Agent note',
  'agent-skill': 'Agent skill',
  'agent-rule': 'Agent rule',
  job: 'Recurring job',
  feature: 'Feature',
  test: 'Test',
  document: 'Guide',
  term: 'Term',
};
const ruleFields = [
  'Condition',
  'Canonical text',
  'Rationale',
  'Authority',
  'Exception',
  'Affected paths',
  'Audience',
  'Implementation',
];
const description = 'Description';
const typed: Record<string, string[]> = {
  'business-rule': ruleFields,
  'architecture-rule': ruleFields,
  decision: ['Question', 'Alternatives', description, 'Rationale', 'Date', 'Rule version', 'Successor'],
  todo: [
    'Type',
    description,
    'Impact',
    'Priority',
    'Status',
    'Answer',
    'Branch',
    'Checkpoints',
    'Next action',
    'Verification',
    'Completion reason',
  ],
  idea: ['Problem', description, 'Audience', 'Category', 'Effort', 'Priority', 'Parked reason'],
  note: ['Type', description, 'Origin', 'Revision', 'Last verified', 'Freshness', 'Review action'],
  job: [
    description,
    'Schedule',
    'Time zone',
    'Enabled',
    'Provider',
    'External ID',
    'Model',
    'Effort',
    'Trigger',
    'Environment',
  ],
  'agent-skill': [description, 'Source path', 'Trigger', 'Revision', 'Provider'],
  'agent-rule': [description, 'Why', 'Applies when', 'Applies to', 'Authority', 'Load timing', 'Exception', 'Origin'],
  feature: [description, 'Business area', 'Audience', 'Risk', 'Implementation'],
  test: [description, 'Given', 'When', 'Audience', 'Negative case', 'Criteria'],
  document: [description, 'Audience', 'Blocks'],
  term: ['Definition', 'Aliases', 'Avoid', 'Code names', 'Business area'],
};
const namesFor: Record<string, Fields> = {
  'business-rule': { 'Canonical text': 'Plain-English rule', Rationale: 'Why this matters' },
  'architecture-rule': { 'Canonical text': 'Constraint', Rationale: 'Why this matters' },
  decision: { Description: 'Choice', Date: 'Decision date' },
  job: { Description: 'Objective', Enabled: 'Desired schedule enabled', Schedule: 'Schedule (reference only)' },
  note: { Description: 'Finding', Origin: 'Source or provider' },
  document: { Description: 'Summary' },
  test: { Description: 'Scenario' },
  term: { Aliases: 'Accepted aliases', Avoid: 'Words to avoid', 'Code names': 'Names used in code' },
};
const hints: Fields = {
  Definition: 'What this word means in this product, in one or two plain sentences.',
  Aliases: 'Other words that mean the same thing. One per line or separated by commas.',
  Avoid: 'Words readers should not use for this. Records that use them are flagged.',
  'Code names': 'Identifiers, tables or types that carry this concept in code.',
};
const choices: Record<string, string[]> = {
  Enabled: ['No', 'Yes'],
  Priority: ['Critical', 'High', 'Normal', 'Low'],
  Status: ['Requested', 'Scoping', 'Ready', 'In progress', 'Needs input', 'Review', 'Done'],
  Freshness: ['Current', 'Stale', 'Needs review'],
  Lifecycle: ['Active', 'Draft'],
  'todo-Type': ['Task', 'Bug', 'Question'],
  'note-Type': ['Observation', 'Constraint', 'Reminder', 'Warning'],
  'document-Audience': ['Stakeholders', 'Developers', 'QA', 'Support'],
};
const longFields = [
  'Canonical text',
  'Description',
  'Rationale',
  'Alternatives',
  'Answer',
  'Impact',
  'Implementation',
  'Checkpoints',
  'Completion reason',
  'Verification',
  'Problem',
  'Exception',
  'Review action',
  'Affected paths',
  'Why',
  'Definition',
  'Aliases',
  'Avoid',
  'Code names',
];
const levels = ['Unit', 'Integration', 'Browser'];
export const labels: Fields = {
  missing: 'No assertion',
  'not run': 'Not run',
  passed: 'Passed',
  stale: 'Stale',
  failed: 'Failed',
  skipped: 'Skipped',
  inconclusive: 'Inconclusive',
  conflict: 'Conflicting runs',
};
export function Badge({ status }: { status: string }) {
  return (
    <span className="st-badge" data-status={status}>
      {labels[status] || status}
    </span>
  );
}
export function array<T>(value: string | undefined): T[] {
  if (!value) return [];
  try {
    const v = JSON.parse(value);
    return Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : [];
  } catch {
    return [];
  }
}
export function options(kind: string) {
  return ['Title', 'Owner', 'Scope', 'Lifecycle', 'Tags', 'Related records', 'Relations', ...(typed[kind] || [])];
}
export function draftFor(kind: string, record?: ContextRecord, revision?: string, target?: string): Draft {
  const defaultValues: Fields = {
    Lifecycle: kind === 'document' ? 'Draft' : 'Active',
    'Related records': target || '',
    Scope: target?.startsWith('feature:') ? target : '',
    Revision: revision || '',
    Criteria: JSON.stringify([{ key: 'outcome-1', then: '', level: 'Integration' }]),
    Blocks: JSON.stringify([{ kind: 'text', text: '' }]),
  };
  const fields = Object.fromEntries(
    options(kind).map((name) => [
      name,
      record?.fields[name] ?? defaultValues[name] ?? (choices[kind + '-' + name] || choices[name])?.[0] ?? '',
    ]),
  );
  return { kind, key: record?.key || '', fields };
}

function Picker({
  connection,
  kind = '',
  select,
  label,
}: {
  connection: Connection;
  kind?: string;
  select: (row: Entry) => void;
  label: string;
}) {
  const [q, setQ] = useState(''),
    [rows, setRows] = useState<Entry[]>([]),
    [error, setError] = useState(''),
    [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ kind, q, options: 'true' });
      getJson<{ rows: Entry[] }>(connection.path + '?' + params, { signal: controller.signal })
        .then((r) => {
          if (!controller.signal.aborted) {
            setRows(r.rows);
            setError('');
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) setError(errorText(err));
        });
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [connection.path, q, kind, open]);
  return (
    <div className="st-picker">
      <label>
        <span>
          <Search size={14} /> {label}
        </span>
        <input
          type="search"
          placeholder="Search by title or ID"
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setOpen(true);
            setRows([]);
            setQ(e.target.value);
          }}
        />
      </label>
      {open && (
        <div className="st-picks">
          {error ? (
            <p role="alert">{error}</p>
          ) : rows.length ? (
            rows.map((r) => (
              <button
                type="button"
                key={r.id}
                onClick={() => {
                  select(r);
                  setQ('');
                  setOpen(false);
                }}
              >
                {r.title} <small>{r.id}</small>
              </button>
            ))
          ) : (
            <small>Type to find a match.</small>
          )}
          <button type="button" onClick={() => setOpen(false)}>
            Close results
          </button>
        </div>
      )}
    </div>
  );
}

export function Outcomes({
  items,
  open,
  compact = false,
}: {
  items: Outcome[];
  open?: (id: string) => void;
  compact?: boolean;
}) {
  if (!items.length) return <p className="st-sub">No linked outcomes. The result is unknown.</p>;
  return (
    <div className="st-table">
      {items.map((o) => (
        <div className="st-between" key={o.id + '-' + o.criterion}>
          <div>
            {open ? (
              <button type="button" className="st-link" onClick={() => open(o.id)}>
                {o.then}
              </button>
            ) : (
              o.then
            )}
            {!compact && (
              <small>
                {o.level} · {o.id} · {o.criterion}
                {o.rule && ' · ' + o.rule}
                {o.last_failure ? ' · Last failure ' + o.last_failure : ''}
              </small>
            )}
          </div>
          <Badge status={o.status} />
        </div>
      ))}
    </div>
  );
}

function Criteria({ value, rules, change }: { value: string; rules: string[]; change: (v: string) => void }) {
  const list = array<Criterion>(value);
  const edit = (i: number, patch: Partial<Criterion>) =>
    change(JSON.stringify(list.map((c, n) => (i === n ? { ...c, ...patch } : c))));
  return (
    <div className="st-stack">
      <h3>Acceptance criteria</h3>
      <p className="st-sub">
        Add one observable outcome per row. Assign each outcome to the rule it checks. The file must be indexed. The
        author supplies the setup, lines and excerpt.
      </p>
      {list.map((c, i) => (
        <fieldset key={i}>
          <legend>Outcome {i + 1}</legend>
          <div className="st-pair">
            <label>
              Criterion key
              <input required value={c.key} onChange={(e) => edit(i, { key: e.target.value })} />
            </label>
            <label>
              Test level
              <select value={c.level} onChange={(e) => edit(i, { level: e.target.value })}>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          </div>
          {(rules.length > 0 || c.rule) && (
            <label>
              Rule checked by this outcome
              <select value={c.rule || ''} onChange={(e) => edit(i, { rule: e.target.value })}>
                <option value="">{rules.length === 1 ? 'Automatic · ' + rules[0] : 'No rule assigned'}</option>
                {c.rule && !rules.includes(c.rule) && <option value={c.rule}>Removed link · choose again</option>}
                {rules.map((rule) => (
                  <option key={rule} value={rule}>
                    {rule}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Then · expected outcome
            <textarea required value={c.then} onChange={(e) => edit(i, { then: e.target.value })} />
          </label>
          <details open={Boolean(c.assertion)}>
            <summary>Source assertion</summary>
            <label>
              Setup
              <textarea value={c.setup || ''} onChange={(e) => edit(i, { setup: e.target.value })} />
            </label>
            <label>
              Test file
              <input
                placeholder="Indexed path relative to the repository"
                value={c.path || ''}
                onChange={(e) => edit(i, { path: e.target.value })}
              />
            </label>
            <div className="st-pair">
              {(['line', 'end'] as const).map((k) => (
                <label key={k}>
                  {k === 'line' ? 'First line' : 'Last line'}
                  <input
                    type="number"
                    min="1"
                    value={c[k] || ''}
                    onChange={(e) => edit(i, { [k]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
            <label>
              Assertion excerpt
              <textarea value={c.assertion || ''} onChange={(e) => edit(i, { assertion: e.target.value })} />
            </label>
          </details>
          <button type="button" onClick={() => change(JSON.stringify(list.filter((_, n) => n !== i)))}>
            <Trash2 size={14} /> Remove outcome
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() =>
          change(JSON.stringify([...list, { key: 'outcome-' + (list.length + 1), then: '', level: 'Integration' }]))
        }
      >
        <Plus size={15} /> Add outcome
      </button>
    </div>
  );
}

const blockLabels: Fields = {
  heading: 'Heading',
  text: 'Text',
  checklist: 'Checklist',
  rule: 'Live rule',
  test: 'Live test',
  code: 'Code',
  mermaid: 'Mermaid',
};
function Blocks({
  value,
  change,
  connection,
  attach,
  technical,
}: {
  value: string;
  change: (v: string) => void;
  connection: Connection;
  attach: (row: Entry) => void;
  technical: boolean;
}) {
  const blocks = array<Block>(value),
    [kind, setKind] = useState('text');
  const move = (i: number, n: number) => {
    const list = blocks.slice();
    list.splice(n, 0, ...list.splice(i, 1));
    change(JSON.stringify(list));
  };
  return (
    <div className="st-stack">
      <h3>Document sections</h3>
      {blocks.map((b, i) => {
        const set = (v: string) =>
          change(JSON.stringify(blocks.map((r, n) => (n === i ? { kind: b.kind, text: v } : r))));
        return (
          <div className="st-block" key={i}>
            <div className="st-between">
              <strong>
                {i + 1}. {blockLabels[b.kind]}
              </strong>
              <div className="st-actions">
                <button aria-label="Move section up" type="button" disabled={!i} onClick={() => move(i, i - 1)}>
                  <ArrowUp size={15} />
                </button>
                <button
                  aria-label="Move section down"
                  type="button"
                  disabled={i === blocks.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  aria-label="Remove section"
                  type="button"
                  onClick={() => change(JSON.stringify(blocks.filter((_, n) => n !== i)))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            {b.kind === 'code' && !technical && (
              <p className="st-alert">Remove this code section or select Developers or QA.</p>
            )}
            {b.kind === 'rule' || b.kind === 'test' ? (
              <>
                {b.text && <code>{b.text}</code>}
                <Picker
                  label={'Select ' + b.kind}
                  connection={connection}
                  kind={b.kind === 'test' ? 'test' : 'business-rule'}
                  select={(r) => {
                    attach(r);
                    set(r.id);
                  }}
                />
              </>
            ) : (
              <textarea
                aria-label={blockLabels[b.kind] + ' section ' + (i + 1)}
                required
                rows={b.kind === 'heading' ? 1 : 4}
                placeholder={
                  b.kind === 'checklist'
                    ? 'One item per line'
                    : b.kind === 'mermaid'
                      ? 'flowchart TD'
                      : 'Write this section…'
                }
                value={b.text}
                onChange={(e) => set(e.target.value)}
              />
            )}
          </div>
        );
      })}
      <div className="st-actions">
        <select
          aria-label="Section type"
          value={kind === 'code' && !technical ? 'text' : kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {Object.entries(blockLabels).map(([k, n]) => (
            <option value={k} key={k} disabled={k === 'code' && !technical}>
              {n}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() =>
            change(JSON.stringify([...blocks, { kind: kind === 'code' && !technical ? 'text' : kind, text: '' }]))
          }
        >
          <Plus size={15} /> Add section
        </button>
      </div>
    </div>
  );
}

export function FormFields({
  draft,
  set,
  connection,
  areas,
  record,
  link,
}: {
  draft: Draft;
  set: (name: string, value: string) => void;
  connection: Connection;
  areas: string[];
  record?: ContextRecord;
  link: (entry: Entry) => void;
}) {
  const { kind, fields } = draft;
  const ids = fields['Related records'].split('\n').filter(Boolean);
  const attach = (row: Entry) => {
    if (!ids.includes(row.id)) set('Related records', [...ids, row.id].join('\n'));
    link(row);
  };
  const input = (name: string) => {
    const choicesFor = choices[kind + '-' + name] || choices[name],
      v = fields[name];
    if (name === 'Criteria')
      return (
        <Criteria
          value={v}
          rules={ids.filter((id) => /^(business|architecture)-rule:/.test(id))}
          change={(v) => set(name, v)}
        />
      );
    if (name === 'Blocks')
      return (
        <Blocks
          connection={connection}
          attach={attach}
          value={v}
          technical={technicalAudience(fields.Audience)}
          change={(v) => set(name, v)}
        />
      );
    const label = namesFor[kind]?.[name] || name;
    return (
      <label>
        {label}
        {kind === 'business-rule' && name === 'Canonical text' && <small className="st-sub">{businessRuleHint}</small>}
        {hints[name] && kind === 'term' && <small className="st-sub">{hints[name]}</small>}
        {choicesFor ? (
          <select value={v} onChange={(e) => set(name, e.target.value)}>
            {(!choicesFor.includes(v) ? [v, ...choicesFor] : choicesFor)
              .filter(
                (s) =>
                  s !== 'Draft' ||
                  name !== 'Lifecycle' ||
                  !record ||
                  record.fields.Lifecycle === 'Draft' ||
                  kind === 'document',
              )
              .map((s) => (
                <option key={s} value={s}>
                  {s || 'Choose…'}
                </option>
              ))}
          </select>
        ) : longFields.includes(name) ? (
          <textarea rows={3} required={kind === 'term' && name === 'Definition'} value={v} onChange={(e) => set(name, e.target.value)} />
        ) : (
          <input
            type={['Last verified', 'Date'].includes(name) ? 'date' : 'text'}
            required={name === 'Title'}
            value={v}
            onChange={(e) => set(name, e.target.value)}
          />
        )}
      </label>
    );
  };
  return (
    <>
      <label>
        Applies to
        <select value={fields.Scope} onChange={(e) => set('Scope', e.target.value)}>
          <option value="">Direct links only</option>
          <option value="@product">Entire product</option>
          {areas.map((a) => (
            <option key={a} value={'@area:' + a}>
              Area · {a}
            </option>
          ))}
          {fields.Scope && fields.Scope !== '@product' && !areas.some((a) => fields.Scope === '@area:' + a) && (
            <option value={fields.Scope}>{fields.Scope}</option>
          )}
        </select>
      </label>
      <Picker
        connection={connection}
        kind="feature"
        label="Find a specific feature"
        select={(r) => set('Scope', r.id)}
      />
      {input('Title')}
      <div className="st-pair">
        {input('Lifecycle')}
        {input('Owner')}
      </div>
      {typed[kind].map((k) => (
        <div key={k}>{input(k)}</div>
      ))}
      {input('Tags')}
      <Relations kind={kind} id={kind + ':' + draft.key} value={fields.Relations ?? ''} change={(v) => set('Relations', v)} />
      <div className="st-stack">
        <Picker connection={connection} label="Link related records" select={attach} />
        <div className="st-actions">
          {ids.map((id) => (
            <button
              type="button"
              key={id}
              aria-label={'Remove ' + id}
              onClick={() => set('Related records', ids.filter((i) => i !== id).join('\n'))}
            >
              {id}
              <X size={14} />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Typed relations, one per line. The server checks targets and saves each one as a link too. */
function Relations({ kind, id, value, change }: { kind: string; id: string; value: string; change: (v: string) => void }) {
  const choices = relationChoices(ontology, kind);
  const problems = checkRelations(ontology, id, value);
  const kinds = (list: string[]) =>
    list.length === Object.keys(ontology.kinds).length ? 'any record' : list.map((k) => ontology.kinds[k] || k).join(', ');
  return (
    <div className="st-stack">
      <label>
        Relations
        <small className="st-sub" id="st-relations-help">
          One per line as <code>relation kind:key</code>, for example <code>{choices[0] ? choices[0].key + ' ' + choices[0].targets[0] + ':key' : 'related-to feature:key'}</code>. Each target is also saved as a related record.
        </small>
        <textarea
          rows={3}
          spellCheck={false}
          aria-describedby="st-relations-help st-relations-problems"
          aria-invalid={problems.length > 0}
          placeholder={choices[0] ? choices[0].key + ' ' + choices[0].targets[0] + ':key' : ''}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <div id="st-relations-problems" aria-live="polite">
        {problems.map((p) => (
          <p key={p.line + p.message} className="st-alert">
            <TriangleAlert size={14} aria-hidden="true" /> {p.message}
          </p>
        ))}
      </div>
      <details>
        <summary>Relations a {(ontology.kinds[kind] || kind).toLowerCase()} can record</summary>
        <dl className="st-relations">
          {choices.map((c) => (
            <div key={c.key}>
              <dt>
                <code>{c.key}</code> · {c.label}
              </dt>
              <dd>{kinds(c.targets)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

const technicalAudience = (audience: string) => ['Developers', 'QA'].includes(audience);

function allowedDiagram(value: string) {
  const source = value.trim();
  return (
    /^(?:flowchart\s+(?:TD|TB|BT|LR|RL)|sequenceDiagram)\s*[;\n]\s*\S/.test(source) &&
    new TextEncoder().encode(source).length <= 30000 &&
    !/(%%|---|<|\\|#|@\{|:\/\/|javascript:|data:|vbscript:|href|url\()/i.test(source.replace(/\s/g, '')) &&
    !/(?:^|[^a-z0-9])(?:click|link|links|linkstyle|classdef|style|callback)(?:[^a-z0-9]|$)/i.test(source) &&
    source.split('[').length === source.split(']').length
  );
}

type GuideEdition = { version: number; stale: boolean; published?: boolean };

export function Guide({
  fields,
  linked,
  open,
  edition,
}: {
  fields: Fields;
  linked: Entry[];
  open?: (id: string) => void;
  edition?: GuideEdition;
}) {
  const blocks = array<Block>(fields.Blocks);
  const technical = technicalAudience(fields.Audience);
  const warnings = linked.filter(
    (r) =>
      r.stale || ['Retired', 'Deleted', 'Draft'].includes(r.state) || r.evidence?.some((o) => o.status !== 'passed'),
  );
  const unavailable = 'This reference is unavailable. Check the selected record.';
  const resolve = (id: string) => linked.find((r) => r.id === id && !['Deleted', 'Retired'].includes(r.state));
  function download() {
    if (!edition) return;
    const lines = [
      'Internal guide · ' +
        fields.Audience +
        ' · ' +
        (edition.published ? 'Published' : 'Working copy') +
        ' v' +
        edition.version,
      fields.Title,
    ];
    if (edition.stale || warnings.length) lines.push('Review the evidence before relying on this guide.');
    for (const item of warnings)
      lines.push(
        item.title +
          ' · ' +
          (item.stale ? 'Stale' : item.evidence?.find((o) => o.status !== 'passed')?.status || item.state),
      );
    lines.push(fields.Description);
    for (const b of blocks) {
      if (typeof b.text !== 'string') continue;
      if (b.kind === 'heading' || b.kind === 'text' || (b.kind === 'code' && technical)) lines.push(b.text);
      else if (b.kind === 'checklist')
        lines.push(
          b.text
            .split('\n')
            .map((line) => '[ ] ' + line)
            .join('\n'),
        );
      else if (b.kind === 'mermaid') lines.push(allowedDiagram(b.text) ? b.text : 'Diagram unavailable.');
      else if (b.kind === 'rule' || b.kind === 'test') {
        const target = resolve(b.text);
        if (!target) {
          lines.push(unavailable);
          continue;
        }
        lines.push(target.title);
        if (target.summary && (b.kind === 'rule' || technical)) lines.push(target.summary);
        if (!target.evidence?.length) lines.push('No linked outcomes. The result is unknown.');
        for (const item of target.evidence || []) lines.push(item.then + ' · ' + (labels[item.status] || item.status));
      }
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'internal-guide-v' + edition.version + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <article className="st-guide st-stack">
      {edition && (
        <div className="st-between">
          <small>{fields.Audience} · Internal use</small>
          <button type="button" onClick={download}>
            <Download size={15} /> Download guide
          </button>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="st-alert">
          <strong>
            <TriangleAlert size={15} /> Check the evidence before relying on this guide
          </strong>
          {warnings.map((r) => (
            <p key={r.id}>
              {r.title} · {r.stale ? 'Stale' : r.evidence?.find((o) => o.status !== 'passed')?.status || r.state}
            </p>
          ))}
        </div>
      )}
      <p>{fields.Description}</p>
      {blocks.map((b, i) => {
        const v = typeof b.text === 'string' ? b.text : '';
        switch (b.kind) {
          case 'heading':
            return <h2 key={i}>{v}</h2>;
          case 'text':
            return <p key={i}>{v}</p>;
          case 'checklist':
            return (
              <div key={i}>
                {v.split('\n').map((line, j) => (
                  <label key={j}>
                    <input type="checkbox" />
                    {line}
                  </label>
                ))}
              </div>
            );
          case 'code':
            return technical ? <pre key={i}>{v}</pre> : <small key={i}>Code is unavailable for this audience.</small>;
          case 'mermaid':
            return allowedDiagram(v) ? (
              <Diagram key={i} source={v} title={fields.Title} />
            ) : (
              <div key={i} className="st-alert">
                Use a flowchart or sequence diagram without HTML, links or configuration.
              </div>
            );
          case 'rule':
          case 'test': {
            const target = resolve(v);
            return !target ? (
              <div key={i} className="st-alert">
                {unavailable}
              </div>
            ) : (
              <section className="st-block" key={i}>
                {open ? (
                  <button type="button" className="st-link" onClick={() => open(v)}>
                    {target.title} ↗
                  </button>
                ) : (
                  <strong>{target.title}</strong>
                )}
                {(b.kind === 'rule' || technical) && <p>{target.summary || 'Summary unavailable.'}</p>}
                {target.evidence && <Outcomes items={target.evidence} open={open} compact={!technical} />}
              </section>
            );
          }
          default:
            return (
              <div key={i} className="st-alert">
                Section unavailable.
              </div>
            );
        }
      })}
    </article>
  );
}
