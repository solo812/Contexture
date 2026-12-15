import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Bot,
  Boxes,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  GitFork,
  Inbox,
  Layers,
  ListTodo,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
  TestTube2,
  X,
} from 'lucide-react';
import { ApiError, errorText, getJson, workspacePath, type Inventory, type Role, type Scope } from './api';
import { workspaceName } from './catalog-model';
import { Dialog, Failure } from './components';
import { clearedSelection, routeHash, type Route, type Navigate } from './routes';
import { Mark } from './atlas-art';
import { Detail, type RecordDetail } from './atlas-detail';
import { WorkspaceTools } from './workspace-tools';
import './atlas.css';

export interface Card {
  release?:string;
  id: string;
  key: string;
  kind: string;
  title: string;
  summary: string;
  reason: string;
  area: string;
  actor: string;
  risk: string;
  status: string;
  owner: string;
  scope: string;
  components: number;
  rules: number;
  expectation?: string;
  requirement?: string;
}
interface Option {
  value: string;
  label: string;
  count: number;
}
interface Page {
  cards: Card[];
  offset: number;
  total: number;
  facets: Record<string, Option[]>;
  facets_limited: boolean;
  prev: string | null;
  next: string | null;
  totals: Record<string, number>;
}
export interface Projection {
  access: string;
  scope: Scope;
  revision: string;
  capture: string;
  inventory: string;
  detail?: RecordDetail;
  list?: Page;
  parent?: Card;
}
export type Controls = { route: Route; navigate: Navigate };
type Connection = { path: string; };
type SavedView = Pick<Route, 'section' | 'query' | 'facets' | 'cursor'> & { scroll: number };
type Preferences = { pins: string[]; saved?: SavedView };
const empty: Preferences = { pins: [] };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const decode = (s: string) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));

// Keep saved views local to this browser and workspace.
async function vault({ path }: Connection) {
  const storageKey = 'contexture.preferences.key';
  let seed = localStorage.getItem(storageKey);
  if (!seed) {
    seed = b64(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem(storageKey, seed);
  }
  const derive = (purpose: string) =>
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([purpose, path, seed])));
  const key = await crypto.subtle.importKey('raw', await derive('preferences'), 'AES-GCM', false, ['decrypt', 'encrypt']);
  const name = 'contexture.atlas.' + b64(new Uint8Array(await derive('location')));
  return {
    async read(): Promise<Preferences> {
      const saved = localStorage.getItem(name);
      if (!saved) return empty;
      const bytes = decode(saved);
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(data));
    },
    async write(value: Preferences) {
      if (!value.saved && !value.pins.length) return localStorage.removeItem(name);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
      localStorage.setItem(name, b64(new Uint8Array([...iv, ...new Uint8Array(data)])));
    },
  };
}

const tools = ['studio', 'coverage', 'guides', 'cases', 'tasks', 'indexing'];
const navigation = [
  ['features', 'Feature explorer', Boxes],
  ['operations', 'Operations', GitFork],
  ['rules', 'Rules & decisions', Scale],
  ['shared', 'Shared code', Code2],
  ['coverage', 'Test cases', TestTube2],
  ['cases', 'Review inbox', Inbox],
  ['work', 'Work & notes', ListTodo],
  ['guides', 'Documents', FileText],
  ['studio', 'Record studio', Pencil],
  ['tasks', 'Agent tasks', Bot],
  ['indexing', 'Indexing', Layers],
  ['pins', 'Pinned', Bookmark],
] as const;

function useRead({ path }: Connection, request?: string) {
  const [result, setResult] = useState<{ key: string; data?: Projection; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = path + ' ' + attempt + ' ' + request;
  useEffect(() => {
    // A Studio save or a permission change may have invalidated the last read.
    setResult(undefined);
    if (!request) return;
    const abort = new AbortController();
    getJson<Projection>(path + '/context/explore', { signal: abort.signal, body: JSON.parse(request) })
      .then((data) => {
        if (!abort.signal.aborted) setResult({ key, data });
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        const error = e instanceof ApiError && e.status === 404
          ? 'This record or workspace is unavailable with your current access.'
          : e instanceof ApiError && [401, 403].includes(e.status)
            ? 'Access denied. Reconnect with a valid credential.'
            : !navigator.onLine ? 'You are offline. Reconnect and retry.' : errorText(e);
        setResult({ key, error });
      });
    return () => abort.abort();
  }, [key, path, request]);
  return { ...(result?.key === key ? result : {}), retry: () => setAttempt((v) => v + 1) };
}

function GlobalSearch({ path, navigate }: Connection & { navigate: Navigate }) {
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(-1);
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 240);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') ||
        (e.key === '/' && !(e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]')))
      ) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const searching = term.length > 1 && term === q.trim();
  const { data, error, retry } = useRead(
    { path },
    searching ? JSON.stringify({ section: 'search', q: term }) : undefined
  );
  const options = data?.list?.cards.slice(0, 5) ?? [];
  function open(id?: string) {
    navigate({ ...clearedSelection, section: 'search', query: q.trim(), id });
    setQ('');
    input.current?.blur();
  }
  return (
    <form
      role="search"
      className="ax-global"
      onSubmit={(e) => {
        e.preventDefault();
        open(options[active]?.id);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setQ('');
          setActive(-1);
        }
      }}
    >
      <Search size={16} />
      <input
        ref={input}
        type="search"
        aria-label="Search everything"
        maxLength={160}
        value={q}
        placeholder="Search everything"
        role="combobox"
        autoComplete="off"
        aria-controls="ax-results"
        aria-expanded={!!options.length}
        aria-activedescendant={options[active] ? 'ax-result-' + active : undefined}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') input.current?.blur();
          if (options.length && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault();
            setActive((active + (e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length);
          }
        }}
      />
      <kbd>⌘ K</kbd>
      {searching && !options.length && (
        <div role="status" className="ax-search-status">
          {error || (data ? 'No matching records' : 'Searching…')}
          {error && <button type="button" className="ax-link" onClick={retry}>Retry</button>}
        </div>
      )}
      {options.length > 0 && (
        <div id="ax-results" role="listbox">
          {options.map((item, i) => (
            <button
              key={item.id}
              type="button"
              id={'ax-result-' + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => open(item.id)}
            >
              {item.title}
              <small>
                {item.key} · {item.reason}
              </small>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

export function Atlas({
  path,

  role,
  route,
  navigate,
  workspaces,
}: Connection & Controls & { role: Role; workspaces: Inventory[] }) {
  const owner=role==='owner';
  const canUseAgent=owner||role==='agent';
  const section = route.section || 'features';
  const [mobile, setMobile] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>();
  const [notice, setNotice] = useState('');
  const saveQueue = useRef(Promise.resolve());
  const positions = useRef(new Map<string, number>());
  const lastResult = useRef(new Map<string, string>());
  const key = routeHash(route);
  const title = navigation.find(([id]) => id === section)?.[1] ?? 'Search';
  const tool = tools.includes(section);
  const request =
    tool || !preferences
      ? undefined
      : JSON.stringify(
          route.id
            ? { id: route.id }
            : {
                section,
                q: route.query,
                cursor: route.cursor,
                filters: route.facets,
                pins: section === 'pins' ? preferences.pins : undefined,
              }
        );
  const { data, error, retry } = useRead({ path }, request);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    // Restore only after this scope's paged list has loaded and can scroll.
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);
  useEffect(() => {
    let alive = true;
    vault({ path })
      .then((storage) => storage.read())
      .then((p) => {
        if (alive) setPreferences(p);
      })
      .catch(() => {
        if (alive) {
          setPreferences(empty);
          setNotice('Saved preferences are unavailable in this browser.');
        }
      });
    return () => {
      alive = false;
    };
  }, [path]);
  useEffect(() => {
    setMobile(false);
    setNotice('');
    if (!route.step) main.current?.focus({ preventScroll: true });
  }, [route.id, section, route.cursor]);
  useLayoutEffect(() => {
    if (!data && !tool) return;
    const selected = routeHash({ ...route, step: undefined, diagram: undefined, path: undefined });
    if (!tool && !route.step) window.scrollTo(0, positions.current.get(selected) ?? 0);
    if (data?.list) {
      const id = lastResult.current.get(selected);
      const buttons = main.current?.querySelectorAll<HTMLButtonElement>('[data-atlas-id]') ?? [];
      if (id) Array.from(buttons).find((b) => b.dataset.atlasId === id)?.focus({ preventScroll: true });
    }
    const remember = () => {
      if (!route.step) positions.current.set(selected, window.scrollY);
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [data, tool, key]);
  function store(p: Preferences, confirmation?: string) {
    setPreferences(p);
    saveQueue.current = saveQueue.current
      .then(() => vault({ path }))
      .then((v) => v.write(p))
      .then(() => {
        if (confirmation) setNotice(confirmation);
      })
      .catch(() => setNotice('Preferences are available in this tab only.'));
  }
  const pin = (id: string) => {
    if (!preferences) return;
    const { pins } = preferences;
    if (pins.length === 64 && !pins.includes(id)) {
      setNotice('Unpin a record before adding another.');
      return;
    }
    store({ ...preferences, pins: pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id] });
  };
  const go = (section: string) => {
    setMobile(false);
    navigate({ ...clearedSelection, section });
  };
  const sidebar = (
    <>
      <div className="ax-logo">
        <Mark />
        Contexture
      </div>
      <label className="ax-select">
        <Layers size={21} />
        <span>
          {workspaceName(route.scope!.product)}
          <small>
            {route.scope!.repo} · {route.scope!.worktree}
          </small>
        </span>
        <ChevronDown size={15} />
        <select
          aria-label="Workspace"
          value={path}
          onChange={(e) => {
            const target = workspaces.find((w) => workspacePath(w.scope) === e.target.value);
            if (target) navigate({ ...clearedSelection, scope: target.scope, section: 'features' });
          }}
        >
          {workspaces.map((w) => (
            <option key={workspacePath(w.scope)} value={workspacePath(w.scope)}>
              {workspaceName(w.scope.product)} · {w.scope.repo} · {w.scope.worktree}
            </option>
          ))}
        </select>
      </label>
      <nav aria-label="Product sections">
        {navigation.filter(([id])=>id!=='tasks'||canUseAgent).map(([id, label, Icon]) => (
          <button key={id} onClick={() => go(id)} aria-current={section === id ? 'page' : undefined}>
            <Icon size={17} />
            {label}
            {id === 'pins' && !!preferences?.pins.length && <small>{preferences.pins.length}</small>}
          </button>
        ))}
      </nav>
      {preferences?.saved && (
        <button
          onClick={() => {
            const { scroll, ...saved } = preferences.saved!;
            const next: Route = { view: 'atlas', scope: route.scope, ...saved };
            positions.current.set(routeHash(next), scroll);
            navigate({ ...clearedSelection, ...saved });
            if (routeHash(next) === key) window.scrollTo(0, scroll);
            setMobile(false);
          }}
        >
          <BookmarkCheck size={17} />
          Restore saved view
        </button>
      )}
      <div className="ax-account">
        <button onClick={() => navigate({ ...clearedSelection, view: 'guide', section: 'operations' })}>
          <BookOpen size={17} />
          Product guide
        </button>
      </div>
    </>
  );
  return (
    <div className={'atlas-shell' + (collapsed ? ' ax-closed' : '')}>
      <a
        className="skip-link"
        href="#atlas-main"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="ax-rail">{sidebar}</aside>
      {mobile && (
        <Dialog title="Product navigation" busy={false} close={() => setMobile(false)}>
          <div className="ax-rail ax-mobile">{sidebar}</div>
        </Dialog>
      )}
      <div className="ax-body">
        <header className="ax-top">
          <button
            className="ax-plain"
            aria-label="Toggle navigation"
            onClick={() => {
              if (window.matchMedia('(max-width: 900px)').matches) setMobile(true);
              else setCollapsed(!collapsed);
            }}
          >
            <PanelLeft size={18} />
          </button>
          <div className="ax-crumb">
            <button onClick={() => go(section)}>{title}</button>
            <ChevronRight size={14} />
            <strong>{data?.detail?.card.area || workspaceName(route.scope!.product)}</strong>
          </div>
          <GlobalSearch path={path} navigate={navigate} />
          {canUseAgent&&<button
            className="ax-btn"
            onClick={() => navigate({ ...clearedSelection, section: 'tasks', id: route.id })}
            aria-label="Add agent task"
          >
            <Bot size={17} />
            <span>Agent task</span>
          </button>}
        </header>
        <main ref={main} id="atlas-main" tabIndex={-1} className="atlas-content">
          {notice && (
            <div className="ax-notice ax-saved" role="status">
              {notice}
            </div>
          )}
          {section==='tasks'&&!canUseAgent?<p>Agent briefs require agent or owner access.</p>:tool ? (
            <WorkspaceTools key={section} path={path} owner={owner} route={route} navigate={navigate} />
          ) : error ? (
            <div>
              <Failure message={error} />
              <div className="ax-actions">
                <button className="ax-btn" onClick={retry}>
                  <RefreshCw size={16} />
                  Retry
                </button>
                <button className="ax-btn" onClick={() => go(section)}>
                  Return to first page
                </button>
              </div>
            </div>
          ) : !data || !preferences ? (
            <p role="status">Loading product records…</p>
          ) : data.detail ? (
            <Detail {...{ data, route, navigate, pin, owner, retry }} pinned={preferences.pins.includes(route.id!)} />
          ) : data.list ? (
            <Directory
              {...{ data, route, title, preferences, pin, owner, retry }}
              navigate={(changes, replace) => {
                if (changes.id) lastResult.current.set(key, changes.id);
                navigate(changes, replace);
              }}
              save={() => {
                store(
                  {
                    ...preferences,
                    saved: { section, query: route.query, facets: route.facets, cursor: route.cursor, scroll: window.scrollY },
                  },
                  'Saved in this browser. Choose Restore saved view in the navigation to return.'
                );
              }}
              reset={() => {
                store(empty, 'Removed pins and saved view for this product.');
              }}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}

export function Pin({ pinned, toggle, title }: { pinned: boolean; toggle: () => void; title: string }) {
  return (
    <button
      type="button"
      className="ax-plain ax-pin"
      aria-pressed={pinned}
      aria-label={(pinned ? 'Unpin ' : 'Pin ') + title}
      title={pinned ? 'Remove pin' : 'Pin this record'}
      onClick={toggle}
    >
      {pinned ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
    </button>
  );
}
function Directory({
  route,
  navigate,
  data,
  title,
  preferences,
  save,
  pin,
  reset,
  owner,
  retry,
}: Controls & {
  data: Projection;
  title: string;
  preferences: Preferences;
  save: () => void;
  pin: (id: string) => void;
  reset: () => void;
  owner: boolean;
  retry: () => void;
}) {
  const list = data.list!;
  const { cards, facets, totals, total, offset, next, prev } = list;
  const [filters, setFilters] = useState<boolean>();
  const [query, setQuery] = useState(route.query || '');
  const selected = route.facets ?? {};
  const setFacet = (name: string, value?: string) => {
    const facets = { ...selected };
    if (value) facets[name] = value;
    else delete facets[name];
    navigate({ facets, cursor: undefined });
  };
  const clear = () => navigate({ ...clearedSelection, section: route.section });
  const component = selected.component;
  const features = (route.section || 'features') === 'features';
  const directory = features && !component;
  const showFilter = filters ?? Object.keys(selected).some((key) => !['area', 'linked'].includes(key));
  const choices = Object.entries({
    area: 'Business area',
    actor: 'Actor',
    component: 'Shared code',
    expectation: 'Expected result',
    risk: 'Risk',
    kind: 'Record type',
  });
  const count = (n: number | undefined) => Number(n || 0).toLocaleString();
  const areas = facets.area ?? [];
  const heading = component ? facets.component?.find((f) => f.value === component)?.label || component : title;
  return (
    <>
      <div className="ax-heading">
        <div>
          <h1>{heading}</h1>
          <p>
            {component
              ? 'Callers grouped by the requirement linked to this use. Unmapped uses remain unknown.'
              : directory
                ? count(totals.feature) +
                  ' features · ' +
                  count(totals['business-rule']) +
                  ' business rules · ' +
                  count(areas.length) +
                  ' areas in view'
                : count(total) + ' matching records'}
          </p>
        </div>
        <div className="ax-actions">
          {route.section === 'work' && (
            <button className="ax-btn" onClick={() => navigate({ ...clearedSelection, view: 'guide', section: 'work' })}>
              <ListTodo size={16} /> To-dos by feature
            </button>
          )}
          <button className="ax-btn" onClick={save}>
            <Bookmark size={16} />
            {preferences.saved ? 'Replace saved view' : 'Save view'}
          </button>
          {owner && (
            <button className="ax-btn ax-primary" onClick={() => navigate({ ...clearedSelection, section: 'studio' })}>
              <Plus size={17} />
              New record
            </button>
          )}
        </div>
      </div>
      {data.parent && (
        <button className="ax-link" onClick={() => navigate({ id: data.parent!.id })}>
          <ArrowLeft size={16} />
          Related to {data.parent.title}
        </button>
      )}
      {component && (
        <div className="ax-actions">
          <button className="ax-link" onClick={() => navigate({ id: component })}>
            <Code2 size={16} />
            Inspect shared code
          </button>
          <button className="ax-link" onClick={() => navigate({ ...clearedSelection, section: 'cases', id: component })}>
            Investigate missing callers <ArrowRight size={14} />
          </button>
        </div>
      )}
      <form
        className="ax-filterbar"
        onSubmit={(e) => {
          e.preventDefault();
          navigate({ query: query.trim(), cursor: undefined });
        }}
      >
        <label>
          <Search size={18} />
          <input
            type="search"
            value={query}
            maxLength={160}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search results"
            placeholder="Find a record, rule, route, file or shared method"
          />
          {query && (
            <button className="ax-plain" aria-label="Run search">
              <ArrowRight size={17} />
            </button>
          )}
        </label>
        <button type="button" className="ax-btn" aria-expanded={showFilter} onClick={() => setFilters(!showFilter)}>
          <SlidersHorizontal size={16} />
          Filters
        </button>
      </form>
      {showFilter && (
        <div className="ax-actions ax-filters">
          {choices.map(([id, name]) =>
            facets[id]?.length || selected[id] ? (
              <label key={id}>
                {name}
                <select value={selected[id] || ''} onChange={(e) => setFacet(id, e.target.value)}>
                  <option value="">All</option>
                  {selected[id] && !facets[id]?.some((f) => f.value === selected[id]) && (
                    <option value={selected[id]}>{selected[id]}</option>
                  )}
                  {facets[id]?.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label} ({f.count})
                    </option>
                  ))}
                </select>
              </label>
            ) : null
          )}
        </div>
      )}
      <div className="ax-actions ax-chips">
        {(route.query || Object.keys(selected).length > 0) && (
          <button className="ax-btn" onClick={clear}>
            <X size={14} />
            Clear all
          </button>
        )}
        {Object.entries(selected).map(([k, v]) => (
          <button key={k} className="ax-chip" aria-label={'Clear ' + k + ' filter ' + v} onClick={() => setFacet(k)}>
            {facets[k]?.find((f) => f.value === v)?.label || v}
            <X size={14} />
          </button>
        ))}
        {facets.expectation?.map((f) => (
          <button
            className="ax-chip"
            key={f.value}
            aria-pressed={selected.expectation === f.value}
            onClick={() => setFacet('expectation', selected.expectation === f.value ? undefined : f.value)}
          >
            {f.label} · {f.count}
          </button>
        ))}
        {list.facets_limited && <small>First 100 choices per filter. Narrow your search to see more.</small>}
      </div>
      <div className={'ax-directory' + (areas.length > 1 ? ' ax-with-areas' : '')}>
        {areas.length > 1 && (
          <nav aria-label="Business areas" className="ax-areas">
            <strong>Business areas</strong>
            <button aria-pressed={!selected.area} onClick={() => setFacet('area')}>
              All areas
            </button>
            {areas.map((a) => (
              <button key={a.value} aria-pressed={selected.area === a.value} onClick={() => setFacet('area', a.value)}>
                {a.label}
                <small>{a.count}</small>
              </button>
            ))}
          </nav>
        )}
        <div>
          <h2 aria-live="polite">
            {selected.area || 'All areas'} <span className="ax-pill">{count(total)}</span>
          </h2>
          <div className="ax-card">
            {cards.length ? (
              <>
                {cards.map((item) => (
                  <div className="ax-row" key={item.id}>
                    <button className="ax-result" data-atlas-id={item.id} onClick={() => navigate({ id: item.id })}>
                      <span className="ax-icon">{item.kind === 'feature' ? <Boxes size={18} /> : <Layers size={17} />}</span>
                      <span>
                        <strong>{item.title}</strong>
                        <small>{[item.key, item.area, item.actor, item.reason].filter(Boolean).join(' · ')}</small>
                        {item.release && <span className="ax-expected">{item.release}</span>}
                        {item.expectation && (
                          <span className="ax-expected">
                            <b>{item.expectation}</b> {item.requirement}
                          </span>
                        )}
                        {!directory && !component && item.summary && <span className="ax-expected">{item.summary}</span>}
                      </span>
                      {directory && (
                        <small className="ax-stats">
                          {item.rules} rules · {item.components} shared
                        </small>
                      )}
                      {(item.risk || item.status) && (
                        <span className={'ax-pill' + (item.risk ? ' ax-warn' : '')}>{item.risk || item.status}</span>
                      )}
                      <ChevronRight size={16} />
                    </button>
                    <Pin pinned={preferences.pins.includes(item.id)} title={item.title} toggle={() => pin(item.id)} />
                  </div>
                ))}
                <div className="ax-pager">
                  <small>
                    {offset + 1}–{offset + cards.length} of {count(total)}
                  </small>
                  <button className="ax-link" onClick={save}>
                    <Bookmark size={15} /> Save current position
                  </button>
                  <button
                    className="ax-btn"
                    aria-label="Previous page"
                    disabled={!prev}
                    onClick={() => navigate({ cursor: prev! })}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <button className="ax-btn" aria-label="Next page" disabled={!next} onClick={() => navigate({ cursor: next! })}>
                    <ArrowRight size={16} />
                  </button>
                </div>
              </>
            ) : (
              <div className="ax-pad">
                <h3>No matching records</h3>
                <p>
                  {route.section === 'pins'
                    ? 'Pin a record from its title or search results.'
                    : 'Try another phrase, clear a filter or check for unmapped records.'}
                </p>
                <button className="ax-link" onClick={clear}>
                  Clear search and filters
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <footer className="ax-footer">
        <small>
          Snapshot {data.capture.slice(0, 10)} · {data.access}
        </small>
        <button className="ax-link" onClick={retry}>
          <RefreshCw size={15} />
          Reload
        </button>
        {route.section === 'pins' && (
          <button className="ax-link" onClick={reset}>
            Clear pins and saved view
          </button>
        )}
      </footer>
    </>
  );
}
