import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronRight,
  Clock3,
  FileCheck2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Zap,
} from 'lucide-react';
import { getJson, errorText, type Scope } from './api';
import { clearedSelection, type Navigate, type Route } from './routes';
import { Studio } from './studio';
import { Cases } from './cases';
import './workspace-tools.css';

interface Props {

  path: string;
  owner: boolean;
  route: Route;
  navigate: Navigate;
}
type Provider = { provider: 'codex' | 'claude'; transport: 'cli' | 'api'; model: string; effort: string };
const objectives = {
  understand: 'Understand behavior',
  investigate: 'Investigate a failure',
  plan: 'Plan a change',
};
type Objective = keyof typeof objectives;
type Task = {
  objective: Objective;
  profile: Provider;
  instruction: string;
  target?: string;
  case_id?: string;
  digest?: string;
};
type Subscription = { include_brief: boolean; request: Task; kinds: string[]; events: string[] };
type Job = {
  id: string;
  created: string;
  started?: string;
  finished?: string;
  status: string;
  origin: string;
  request: Task;
  error?: string;
  output?: string;
};
type Board = {
  profiles: Provider[];
  workspace: string;
  kinds: string[];
  events: string[];
  jobs: Job[];
  trigger?: Subscription;
  version: number;
  skipped: number;
};
type Fact = { id: string; outcome?: string; version: number; lifecycle?: string };
type Brief = {
  base: string;
  target: Fact;
  related: Fact[];
  digest: string;
  omitted: number;
  bytes: number;
  estimated_tokens: number;
  checks: { id: string; status: string; then: string; criterion: string }[];
  exclusions: string[];
};
const providerName = (p: Provider) =>
  (p.provider === 'codex' ? 'Codex' : 'Claude') + ' · ' + p.transport.toUpperCase();
const stamp = (v: string) => new Date(v).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' });
const pending = (j: Job) => ['queued', 'running'].includes(j.status);
const label = (s: string) => s.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
const sample = '[{"provider":"codex","transport":"cli","model":"MODEL_ID","effort":"high"}]';

export function WorkspaceTools(props: Props) {
  const { route, path } = props;
  const Component =
    route.section === 'tasks'
      ? Tasks
      : route.section === 'indexing'
        ? Indexing
        : route.section === 'cases'
          ? Cases
          : Studio;
  return (
    <Component
      key={JSON.stringify([path, route.section, ...(Component === Studio ? [] : [route.id, route.edge])])}
      {...props}
    />
  );
}

function Selection({
  legend,
  items,
  selected,
  change,
}: {
  legend: string;
  items: string[];
  selected: string[];
  change: (v: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {items.map((value) => (
        <label className="wt-option" key={value}>
          <input
            type="checkbox"
            checked={selected.includes(value)}
            onChange={(e) => change(e.target.checked ? [...selected, value] : selected.filter((i) => i !== value))}
          />
          {label(value)}
        </label>
      ))}
    </fieldset>
  );
}

function Tasks({ path, owner, route, navigate }: Props) {
  const [board, setBoard] = useState<Board>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [includeBrief, setIncludeBrief] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<{ id: string; title: string }[]>([]);
  const [target, setTarget] = useState(route.id);
  const [caseId, setCaseId] = useState(route.edge);
  const [instruction, setInstruction] = useState('');
  const [objective, setObjective] = useState<Objective>(caseId ? 'plan' : 'understand');
  const [brief, setBrief] = useState<Brief>();
  const [chosen, choose] = useState<Provider>();
  const [kinds, setKinds] = useState<string[]>([]);
  const [events, setEvents] = useState<string[]>(['added', 'edited', 'deleted']);
  const [confirmed, setConfirmed] = useState(false);
  const action = useRef<{ hash: string; key: string } | undefined>(undefined);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const active = board?.jobs.filter(pending).length || 0;
  const profiles = board?.profiles ?? [];
  const profile = profiles.find((p) => JSON.stringify(p) === JSON.stringify(chosen)) ?? profiles[0];
  const url = path + '/context/tasks';
  const requested = automatic ? undefined : target;
  useEffect(() => {
    if (!owner || busy) return;
    const c = new AbortController();
    let timer: number;
    getJson<Board>(url, { signal: c.signal })
      .then((value) => {
        if (c.signal.aborted) return;
        setBoard(value);
        if (value.jobs.some(pending)) timer = window.setTimeout(() => setRefresh((n) => n + 1), 1800);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [owner, url, busy, refresh]);
  useEffect(() => {
    setBrief(undefined);
    setConfirmed(false);
    if (!requested) return;
    const c = new AbortController();
    getJson<Brief>(path + '/context/lookup', {
      body: { id: requested, objective, case_id: caseId },
      signal: c.signal,
    })
      .then((b) => {
        if (!c.signal.aborted) setBrief(b);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [path, requested, objective, caseId]);
  useEffect(() => {
    setMatches([]);
    if (!query.trim() || automatic) return;
    const c = new AbortController();
    const timer = window.setTimeout(
      () =>
        getJson<typeof matches>(path + '/context/search?short=true&q=' + encodeURIComponent(query), {
          signal: c.signal,
        })
          .then((v) => {
            if (!c.signal.aborted) setMatches(v);
          })
          .catch((e) => {
            if (!c.signal.aborted) setError(errorText(e));
          }),
      240
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, automatic, path]);
  async function write(body: object, message: string) {
    const hash = JSON.stringify(body);
    if (action.current?.hash !== hash) action.current = { hash, key: crypto.randomUUID() };
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await getJson<Board>(url, { body: { ...body, key: action.current.key } });
      action.current = undefined;
      setBoard(data);
      setNotice(message);
      setConfirmed(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function edit(r: Task, auto?: Subscription) {
    choose(r.profile);
    setObjective(r.objective);
    setTarget(r.target || undefined);
    setCaseId(r.case_id || undefined);
    setAutomatic(!!auto);
    setConfirmed(false);
    setInstruction(r.instruction);
    if (auto) {
      setIncludeBrief(auto.include_brief);
      setKinds(auto.kinds);
      setEvents(auto.events);
    }
    prompt.current?.focus();
  }
  function submit() {
    if (!profile || !board) return;
    const request = {
      profile,
      instruction,
      objective,
      ...(!automatic && target ? { target, digest: brief?.digest, case_id: caseId } : {}),
    };
    if (automatic)
      void write(
        { action: 'subscribe', include_brief: includeBrief, request, version: board.version, kinds, events },
        'Change automation saved.'
      );
    else void write({ action: 'add', request }, 'Task queued. You can leave this page.');
  }
  async function reload() {
    setError('');
    setRefresh((n) => n + 1);
    setConfirmed(false);
    if (requested) {
      try {
        setBrief(
          await getJson(path + '/context/lookup', { body: { id: requested, objective, case_id: caseId } })
        );
      } catch (e) {
        setError(errorText(e));
      }
    }
  }
  const binding = board?.trigger;
  return (
    <section className="wt">
      <header>
        <div>
          <h1>Agent tasks</h1>
          <p>Ask for an analysis or proposed change. Review the result before taking action.</p>
        </div>
        <button className="ax-btn" onClick={reload}>
          <RefreshCw size={15} />
          Refresh
        </button>
      </header>
      {error && (
        <p role="alert" className="wt-error">
          {error}
        </p>
      )}
      {notice && (
        <p className="wt-good" role="status">
          <Check size={16} /> {notice}
        </p>
      )}
      {!owner && (
        <p className="ax-warn">
          Only the workspace owner can configure or run tasks. You can still inspect a record brief.
        </p>
      )}
      {owner && !board && !error && <p role="status">Loading the private queue…</p>}
      <div className="wt-columns">
        <section className="ax-card">
          <h2>
            <Bot size={19} /> {caseId ? 'Case proposal' : 'Add agent task'}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            onChange={(e) => {
              if ((e.target as HTMLInputElement).name !== 'confirm') setConfirmed(false);
            }}
          >
            {owner && !caseId && (
              <div className="wt-switch">
                {['Run once', 'On record change'].map((title, i) => (
                  <button
                    type="button"
                    key={title}
                    aria-pressed={automatic === !!i}
                    onClick={() => {
                      setAutomatic(!!i);
                      setConfirmed(false);
                    }}
                  >
                    {title}
                  </button>
                ))}
              </div>
            )}
            {automatic && board ? (
              <>
                <Selection legend="Record types" items={board.kinds} selected={kinds} change={setKinds} />
                <Selection legend="Trigger on" items={board.events} selected={events} change={setEvents} />
                <p>
                  Runs after selected owner saves, including retirement. Imports, restores and Git refreshes never
                  start an agent.
                </p>
                <label className="wt-option">
                  <input
                    type="checkbox"
                    checked={includeBrief}
                    onChange={(e) => setIncludeBrief(e.target.checked)}
                  />
                  Include the full brief for future changes
                </label>
              </>
            ) : (
              <div>
                <label>
                  Context record{' '}
                  {target ? (
                    <span className="wt-target">
                      {target}
                      {!caseId && (
                        <button
                          type="button"
                          className="ax-btn"
                          onClick={() => {
                            setTarget(undefined);
                            setConfirmed(false);
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </span>
                  ) : (
                    <input
                      placeholder="Optional · Search by name or ID"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  )}
                </label>
                {caseId && <p>Bound to case {caseId}. Current owner intent is required.</p>}
                {!target &&
                  matches.map((m) => (
                    <button
                      type="button"
                      className="wt-hit"
                      key={m.id}
                      onClick={() => {
                        setTarget(m.id);
                        setQuery('');
                      }}
                    >
                      {m.title} · {m.id}
                    </button>
                  ))}
              </div>
            )}
            <label>
              Objective
              <select
                disabled={!!caseId}
                value={objective}
                onChange={(e) => setObjective(e.target.value as Objective)}
              >
                {Object.entries(objectives).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {owner && (
              <>
                <label>
                  Task
                  <textarea
                    ref={prompt}
                    rows={4}
                    maxLength={4000}
                    required
                    placeholder="Which callers could this change affect? Propose regression tests."
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                  />
                </label>
                {board && !profile && (
                  <details open className="wt-config">
                    <summary>Configure a provider to run tasks</summary>
                    <p>Set these variables on the local service and restart. Use a permitted model ID.</p>
                    <pre>
                      {'CONTEXTURE_TASK_SCOPE=' + board.workspace + '\nCONTEXTURE_TASK_PROFILES=' + sample}
                    </pre>
                    <p>
                      For CLI access, set CONTEXTURE_CODEX_BIN or CONTEXTURE_CLAUDE_BIN to your signed-in CLI’s
                      absolute path. For API access, select “api” in the profile, set CONTEXTURE_NODE and supply
                      CONTEXTURE_OPENAI_API_KEY or CONTEXTURE_ANTHROPIC_API_KEY through the service environment.
                    </p>
                  </details>
                )}
                {profile && (
                  <div className="wt-fields">
                    <label>
                      Provider
                      <select
                        value={providerName(profile)}
                        onChange={(e) => choose(profiles.find((p) => providerName(p) === e.target.value))}
                      >
                        {[...new Set(profiles.map(providerName))].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Model
                      <select
                        value={profile.model}
                        onChange={(e) =>
                          choose(
                            profiles.find(
                              (p) => providerName(p) === providerName(profile) && p.model === e.target.value
                            )
                          )
                        }
                      >
                        {[
                          ...new Set(
                            profiles.filter((p) => providerName(p) === providerName(profile)).map((p) => p.model)
                          ),
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Effort
                      <select
                        value={profile.effort}
                        onChange={(e) => choose({ ...profile, effort: e.target.value as Provider['effort'] })}
                      >
                        {profiles
                          .filter((p) => providerName(p) === providerName(profile) && p.model === profile.model)
                          .map((p) => (
                            <option key={p.effort}>{p.effort}</option>
                          ))}
                      </select>
                    </label>
                  </div>
                )}
                {profile && (
                  <label className="wt-option">
                    <input
                      name="confirm"
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    {automatic
                      ? 'Allow this provider to receive the selected information on each matching change until disabled. This replaces the current automation. Charges may apply.'
                      : 'Send the task and any displayed brief to this provider. Charges may apply.'}
                  </label>
                )}
                <button
                  type="submit"
                  className="ax-btn ax-primary"
                  disabled={
                    !profile ||
                    busy ||
                    !confirmed ||
                    !instruction.trim() ||
                    (automatic
                      ? !kinds.length || !events.length
                      : !!target && (!brief || brief.target.id !== target))
                  }
                >
                  {automatic ? <Zap size={16} /> : <Play size={16} />}{' '}
                  {automatic ? 'Enable automation' : 'Run in background'}
                </button>
              </>
            )}
          </form>
        </section>
        <div className="wt-stack">
          <section className="ax-card">
            <h2>
              <ShieldCheck size={18} /> Agent input
            </h2>
            <div className="wt-body">
              {automatic ? (
                <p>
                  Each change sends your task, objective and event.{' '}
                  {includeBrief
                    ? 'The provider will also receive future record briefs, including available summaries, linked evidence and workspace details, without a separate review. Only enable this for approved content.'
                    : 'Only record IDs, versions and counts are included. Record text stays local.'}
                </p>
              ) : !target ? (
                <p>
                  Only your task and objective will be sent. Add a context record to include its current evidence.
                </p>
              ) : !brief ? (
                <p>Brief unavailable until the current record loads.</p>
              ) : (
                <>
                  <small>
                    {brief.target.id} · v{brief.target.version} · {brief.base.slice(0, 10)}
                  </small>
                  <p>{brief.target.outcome || 'Only the record reference is included.'}</p>
                  {brief.related.map((r) => (
                    <details key={r.id}>
                      <summary>
                        {r.id} · v{r.version}
                      </summary>
                      <p>{r.outcome || 'Reference only'}</p>
                    </details>
                  ))}
                  {brief.checks.map((c, i) => (
                    <p key={i}>
                      <strong>{c.status}</strong> · {c.then || c.criterion}
                    </p>
                  ))}
                  <p>{brief.omitted} linked items or checks omitted. Excludes notes and raw logs.</p>
                  <details>
                    <summary>
                      Inspect brief · {brief.bytes} bytes · ~{brief.estimated_tokens} tokens
                    </summary>
                    <pre>{JSON.stringify(brief, null, 2)}</pre>
                  </details>
                </>
              )}
              <p className="wt-tip">
                Keep secrets and personal data out of tasks. Results cannot approve a rule, edit the checkout or
                deploy.
              </p>
            </div>
          </section>
          {board && (
            <section className="ax-card">
              <h2>
                <Zap size={17} /> Change automation
              </h2>
              <div className="wt-body">
                {binding ? (
                  <>
                    <p>
                      {binding.kinds.map(label).join(', ')} · {binding.events.join(', ')} ·{' '}
                      {binding.include_brief ? 'Full briefs' : 'References only'}
                    </p>
                    <p>
                      {providerName(binding.request.profile)} · {binding.request.profile.model} ·{' '}
                      {binding.request.profile.effort}
                    </p>
                    <div className="ax-actions">
                      <button className="ax-btn" onClick={() => edit(binding.request, binding)}>
                        Edit automation
                      </button>
                      <button
                        disabled={busy}
                        className="ax-btn"
                        onClick={() =>
                          write(
                            { action: 'disable', version: board.version },
                            'Automation disabled and pending automatic tasks cancelled.'
                          )
                        }
                      >
                        Disable and cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <p>Off. No record changes will start a task.</p>
                )}
                {!!board.skipped && (
                  <p role="alert">
                    {board.skipped} changes skipped since setup. Check the queue limit and provider settings.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
      {board && (
        <section className="ax-card">
          <h2>
            <Clock3 size={17} />
            Task history <span className="ax-pill">{active} active</span>
          </h2>
          {!board.jobs.length && (
            <p className="wt-body">No attempts yet. The last 100 attempts stay in private workspace storage.</p>
          )}
          {board.jobs.map((j) => (
            <details className="wt-job" key={j.id}>
              <summary>
                <span className="ax-pill">{label(j.status)}</span> {j.request.instruction.slice(0, 110)}
                <small>{stamp(j.created)}</small>
              </summary>
              <p>
                {providerName(j.request.profile)} · {j.request.profile.model} · {j.request.profile.effort} ·{' '}
                {j.origin} {j.request.target} · {objectives[j.request.objective]}
              </p>
              <p>{j.request.instruction}</p>
              {j.error && <p className="wt-error">{j.error}</p>}
              {j.output && (
                <>
                  <strong>Proposed response · requires review</strong>
                  <pre>{j.output}</pre>
                </>
              )}
              <div className="ax-actions">
                {pending(j) ? (
                  <button
                    className="ax-btn"
                    disabled={busy}
                    onClick={() => write({ action: 'cancel', id: j.id }, 'Cancellation recorded.')}
                  >
                    <Square size={14} /> Cancel task
                  </button>
                ) : (
                  <button className="ax-btn" onClick={() => edit(j.request)}>
                    <Plus size={15} />
                    Review and run again
                  </button>
                )}
                {j.request.case_id && (
                  <button
                    className="ax-btn"
                    onClick={() =>
                      navigate({
                        ...clearedSelection,
                        section: 'cases',
                        id: j.request.target,
                        edge: j.request.case_id,
                      })
                    }
                  >
                    Return to case <ChevronRight size={14} />
                  </button>
                )}
              </div>
            </details>
          ))}
        </section>
      )}
    </section>
  );
}

type Layer = {
  name: string;
  states: Record<string, number>;
  total: number;
  pending: { id: string; state: string; worker?: string; expires?: string; reason?: string }[];
};
type Observation = { observed_at: string; status: string; evidence: string; current: boolean };
type IndexReport = {
  available: boolean;
  scope: Scope;
  layers: Layer[];
  sources: { path: string; hints: string[]; digest: string }[];
  source_count: number;
  external: Record<string, number>;
  jobs: {
    id: string;
    title: string;
    schedule?: string;
    timezone?: string;
    enabled?: string;
    provider?: string;
    sync?: Observation;
    runs: Observation[];
  }[];
  base: string;
};
function Indexing({ path, navigate }: Props) {
  const [data, setData] = useState<IndexReport>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setError('');
    getJson<IndexReport>(path + '/context/indexing', { signal: c.signal })
      .then((v) => {
        if (!c.signal.aborted) setData(v);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [path, refresh]);
  const count = (state?: string) => data?.layers.reduce((n, r) => n + (state ? r.states[state] || 0 : r.total), 0);
  return (
    <section className="wt">
      <header>
        <div>
          <h1>Indexing</h1>
          <p>Review existing sources first. Resume unfinished backend work before the UI.</p>
        </div>
        <button className="ax-btn" onClick={() => setRefresh((n) => n + 1)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>
      {error && (
        <p role="alert" className="wt-error">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading trace queue…</p>}
      {data && (
        <>
          <section className="ax-card">
            <h2>
              <FileCheck2 size={18} /> Documentation queue
            </h2>
            <div className="wt-body">
              {data.available ? (
                <>
                  <strong>
                    {count('traced')} of {count()} items traced
                  </strong>
                  <p>
                    Source {data.base.slice(0, 12)} · These are source findings. Runtime verification requires
                    separate evidence.
                  </p>
                </>
              ) : (
                <p>
                  No trace index yet. Inspect setup from the host with the installed Document product entry point
                  and <code>--inspect</code>.
                </p>
              )}
            </div>
            {data.layers.map((r) => (
              <details key={r.name} className="wt-job">
                <summary>
                  {label(r.name)} <progress max={r.total || 1} value={r.states.traced || 0} />{' '}
                  {r.states.traced || 0} / {r.total}
                </summary>
                <p>
                  {Object.entries(r.states)
                    .map(([state, n]) => label(state) + ' ' + n)
                    .join(' · ') || 'No indexed inputs'}
                </p>
                {r.pending.map((p) => (
                  <p key={p.id}>
                    <strong>{p.id}</strong> · {p.state} {p.worker} {p.expires && stamp(p.expires)} {p.reason}
                  </p>
                ))}
                {r.pending.length === 20 && (
                  <small>
                    Showing the first 20 unfinished items. The coordinator can inspect the full list with
                    trace.mjs.
                  </small>
                )}
              </details>
            ))}
          </section>
          <section className="ax-card">
            <h2>Source reconciliation</h2>
            <div className="wt-body">
              <p>
                {data.source_count} source references ·{' '}
                {Object.entries(data.external)
                  .map(([s, n]) => n + ' ' + s)
                  .join(' · ') || 'No external checks reported'}
              </p>
              {data.sources.map((s) => (
                <details key={s.path}>
                  <summary>{s.path}</summary>
                  <p>
                    {s.hints.join(', ') || 'No linked source identified'} · {s.digest.slice(0, 12)}
                  </p>
                </details>
              ))}
              {data.source_count > 50 && <p>Showing the first 50 sources.</p>}
            </div>
          </section>
          <section className="ax-card">
            <h2>Recurring checks</h2>
            <div className="wt-body">
              <p>Desired schedules and observed runs are tracked separately. No schedule starts here.</p>
              {data.jobs.map((j) => (
                <details key={j.id}>
                  <summary>
                    {j.title} · {j.schedule || 'No schedule'} {j.timezone} {j.provider}
                  </summary>
                  <p>Enabled preference · {j.enabled || 'Unspecified'}</p>
                  <p>
                    Last provider check ·{' '}
                    {j.sync
                      ? (j.sync.current ? j.sync.status : 'Stale') + ' · ' + stamp(j.sync.observed_at)
                      : 'Unknown'}
                  </p>
                  {j.runs.map((run) => (
                    <p key={run.evidence + run.observed_at}>
                      {stamp(run.observed_at)} · {run.status}
                      {!run.current ? ' (earlier definition)' : ''} · {run.evidence}
                    </p>
                  ))}
                  {!j.runs.length && <p>No runs observed.</p>}
                  <button
                    className="wt-hit"
                    onClick={() => navigate({ ...clearedSelection, section: 'studio', id: j.id })}
                  >
                    Open job record
                  </button>
                </details>
              ))}
              {!data.jobs.length && <p>No schedules recorded.</p>}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
