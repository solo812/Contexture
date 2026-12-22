import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookA,
  Bot,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Eye,
  FileText,
  History,
  Lightbulb,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Search,
  TestTubeDiagonal,
  Trash2,
  X,
} from 'lucide-react';
import { getJson, errorText, ApiError, workspaceChanged, type Scope } from './api';
import { clearedSelection, type Route, type Navigate } from './routes';
import type { ContextRecord } from './context-model';
import {
  array,
  Badge,
  draftFor,
  FormFields,
  Guide,
  labels,
  names,
  Outcomes,
  type Connection,
  type Criterion,
  type Draft,
  type Entry,
  type Fields,
  type Outcome,
} from './studio-fields';
import './studio.css';

type Publication = {
  version: number;
  record: ContextRecord;
  linked: Entry[];
  at: string;
  customer: boolean;
  outdated: boolean;
};
type Detail = {
  record: ContextRecord;
  editable: boolean;
  stale: boolean;
  note_count: number;
  linked: Entry[];
  children: Entry[];
  evidence: Outcome[];
  publication?: Publication;
  runs: {
    runner: string;
    at: string;
    report: {
      id: string;
      revision: string;
      suite: string;
      input: string;
      environment: string;
      evidence: string;
      observed_at: string;
      results: { criterion: string; actual: string; status: string }[];
    };
  }[];
  restore: { version: string; actor?: string; reason?: string; at?: string }[];
  reviews: { state: string; at: string; reason: string }[];
  cases: { id: string; state: string; effect?: string; revision?: string }[];
};
type Snapshot = { scope: Scope; base: string; revision: string; fingerprint: string };
type Page = Snapshot & {
  rows: Entry[];
  total: number;
  counts: Record<string, number>;
  areas: string[];
  rules: { total: number; mapped: number };
  overflow: Record<string, number>;
};
type Single = Snapshot & { detail: Detail };
type Preview = {
  id: string;
  preview: string;
  expires: number;
  changes: { field: string; before: string; after: string }[];
  affected: Entry[];
  work?: ContextRecord;
  release?: Fields;
  reason: string;
  evidence: Outcome[];
};
type Props = Connection & { route: Route; navigate: Navigate; owner?: boolean };

function date(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' });
}
function useRead<T>(
  connection: Connection,
  params: string | undefined,
  attempt: number,
): { response?: T; error?: string } {
  const [state, setState] = useState<{ response?: T; error?: string; url: string; }>();
  const { path } = connection,
    url = params === undefined ? '' : path + '?' + params;
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    getJson<T>(url, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setState({ response, url });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error: errorText(error), url });
      });
    return () => controller.abort();
  }, [url, attempt]);
  return state?.url === url ? state : {};
}
function Panel({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current,
      prior = document.activeElement;
    el?.showModal();
    return () => {
      el?.close();
      if (prior instanceof HTMLElement) prior.focus();
    };
  }, []);
  return (
    <dialog
      className={'st-panel' + (wide ? ' st-wide' : '')}
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="st-heading">
        <strong>{title}</strong>
        <button type="button" aria-label="Close record" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Reader({
  detail,
  owner,
  open,
  action,
  go,
}: {
  detail: Detail;
  owner: boolean;
  open: (id: string) => void;
  action: (name: string) => void;
  go: Navigate;
}) {
  const { record: r, stale, children, linked, evidence, runs, publication, restore, reviews, cases } = detail;
  const { fields: f, kind, id } = r;
  const edit = owner && detail.editable,
    archived = ['Retired', 'Deleted'].includes(f.Lifecycle);
  const [published, setPublished] = useState(false);
  if (published && publication) {
    const edition = publication.record;
    return (
      <div className="st-scroll st-stack">
        <div className="st-between">
          <small>
            Published v{publication.version} · {date(publication.at)} · {edition.fields.Audience}
          </small>
          <button onClick={() => setPublished(false)}>Read current draft</button>
        </div>
        <h2>{edition.title}</h2>
        {publication.outdated && (
          <div className="st-alert">Evidence or references changed. Review this edition before relying on it.</div>
        )}
        <small>References and results reflect the publication date. Links open the latest record.</small>
        <Guide
          fields={edition.fields}
          linked={publication.linked}
          open={open}
          edition={{ version: publication.version, stale: publication.outdated, published: true }}
        />
      </div>
    );
  }
  const omitted = [
    'Title',
    'Description',
    'Canonical text',
    'Related records',
    'Blocks',
    'Criteria',
    'Reference snapshot',
    'Studio schema',
    'Lifecycle',
  ];
  return (
    <div className="st-scroll st-stack">
      <div className="st-between">
        <small>
          {id} · v{r.version} · {r.source}
        </small>
        <Badge status={f.Lifecycle || 'Source record'} />
      </div>
      <h2>{r.title}</h2>
      {stale && (
        <div className="st-alert">
          Stale · Review the source revision and related records. Previous results remain in history.
        </div>
      )}
      {detail.note_count > 7 && (
        <div className="st-alert">
          This scope has {detail.note_count} active notes. Consolidate before adding another.
        </div>
      )}
      {cases.map((c) => (
        <button
          type="button"
          key={c.id}
          className="st-link"
          onClick={() => go({ ...clearedSelection, section: 'cases', id, edge: c.id })}
        >
          Investigation · {c.id} · {c.effect || c.state} {c.revision?.slice(0, 12)} ↗
        </button>
      ))}
      <div className="st-actions">
        {edit && !archived && (
          <>
            <button onClick={() => action('save')}>
              <Pencil size={14} /> Edit
            </button>
            {kind === 'idea' && !f['Resulting work'] && (
              <button onClick={() => action('promote')}>Promote to to-do</button>
            )}
            {kind === 'document' && (
              <>
                <button onClick={() => action('publish')}>Publish guide</button>
                {publication && <button onClick={() => action('withdraw')}>Withdraw</button>}
              </>
            )}
            <button onClick={() => action('retire')}>Retire</button>
            {f.Lifecycle === 'Draft' && (
              <button onClick={() => action('delete')}>
                <Trash2 size={14} /> Delete draft
              </button>
            )}
          </>
        )}
        <button onClick={() => go({ ...clearedSelection, section: 'features', id })}>
          Explore <ArrowRight size={14} />
        </button>
        {owner && !archived && (
          <button onClick={() => go({ ...clearedSelection, section: 'tasks', id })}>
            <Bot size={15} /> Agent task
          </button>
        )}
      </div>
      {publication && (
        <div className="st-block">
          <strong>Published v{publication.version}</strong> · {date(publication.at)}
          <small>
            {publication.outdated
              ? 'Evidence changed. Check this edition before use.'
              : publication.customer
                ? 'Separate customer copy is visible.'
                : 'Internal edition only.'}
          </small>
          <button onClick={() => setPublished(true)}>Read published edition</button>
        </div>
      )}
      {kind === 'document' && f.Blocks ? (
        <Guide
          fields={f}
          linked={linked}
          open={open}
          edition={r.version ? { version: r.version, stale: stale || archived } : undefined}
        />
      ) : (
        <p>{r.summary}</p>
      )}
      <div className="st-table">
        {Object.entries(f)
          .filter(([key, value]) => !omitted.includes(key) && value)
          .map(([k, v]) => (
            <div className="st-line" key={k}>
              <span>{k}</span>
              <span>{v}</span>
            </div>
          ))}
      </div>
      {(kind === 'test' || evidence.length > 0) && (
        <>
          <h3>What the tests check</h3>
          <Outcomes items={evidence} open={kind === 'test' ? undefined : open} />
        </>
      )}
      {kind === 'test' &&
        array<Criterion>(f.Criteria).map((c, i) =>
          c.path ? (
            <section key={i} className="st-block">
              <strong>{c.key} · Author-supplied assertion</strong>
              <small>
                {c.path}
                {c.line ? ' · ' + c.line + '–' + c.end : ''}
              </small>
              {c.setup && <p>{c.setup}</p>}
              <pre>{c.assertion || 'Source path only. No assertion recorded.'}</pre>
            </section>
          ) : null,
        )}
      {runs.length > 0 && <h3>Observed runs · {runs.length}</h3>}
      {runs.map(({ runner, report: r }) => (
        <details key={runner + r.id}>
          <summary>
            {r.id} · {r.suite} · {date(r.observed_at)}
          </summary>
          <small>
            {runner} · {r.environment} · {r.input} · {r.revision}
          </small>
          {r.results.map((v) => (
            <p key={v.criterion}>
              <Badge status={v.status} /> {v.criterion} · {v.actual}
            </p>
          ))}
          <small>Evidence · {r.evidence}</small>
        </details>
      ))}
      {(
        [
          ['Related records', linked],
          ['Where used', children],
        ] as const
      ).map(([title, rows]) =>
        rows.length ? (
          <details key={title}>
            <summary>
              {title} · {rows.length}
            </summary>
            {rows.map((row) => (
              <button className="st-link" key={row.id} onClick={() => open(row.id)}>
                {row.title} · {row.id} ↗
              </button>
            ))}
          </details>
        ) : null,
      )}
      <details>
        <summary>
          <History size={15} /> Change history · {r.history?.length || 0} fields
        </summary>
        {edit &&
          restore.map((v) => (
            <div className="st-between" key={v.version}>
              <small>
                v{v.version} · {v.actor || 'Original source'} {v.at && date(v.at)} {v.reason}
              </small>
              <button onClick={() => action('restore-' + v.version)}>
                <RotateCcw size={14} /> Restore v{v.version}
              </button>
            </div>
          ))}
        {r.history?.map((h, i) => (
          <details key={i}>
            <summary>
              {h.field} · {h.actor} · {date(h.at)}
            </summary>
            <p>{h.reason}</p>
            <div className="st-diff">
              <del>{h.previous || '—'}</del>
              <ins>{h.value || '—'}</ins>
            </div>
          </details>
        ))}
        {reviews
          .slice()
          .reverse()
          .map((v, i) => (
            <small key={i}>
              {date(v.at)} · {v.state} · {v.reason}
            </small>
          ))}
      </details>
    </div>
  );
}

function Editor({
  connection,
  initial,
  areas,
  kind,
  action,
  target,
  caseId,
  close,
  done,
}: {
  connection: Connection;
  initial: Snapshot & { detail?: Detail };
  areas: string[];
  kind: string;
  action: string;
  target?: string;
  caseId?: string;
  close: () => void;
  done: (id?: string) => void;
}) {
  const [source, setSource] = useState(initial),
    r = source.detail?.record;
  const [draft, setDraft] = useState<Draft>(() => draftFor(kind, r, source.revision, target));
  const [reason, setReason] = useState(''),
    [decisionReason, setDecisionReason] = useState('');
  const [release, setRelease] = useState<Fields>(),
    [reading, setReading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [linked, setLinked] = useState(source.detail?.linked || []);
  const [preview, setPreview] = useState<Preview>(),
    [latest, setLatest] = useState<Single>(),
    [request, setRequest] = useState(() => crypto.randomUUID());
  const top = useRef<HTMLDivElement>(null);
  const id = draft.kind + ':' + draft.key;
  const restore = action.startsWith('restore-');
  const update = (k: string, v: string) => setDraft((before) => ({ ...before, fields: { ...before.fields, [k]: v } }));
  const reset = () => {
    setError('');
    setPreview(undefined);
    setRequest(crypto.randomUUID());
    setDecisionReason('');
  };
  useEffect(() => {
    top.current?.scrollTo(0, 0);
  }, [preview, reading, latest]);
  async function resolveLinked(entry: Entry) {
    setLinked((prev) => [...prev.filter((v) => v.id !== entry.id), entry]);
    if (!['test', 'business-rule', 'architecture-rule'].includes(entry.kind)) return;
    try {
      const { detail } = await getJson<Single>(

        connection.path + '?id=' + encodeURIComponent(entry.id),
      );
      setLinked((prev) =>
        prev.map((v) => (v.id === entry.id ? { ...v, summary: detail.record.summary, evidence: detail.evidence } : v)),
      );
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function submit(event: FormEvent | undefined, decision?: string) {
    event?.preventDefault();
    if (busy || reading || latest) return;
    setBusy(true);
    setError('');
    const body = {
      id,
      case_id: caseId,
      base: source.base,
      version: r?.version || 0,
      reason,
      request_id: request,
      action: restore ? 'restore' : action,
      fields: action === 'save' ? draft.fields : {},
      restore: restore ? Number(action.split('-')[1]) : undefined,
      release,
      confirm: preview?.preview,
      decision,
      review_reason: decision ? decisionReason : undefined,
    };
    try {
      const result = await getJson<Preview>(connection.path, { body });
      // A decided change alters the records every other page shows.
      if (decision) workspaceChanged();
      if (decision) done(decision === 'accept' || r ? id : undefined);
      else setPreview(result);
    } catch (e) {
      setError(errorText(e));
      if (e instanceof ApiError && e.status === 409) {
        reset();
        setError(e.message);
        if (r) {
          try {
            const result = await getJson<Single>(connection.path + '?id=' + encodeURIComponent(r.id));
            if (result.base !== source.base) setLatest(result);
          } catch {
            /* The draft stays open. */
          }
        } else {
          try {
            const refreshed = await getJson<Page>(connection.path);
            setSource(refreshed);
          } catch {
            /* Leave the draft in place for retry. */
          }
        }
      }
    } finally {
      setBusy(false);
    }
  }
  const changes =
    latest && r
      ? Object.entries(draft.fields).filter(([key]) => r.fields[key] !== latest.detail.record.fields[key])
      : [];
  const rebase = () => {
    if (!latest || !r) return;
    const next = draftFor(kind, latest.detail.record, latest.revision);
    const start = draftFor(kind, r, source.revision);
    for (const [key, v] of Object.entries(draft.fields)) if (v !== start.fields[key]) next.fields[key] = v;
    setDraft(next);
    setSource(latest);
    setLatest(undefined);
    reset();
  };
  const title =
    action === 'save'
      ? (r ? 'Edit ' : 'New ') + names[draft.kind].toLowerCase()
      : restore
        ? 'Restore version ' + action.split('-')[1]
        : action[0].toUpperCase() + action.slice(1) + ' ' + names[kind].toLowerCase();
  const confirm = preview ? (
    <div className="st-stack">
      <h2>Review this exact change</h2>
      <p>
        {title} · {id} · {source.scope.product}
      </p>
      <small>
        {source.revision} · v{r?.version || 0} · Review by {date(new Date(preview.expires * 1000).toISOString())}
      </small>
      {action === 'publish' && r && <Guide fields={r.fields} linked={linked} />}
      {preview.changes.map((c) => (
        <div key={c.field}>
          <strong>{c.field}</strong>
          <div className="st-diff">
            <del>{c.before || '—'}</del>
            <ins>{c.after || '—'}</ins>
          </div>
        </div>
      ))}
      {preview.work && (
        <p>
          Also creates {preview.work.id} · {preview.work.title}
        </p>
      )}
      {preview.release && (
        <div className="st-block">
          <h3>Customer preview · {preview.release.key}</h3>
          <strong>{preview.release.title}</strong>
          <p>{preview.release.summary}</p>
          <small>Production evidence stays private · {preview.release.production_evidence}</small>
        </div>
      )}
      <p>
        <strong>Reason</strong> · {preview.reason}
      </p>
      <details open>
        <summary>Affected records · {preview.affected.length}</summary>
        {preview.affected.map((v) => (
          <small key={v.id}>
            {v.title} · {v.id} · v{v.version} · {v.owner || 'Owner unknown'}
          </small>
        ))}
        {!preview.affected.length && <small>No mapped links. Unmapped usage remains unknown.</small>}
      </details>
      {preview.evidence.length > 0 && <Outcomes items={preview.evidence} />}
      <label>
        Review note · required to reject or defer
        <textarea value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} />
      </label>
    </div>
  ) : null;
  return (
    <form
      className="st-form"
      onSubmit={(e) => {
        if (preview) e.preventDefault();
        else void submit(e);
      }}
    >
      <div ref={top} className="st-scroll st-stack">
        {caseId && (
          <p className="st-notice">
            This review will be recorded on {caseId}. You’ll return to the case after your decision.
          </p>
        )}
        {latest && r ? (
          <>
            <h2>Compare concurrent edits</h2>
            <p>
              v{r.version} → v{latest.detail.record.version} · Rebase to keep your edits and reload untouched fields.
            </p>
            {changes.map(([key, v]) => (
              <div key={key}>
                <strong>{key}</strong>
                <small>Original · {r.fields[key] || '—'}</small>
                <small>Latest · {latest.detail.record.fields[key] || '—'}</small>
                <label>
                  Your draft
                  <textarea value={v} onChange={(e) => update(key, e.target.value)} />
                </label>
                <button type="button" onClick={() => update(key, latest.detail.record.fields[key] || '')}>
                  Use latest value
                </button>
              </div>
            ))}
            <button type="button" onClick={rebase}>
              Rebase and review again
            </button>
          </>
        ) : (
          confirm || (
            <>
              <div className="st-between">
                <h2>{title}</h2>
                {kind === 'document' && action === 'save' && (
                  <button type="button" onClick={() => setReading(!reading)}>
                    <Eye size={15} />
                    {reading ? 'Edit sections' : 'Preview'}
                  </button>
                )}
              </div>
              {reading ? (
                <>
                  <h2>{draft.fields.Title}</h2>
                  <Guide
                    fields={draft.fields}
                    linked={linked.filter((v) => draft.fields['Related records'].split('\n').includes(v.id))}
                  />
                </>
              ) : (
                <>
                  {action === 'save' ? (
                    <>
                      {!r && (
                        <div className="st-pair">
                          <label>
                            Record type
                            <select
                              value={draft.kind}
                              onChange={(e) => setDraft(draftFor(e.target.value, undefined, source.revision, target))}
                            >
                              {Object.entries(names).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Stable key
                            <input
                              required
                              maxLength={100}
                              pattern="[a-zA-Z0-9_\\-]+"
                              placeholder="visit-confirmation"
                              value={draft.key}
                              onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                            />
                          </label>
                        </div>
                      )}
                      {draft.kind === 'document' && (
                        <p className="st-notice">
                          Edited guides return to review. The last published edition stays available until replaced or
                          withdrawn.
                        </p>
                      )}
                      <FormFields
                        draft={draft}
                        set={update}
                        connection={connection}
                        areas={areas}
                        record={r}
                        link={resolveLinked}
                      />
                    </>
                  ) : (
                    <p>
                      {r?.title} · {id} · v{r?.version}
                    </p>
                  )}
                  {action === 'publish' && (
                    <>
                      <p>
                        Approve the saved edition for internal readers. Publishing an internal edition alone withdraws
                        earlier customer wording.
                      </p>
                      <label className="st-check">
                        <input
                          type="checkbox"
                          checked={Boolean(release)}
                          onChange={(e) =>
                            setRelease(
                              e.target.checked
                                ? { key: '', title: '', summary: '', production_evidence: '' }
                                : undefined,
                            )
                          }
                        />{' '}
                        Include separately reviewed customer wording
                      </label>
                      {release && (
                        <small>
                          Check the production evidence and write in customer terms. Leave out work IDs, filenames,
                          paths and private details.
                        </small>
                      )}
                      {release &&
                        Object.entries({
                          key: 'Public key',
                          title: 'Customer title',
                          summary: 'Customer explanation',
                          production_evidence: 'Production evidence',
                        }).map(([k, label]) => (
                          <label key={k}>
                            {label}
                            <input
                              required
                              value={release[k]}
                              onChange={(e) => setRelease({ ...release, [k]: e.target.value })}
                            />
                          </label>
                        ))}
                    </>
                  )}
                  {action === 'withdraw' && (
                    <p>Withdraw this edition and any customer wording. Review history stays available.</p>
                  )}
                  <label>
                    Reason for this change
                    <textarea required value={reason} onChange={(e) => setReason(e.target.value)} />
                  </label>
                </>
              )}
            </>
          )
        )}
      </div>
      {error && (
        <div role="alert" className="st-alert">
          {error}
        </div>
      )}
      <div className="st-bar">
        <button type="button" disabled={busy} onClick={preview ? reset : close}>
          {preview ? 'Revise' : 'Cancel'}
        </button>
        {preview ? (
          <div className="st-actions">
            <button type="button" disabled={busy} onClick={() => void submit(undefined, 'reject')}>
              Reject
            </button>
            <button type="button" disabled={busy} onClick={() => void submit(undefined, 'defer')}>
              Defer
            </button>
            <button
              className="st-primary"
              type="button"
              disabled={busy}
              onClick={() => void submit(undefined, 'accept')}
            >
              Confirm this exact change
            </button>
          </div>
        ) : (
          !latest &&
          !reading && (
            <button type="submit" disabled={busy} className="st-primary">
              <Save size={15} />
              Review change
            </button>
          )
        )}
      </div>
    </form>
  );
}

const glyph: Record<string, typeof Scale> = {
  'business-rule': Scale,
  'architecture-rule': Scale,
  idea: Lightbulb,
  document: FileText,
  note: Bot,
  test: TestTubeDiagonal,
  'agent-skill': Bot,
  'agent-rule': Bot,
  term: BookA,
};
export function Studio({ path, route, navigate, owner = false }: Props) {
  const connection = { path: path + '/context/studio' };
  const [attempt, retry] = useState(0),
    [adding, setAdding] = useState(false),
    [act, setAct] = useState('');
  const [q, setQ] = useState(''),
    [kind, setKind] = useState(''),
    [status, setStatus] = useState(''),
    [level, setLevel] = useState(''),
    [archive, setArchive] = useState(false),
    [offset, setOffset] = useState(0);
  const coverage = route.section === 'coverage',
    guides = route.section === 'guides',
    type = coverage ? 'test' : guides ? 'document' : kind;
  const target =
    route.id && ((coverage && !route.id.startsWith('test:')) || (guides && !route.id.startsWith('document:')))
      ? route.id
      : undefined;
  const id = target ? undefined : route.id;
  const wordingCase = route.section === 'studio' && route.only === 'edit' ? route.edge : undefined;
  const returnToCase = () =>
    navigate({ ...clearedSelection, section: 'cases', id: route.caseRecord, edge: wordingCase }, true);
  const filters = new URLSearchParams({
    kind: type,
    status,
    level,
    archive: String(archive),
    q,
    offset: String(offset),
  });
  if (target) filters.set('target', target);
  const { response: page, error } = useRead<Page>(connection, filters.toString(), attempt);
  const { response: single, error: detailError } = useRead<Single>(
    connection,
    id ? 'id=' + encodeURIComponent(id) : undefined,
    attempt,
  );
  const open = (value: string) => {
    setAdding(false);
    setAct('');
    navigate({
      ...clearedSelection,
      section: route.section,
      id: value,
      handbookFeature: target || route.handbookFeature,
    });
  };
  const close = () => {
    if (wordingCase) return returnToCase();
    if (adding) {
      setAdding(false);
      return;
    }
    if (act || route.only === 'edit') {
      setAct('');
      navigate({ only: undefined }, true);
      return;
    }
    navigate({ id: route.handbookFeature, handbookFeature: undefined, only: undefined });
  };
  const done = (value?: string) => {
    if (wordingCase) return returnToCase();
    setAdding(false);
    setAct('');
    retry((t) => t + 1);
    navigate({ id: value, only: undefined, handbookFeature: target || route.handbookFeature }, true);
  };
  const count = Object.values(page?.counts || {}).reduce((a, b) => a + b, 0);
  const title = coverage ? 'Run evidence' : guides ? 'Published guides' : 'Record studio';
  const choose = act || (route.only === 'edit' ? 'save' : '');
  const edit = owner && single?.detail.editable && choose;
  const reload = <button onClick={() => retry((t) => t + 1)}>Retry</button>;
  return (
    <section className="st-root st-stack">
      <div className="st-between">
        <div>
          <h1>{title}</h1>
          <p className="st-sub">
            {coverage
              ? 'Compare mapped assertions with observed results for this revision.'
              : guides
                ? 'Read and review guides for each audience.'
                : 'Manage decisions, rules, work, guidance and history.'}
          </p>
        </div>
        {owner && (
          <button className="st-primary" disabled={!page} onClick={() => setAdding(true)}>
            <Plus size={16} />
            {coverage ? 'New test' : guides ? 'New guide' : 'New record'}
          </button>
        )}
      </div>
      {target && (
        <button className="st-link" onClick={() => navigate({ id: undefined })}>
          Showing records for {target} · Clear
        </button>
      )}
      {error ? (
        <div className="st-alert" role="alert">
          {error} {reload}
        </div>
      ) : (
        <>
          {page && coverage && !archive && (
            <div className="st-card st-stack">
              <div className="st-between">
                <h3>Scenario coverage</h3>
                <small>
                  {count ? (page.counts.passed || 0) + ' of ' + count + ' criteria passed' : 'No known criteria'} ·{' '}
                  {page.rules.total
                    ? page.rules.mapped + ' of ' + page.rules.total + ' applicable rules with mapped assertions'
                    : 'Rule denominator unknown'}
                </small>
              </div>
              {count > 0 && (
                <>
                  <div className="st-counts" aria-hidden="true">
                    {Object.entries(page.counts).map(([s, n]) => (
                      <span key={s} data-status={s} style={{ flexGrow: n }} />
                    ))}
                  </div>
                  <div className="st-actions">
                    {Object.entries(page.counts).map(([s, n]) => (
                      <button
                        key={s}
                        aria-pressed={s === status}
                        onClick={() => {
                          setOffset(0);
                          setStatus(s === status ? '' : s);
                        }}
                      >
                        {n} {labels[s] || s}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <small>
                Current source · {page.revision || 'Revision unavailable'} · {page.fingerprint.slice(0, 12)}
              </small>
              <small>
                Draft tests appear in Record studio. Mapped assertions come from authors. Results come from runner
                reports.
              </small>
            </div>
          )}
          {page &&
            !coverage &&
            !guides &&
            Object.entries(page.overflow).map(([name, n]) => (
              <p className="st-notice" key={name}>
                {n} active notes in {name || 'the original scope'}. Consolidate to seven before adding more.
              </p>
            ))}
          <div className="st-table">
            {/* Keep the controls mounted while each new query is in flight. */}
            <div className="st-actions">
              <label className="st-search">
                <Search size={16} />
                <input
                  aria-label="Search records"
                  type="search"
                  value={q}
                  placeholder="Search titles and IDs"
                  onChange={(e) => {
                    setQ(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
              {!coverage && !guides && (
                <select
                  aria-label="Record type filter"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">All types</option>
                  {Object.entries(names).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
              {coverage && !archive && (
                <>
                  <select
                    aria-label="Test level filter"
                    value={level}
                    onChange={(e) => {
                      setLevel(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">All levels</option>
                    {['Unit', 'Integration', 'Browser'].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Test result filter"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">All results</option>
                    {Object.entries(labels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <button
                aria-pressed={archive}
                onClick={() => {
                  setArchive(!archive);
                  setOffset(0);
                }}
              >
                <History size={15} />
                {archive ? 'Show active' : 'Archived'}
              </button>
            </div>
            {!page && <p role="status">Loading records…</p>}
            {page?.rows.map((r) => {
              const Icon = glyph[r.kind] || ClipboardList;
              return (
                <button key={r.id + '#' + (r.outcome?.criterion || '')} className="st-row" onClick={() => open(r.id)}>
                  <span className="st-glyph" data-kind={r.kind}>
                    <Icon size={17} />
                  </span>
                  <span>
                    <strong>{r.outcome?.then || r.title}</strong>
                    <small>
                      {[
                        r.outcome?.level,
                        r.outcome ? r.title : names[r.kind],
                        r.id,
                        r.scope,
                        r.owner,
                        r.audience,
                        'v' + r.version,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <Badge
                    status={
                      r.outcome?.status ||
                      (r.stale ? 'stale' : r.published ? 'Published edition' : r.status || r.state || 'Source')
                    }
                  />
                  <ChevronRight size={15} />
                </button>
              );
            })}
            {page && !page.rows.length && (
              <div className="st-empty">
                <h3>{archive ? 'No archived records' : 'No matching records'}</h3>
                <p>Try another filter or clear your search.</p>
                <button
                  onClick={() => {
                    setKind('');
                    setOffset(0);
                    setStatus('');
                    setLevel('');
                    setQ('');
                    setArchive(false);
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            {page && (
              <div className="st-between">
                <small>
                  {page.total ? offset + 1 + '–' + (offset + page.rows.length) + ' of ' + page.total : '0 records'}
                </small>
                {page.total > 40 && (
                  <div className="st-actions">
                    <button aria-label="Previous page" disabled={!offset} onClick={() => setOffset(offset - 40)}>
                      <ArrowLeft size={16} />
                    </button>
                    <button
                      aria-label="Next page"
                      disabled={offset + 40 >= page.total}
                      onClick={() => setOffset(offset + 40)}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
      {(adding || id) && (
        <Panel
          key={id || 'add'}
          title={wordingCase ? 'Review case wording' : adding ? 'New record' : 'Record'}
          close={close}
          wide={guides || single?.detail.record.kind === 'document'}
        >
          {adding && page ? (
            <Editor
              connection={connection}
              initial={page}
              areas={page.areas}
              kind={type || 'business-rule'}
              action="save"
              target={target}
              close={close}
              done={done}
            />
          ) : detailError ? (
            <div className="st-alert" role="alert">
              {detailError} {reload}
            </div>
          ) : !single ? (
            <p role="status">Loading record…</p>
          ) : edit ? (
            <Editor
              key={id}
              caseId={wordingCase}
              connection={connection}
              initial={single}
              areas={page?.areas || []}
              kind={single.detail.record.kind}
              action={choose}
              close={close}
              done={done}
            />
          ) : (
            <Reader
              detail={single.detail}
              owner={owner}
              action={setAct}
              open={(value) => {
                if ((coverage && !value.startsWith('test:')) || (guides && !value.startsWith('document:')))
                  navigate({ ...clearedSelection, section: 'studio', id: value });
                else open(value);
              }}
              go={navigate}
            />
          )}
        </Panel>
      )}
    </section>
  );
}
