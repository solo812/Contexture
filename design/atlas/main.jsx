import { createRoot } from 'react-dom/client';
import { D } from './data.mjs';
import { northProjection, resolveLibrary, dateCT } from './model.mjs';
import { Sequence } from './diagrams.jsx';
import { Visit, CaseFlow } from './workflow.jsx';
import {
  library,
  inFD,
  extraPages,
  FDNav,
  StudioHome,
  SwitchProduct,
  FindFD,
  Entry,
  EvidenceBadge,
  NewRecord,
  RecordActions,
  RecordList,
  ScopedCards,
  ChangeLog,
  Criteria,
} from './studio.jsx';
import { createContext, useMemo, useState, useEffect, useContext, useRef } from 'react';
import {
  Search,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronLeft,
  ArrowRight,
  ArrowUpRight,
  GitBranch,
  GitPullRequest,
  GitCommitHorizontal,
  History,
  BookOpen,
  Blocks,
  Layers3,
  Settings2,
  Check,
  X,
  Bug,
  CircleCheck,
  CircleAlert,
  TriangleAlert,
  CircleDashed,
  Plus,
  Sparkles,
  AppWindow,
  Database,
  CodeXml,
  Server,
  Route,
  List,
  Network,
  Workflow,
  PanelsTopLeft,
  TestTubeDiagonal,
  Inbox,
  Braces,
  Pin,
  SlidersHorizontal,
  Send,
  FileCode2,
  Clock3,
  Users,
  Copy,
  Download,
  Play,
  Pause,
  ArrowLeft,
  Scan,
  Settings,
  RotateCcw,
  Maximize2,
  ArrowUp,
  Package,
  Bookmark,
  CreditCard,
  Eye,
  SquareTerminal,
  Scale,
  Pencil,
  Save,
  Info,
  Library,
  Monitor,
  Mail,
  CircleX,
  Bot,
} from 'lucide-react';
import Prism from 'prismjs';
import 'prismjs/components/prism-csharp';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-json';
import { Mark, North, Art, ProductArt } from './art.jsx';

const { workspace: W, nodes } = D;
let ops, rules, tests, issues, currentRecords;
const find = (items, id) => items.find((x) => x.id === id);
const getOp = (id) => find(ops, id) || ops[0];
const usedBy = (id) =>
  ops.filter(
    (o) =>
      o.path.includes(id) ||
      o.alternate?.path.includes(id) ||
      (id === 'panel' && o.id === 'return') ||
      (id === 'returns' && o.id === 'refund'),
  );
const opTests = (o) =>
  tests.filter((t) =>
    o.tests ? o.tests.includes(t.id) : o.rules.includes(t.rule) || (!t.rule && o.path.includes(t.node)),
  );
const opIssues = (o) => issues.filter((i) => opTests(o).some((t) => t.id === i.test));
const layers = ['Frontend', 'API endpoint', 'Business logic', 'Database', 'Background job'];
const layerIcons = [AppWindow, Server, Workflow, Database, Clock3];
const colors = ['blue', 'purple', 'amber', 'green', 'coral'];
const tabs = {
  overview: 'Overview',
  rules: 'Business rules',
  code: 'Implementation',
  tests: 'Tests',
  notes: 'Work & notes',
  docs: 'Documents',
  history: 'History',
};
const sections = [
  ['catalog', 'Feature explorer', Blocks],
  ['decisions', 'Rules & decisions', Scale],
  ['sources', 'Code explorer', CodeXml],
  ['coverage', 'Test cases', TestTubeDiagonal],
  ['issues', 'Gaps & bugs', CircleAlert],
  ['work', 'Work & notes', List],
  ['documents', 'Documents', BookOpen],
  ['journal', 'Change history', History],
  ['review', 'Review inbox', Inbox],
  ['memory', 'Agent memory', Bot],
  ['index', 'Indexing', Layers3],
  ['app', 'Example app', PanelsTopLeft],
  ['research', 'Design research', BookOpen],
  ['settings', 'Settings', Settings],
];
const nameOf = (id) => sections.find((s) => s[0] === id)?.[1] || tabs[id] || extraPages[id];
const U = createContext(null);
const useApp = () => useContext(U);
const json = (x) => JSON.stringify(x, null, 2);
const key = 'contexture:atlas:sample:1';
const initial = {
  cycle: null,
  edits: {},
  changes: [],
  views: [],
  fdPins: ['F001', 'F063'],
  requests: D.proposals,
  notes: {},
  pins: ['refund', 'cancel', 'invite'],
  decisions: {},
  host: 'Docker',
  port: '4781',
  enabled: true,
  paused: false,
};
function restore() {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return initial;
  }
}
function parse() {
  const [page, query] = (location.hash.slice(1) || document.documentElement.dataset.start || '').split('?');
  return {
    page: nameOf(page) || page === 'search' ? page : 'overview',
    ...Object.fromEntries(new URLSearchParams(query)),
  };
}
function url(page, params) {
  return (
    '#' + page + '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))
  );
}
function download(obj, file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json(obj)], { type: 'application/json' }));
  a.download = file + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
}
function tag(s) {
  return s === 'Passed' || s === 'Approved' || s === 'Reviewed' || s === 'Accepted'
    ? 'green'
    : s === 'Bug' || s === 'Failed' || s === 'Conflict'
      ? 'red'
      : s === 'Test gap' || s === 'Gap' || s === 'Review' || s === 'Stale'
        ? 'amber'
        : s === 'Draft'
          ? 'purple'
          : 'gray';
}
function Badge({ children, tone = tag(children), dot = false }) {
  return (
    <span className={'badge ' + tone}>
      {dot && <i />}
      {children}
    </span>
  );
}
function Icon({ as: Icon, tone = 'gray' }) {
  return (
    <span className={'tile ' + tone}>
      <Icon />
    </span>
  );
}
function Btn({ icon: Icon, children, kind = '', ...p }) {
  return (
    <button className={'btn ' + kind + (!children ? ' square' : '')} {...p}>
      {Icon && <Icon />}
      {children}
    </button>
  );
}
function Section({ title, action, children, cls = '' }) {
  return (
    <section className={'box ' + cls}>
      <div className="sect">
        <h3>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
function Row({ icon: Icon, tone, title, sub, right, onClick, children, active = false }) {
  return (
    <button className="row" aria-current={active ? 'step' : undefined} onClick={onClick}>
      {Icon && <IconTile as={Icon} tone={tone} />}
      <span className="grow">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
        {children}
      </span>
      {right}
      <ChevronRight className="chev" />
    </button>
  );
}
const IconTile = Icon;
function PageHead({ title, desc, children }) {
  return (
    <div className="head">
      <div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
function Empty({ children }) {
  return <div className="empty">{children}</div>;
}
function Seg({ value, values, set, label }) {
  return (
    <div className="seg" aria-label={label}>
      {values.map(([k, t, I]) => (
        <button key={k} aria-pressed={value === k} onClick={() => set(k)}>
          {I && <I />}
          {t}
        </button>
      ))}
    </div>
  );
}
function Heading({ children }) {
  return <h4>{children}</h4>;
}
function App() {
  const [route, setRoute] = useState(parse),
    [state, set] = useState(restore),
    [stack, push] = useState([]),
    [message, say] = useState(''),
    [menu, mobile] = useState(false),
    [compact, collapse] = useState(false);
  const toast = useRef();
  const snapshot = useMemo(() => resolveLibrary(library, state), [state]);
  currentRecords = snapshot;
  ({ ops, rules, tests, issues } = useMemo(() => northProjection(D, snapshot), [snapshot]));
  const op = getOp(route.op),
    page = route.page;
  function tip(s) {
    say(s);
    clearTimeout(toast.current);
    toast.current = setTimeout(() => say(''), 2600);
  }
  function save(change) {
    const next = { ...state, ...change };
    set(next);
    try {
      localStorage.setItem(key, json(next));
    } catch {
      tip('This browser keeps changes only until reload.');
    }
  }
  function open(kind, id, props = {}) {
    push((prev) => [...prev, { kind, id, ...props }]);
    mobile(false);
  }
  const close = () => push((s) => s.slice(0, -1));
  function go(page, params = {}) {
    push([]);
    mobile(false);
    location.hash = url(page, { op: op.id, ...params });
    window.scrollTo(0, 0);
  }
  function replace(page, params) {
    const h = url(page, { op: op.id, ...params });
    history.replaceState(null, '', h);
    setRoute(parse());
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      tip('Copied to clipboard');
    } catch {
      open('copy', null, { value: text });
    }
  }
  useEffect(() => {
    const change = () => {
      setRoute(parse());
      mobile(false);
      push([]);
      window.scrollTo(0, 0);
    };
    const hot = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open('find');
      }
      if (e.key === 'Escape') mobile(false);
    };
    window.addEventListener('hashchange', change);
    window.addEventListener('keydown', hot);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('keydown', hot);
    };
  }, []);
  useEffect(() => {
    document.title =
      (page === 'visit' ? 'Service visit · FD Maintain' : tabs[page] ? op.title : nameOf(page) || 'Search') +
      ' · Contexture';
  }, [page, op]);
  const props = {
    records: snapshot,
    op,
    page,
    route,
    state,
    save,
    open,
    close,
    go,
    replace,
    copy,
    tip,
    menu,
    mobile,
    compact,
    collapse,
  };
  return (
    <U.Provider value={props}>
      {page === 'visit' ? (
        <Visit key={route.try || 'visit'} />
      ) : page === 'case' ? (
        <CaseFlow />
      ) : page === 'app' ? (
        <Example />
      ) : (
        <div className={'shell ' + (menu ? 'shown ' : '') + (compact ? 'compact' : '')}>
          {menu && <button className="scrim" aria-label="Close menu" onClick={() => mobile(false)} />}
          <Side />
          <div className="body">
            <header className="topbar">
              <Btn
                icon={PanelLeft}
                kind="ghost"
                aria-label="Toggle sidebar"
                onClick={() => (innerWidth < 961 ? mobile(!menu) : collapse(!compact))}
              />
              <div className="crumb">
                {tabs[page] ? (
                  <>
                    <button onClick={() => go('catalog')}>Features</button>
                    <ChevronRight />
                    <button onClick={() => go('catalog', { area: op.area })}>{op.area}</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => go(inFD(page) ? 'fd' : 'catalog')}>
                      {inFD(page) ? 'FD Maintain' : 'Northstar'}
                    </button>
                    <ChevronRight />
                    <b>{nameOf(page) || 'Search'}</b>
                  </>
                )}
              </div>
              <div className="grow" />
              <button className="search" onClick={() => open('find')}>
                <Search />
                <span>Search everything</span>
                <kbd>⌘ K</kbd>
              </button>
              {inFD(page) ? (
                <Btn
                  icon={Braces}
                  onClick={() =>
                    go('feature', { fid: route.fid || state.fdPins?.[0] || 'F001', persona: 'AI agent' })
                  }
                >
                  Agent view
                </Btn>
              ) : (
                <Btn icon={Sparkles} kind="ask" onClick={() => open('ask')}>
                  Ask Contexture
                </Btn>
              )}
            </header>
            <main key={page + op.id + (route.fid || '') + (route.persona || '')}>
              {extraPages[page] ? (
                <StudioHome />
              ) : tabs[page] ? (
                <Operation />
              ) : page === 'catalog' || page === 'search' ? (
                <SearchPage all={page === 'search'} />
              ) : page === 'memory' ? (
                <Memory />
              ) : page === 'review' ? (
                <Reviews />
              ) : page === 'index' ? (
                <Indexing />
              ) : page === 'settings' ? (
                <Setup />
              ) : page === 'research' ? (
                <Research />
              ) : (
                <LibraryPage />
              )}
            </main>
          </div>
        </div>
      )}
      {stack.map((entry, i) => (
        <Drawer key={i + entry.kind} entry={entry} prior={i > 0} />
      ))}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
    </U.Provider>
  );
}
function Side() {
  const { page, op, state, open, go, mobile } = useApp();
  const item = ([id, name, I]) => (
    <button
      key={id}
      className={'nav ' + (id === page || (id === 'catalog' && tabs[page]) ? 'active' : '')}
      onClick={() => go(id, id === 'app' ? { op: 'refund', place: 'submit' } : {})}
    >
      <I />
      {name}
      {id === 'issues' && <em>{issues.length}</em>}
      {id === 'review' && (
        <em>{state.requests.filter((r) => !['Accepted', 'Returned'].includes(r.status)).length}</em>
      )}
      {id === 'app' && <ArrowUpRight className="end" />}
      {id === 'index' && <i className={'signal ' + (state.paused ? 'paused' : '')} />}
    </button>
  );
  return (
    <aside className="sidebar">
      <div className="brand">
        <Mark />
        Contexture
        <Btn kind="ghost phone" icon={X} aria-label="Close sidebar" onClick={() => mobile(false)} />
      </div>
      <button className="workspace" onClick={() => open('workspace')}>
        {inFD(page) ? <Icon as={Layers3} tone="coral" /> : <North />}
        <span className="grow">
          <strong>{inFD(page) ? 'FD Maintain' : 'Northstar'}</strong>
          <small>{inFD(page) ? 'Scale demo' : 'Commerce'}</small>
        </span>
        <ChevronsUpDown />
      </button>
      {inFD(page) ? (
        <FDNav />
      ) : (
        <>
          <button className="switchfd" onClick={() => go('fd')}>
            <Layers3 />
            FD Maintain <span>300</span>
            <ArrowUpRight />
          </button>
          <div className="navgroup">{sections.slice(0, 5).map(item)}</div>
          <div className="navgroup">
            <h5>Workspace</h5>
            {sections.slice(5, 11).map(item)}
          </div>
          <div className="navgroup pins">
            <h5>Pinned</h5>
            {state.pins.map((id) => (
              <button
                key={id}
                className={'nav ' + (tabs[page] && op.id === id ? 'current' : '')}
                onClick={() => go('overview', { op: id })}
              >
                <span className={'dot ' + colors[ops.findIndex((o) => o.id === id) % 5]} />
                {getOp(id).title}
              </button>
            ))}
          </div>
          <div className="push" />
          <div className="navgroup foot">{sections.slice(11).map(item)}</div>
        </>
      )}
      <button className="profile" onClick={() => open('workspace')}>
        <span className="avatar">AM</span>
        <span className="grow">
          <strong>{W.owner}</strong>
          <small>{W.actor}</small>
        </span>
        <Badge>Demo</Badge>
      </button>
    </aside>
  );
}
function Operation() {
  const { page, op, state, save, go, open } = useApp();
  const pinned = state.pins.includes(op.id);
  return (
    <>
      <PageHead
        title={
          <>
            {op.title}{' '}
            <button
              className={'bookmark ' + (pinned ? 'on' : '')}
              title={pinned ? 'Unpin operation' : 'Pin operation'}
              onClick={() =>
                save({ pins: pinned ? state.pins.filter((p) => p !== op.id) : [...state.pins, op.id] })
              }
            >
              <Bookmark />
            </button>
          </>
        }
        desc={op.summary}
      >
        {op.id === 'refund' && (
          <Btn icon={AppWindow} onClick={() => go('app', { place: 'submit' })}>
            Open in app
            <ArrowUpRight />
          </Btn>
        )}
        <Btn kind="primary" icon={Plus} onClick={() => open('request')}>
          Request change
        </Btn>
      </PageHead>
      <div className="tabs">
        <nav>
          {Object.entries(tabs).map(([id, t]) => (
            <button key={id} aria-current={id === page ? 'page' : undefined} onClick={() => go(id)}>
              {t}
              {id === 'rules' && <em>{op.rules.length}</em>}
              {id === 'tests' && <em>{opTests(op).length}</em>}
            </button>
          ))}
        </nav>
        <button className="revision" onClick={() => open('workspace')}>
          <GitBranch />
          {W.ref} <b>·</b> {W.revision}
          <ChevronDown />
        </button>
      </div>
      {page === 'overview' ? (
        <Overview />
      ) : page === 'notes' || page === 'docs' ? (
        <RecordList feature={op} allowed={page === 'docs' ? ['Document'] : undefined} />
      ) : page === 'rules' ? (
        <Section title="Business rules" action={<NewRecord scope={op.id} kind="Rule" />}>
          {op.rules
            .filter((id) => find(rules, id))
            .map((id) => (
              <RuleRow key={id} id={id} full />
            ))}
        </Section>
      ) : page === 'code' ? (
        <Implementation />
      ) : page === 'history' ? (
        <HistoryPage />
      ) : (
        <TestPage list={opTests(op)} />
      )}
    </>
  );
}
function MapView({ large = false, initialBranch = false }) {
  const { op, open } = useApp();
  const [view, mode] = useState('map'),
    [alternate, branch] = useState(initialBranch);
  const path = alternate ? op.alternate.path : op.path;
  return (
    <section className={'box map ' + (large ? 'big' : '')}>
      <div className="sect">
        <h3>Execution path</h3>
        {op.alternate && (
          <select
            aria-label="Execution branch"
            value={String(alternate)}
            onChange={(e) => branch(e.target.value === 'true')}
          >
            <option value="false">{op.id === 'refund' ? 'Standard refund' : 'Standard return'}</option>
            <option value="true">{op.alternate.name}</option>
          </select>
        )}
        <div className="grow" />
        <Seg
          value={view}
          set={mode}
          values={[
            ['map', 'Map', Network],
            ['sequence', 'Mermaid', Workflow],
            ['list', 'List', List],
          ]}
          label="Path view"
        />
        {!large && (
          <Btn
            icon={Maximize2}
            kind="ghost"
            aria-label="Expand map"
            onClick={() => open('map', null, { alternate })}
          />
        )}
      </div>
      {view === 'map' ? (
        <div className="diagram">
          {path.map((id, i) => {
            const n = nodes[id];
            return (
              <button key={id} className="stage" onClick={() => open('node', id)}>
                <span className="illustration">
                  <Art layer={n.layer} />
                  {id === 'policy' && (
                    <span className="marker" title="Implementation differs from the rule">
                      !
                    </span>
                  )}
                </span>
                <strong>{n.title}</strong>
                <small>{layers[n.layer]}</small>
                {i < path.length - 1 && (
                  <span className={'edge ' + (i === 3 ? 'async' : '')}>
                    <i />
                    <ChevronRight />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : view === 'sequence' ? (
        <Sequence feature={op} alternate={alternate} expanded={large} />
      ) : (
        <NodeRows path={path} />
      )}
      <div className="mapfoot">
        <span>
          <Route />
          Source analysis
        </span>
        <span className="lineSample" />
        Direct call
        <span className="lineSample dash" />
        Async event
        <button className="textlink" onClick={() => open('impact')}>
          View impact <ArrowRight />
        </button>
      </div>
    </section>
  );
}
function RuleRow({ id, full = false }) {
  const { open, state } = useApp();
  const r = find(rules, id),
    edit = state.decisions[id];
  if (!r) return <Empty>Rule {id} removed · See Change history</Empty>;
  return (
    <Row
      icon={Scale}
      tone="neutral"
      title={edit?.text || r.text}
      sub={full ? r.id + ' · ' + r.by + ' · ' + r.source : null}
      right={
        edit || r.modified ? (
          <Badge tone="amber">{r.status === 'Approved' ? 'Recheck' : r.status}</Badge>
        ) : id === 'R-42' ? (
          <Badge tone="amber" dot>
            Mismatch
          </Badge>
        ) : full ? (
          <span className="statepair">
            <Badge tone="gray">{r.status}</Badge>
            <EvidenceBadge id={id} />
          </span>
        ) : (
          <EvidenceBadge id={id} />
        )
      }
      onClick={() => open('rule', id)}
    />
  );
}
function IssueRow({ item: i, full }) {
  const { open } = useApp();
  return (
    <Row
      icon={i.type === 'Bug' ? Bug : CircleDashed}
      tone={tag(i.type)}
      title={i.title}
      sub={full ? i.detail : null}
      right={<Badge>{i.type}</Badge>}
      onClick={() => open('issue', i.id)}
    />
  );
}
function Overview() {
  const { op, go, open } = useApp();
  const problems = opIssues(op);
  return (
    <>
      <MapView />
      <div className="split overview">
        <Section
          title={
            <>
              Business rules <em>{op.rules.length}</em>
            </>
          }
          action={
            <button className="textlink" onClick={() => go('rules')}>
              View all <ArrowRight />
            </button>
          }
        >
          {op.rules.map((id) => (
            <RuleRow id={id} key={id} />
          ))}
        </Section>
        <div className="stack">
          <Section
            title="Test coverage"
            action={
              <button className="textlink" onClick={() => go('tests')}>
                View tests <ArrowRight />
              </button>
            }
          >
            <Coverage list={opTests(op)} />
          </Section>
          <Section
            title={
              <>
                Needs attention <em>{problems.length}</em>
              </>
            }
            action={
              <button className="textlink" onClick={() => go('issues', { scope: op.id })}>
                View all <ArrowRight />
              </button>
            }
          >
            {problems.length ? (
              problems.map((i) => <IssueRow key={i.id} item={i} />)
            ) : (
              <Empty>No open bugs or test gaps in this sample.</Empty>
            )}
          </Section>
        </div>
      </div>
      <ScopedCards feature={op} />
      <div className="meta">
        <span>
          <Users />
          {op.owner}
        </span>
        <span>
          <GitCommitHorizontal />
          Indexed {W.captured}
        </span>
        <button className="textlink" onClick={() => go('memory')}>
          <Braces />
          Agent brief
        </button>
        <button className="textlink" onClick={() => open('customer')}>
          <Eye />
          Customer view
        </button>
      </div>
    </>
  );
}

function NodeRows({ path, onPick, current }) {
  const { open } = useApp();
  return path.map((id) => {
    const n = nodes[id];
    return (
      <Row
        key={id}
        active={id === current}
        icon={layerIcons[n.layer]}
        tone={colors[n.layer]}
        title={n.title}
        sub={n.symbol}
        right={id === 'policy' ? <Badge tone="amber">Mismatch</Badge> : null}
        onClick={() => (onPick ? onPick(id) : open('node', id))}
      />
    );
  });
}
function Source({ file, line = 1, code }) {
  const { copy } = useApp();
  const lang = file.endsWith('.py')
    ? 'python'
    : file.endsWith('.cs')
      ? 'csharp'
      : file.endsWith('.json')
        ? 'json'
        : 'javascript';
  return (
    <div className="source">
      <div>
        <FileCode2 />
        {file}
        <Btn type="button" icon={Copy} aria-label="Copy code" kind="ghost" onClick={() => copy(code)} />
      </div>
      <pre>
        {code.split('\n').map((s, i) => (
          <div key={i} className={s.includes('>= 50000') ? 'suspect' : ''}>
            <i>{line + i}</i>
            <code dangerouslySetInnerHTML={{ __html: Prism.highlight(s, Prism.languages[lang], lang) }} />
          </div>
        ))}
      </pre>
    </div>
  );
}
function Implementation() {
  const { op, open, route, replace } = useApp();
  const ids = [...new Set([...op.path, ...(op.alternate?.path || [])])];
  const id = ids.includes(route.node) ? route.node : ids[0];
  const panel = useRef(null);
  function pick(node) {
    replace('code', { node });
    if (innerWidth <= 780) panel.current?.scrollIntoView({ block: 'start' });
  }
  const renderPath = (path) => <NodeRows current={id} path={path} onPick={pick} />;
  return (
    <div className="columns">
      <Section title="Call path">
        {op.alternate ? (
          <>
            {renderPath(op.path.slice(0, 3))}
            <div className="branch">If approved</div>
            {renderPath(op.path.slice(3))}
            <div className="branch">If approval is required</div>
            {renderPath(op.alternate.path.slice(3))}
          </>
        ) : (
          renderPath(ids)
        )}
      </Section>
      <section className="stack" ref={panel}>
        <NodeDetail id={id} />
        <Btn icon={Network} onClick={() => open('impact')}>
          Explore affected paths
        </Btn>
      </section>
    </div>
  );
}
function Usages({ id }) {
  const { go, op } = useApp();
  const n = nodes[id];
  return (
    <Section
      title={
        <>
          Where used <em>{n.uses.length}</em>
        </>
      }
    >
      {n.uses.map((u, i) => {
        const o = usedBy(id)[i] || op;
        return (
          <Row
            key={u}
            title={u}
            sub={o.title + ' · ' + o.roles.join(', ')}
            onClick={() =>
              go('code', {
                op: o.id,
                node:
                  o.id === 'return' && id === 'panel'
                    ? 'returns'
                    : o.id === 'refund' && id === 'returns'
                      ? 'panel'
                      : id,
              })
            }
          />
        );
      })}
    </Section>
  );
}
function NodeDetail({ id }) {
  const { op, open, go } = useApp();
  const n = nodes[id],
    related = tests.filter((t) => t.node === id);
  const controlled = rules.filter((r) => r.node === id);
  return (
    <div className="stack">
      <div>
        <Badge tone={colors[n.layer]}>{layers[n.layer]}</Badge>
        <h2>{n.title}</h2>
        <p>{n.detail}</p>
      </div>
      <Source {...n} />
      <div className="byline">
        <GitBranch />
        {W.repo} · {W.revision} · Static source
      </div>
      <Usages id={id} />
      {!!controlled.length && (
        <Section title="Governing decisions">
          {controlled.map((r) => (
            <RuleRow key={r.id} id={r.id} />
          ))}
        </Section>
      )}
      <Section title="Direct test evidence">
        {related.length ? (
          related.map((t) => <TestRow key={t.id} t={t} />)
        ) : (
          <Empty>No assertions linked directly to this step.</Empty>
        )}
      </Section>
      {['panel', 'policy', 'api', 'receipt', 'review', 'ledger'].includes(id) && (
        <Btn
          icon={AppWindow}
          onClick={() =>
            go('app', {
              op: 'refund',
              side: ['panel', 'ledger'].includes(id) ? 'ui' : 'backend',
              place: {
                panel: 'form',
                ledger: 'method',
                policy: 'comparison',
                receipt: 'worker',
                review: 'queue',
                api: 'endpoint',
              }[id],
            })
          }
        >
          Inspect in example app
        </Btn>
      )}
    </div>
  );
}
function Coverage({ list }) {
  const { open } = useApp(),
    stats = ['Passed', 'Failed', 'Gap', 'Stale', 'Not run']
      .map((s) => [s, list.filter((t) => t.status === s).length])
      .filter(([, c]) => c);
  return (
    <div className="stats">
      <div className="meter">
        {list.map((t) => (
          <button
            key={t.id}
            aria-label={t.title + ' · ' + t.status}
            className={tag(t.status)}
            onClick={() => open('test', t.id)}
            title={t.title + ' · ' + t.status}
          />
        ))}
      </div>
      <div className="key">
        {stats.map(([s, c]) => (
          <span key={s}>
            <i className={'dot ' + tag(s)} />
            <b>{c}</b> {s === 'Gap' && c > 1 ? 'Gaps' : s}
          </span>
        ))}
        <span className="end">{list.length} scenarios</span>
      </div>
    </div>
  );
}
function TestRow({ t, full = false }) {
  const { open } = useApp();
  return (
    <Row
      icon={t.status === 'Passed' ? CircleCheck : t.status === 'Failed' ? CircleX : CircleDashed}
      tone={tag(t.status)}
      title={t.title}
      sub={
        full
          ? [
              t.level,
              t.rule,
              t.run
                ? 'Run #' + t.run.id + ' · ' + t.run.revision
                : t.assertion
                  ? 'Written only'
                  : 'No assertion',
            ]
              .filter(Boolean)
              .join(' · ')
          : t.level
      }
      right={<Badge>{t.status}</Badge>}
      onClick={() => open('test', t.id)}
    />
  );
}
function TestPage({ list }) {
  const app = useApp();
  const [level, filter] = useState(''),
    [status, choose] = useState('');
  const visible = list.filter((t) => (!level || t.level === level) && (!status || t.status === status));
  return (
    <div className="stack">
      <Section
        title="Scenario coverage"
        action={
          <small>
            {list.filter((t) => t.assertion).length} written ·{' '}
            {list.filter((t) => t.run?.revision === W.revision).length} run at {W.revision}
          </small>
        }
      >
        <Coverage list={list} />
      </Section>
      <Section
        title="Test evidence"
        action={
          <div className="actions">
            <NewRecord scope={app.op.id} kind="Test" />
            <Pick label="All levels" value={level} set={filter} options={list.map((t) => t.level)} />
            <Pick label="All results" value={status} set={choose} options={list.map((t) => t.status)} />
          </div>
        }
      >
        {visible.length ? (
          visible.map((t) => <TestRow key={t.id} t={t} full />)
        ) : (
          <Empty>No scenarios match these filters.</Empty>
        )}
      </Section>
      <small>
        Each segment represents one expected outcome. Line coverage and formal proofs are unavailable.
      </small>
    </div>
  );
}
function TestDetail({ id }) {
  const t = find(tests, id),
    i = issues.find((a) => a.test === id),
    { open, records } = useApp();
  if (!t) return <Entry entry={{ id }} />;
  return (
    <div className="stack">
      <RecordActions id={id} />
      <div>
        <Badge>{t.status}</Badge>
        <h2>{t.title}</h2>
        <p>
          {t.level} · {t.run ? 'Run #' + t.run.id + ' on ' + t.run.revision : 'No recorded run'}
        </p>
      </div>
      {t.needsReview && <div className="notice">{t.needsReview}. Check the expectation against this run.</div>}
      <Criteria r={records.byId.get(id)} />
      {t.assertion && <Source {...t} code={t.assertion} />}
      {i && (
        <Section title="Linked finding">
          <IssueRow item={i} />
        </Section>
      )}
      <Section title="Evidence">
        {t.rule && <RuleRow id={t.rule} />}
        <NodeRows path={[t.node]} />
      </Section>
      <Btn
        icon={Plus}
        kind="primary"
        onClick={() =>
          open('request', null, { type: 'Verify tests', test: id, title: i?.action || 'Recheck ' + t.title })
        }
      >
        Request verification
      </Btn>
    </div>
  );
}
function RuleDetail({ id }) {
  const { open, state } = useApp(),
    r = find(rules, id),
    change = state.decisions[id];
  if (!r) return <Entry entry={{ id }} />;
  return (
    <div className="stack">
      <RecordActions id={id} />
      <div>
        <Badge tone={r.status === 'Approved' ? 'green' : 'amber'} dot>
          {r.status}
        </Badge>{' '}
        <EvidenceBadge id={r.id} />
        <h2>{r.title}</h2>
        <p className="lead">{change?.text || r.text}</p>
      </div>
      <div>
        <Heading>Why this decision was made</Heading>
        <p>{change?.reason || r.why}</p>
      </div>
      <div className="note">
        <b>
          {r.id} · v{change?.version || r.version}
        </b>
        <p>
          {change ? 'Demo owner decision · ' + change.when : r.by + ' · ' + (r.modified || r.date + ', 2026')}
        </p>
        <small>{r.source}</small>
      </div>
      {id === 'R-42' && (
        <div className="notice">
          <b>Implementation mismatch</b>
          <p>A $500 refund gets held. The approved threshold permits it.</p>
          <button className="textlink" onClick={() => open('issue', 'BUG-28')}>
            Inspect failure <ArrowRight />
          </button>
        </div>
      )}
      <Section title="Implementation">
        <NodeRows path={[r.node]} />
      </Section>
      <Usages id={r.node} />
      <Section title="Expected outcomes">
        {tests
          .filter((t) => t.rule === id)
          .map((t) => (
            <TestRow t={t} key={t.id} />
          ))}
      </Section>
      <Btn
        icon={Pencil}
        kind="primary"
        onClick={() => open('request', null, { rule: id, type: 'Rule change' })}
      >
        Propose new wording
      </Btn>
    </div>
  );
}
function IssueDetail({ id }) {
  const { open } = useApp(),
    i = find(issues, id),
    t = find(tests, i?.test);
  if (!i || !t) return <Empty>Test removed · See Change history</Empty>;
  return (
    <div className="stack">
      <div>
        <Badge>{i.type}</Badge>
        <h2>{i.title}</h2>
        <p>
          {i.id} · {i.priority} priority
        </p>
      </div>
      <div>
        <Heading>{i.type === 'Bug' ? 'How to reproduce' : 'What remains unknown'}</Heading>
        <p>{i.detail}</p>
      </div>
      <div className="notice">
        <b>Suggested next step</b>
        <p>{i.action}</p>
      </div>
      <Section title="Evidence">
        <TestRow t={t} />
        <RuleRow id={t.rule} />
        <NodeRows path={[t.node]} />
      </Section>
      <Usages id={t.node} />
      <Btn
        icon={Plus}
        kind="primary"
        onClick={() =>
          open('request', null, {
            title: i.title,
            reason: i.action,
            test: t.id,
            type: i.type === 'Bug' ? 'Fix bug' : 'Verify tests',
          })
        }
      >
        Create linked request
      </Btn>
    </div>
  );
}
function HistoryPage() {
  const { op, open, state } = useApp();
  const events = [
    ...Object.entries(state.decisions).map(([id, c]) => [c.when, 'Decision', c.text, c.reason, 'Local', id]),
    ...D.timeline,
  ].filter((e) => op.rules.includes(e[5]));
  return (
    <div className="stack">
      <ChangeLog feature={op} inline />
      {op.rules.includes('R-42') && (
        <Section
          title="Approval threshold"
          action={
            <Btn icon={History} onClick={() => open('rule', 'R-42')}>
              Current rule
            </Btn>
          }
        >
          <div className="pad">
            <small>Dec 9 → Dec 10, 2026 · Owner decision</small>
            <div className="diff before">− Refunds over $250 require manager approval.</div>
            <div className="diff after">+ {find(D.rules, 'R-42').text}</div>
          </div>
        </Section>
      )}
      <Section title="History">
        <div className="timeline">
          {events.map(([when, type, title, detail, sha, rule], i) => (
            <button key={i} onClick={() => open('rule', rule)}>
              <span>
                <Badge tone={type === 'Decision' ? 'purple' : type === 'Release' ? 'green' : 'blue'}>
                  {type}
                </Badge>{' '}
                {when} · {sha}
              </span>
              <b>{title}</b>
              <p>{detail}</p>
            </button>
          ))}
          {!events.length &&
            op.rules.map((id) => {
              const r = find(rules, id);
              return (
                <button key={id} onClick={() => open('rule', id)}>
                  <span>
                    {r.date}, 2026 · {r.by}
                  </span>
                  <b>{r.title}</b>
                  <p>{r.text}</p>
                </button>
              );
            })}
        </div>
      </Section>
      <div className="byline">
        <Package />
        Last release receipt · {op.release}
      </div>
    </div>
  );
}

function Pick({ label, value, set, options }) {
  return (
    <select aria-label={label} value={value || ''} onChange={(e) => set(e.target.value)}>
      <option value="">{label}</option>
      {[...new Set(options)].sort().map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
function fuzzy(needle, hay) {
  const all = hay.toLowerCase(),
    words = all.split(/[^a-z0-9]+/);
  return needle
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every(
      (q) =>
        all.includes(q) ||
        (q.length >= 4 &&
          words.some((w) => {
            if (Math.abs(q.length - w.length) > 1) return false;
            for (let i = 0; i < q.length; i++) {
              const rest = q.slice(0, i) + q.slice(i + 1);
              if (
                rest === w ||
                rest === w.slice(0, i) + w.slice(i + 1) ||
                q === w.slice(0, i) + w.slice(i + 1) ||
                q.slice(0, i) + q[i + 1] + q[i] + q.slice(i + 2) === w
              )
                return true;
            }
            return q === w.slice(0, -1);
          })),
    );
}
const fields = {
  area: 'Functional area',
  audience: 'Audience',
  role: 'Role',
  feature: 'Feature',
  endpoint: 'Endpoint',
  screen: 'Screen',
};
const val = (o, k) => (k === 'role' ? o.roles : k === 'endpoint' ? [nodes[o.path[1]].symbol] : [o[k]]);
function records(op, all, state) {
  const out = [['overview', op.id, op.title, op.summary, Blocks, 'Operation']];
  if (!all) return out;
  const ts = opTests(op);
  return [
    ...out,
    ...currentRecords.perFeature
      .get(op.id)
      .filter((r) => !['Rule', 'Test'].includes(r.kind))
      .map((r) => ['entry', r.id, r.title, r.body, BookOpen, r.kind]),
    ...op.rules.map((id) => {
      const r = find(rules, id);
      return ['rule', id, r.title, state.decisions[id]?.text || r.text, Scale, 'Rule'];
    }),
    ...[...new Set([...op.path, ...(op.alternate?.path || [])])].map((id) => {
      const n = nodes[id];
      return ['node', id, n.title, n.symbol + ' · ' + n.file, layerIcons[n.layer], layers[n.layer]];
    }),
    ...D.constraints
      .filter((c) => c.operations.includes(op.id))
      .map((c) => ['constraint', c.id, c.title, c.body, BookOpen, c.kind]),
    ...ts.map((t) => [
      'test',
      t.id,
      t.title,
      t.level + ' · ' + t.status + ' · ' + (t.file || 'Unwritten'),
      TestTubeDiagonal,
      'Scenario',
    ]),
    ...opIssues(op).map((i) => ['issue', i.id, i.title, i.detail, Bug, i.type]),
  ];
}
function SearchPage({ all = false, popup = false }) {
  const { route, open, replace, go, state } = useApp();
  const [temp, setTemp] = useState({}),
    [shown, show] = useState(!popup);
  const current = popup ? temp : route,
    change = (diff) =>
      popup
        ? setTemp({ ...temp, ...diff })
        : replace(all ? 'search' : 'catalog', { ...current, page: undefined, ...diff });
  const q = current.q || '',
    params = Object.keys(fields);
  const filtered = ops.filter((o) => params.every((k) => !current[k] || val(o, k).includes(current[k])));
  const results = filtered
    .flatMap((o) =>
      records(o, all, state).map(([kind, id, title, sub, I, label]) => ({ kind, id, title, sub, I, label, o })),
    )
    .filter((r) => fuzzy(q, [r.title, r.sub, r.id, r.label, ...params.flatMap((k) => val(r.o, k))].join(' ')));
  const score = (r) => (r.title.toLowerCase().includes(q.toLowerCase()) ? 0 : 1);
  results.sort((a, b) =>
    current.sort === 'Title A–Z'
      ? a.title.localeCompare(b.title)
      : current.sort === 'Title Z–A'
        ? b.title.localeCompare(a.title)
        : current.sort === 'Functional area'
          ? a.o.area.localeCompare(b.o.area)
          : score(a) - score(b),
  );
  function pick(r) {
    if (!r) return;
    if (r.kind === 'overview') go('overview', { op: r.o.id });
    else open(r.kind, r.id, { scope: r.o.id });
  }
  return (
    <>
      {!popup && (
        <PageHead
          title={all ? 'Search everything' : 'Feature explorer'}
          desc={
            all
              ? 'Find a rule, symbol, screen, endpoint, test or issue across Commerce.'
              : 'Explore the outcomes people use Northstar to achieve.'
          }
        >
          <Btn icon={SlidersHorizontal} onClick={() => show(!shown)}>
            Filters
          </Btn>
        </PageHead>
      )}
      <div className="stack">
        <div className="searchline">
          <Search />
          <input
            aria-label="Search workspace"
            autoFocus={popup}
            value={q}
            placeholder="Try refund, R-42 or RefundPolicy.cs"
            onChange={(e) => change({ q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') pick(results[0]);
            }}
          />
          {q && <Btn icon={X} kind="ghost" aria-label="Clear search" onClick={() => change({ q: '' })} />}
          {popup && (
            <Btn icon={SlidersHorizontal} onClick={() => show(!shown)}>
              Filters
            </Btn>
          )}
        </div>
        {shown && (
          <div className="filtergrid">
            {params.map((k) => (
              <label key={k}>
                {fields[k]}
                <Pick
                  label={'All · ' + fields[k]}
                  value={current[k]}
                  set={(v) => change({ [k]: v })}
                  options={ops.flatMap((o) => val(o, k))}
                />
              </label>
            ))}
          </div>
        )}
        <div className="flex">
          <b>
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </b>
          <button
            className="textlink"
            onClick={() => change(Object.fromEntries([...params, 'sort'].map((k) => [k, ''])))}
          >
            Reset filters
          </button>
          <div className="grow" />
          <Pick
            label="Relevance"
            value={current.sort}
            set={(sort) => change({ sort })}
            options={['Title A–Z', 'Title Z–A', 'Functional area']}
          />
        </div>
        {popup && (
          <Btn kind="primary" onClick={() => go('search', temp)}>
            Show all results <ArrowRight />
          </Btn>
        )}
        <section className="box">
          {results.slice(0, popup ? 7 : undefined).map(({ title, sub, I, o, id, label, kind }, i) => (
            <Row
              key={o.id + kind + id}
              icon={I}
              tone={colors[ops.indexOf(o) % 5]}
              title={title}
              sub={all ? o.title + ' · ' + sub : sub}
              right={<Badge>{all ? label : o.area}</Badge>}
              onClick={() => pick(results[i])}
            />
          ))}
          {!results.length && <Empty>Nothing matches. Try fewer filters or a shorter phrase.</Empty>}
        </section>
      </div>
    </>
  );
}
function ConstraintDetail({ id }) {
  const { go } = useApp(),
    c = find(D.constraints, id);
  return (
    <div className="stack">
      <div>
        <Badge tone="purple">{c.kind}</Badge>
        <h2>{c.title}</h2>
        <p>
          {c.id} · {c.authority}
        </p>
      </div>
      <p className="lead">{c.body}</p>
      {c.trigger && <div className="note">Retrieve when · {c.trigger}</div>}
      {c.node && (
        <Section title="Linked implementation">
          <NodeRows path={[c.node]} />
        </Section>
      )}
      <Section title="Applies to">
        {c.operations.map((key) => (
          <Row
            key={key}
            title={getOp(key).title}
            sub={getOp(key).screen}
            onClick={() => go('overview', { op: key })}
          />
        ))}
      </Section>
    </div>
  );
}
function Decisions() {
  const { open } = useApp(),
    [tab, choose] = useState('Business rules');
  return (
    <div className="stack">
      <Seg
        label="Decision type"
        value={tab}
        values={['Business rules', 'Decision log', 'Architecture', 'Agent guidance'].map((k) => [k, k])}
        set={choose}
      />
      {tab === 'Decision log' ? (
        <RecordList allowed={['Decision']} />
      ) : (
        <Section title={tab}>
          {tab === 'Business rules'
            ? rules.map((r) => <RuleRow id={r.id} key={r.id} full />)
            : D.constraints
                .filter((c) => c.kind === tab)
                .map((c) => (
                  <Row
                    key={c.id}
                    icon={c.trigger ? Bot : CodeXml}
                    tone={c.trigger ? 'purple' : 'blue'}
                    title={c.title}
                    sub={c.body}
                    right={<Badge>{c.id}</Badge>}
                    onClick={() => open('constraint', c.id)}
                  />
                ))}
        </Section>
      )}
    </div>
  );
}
function LibraryPage() {
  const { page, op, route, go, open } = useApp(),
    [layer, setLayer] = useState(''),
    [query, update] = useState('');
  const list = route.scope ? opIssues(op) : issues;
  const entries = Object.entries(nodes).filter(
    ([id, n]) => (!layer || layers[n.layer] === layer) && fuzzy(query, n.title + ' ' + n.symbol + ' ' + n.file),
  );
  return (
    <>
      <PageHead
        title={nameOf(page)}
        desc={
          {
            decisions: 'See what owners agreed to, why, and where the code differs.',
            coverage: 'Compare written assertions and test results across all six sample operations.',
            sources: 'Follow a source reference back to the people and operations that use it.',
            issues: 'Separate reproducible defects from outcomes that still need evidence.',
          }[page]
        }
      >
        {route.scope && (
          <Btn onClick={() => go('issues')}>
            {op.title}
            <X />
          </Btn>
        )}
        {page === 'decisions' && <NewRecord kind="Rule" scope={op.id} />}
      </PageHead>
      {page === 'coverage' ? (
        <TestPage list={tests} />
      ) : page === 'decisions' ? (
        <Decisions />
      ) : page === 'sources' ? (
        <div className="stack">
          <div className="flex">
            <div className="searchline grow">
              <Search />
              <input
                value={query}
                onChange={(e) => update(e.target.value)}
                placeholder="File, method or endpoint"
                aria-label="Find code"
              />
            </div>
            <Pick label="All layers" value={layer} set={setLayer} options={layers} />
          </div>
          <section className="box">
            {entries.map(([id, n]) => (
              <Row
                key={id}
                icon={layerIcons[n.layer]}
                tone={colors[n.layer]}
                title={n.title}
                sub={n.file + ' · ' + n.symbol}
                right={<Badge>{n.uses.length + ' uses'}</Badge>}
                onClick={() => open('node', id)}
              />
            ))}
            {!entries.length && <Empty>No matching sources.</Empty>}
          </section>
        </div>
      ) : (
        <Section title="Open findings">
          {list.map((i) => (
            <IssueRow key={i.id} item={i} full />
          ))}
          {!list.length && <Empty>No open findings.</Empty>}
        </Section>
      )}
    </>
  );
}

function RequestForm({ entry }) {
  const { op, state, save, go, tip } = useApp(),
    test = find(tests, entry.test);
  const rule = find(rules, entry.rule),
    old = state.decisions[entry.rule] || rule;
  const scope = rule
    ? ops.find((o) => o.rules.includes(rule.id) && o === op) || ops.find((o) => o.rules.includes(rule.id))
    : test
      ? ops.find((o) => opTests(o).includes(test) && o === op) || ops.find((o) => opTests(o).includes(test))
      : op;
  const [title, setTitle] = useState(
      entry.title ||
        (rule ? 'Revise ' + rule.title : entry.place ? 'Review ' + find(D.placements, entry.place).name : ''),
    ),
    [type, choose] = useState(entry.type || 'Change behavior'),
    [reason, why] = useState(entry.reason || ''),
    [proposed, word] = useState(entry.proposed || old?.text || ''),
    [assignee, assign] = useState('Ava Morgan');
  function submit(e) {
    e.preventDefault();
    const record = {
      title,
      type,
      reason,
      proposed,
      rule: rule?.id,
      base: old?.version,
      test: entry.test,
      place: entry.place,
      op: scope.id,
      assignee,
      id: 'REQ-' + (12 + state.requests.length),
      status: 'Draft',
      revision: W.revision,
    };
    save({ requests: [record, ...state.requests] });
    go('review', { op: scope.id });
    tip('Request saved in the demo inbox');
  }
  return (
    <form className="stack" onSubmit={submit}>
      <div className="note">
        <b>{scope.title}</b>
        <p>
          {[scope.screen, entry.place && find(D.placements, entry.place).name, entry.test, rule?.id, W.revision]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <label>
        Request type
        <select disabled={!!rule} value={type} onChange={(e) => choose(e.target.value)}>
          {(rule
            ? ['Rule change']
            : ['Change behavior', 'Fix bug', 'Verify tests', 'Correct documentation', 'New rule']
          ).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Title
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What should change?"
        />
      </label>
      {(rule || type === 'New rule') && (
        <label>
          Proposed wording
          <textarea required value={proposed} onChange={(e) => word(e.target.value)} />
        </label>
      )}
      <label>
        Reason and acceptance checks
        <textarea
          required
          value={reason}
          onChange={(e) => why(e.target.value)}
          placeholder="Describe the result you expect and how to verify it."
        />
      </label>
      <label>
        Suggested assignee
        <select value={assignee} onChange={(e) => assign(e.target.value)}>
          {['Ava Morgan', 'Lena Ortiz', 'Codex', 'Claude'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <small>Saved locally. This creates a draft and starts no agent work.</small>
      <Btn
        kind="primary"
        disabled={!title.trim() || !reason.trim() || (!!rule && (!proposed.trim() || proposed === old.text))}
      >
        Save request
      </Btn>
    </form>
  );
}
function Reviews() {
  const { state, open } = useApp();
  const [status, filter] = useState('');
  const list = state.requests.filter((r) => !status || status === r.status);
  return (
    <>
      <PageHead
        title="Review inbox"
        desc="Review one proposal at a time. A decision never marks code as shipped."
      >
        <Btn kind="primary" icon={Plus} onClick={() => open('request')}>
          New request
        </Btn>
      </PageHead>
      <Section
        title="Requests"
        action={
          <Pick label="All states" options={state.requests.map((r) => r.status)} value={status} set={filter} />
        }
      >
        {list.map((r) => (
          <Row
            key={r.id}
            icon={r.rule ? Scale : GitPullRequest}
            tone="purple"
            title={r.title}
            sub={[getOp(r.op).title, r.assignee, r.type].join(' · ')}
            right={<Badge>{r.status}</Badge>}
            onClick={() => open('review', r.id)}
          />
        ))}
        {!list.length && <Empty>No requests in this state.</Empty>}
      </Section>
    </>
  );
}
function ReviewDetail({ id }) {
  const { state, save, open, close, tip } = useApp(),
    r = find(state.requests, id),
    rule = find(rules, r.rule),
    prev = state.decisions[r.rule] || rule;
  const [confirm, tick] = useState(false),
    [note, type] = useState('');
  const stale = (r.rule && !rule) || (prev && prev.version !== r.base);
  function change(status) {
    const update = {
      requests: state.requests.map((x) =>
        x.id === id ? { ...x, status, answer: note, previous: x.previous || prev?.text } : x,
      ),
    };
    if (status === 'Accepted' && rule)
      update.decisions = {
        ...state.decisions,
        [rule.id]: {
          text: r.proposed,
          reason: r.reason,
          version: r.base + 1,
          when: new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }) + ' CT',
        },
      };
    if (update.decisions) {
      const before = currentRecords.byId.get(rule.id),
        after = { ...before, version: r.base + 1, body: r.proposed, why: r.reason };
      update.changes = [
        { before, after, action: 'Approved', actor: W.owner, at: dateCT(), reason: r.reason },
        ...state.changes,
      ];
    }
    save(update);
    close();
    tip('Demo request · ' + status);
  }
  return (
    <div className="stack">
      <div>
        <Badge>{r.status}</Badge>
        <h2>{r.title}</h2>
        <p>
          {r.id} · {r.assignee} · {getOp(r.op).title}
        </p>
      </div>
      <p>{r.reason}</p>
      {r.proposed && (
        <div>
          <Heading>Exact wording</Heading>
          {prev && <div className="diff before">− {r.previous || prev.text}</div>}
          <div className="diff after">+ {r.proposed}</div>
        </div>
      )}
      {rule && (
        <>
          <Usages id={rule.node} />
          <Section title="Check before deciding">
            {tests
              .filter((t) => t.rule === r.rule)
              .map((t) => (
                <TestRow t={t} key={t.id} />
              ))}
          </Section>
        </>
      )}
      {r.test && find(tests, r.test) && (
        <section className="box">
          <TestRow t={find(tests, r.test)} />
        </section>
      )}
      {r.place && <p>Placement · {find(D.placements, r.place).name}</p>}
      {r.answer && <div className="note">Owner response · {r.answer}</div>}
      {r.status === 'Draft' && (
        <Btn kind="primary" onClick={() => change('Review')}>
          Submit for demo review
        </Btn>
      )}
      {r.status === 'Review' && (
        <>
          {stale ? (
            <div className="notice">The base version changed. Return this request for a fresh comparison.</div>
          ) : (
            <label className="check">
              <input type="checkbox" checked={confirm} onChange={(e) => tick(e.target.checked)} />
              Confirm this exact {rule ? 'wording' : 'scope'} for {r.id} in the demo.
            </label>
          )}
          <label>
            Owner response
            <input value={note} onChange={(e) => type(e.target.value)} placeholder="Add a review note" />
          </label>
          <div className="actions">
            <Btn onClick={() => change('Returned')}>Return</Btn>
            <Btn disabled={!confirm || stale} kind="primary" onClick={() => change('Accepted')}>
              {rule ? 'Accept demo wording' : 'Accept demo scope'}
            </Btn>
          </div>
        </>
      )}
      <small>Preview only. Code, test results, dispatch and release records stay unchanged.</small>
    </div>
  );
}
function brief(op, state, full = false, task) {
  const note = state.notes[op.id],
    memory = note === undefined ? op.memory : note.value;
  const paths = [...new Set([...op.path, ...(op.alternate?.path || [])])];
  const guidance = D.constraints.filter(
    (c) => c.operations.includes(op.id) && (task === c.trigger || (!c.trigger && task === 'Plan a change')),
  );
  return {
    scope: { repository: W.repo, product: W.product, branch: W.ref, revision: W.revision, operation: op.id },
    outcome: op.summary,
    agent_notes: currentRecords.perFeature
      .get(op.id)
      .filter(
        (r) =>
          r.kind === 'Agent note' && r.commit === W.revision && r.status !== 'Needs review' && !r.needsReview,
      ),
    notes_to_recheck: currentRecords.perFeature
      .get(op.id)
      .filter(
        (r) =>
          r.kind === 'Agent note' && (r.commit !== W.revision || r.status === 'Needs review' || r.needsReview),
      )
      .map((r) => r.id),
    owner_decisions: currentRecords.perFeature
      .get(op.id)
      .filter((r) => r.kind === 'Decision' && r.status === 'Approved'),
    task,
    agent_context: memory,
    guidance: guidance.map(({ id, body, authority }) => ({ id, body, authority })),
    ...(task === 'Investigate a failure'
      ? { investigate: opTests(op).filter((t) => t.status !== 'Passed') }
      : {}),
    authority: 'Owner decisions govern intent. Recheck source before acting.',
    decisions: op.rules
      .filter((id) => find(rules, id)?.status === 'Approved')
      .map((id) => {
        const r = find(rules, id),
          saved = state.decisions[id];
        return {
          id,
          version: saved?.version || r.version,
          text: saved?.text || r.text,
          source: saved ? 'Local demo review' : r.source,
        };
      }),
    findings: opIssues(op).map((i) => ({ id: i.id, title: i.title, evidence: i.test })),
    references: paths.map((id) => nodes[id].file + ':' + nodes[id].line),
    ...(full
      ? {
          record: { ...op, memory },
          implementation: paths.map((id) => ({ id, ...nodes[id] })),
          tests: opTests(op),
        }
      : {}),
  };
}
function Memory() {
  const { op, state, save, go, tip, copy } = useApp(),
    [mode, set] = useState('brief'),
    active = state.notes[op.id],
    value = active === undefined ? op.memory : active.value;
  const [note, write] = useState(value || '');
  const [task, choose] = useState('Understand behavior');
  const data = brief(op, state, mode === 'full', task);
  function commit(v) {
    save({
      notes: { ...state.notes, [op.id]: { value: v, version: (active?.version || 1) + 1, previous: value } },
    });
    write(v || '');
    tip('Local guidance updated');
  }
  return (
    <>
      <PageHead title="Agent memory" desc="See exactly what an agent would receive for one operation.">
        <Btn icon={Copy} onClick={() => copy(json(data))}>
          Copy JSON
        </Btn>
        <Btn icon={Download} kind="primary" onClick={() => download(data, op.id + '-' + mode)}>
          Export
        </Btn>
      </PageHead>
      <div className="columns memory">
        <div className="stack">
          <label>
            Operation
            <select value={op.id} onChange={(e) => go('memory', { op: e.target.value })}>
              {ops.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Agent task
            <select value={task} onChange={(e) => choose(e.target.value)}>
              <option>Understand behavior</option>
              <option>Plan a change</option>
              <option>Investigate a failure</option>
            </select>
          </label>
          <label>
            Agent guidance · v{active?.version || 1}
            <textarea
              value={note}
              onChange={(e) => write(e.target.value)}
              placeholder="Add a note for an agent"
            />
          </label>
          <div className="actions">
            <Btn disabled={note === (value || '')} kind="primary" onClick={() => commit(note.trim() || null)}>
              Save
            </Btn>
            <Btn onClick={() => commit(null)} disabled={!value}>
              Clear
            </Btn>
            <Btn disabled={!active} onClick={() => commit(active?.previous ?? op.memory)}>
              Restore
            </Btn>
          </div>
          <small>
            Guidance applies only to this operation. It cannot authorize changes to owner decisions.
          </small>
          <Section title="Retrieve next">
            <Row icon={Scale} title="Owner decisions" onClick={() => go('rules')} />
            <Row icon={TestTubeDiagonal} title="Test evidence" onClick={() => go('tests')} />
          </Section>
        </div>
        <div className="stack">
          <div className="flex">
            <Seg
              label="Context depth"
              values={[
                ['brief', 'Agent brief'],
                ['full', 'Full record'],
              ]}
              value={mode}
              set={set}
            />
            <small>
              {json(data).length.toLocaleString()} characters · ~
              {Math.ceil(json(data).length / 4).toLocaleString()} tokens (estimate)
            </small>
          </div>
          <Source file={op.id + '.json'} code={json(data)} />
        </div>
      </div>
    </>
  );
}
function Indexing() {
  const { state, save, open, go, tip } = useApp();
  const total = D.queue.reduce((a, r) => a + r[2], 0),
    done = D.queue.reduce((a, r) => a + r[1], 0);
  return (
    <>
      <PageHead
        title="Indexing"
        desc="Review existing sources first. Resume incomplete backend work before tracing the UI."
      >
        <Btn onClick={() => go('settings')} icon={Settings2}>
          Setup
        </Btn>
        <Btn
          icon={state.paused ? Play : Pause}
          kind="primary"
          onClick={() => {
            save({ paused: !state.paused });
            tip(state.paused ? 'Demo queue resumed' : 'Demo queue paused');
          }}
        >
          {state.paused ? 'Resume' : 'Pause'} queue
        </Btn>
      </PageHead>
      <div className="stack">
        <Section
          title="Documentation queue"
          action={
            <Badge tone={state.paused ? 'amber' : 'green'} dot>
              {state.paused ? 'Paused' : 'In progress'}
            </Badge>
          }
        >
          <div className="pad">
            <b>
              {done.toLocaleString()} of {total.toLocaleString()} items reviewed
            </b>
            <p>Illustrative repository inventory · 6 linked operations available to explore</p>
          </div>
          {D.queue.map(([name, count, total, actor, work, file]) => (
            <button key={name} className="row queue" onClick={() => open('queue', name)}>
              <span className="grow">
                <strong>{name}</strong>
                <small>
                  {work} · {actor}
                </small>
              </span>
              <progress value={count} max={total} />
              <small>
                {count} / {total}
              </small>
              <ChevronRight />
            </button>
          ))}
        </Section>
        <Section title="Source reconciliation">
          {D.sources.map(([name, quantity, role, detail, status]) => (
            <Row
              key={name}
              icon={Library}
              title={name}
              sub={quantity + ' · ' + role}
              right={<Badge>{status}</Badge>}
              onClick={() => open('provider', name)}
            />
          ))}
        </Section>
        <Section title="Recurring checks" action={<small>Simulated schedules</small>}>
          {D.maintenanceJobs.map((job) => (
            <details key={job.title} className="scheduled">
              <summary>
                {job.title} <Badge>{job.status}</Badge>
              </summary>
              <p>
                {job.schedule} · {job.detail}
              </p>
            </details>
          ))}
        </Section>
      </div>
    </>
  );
}
function Setup() {
  const { state, save, tip, open } = useApp(),
    [host, choose] = useState(state.host),
    [port, setPort] = useState(state.port),
    [enabled, enable] = useState(state.enabled);
  return (
    <>
      <PageHead
        title="Workspace settings"
        desc="Preview first-run setup for @contexture /document-product. All choices stay in this demo."
      />
      <div className="split">
        <div className="stack">
          <Section title="Hosting" action={<Badge tone="green">Docker detected</Badge>}>
            <div className="stack pad">
              <label>
                Run Contexture
                <select value={host} onChange={(e) => choose(e.target.value)}>
                  {['Docker', 'Native', 'Offline'].map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
              {host !== 'Offline' && (
                <label>
                  Shared portal and API port
                  <input
                    type="number"
                    min="1024"
                    max="65535"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                  />
                </label>
              )}
              <small>
                {host === 'Offline'
                  ? 'Keep a local draft for review.'
                  : host + ' · 127.0.0.1:' + port + ' · /api/v1'}
              </small>
            </div>
          </Section>
          <Section title="In-app inspection">
            <div className="stack pad">
              <label className="check">
                <input type="checkbox" checked={enabled} onChange={(e) => enable(e.target.checked)} />
                Enable the development-only blade
              </label>
              <p>
                Analyze placements, add markers and use the host’s contexture.css. The application controls
                visibility and the pinned release.
              </p>
              <small>Contexture {W.version} · Development build only</small>
              <Btn
                kind="primary"
                disabled={host !== 'Offline' && (!Number.isInteger(+port) || +port < 1024 || +port > 65535)}
                onClick={() => {
                  save({ host, port, enabled });
                  tip('Demo choices saved');
                }}
              >
                Save demo choices
              </Btn>
            </div>
          </Section>
        </div>
        <div className="stack">
          <Section title="Scope & access">
            <div className="stack pad">
              <b>Northstar · Commerce</b>
              <p>
                Versioned product JSON travels with the code. Private discussions, pending decisions and worker
                claims stay outside Git.
              </p>
              <small>Illustrative permissions</small>
              <p>
                Owner · Reviews exact wording
                <br />
                Developer · Proposes evidence
                <br />
                Agent · Reads assigned context
                <br />
                Customer · Sees released guidance
              </p>
            </div>
          </Section>
          <Btn icon={RotateCcw} onClick={() => open('reset')}>
            Reset demo changes
          </Btn>
        </div>
      </div>
    </>
  );
}
function Research() {
  const { go } = useApp();
  return (
    <>
      <PageHead
        title="Design research"
        desc="How the prototype translates published product patterns into a shared workspace for people and agents."
      />
      <div className="stack">
        <section className="box pad">
          <h3>A decision is a record. Every view reads it.</h3>
          <p>
            Give each fact a stable ID, an owner, a scope and a version. Link it to the exact source lines,
            assertions and run receipts. Derive the map, blade and agent brief from those links. On change,
            reopen just the affected evidence.
          </p>
          <p>
            These are design hypotheses based on public documentation and interface examples. No comparative
            usability study was run.
          </p>
        </section>
        {D.research.map((r) => (
          <Section
            key={r.title}
            title={r.title}
            action={
              <button
                className="textlink"
                onClick={() => go(r.page, { op: 'refund', place: r.page === 'app' ? 'submit' : undefined })}
              >
                Explore <ArrowRight />
              </button>
            }
          >
            <div className="pad">
              <p>{r.research}</p>
              <p>
                <b>In Contexture</b> · {r.choice}
              </p>
              <div className="actions">
                {r.sources.map(([name, url]) => (
                  <a key={name} href={url} target="_blank" rel="noreferrer">
                    {name} <ArrowUpRight />
                  </a>
                ))}
              </div>
            </div>
          </Section>
        ))}
        <section className="box pad">
          <h3>What to test with a real team</h3>
          <p>
            Can an owner find the $500 mismatch without reading code? Can an engineer name both callers from the
            failure? Can an agent cite the current decision after the policy changes? Compare time to a correct
            answer, unsupported claims, missed callers and context size against the current handbook.
          </p>
        </section>
      </div>
    </>
  );
}

const money = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const Host = createContext(null);
function Target({ id, children, cls = '' }) {
  const { inspect, place, select, boundary } = useContext(Host),
    p = find(D.placements, id);
  const alert = boundary && id === 'amount';
  return (
    <div
      className={'target ' + cls + (inspect ? ' inspectable' : '') + (place === id ? ' selected' : '')}
      onKeyDown={(e) => {
        if (inspect && e.altKey && e.shiftKey && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          e.stopPropagation();
          select(id);
        }
      }}
    >
      {children}
      {inspect && (
        <button
          className={'targeticon' + (alert ? ' boundary' : '')}
          aria-label={'Inspect ' + p.name}
          title={
            (alert ? 'Exactly $500 triggers a disputed approval check. ' : '') +
            'Inspect ' +
            p.name +
            ' · Alt Shift C'
          }
          onClick={(e) => {
            e.stopPropagation();
            select(id);
          }}
        >
          {alert ? <TriangleAlert size={16} /> : <Mark size={17} />}
        </button>
      )}
    </div>
  );
}
function Example() {
  const { route, go, replace, state } = useApp();
  const { order } = D;
  const back = route.side === 'backend';
  const [inspect, toggle] = useState(state.enabled),
    [role, setRole] = useState('Support agent'),
    [amount, setAmount] = useState('500.00'),
    [reason, selectReason] = useState(order.reason[0]),
    [result, run] = useState(null);
  const cents = Math.round(Number(amount) * 100),
    valid =
      Number.isFinite(cents) &&
      cents > 0 &&
      cents <= Math.round(order.total * 100) &&
      !!reason &&
      /^\d+(\.\d{0,2})?$/.test(amount);
  const held = compareApproval(cents, D.approval.limit, D.approval.implementation, role);
  const request = { cents, reason, role };
  const current = result && json(result.request) === json(request) ? result : null;
  const place = inspect && find(D.placements, route.place) ? route.place : '';
  function select(place, tab = 'Overview') {
    replace('app', { side: route.side, place, tab });
  }
  function send() {
    if (!valid) return;
    run({
      request,
      status: held ? '202 Accepted' : '200 OK',
      state: held ? 'Pending approval' : 'Settled',
      event: held ? 'refund.pending' : 'refund.settled',
      mail: held ? 'No receipt queued' : 'Receipt queued',
    });
  }
  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) select('');
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });
  const fields = (
    <>
      <div className="formgrid">
        <Target id="amount">
          <label>
            Refund amount
            <div className="currency">
              <span>$</span>
              <input
                aria-label="Refund amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <span>USD</span>
            </div>
          </label>
        </Target>
        <Target id="reason">
          <label>
            Reason for refund
            <select value={reason} onChange={(e) => selectReason(e.target.value)}>
              {order.reason.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        </Target>
      </div>
      <div className="quick">
        <small>Try</small>
        {['499.99', '500.00', '500.01'].map((a) => (
          <button key={a} aria-pressed={amount === a} onClick={() => setAmount(a)}>
            {money(+a)}
          </button>
        ))}
      </div>
    </>
  );
  const resultBox = useRef(null);
  useEffect(() => {
    if (current) resultBox.current?.scrollIntoView({ block: 'nearest' });
  }, [current, back]);
  const response = current && (
    <div ref={resultBox} className={'response ' + (held ? 'hold' : '')} role="status">
      <div className="flex">
        <b>{current.state}</b>
        <code>{current.status}</code>
      </div>
      <p>
        {current.mail} · {current.event}
      </p>
      {cents === D.approval.limit && held && <p>The code holds exactly $500. The approved rule allows it.</p>}
      <button
        className="textlink"
        onClick={() => replace('app', { side: 'backend', place: inspect ? (held ? 'queue' : 'worker') : '' })}
      >
        Inspect queued work <ArrowRight />
      </button>
      {back && (
        <details>
          <summary>Request and response JSON</summary>
          <Source file="exchange.json" code={json(current)} />
        </details>
      )}
    </div>
  );
  const submit = (
    <Btn kind="store" disabled={!valid} onClick={send}>
      {back ? 'Send mock request' : 'Issue refund'}
      <ArrowRight />
    </Btn>
  );
  return (
    <Host.Provider
      value={{
        inspect,
        place,
        select,
        boundary: held && valid && cents === D.approval.limit && !!find(issues, 'BUG-28'),
      }}
    >
      <div className="example">
        <div className="demohead">
          <button onClick={() => go('overview', { op: 'refund' })}>
            <ArrowLeft />
            <Mark size={23} /> Contexture
          </button>
          <span className="vline" />
          <span>Example app</span>
          <Badge>Demo</Badge>
          <div className="grow" />
          <Seg
            values={[
              ['ui', 'Frontend', Monitor],
              ['backend', 'Backend', SquareTerminal],
            ]}
            value={back ? 'backend' : 'ui'}
            set={(side) =>
              replace('app', { side, place: inspect ? (side === 'backend' ? 'endpoint' : 'submit') : '' })
            }
          />
          {state.enabled ? (
            <Btn
              icon={Scan}
              kind={inspect ? 'tinted' : ''}
              onClick={() => {
                toggle(!inspect);
                select(!inspect ? (back ? 'endpoint' : 'submit') : '');
              }}
            >
              Inspect {inspect ? 'on' : 'off'}
            </Btn>
          ) : (
            <Btn onClick={() => go('settings')}>Enable in settings</Btn>
          )}
        </div>
        <div className="examplebody">
          <div className="merchant">
            <div className="shopbar">
              <North size={29} />
              <strong>Northstar</strong>
              <span>{back ? 'Developer console' : 'Orders'}</span>
              <div className="grow" />
              <select aria-label="Acting role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option>Support agent</option>
                <option>Manager</option>
              </select>
              <span className="avatar">RB</span>
            </div>
            <div className="shopcontent">
              {!back ? (
                <>
                  <div className="byline">
                    Orders <ChevronRight /> Order details
                  </div>
                  <div className="flex">
                    <h1>Order #{order.number}</h1>
                    <Badge tone="green" dot>
                      Paid
                    </Badge>
                  </div>
                  <p>
                    {order.customer} · {order.placed}
                  </p>
                  <div className="box purchased">
                    <ProductArt />
                    <div className="grow">
                      <b>{order.item}</b>
                      <p>{order.variant}</p>
                      <small>
                        Qty 1 · {money(order.price)} + {money(order.tax)} tax
                      </small>
                    </div>
                    <b>{money(order.total)}</b>
                  </div>
                  <Target id="form" cls="box refundform">
                    <h3>Issue a refund</h3>
                    <p>
                      Available to refund <b>{money(order.total)}</b>
                    </p>
                    {fields}
                    <Target id="method">
                      <div className="payment">
                        <CreditCard />
                        Refund to <b>{order.payment}</b>
                      </div>
                    </Target>
                    <div className="shopactions">
                      <span>
                        Total refund <strong>{valid ? money(cents / 100) : '—'}</strong>
                      </span>
                      <Target id="submit">{submit}</Target>
                    </div>
                  </Target>
                  {response}
                </>
              ) : (
                <>
                  <div className="byline">
                    Payments <ChevronRight /> API playground
                  </div>
                  <h1>Refund endpoint</h1>
                  <p>Replay a sample request with the same form values.</p>
                  <Target id="endpoint" cls="box refundform">
                    <div className="flex">
                      <Badge tone="green">POST</Badge>
                      <code>/api/orders/:id/refunds</code>
                    </div>
                    {fields}
                    <div className="shopactions">
                      <code>
                        {cents || 0} cents · {role}
                      </code>
                      {submit}
                    </div>
                  </Target>
                  {response}
                  <Target id="comparison" cls="box pad">
                    <h3>Approval policy</h3>
                    <Source {...nodes.policy} />
                  </Target>
                  <div className="formgrid">
                    {['worker', 'queue'].map((id, i) => (
                      <Target id={id} cls="box pad" key={id}>
                        <div className="flex">
                          {i ? <Inbox /> : <Mail />}
                          <b>{i ? 'Manager inbox' : 'Receipt worker'}</b>
                        </div>
                        <p>{i ? 'refund.pending' : 'refund.settled'}</p>
                        <Badge tone={current && held === !!i ? 'green' : 'gray'}>
                          {current && held === !!i ? 'Queued' : 'Idle'}
                        </Badge>
                      </Target>
                    ))}
                  </div>
                </>
              )}
              {!valid && (
                <p className="error">
                  Enter a positive dollar amount up to {money(order.total)} with at most two decimal places.
                </p>
              )}

              <div className="byline">
                <Info />
                Simulation only · No payments or emails leave this page.
              </div>
            </div>
          </div>
          {place && (
            <Blade
              key={place}
              placement={find(D.placements, place)}
              held={held && valid}
              mismatch={held && valid && cents === D.approval.limit}
            />
          )}
        </div>
      </div>
    </Host.Provider>
  );
}
function Blade({ placement: p, held, mismatch }) {
  const { route, open, go, state } = useApp(),
    { select } = useContext(Host),
    [detail, focus] = useState(null);
  const tab = route.tab || 'Overview',
    ts = p.tests.map((id) => find(tests, id)).filter(Boolean),
    linkedRules = p.rules.map((id) => find(rules, id)).filter(Boolean),
    n = nodes[p.node];
  const dynamic = ['submit', 'form', 'endpoint', 'comparison'].includes(p.id),
    path = dynamic
      ? [
          ...p.path.slice(0, p.path.indexOf('policy') + 1),
          ...(held ? ['hold', 'review'] : ['ledger', 'receipt']),
        ]
      : p.path;
  const uses = ['panel', 'policy', 'ledger', 'receipt'].includes(p.node) ? n.uses : n.uses.slice(0, 1);
  return (
    <aside className="blade" aria-label="Contexture blade">
      <div className="bladehead">
        <Mark size={24} />
        <b>Contexture</b>
        <div className="grow" />
        <Btn
          icon={Maximize2}
          kind="ghost"
          aria-label="Open full source"
          onClick={() => go('code', { node: p.node })}
        />
        <Btn icon={X} kind="ghost" aria-label="Close blade" onClick={() => select('')} />
      </div>
      <div className="bladetitle">
        <div className="byline">
          <span>{route.side === 'backend' ? 'Payments API' : 'Order details'}</span>
          <ChevronRight />
          {p.type}
        </div>
        <h2>{p.name}</h2>
        <p>{p.description}</p>
      </div>
      <div className="tabs">
        <nav>
          {['Overview', 'Call path', 'Usage', 'Tests'].map((t) => (
            <button
              key={t}
              aria-current={tab === t ? 'page' : undefined}
              onClick={() => {
                focus(null);
                select(p.id, t);
              }}
            >
              {t}
              {t === 'Tests' && <em>{ts.length}</em>}
            </button>
          ))}
        </nav>
      </div>
      <div className="bladebody" key={tab}>
        {tab === 'Overview' && (
          <>
            {mismatch && linkedRules.some((r) => r.id === 'R-42') && find(issues, 'BUG-28') && (
              <button className="warning" onClick={() => open('issue', 'BUG-28')}>
                <TriangleAlert />
                <span className="grow">
                  <b>Mismatch at $500</b>
                  <p>The code requests approval. The indexed policy allowed this amount.</p>
                </span>
                <ChevronRight />
              </button>
            )}
            <Heading>Business rules · {linkedRules.length}</Heading>
            {linkedRules.length ? (
              linkedRules.map(({ id }) => (
                <button className="plainrule" key={id} onClick={() => open('rule', id)}>
                  <Scale />
                  <span>{state.decisions[id]?.text || find(rules, id).text}</span>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <p>No approved rule linked to this field.</p>
            )}
            <Heading>Source path</Heading>
            <button className="previewpath" onClick={() => select(p.id, 'Call path')}>
              {path.map((id, i) => (
                <span key={id}>
                  {i > 0 && <ChevronRight />}
                  <Icon as={layerIcons[nodes[id].layer]} tone={colors[nodes[id].layer]} />
                </span>
              ))}
              <ArrowRight />
            </button>
            <p className="caption">
              {path.length} steps · {dynamic ? (held ? 'Manager approval' : 'Standard refund') : n.title}
            </p>
            <button className="textlink" onClick={() => select(p.id, 'Usage')}>
              Where used ({uses.length}) <ArrowRight />
            </button>
          </>
        )}
        {tab === 'Call path' && (
          <>
            <Btn icon={Workflow} onClick={() => open('sequence', 'refund', { alternate: dynamic && held })}>
              Mermaid sequence
            </Btn>
            <p>Static source · {W.revision}. Select a step to inspect its code.</p>
            {path.map((id, i) => {
              const item = nodes[id];
              return (
                <div className="bladeStep" key={id}>
                  <button onClick={() => focus(detail === id ? null : id)}>
                    <Icon as={layerIcons[item.layer]} tone={colors[item.layer]} />
                    <span className="grow">
                      <strong>
                        {i + 1}. {item.title}
                      </strong>
                      <small>{item.symbol}</small>
                    </span>
                    <ChevronDown />
                  </button>
                  {detail === id && (
                    <>
                      <p>{item.detail}</p>
                      <Source {...item} />
                    </>
                  )}
                </div>
              );
            })}
          </>
        )}
        {tab === 'Usage' && (
          <>
            <Heading>{n.file.split('/').pop()}</Heading>
            <Usages id={p.node} />
            <p>Shared code can have different permissions and outcomes at each placement.</p>
            <Btn onClick={() => open('impact')} icon={Network}>
              Compare impact
            </Btn>
          </>
        )}
        {tab === 'Tests' && (
          <>
            <p>
              Scenarios linked to this {p.type.toLowerCase()}. Open one to inspect its assertion and last known
              run.
            </p>
            <Coverage list={ts} />
            {ts.map((t) => (
              <TestRow t={t} key={t.id} />
            ))}
          </>
        )}
      </div>
      <div className="bladefoot">
        <Btn icon={Plus} kind="primary" onClick={() => open('request', null, { place: p.id })}>
          Request change
        </Btn>
        <Btn
          onClick={() =>
            go(tab === 'Tests' ? 'tests' : tab === 'Overview' ? 'overview' : 'code', { node: detail || p.node })
          }
        >
          Open in Contexture <ArrowUpRight />
        </Btn>
      </div>
    </aside>
  );
}

function Ask() {
  const { op, open, go, state } = useApp(),
    [question, set] = useState(''),
    [answer, show] = useState('');
  const refund = op.rules.includes('R-42'),
    q = answer.toLowerCase();
  const choices = refund
    ? ['Why did $500 need approval?', 'Where else is this policy used?', 'What is still untested?']
    : ['What governs this operation?', 'Where does the code live?', 'What is still untested?'];
  const related = opTests(op).filter((t) => t.status !== 'Passed');
  const mode = /untest|coverage|gap|tests?/.test(q)
    ? 'tests'
    : /else|used|caller|impact|code|where/.test(q)
      ? 'uses'
      : refund && /500|approv|hold|manager|boundary/.test(q)
        ? 'money'
        : 'rules';
  return (
    <div className="stack">
      <div className="note">
        <b>
          {op.title} · {W.revision}
        </b>
        <p>Demo answers from linked records. No live model.</p>
      </div>
      {choices.map((c) => (
        <button
          className="suggest"
          key={c}
          onClick={() => {
            set(c);
            show(c);
          }}
        >
          {c}
          <ArrowUpRight />
        </button>
      ))}
      <form
        className="searchline"
        onSubmit={(e) => {
          e.preventDefault();
          show(question.trim());
        }}
      >
        <input
          required
          value={question}
          onChange={(e) => set(e.target.value)}
          placeholder="Ask about this operation"
          aria-label="Question"
        />
        <Btn icon={ArrowUp} kind="primary" aria-label="Ask" />
      </form>
      {answer && (
        <>
          <h3>{answer}</h3>
          {mode === 'tests' ? (
            <>
              <p>These outcomes lack a current passing result.</p>
              <section className="box">
                {related.map((t) => (
                  <TestRow key={t.id} t={t} />
                ))}
                {!related.length && <Empty>All listed scenarios passed.</Empty>}
              </section>
            </>
          ) : mode === 'uses' ? (
            <>
              <p>Start at the decision in {nodes[op.path[2]].file}.</p>
              <Usages id={op.path[2]} />
            </>
          ) : mode === 'money' ? (
            <>
              <p>
                The server compares cents using <code>&gt;= 50000</code>. That includes exactly $500. At that
                revision the owner allowed an agent to refund that amount. Run #1842 caught the mismatch.
              </p>
              <section className="box">
                <RuleRow id="R-42" />
                <NodeRows path={['policy']} />
                {find(tests, 'T-03') && <TestRow t={find(tests, 'T-03')} />}
              </section>
            </>
          ) : (
            <>
              <p>These are the approved rules I can cite for this operation.</p>
              <section className="box">
                {op.rules.map((id) => (
                  <RuleRow id={id} key={id} />
                ))}
              </section>
            </>
          )}
          <Btn icon={Braces} onClick={() => go('memory')}>
            Inspect agent context
          </Btn>
        </>
      )}
    </div>
  );
}
function compareApproval(cents, limit, operator, role) {
  if (role === D.approval.exemptRole) return false;
  return operator === '>=' ? cents >= limit : cents > limit;
}
function Threshold() {
  const { open, op, state } = useApp(),
    a = D.approval;
  const [amount, write] = useState(String(a.limit / 100)),
    [role, select] = useState(op.roles[0]);
  const limit = Math.round(+amount * 100),
    valid = limit > 0 && limit < 100000000 && /^\d+(\.\d{0,2})?$/.test(amount);
  const amounts = [...new Set([...a.amounts, ...(valid ? [limit - 1, limit, limit + 1] : [])])]
    .filter((c) => c > 0)
    .sort((x, y) => x - y);
  const name = (flag) => (flag ? 'Hold' : 'Allow'),
    edited = state.decisions[a.rule] || state.edits[a.rule];
  return (
    <div className="stack">
      <div>
        <h3>Test a threshold</h3>
        <p>
          Compare the indexed decision and code at {W.revision} with a proposed amount. This simulation changes
          no records.
        </p>
      </div>
      {edited && (
        <div className="notice">
          Owner wording changed since this snapshot. Recheck the decision before proposing a new threshold.
        </div>
      )}
      <div className="formgrid">
        <label>
          Proposed limit ($)
          <input value={amount} onChange={(e) => write(e.target.value)} inputMode="decimal" />
        </label>
        <label>
          Actor
          <select value={role} onChange={(e) => select(e.target.value)}>
            {op.roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="quick">
        <small>Try</small>
        {[a.limit / 2, a.limit, a.suggestedLimit].map((v) => (
          <button key={v} onClick={() => write(String(v / 100))} aria-pressed={limit === v}>
            {money(v / 100)}
          </button>
        ))}
      </div>
      <table className="compare">
        <thead>
          <tr>
            <th>Refund</th>
            <th>Decision</th>
            <th>Code</th>
            <th>Proposal</th>
          </tr>
        </thead>
        <tbody>
          {amounts.map((c) => {
            const before = compareApproval(c, a.limit, a.operator, role),
              now = compareApproval(c, a.limit, a.implementation, role),
              next = compareApproval(c, limit, a.operator, role);
            return (
              <tr key={c}>
                <th>{money(c / 100)}</th>
                <td>{name(before)}</td>
                <td className={before !== now ? 'mismatch' : ''}>{name(now)}</td>
                <td className={valid && next !== before ? 'changed' : ''}>{valid ? name(next) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>
        Orange marks a code mismatch. Purple marks a change to intent. Assume sufficient funds and an eligible
        order.
      </small>
      {valid && limit !== a.limit && !edited && (
        <Btn
          icon={GitPullRequest}
          kind="primary"
          onClick={() =>
            open('request', null, {
              rule: a.rule,
              type: 'Rule change',
              title: 'Change the refund threshold to ' + money(limit / 100),
              proposed: 'Refunds over ' + money(limit / 100) + ' require manager approval.',
            })
          }
        >
          Draft a proposal
        </Btn>
      )}
    </div>
  );
}
function Impact() {
  const { op, go, open } = useApp(),
    id = op.path[2],
    n = nodes[id];
  return (
    <div className="stack">
      {op.path.includes('policy') && <Threshold />}
      <div>
        <h2>{n.title}</h2>
        <p>If this decision changes, recheck these entry points and their downstream behavior.</p>
      </div>
      {usedBy(id).map((o) => (
        <Section
          key={o.id}
          title={o.title}
          action={
            <button className="textlink" onClick={() => go('overview', { op: o.id })}>
              Explore <ArrowRight />
            </button>
          }
        >
          <div className="pad">
            <b>
              {o.screen} · {o.roles.join(', ')}
            </b>
            <p>{o.path.map((key) => nodes[key].title).join(' → ')}</p>
            <small>
              {opTests(o).length} scenarios · {opIssues(o).length} open findings
            </small>
          </div>
        </Section>
      ))}
      <Section title="Recheck these assertions">
        {tests
          .filter((t) => t.node === id)
          .map((t) => (
            <TestRow key={t.id} t={t} />
          ))}
      </Section>
      <Btn kind="primary" icon={Plus} onClick={() => open('request', null, { title: 'Review ' + n.title })}>
        Request change
      </Btn>
    </div>
  );
}
const titles = {
  entry: 'Record',
  sequence: 'Mermaid call sequence',
  constraint: 'Operating guidance',
  find: 'Search everything',
  ask: 'Ask Contexture',
  rule: 'Business rule',
  issue: 'Finding',
  test: 'Test evidence',
  node: 'Implementation',
  impact: 'Change impact',
  map: 'Execution map',
  request: 'Request change',
  review: 'Review request',
  workspace: 'Workspace',
  copy: 'Copy text',
  customer: 'Customer preview',
  reset: 'Reset demo',
  queue: 'Queue assignment',
  provider: 'Source details',
};
function Drawer({ entry, prior }) {
  const ctx = useApp(),
    { close, go, state, save, tip } = ctx,
    ref = useRef(null);
  const { kind, id } = entry,
    op = getOp(entry.scope || ctx.op.id);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <U.Provider
      value={{
        ...ctx,
        op,
        open: (type, key, props) => ctx.open(type, key, { scope: op.id, ...props }),
        go: (page, params) => go(page, { op: op.id, ...params }),
      }}
    >
      <dialog
        aria-label={titles[kind]}
        ref={ref}
        className={'drawer ' + kind}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
      >
        <div className="dialoginside">
          <div className="dialogtitle">
            {prior && <Btn kind="ghost" icon={ChevronLeft} onClick={close} aria-label="Go back" />}
            <b>{titles[kind]}</b>
            <div className="grow" />
            <Btn icon={X} kind="ghost" aria-label="Close" onClick={close} />
          </div>
          <div className="dialogbody">
            {kind === 'entry' ? (
              <Entry entry={entry} />
            ) : kind === 'sequence' ? (
              <Sequence expanded alternate={entry.alternate} feature={library.all.find((f) => f.id === id)} />
            ) : kind === 'constraint' ? (
              <ConstraintDetail id={id} />
            ) : kind === 'find' ? (
              inFD(ctx.page) ? (
                <FindFD />
              ) : (
                <SearchPage popup all />
              )
            ) : kind === 'ask' ? (
              <Ask />
            ) : kind === 'map' ? (
              <MapView large initialBranch={entry.alternate} />
            ) : kind === 'impact' ? (
              <Impact />
            ) : kind === 'rule' ? (
              <RuleDetail id={id} />
            ) : kind === 'test' ? (
              <TestDetail id={id} />
            ) : kind === 'node' ? (
              <NodeDetail id={id} />
            ) : kind === 'issue' ? (
              <IssueDetail id={id} />
            ) : kind === 'request' ? (
              <RequestForm entry={entry} />
            ) : kind === 'review' ? (
              <ReviewDetail id={id} />
            ) : kind === 'copy' ? (
              <textarea readOnly defaultValue={entry.value} onFocus={(e) => e.target.select()} />
            ) : (
              <div className="stack">
                {kind === 'workspace' && <SwitchProduct />}
                {kind === 'workspace' && !inFD(ctx.page) && (
                  <>
                    <div className="flex">
                      <North size={40} />
                      <h2>Northstar · Commerce</h2>
                    </div>
                    <div className="note">
                      <b>{W.repo}</b>
                      <p>
                        {W.ref} · {W.revision} · {W.captured}
                      </p>
                      <p>
                        Sample workspace · {state.host} · {W.owner}
                      </p>
                    </div>
                    <p>
                      All names, requests, source excerpts, tests and releases are fictional. Edits stay in this
                      browser.
                    </p>
                    <Btn icon={Settings} onClick={() => go('settings')}>
                      Workspace settings
                    </Btn>
                    <Btn icon={BookOpen} onClick={() => go('research')}>
                      Read design research
                    </Btn>
                    <Btn
                      icon={Download}
                      onClick={() => download({ fixture: D, localChanges: state }, 'northstar-demo')}
                    >
                      Download sample JSON
                    </Btn>
                  </>
                )}
                {kind === 'customer' && (
                  <>
                    <Badge tone="green">Released guidance · {op.release}</Badge>
                    <h2>{op.title}</h2>
                    <p>{op.customer || 'No public guidance is available for this operation.'}</p>
                  </>
                )}
                {kind === 'reset' && (
                  <>
                    <p>Remove local requests, decisions, pins, settings and notes made in this prototype?</p>
                    <Btn
                      kind="primary"
                      onClick={() => {
                        save(initial);
                        close();
                        tip('Demo restored');
                      }}
                    >
                      Reset demo
                    </Btn>
                  </>
                )}
                {kind === 'queue' &&
                  D.queue
                    .filter((r) => r[0] === id)
                    .map(([name, count, total, actor, work, file]) => (
                      <div className="stack" key={id}>
                        <Badge>{state.paused ? 'Paused' : 'In progress'}</Badge>
                        <h2>{work}</h2>
                        <p>
                          {actor} · {name} · {count} / {total}
                        </p>
                        <code>{file}</code>
                        <p>
                          Resume at item {count + 1}. Reopen changed evidence, confirm each caller and attach
                          assertion lines. The parent reviewer reconciles findings before publication.
                        </p>
                        <Btn
                          onClick={() =>
                            go(name === 'Tests' ? 'tests' : name === 'Documentation' ? 'rules' : 'code', {
                              op: 'refund',
                              node: name === 'Backend' ? 'api' : 'panel',
                            })
                          }
                        >
                          Open sample evidence
                        </Btn>
                      </div>
                    ))}
                {kind === 'provider' &&
                  D.sources
                    .filter((r) => r[0] === id)
                    .map(([name, quantity, role, detail, status]) => (
                      <div className="stack" key={id}>
                        <Badge>{status}</Badge>
                        <h2>{name}</h2>
                        <small>
                          {quantity} · {role}
                        </small>
                        <p>{detail}</p>
                        <Btn
                          onClick={() =>
                            go(
                              name === 'CI artifacts'
                                ? 'tests'
                                : name === 'Agent instructions'
                                  ? 'memory'
                                  : 'rules',
                              { op: 'refund' },
                            )
                          }
                        >
                          Open records
                        </Btn>
                      </div>
                    ))}
              </div>
            )}
          </div>
        </div>
      </dialog>
    </U.Provider>
  );
}
export { useApp, Btn, Row, Section, Seg, PageHead, Empty, Badge, Pick, Icon, download, fuzzy, Source };
createRoot(document.getElementById('root')).render(<App />);
