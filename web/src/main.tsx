import {catalogFields,catalogResults,handbookFields} from './search-fields';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight, BookCopy, Bot, ClipboardList, GitFork, Inbox, Layers3,
  Network, Plus, RefreshCw, Scale, Search,
} from 'lucide-react';
import {
  errorText, getJson, workspacePath, type Catalog, type Inventory, type Plan, type Proposal, type WorkspaceIndex,
  type Role, type Scope,
} from './api';
import { CatalogView, catalogView } from './catalog';
import { recordId, singularKind } from './catalog-model';
import { checkoutShown, productName } from './guide-model';
import { Brand, Empty, Failure, QuickSearch, StaleBuild, TypeIcon } from './components';
import { NewDraft, ReviewDraft, type DraftSeed } from './forms';
import { Handbook, HandbookNav, handbookRecord, handbookSearch, handbookSuggestions, useContextData } from './handbook';
import { QueueView, RecordsView } from './knowledge';
import { PlanView, SetupInstructions } from './plan';
import { clearedSelection, openRecord, recordFromExplorer, useRoute, type Navigate, type View } from './routes';
import { sectionOfKind } from './context-model';
import { usePreferences } from './preferences';
import { WorkspaceShell } from './workspace-shell';
import '@fontsource-variable/inter';
import './style.css';
import './catalog.css';
const Atlas = lazy(() => import('./atlas').then(({ Atlas }) => ({ default: Atlas }), () => ({ default: StaleBuild })));

const indexPath = '/api/v1/workspaces';
const setupViews = {
  plan: { label: 'Source inventory', icon: ClipboardList, description: 'Review candidate paths from the local scan and decide which records need evidence.' },
  queue: { label: 'Review queue', icon: Inbox, description: 'Check draft summaries and the evidence before accepting or rejecting.' },
  records: { label: 'Reviewed records', icon: BookCopy, description: 'Read accepted documentation and see which inventory it was reviewed against.' },
};
type SetupView = keyof typeof setupViews;

const productViews = {
  operations: { label: 'Operations', icon: GitFork },
  features: { label: 'Features', icon: Layers3 },
  rules: { label: 'Rules', icon: Scale },
  explorer: { label: 'Explorer', icon: Network },
};

function WorkspaceView({ path, owner, view, setView, reloadIndex }: {

  path: string;
  owner: boolean;
  view: SetupView;
  setView: (view: SetupView) => void;
  reloadIndex: () => Promise<void>;
}) {
  const [plan, setPlan] = useState<Plan>();
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<DraftSeed>();
  const [review, setReview] = useState<{proposal: Proposal; decision: 'accept' | 'reject'}>();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    getJson<Plan>(path + '/plan', { signal: controller.signal }).then(plan => {
      if (!controller.signal.aborted) setPlan(plan);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(errorText(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [path, revision]);

  function reload() {
    setRevision(value => value + 1);
    void reloadIndex();
  }

  function drafted(proposal: Proposal) {
    setDraft(undefined);
    setView('queue');
    setNotice('Draft #' + proposal.id + ' is ' + proposal.state + '.');
    setRevision(value => value + 1);
  }

  function reviewed(proposal: Proposal) {
    setReview(undefined);
    setNotice('Draft #' + proposal.id + ' was ' + proposal.state + '.');
    setRevision(value => value + 1);
  }

  return (
    <div className="content">
      <header className="page-heading">
        <div>
          <h1>{setupViews[view].label}</h1>
          <p>{setupViews[view].description}</p>
        </div>
        <div className="page-actions">
          <button className="button" type="button" disabled={loading} onClick={reload}><RefreshCw size={16} />Reload</button>
          {view !== 'records' && <button className="button primary" type="button" disabled={!plan || loading || Boolean(loadError)} onClick={() => setDraft({ kind: 'business-operation' })}><Plus size={17} />New draft</button>}
        </div>
      </header>
      {notice && <div className="feedback success" role="status">{notice}</div>}
      {loadError && <Failure message={loadError} />}
      {!plan && loading && <p className="feedback loading" role="status">Loading inventory…</p>}
      {plan && view === 'plan' && <PlanView plan={plan} draft={setDraft} />}
      {plan && view === 'queue' && <QueueView path={path} revision={revision} currentInventory={plan.inventory.inventory_id} owner={owner} review={(proposal, decision) => setReview({ proposal, decision })} />}
      {plan && view === 'records' && <RecordsView path={path} revision={revision} />}
      {plan && draft && <NewDraft endpoint={path} inventory={plan.inventory.inventory_id} seed={draft} close={() => setDraft(undefined)} onSaved={drafted} />}
      {review && <ReviewDraft endpoint={path} {...review} close={() => setReview(undefined)} onSaved={reviewed} />}
    </div>
  );
}


function sameScope(first?: Scope, second?: Scope): boolean {
  return Boolean(first && second && first.repo === second.repo && first.product === second.product && first.worktree === second.worktree);
}

function MastheadSearch({ navigate, path, inventoryId }: {navigate: Navigate; path?: string; inventoryId?: number}) {
  const [catalog, setCatalog] = useState<Catalog>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    getJson<Catalog>(path + '/catalog', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setCatalog(result);
    }).catch(() => {});
    return () => controller.abort();
  }, [path, inventoryId]);
  const nodes = catalog ? new Map(catalog.nodes.map(node => [recordId(node), node])) : undefined;
  const index=useMemo(()=>catalog && catalogFields(catalog),[catalog]);
  return <QuickSearch disabled={!path} index={index}
    suggest={query => catalog && index ? catalogResults(catalog,index,query,{criteria:{}}).map(({node}) => ({
      id: recordId(node), title: node.title, caption: singularKind[node.kind], icon: <TypeIcon kind={node.kind} />,
    })) : []}
    pick={id => {
      const node = nodes?.get(id);
      if (node) navigate(openRecord(node));
    }}
    submit={(query,{criteria:{area,...criteria},sort}) => navigate({...clearedSelection,view:'search',query,criteria,sort,domain:area})} />;
}

function Portal({ session }: { session: WorkspaceIndex }) {
  const [workspaces, setWorkspaces] = useState(session.workspaces);
  const [route, setRoute] = useRoute();
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<{ seed: DraftSeed; inventory: number }>();
  const [notice, setNotice] = useState('');
  const main = useRef<HTMLElement>(null);
  const scoped = session.role === 'reader' || session.role === 'reporter';
  // A bare address, or an explorer link without a product, starts at the product chooser.
  const bareExplorer = route.view === 'atlas' && !route.scope && !route.capture;
  const landing = (!window.location.hash || bareExplorer) && workspaces.length > 0;
  const current = route.scope ? workspaces.find(item => sameScope(item.scope, route.scope)) : landing ? undefined : workspaces[0];
  const handbook = Boolean(current?.has_context);
  // Guide pages and workspace tools share one navigation, so the product guide loads for both.
  const context = useContextData(handbook && current ? workspacePath(current.scope) : undefined,route.capture,!scoped,
    route.section==='reviews' ? 'queue' : route.review ? route.id : undefined);
  const preferences = usePreferences(handbook && current && !route.capture ? workspacePath(current.scope) : undefined);
  const canUseAgent = session.role === 'owner' || session.role === 'agent';
  // An older explorer link to one record opens that record's page, on the matching part.
  useEffect(() => {
    if (!handbook || !context.index) return;
    const target = recordFromExplorer(route, kind => sectionOfKind(kind)?.id);
    if (target && context.index.byId.has(target.id!)) setRoute({ scope: current?.scope, ...target }, true);
  }, [handbook, context.index, route]);
  // The full Search page has no header search box. Its own box answers the same shortcuts.
  useEffect(() => {
    if (!handbook || route.view === 'atlas' || route.section !== 'search') return;
    const focus = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const editable = event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]');
      if ((!editable && event.key === '/') || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        const box = document.querySelector<HTMLInputElement>('main input[aria-label="Search all records"]');
        if (!box) return;
        event.preventDefault();
        box.focus();
        box.select();
      }
    };
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, [handbook, route.view, route.section]);
  const searchIndex=useMemo(()=>context.index && handbookFields(context.index),[context.index]);
  const view: View = handbook ? 'guide' : route.view === 'guide' ? 'operations' : route.view;
  const effectiveRoute = { ...route, view, scope: current?.scope ?? route.scope };

  const navigate: Navigate = (changes, replace) => {
    setRoute({ scope: current?.scope, ...changes }, replace);
  };

  // A product opens on its map. Products without a guide yet open their inventory.
  function openProduct(item: Inventory, replace = false) {
    navigate({ ...clearedSelection, scope:item.scope, capture:undefined,
      ...(!item.has_context ? { view:'atlas', section:'features' } : { view:'guide', section:'map' }) }, replace);
  }
  useEffect(() => {
    if (landing && workspaces.length === 1) openProduct(workspaces[0], true);
  }, [landing, workspaces]);

  function focusPage() {
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }

  function browse(next: View) {
    setNotice('');
    navigate({ ...clearedSelection, view: next });
    focusPage();
  }

  async function reloadIndex() {
    setReloading(true);
    setError('');
    try {
      const next = await getJson<{workspaces: Inventory[]}>(indexPath);
      setWorkspaces(next.workspaces);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setReloading(false);
    }
  }

  function choose(value: string) {
    const next = workspaces.find(item => workspacePath(item.scope) === value);
    if (!next) return;
    if (route.view === 'atlas') navigate({ ...clearedSelection, scope: next.scope, section: 'features' });
    else setRoute({ ...clearedSelection, scope: next.scope, capture: undefined, view: next.has_context ? 'guide' : 'operations' });
  }

  if (landing) return <div className="product-picker">
    <header className="product-picker-header"><Brand /></header>
    <main className="product-picker-body"><div>
      <h1>Choose a product</h1>
      <p>Open a product to see what it does, the rules it follows and how they are built and tested.</p>
      <div className="product-choices">
        {workspaces.map(item=>{
          const checkout=checkoutShown(item.scope,workspaces.map(other=>other.scope));
          const where=[item.scope.repo!==item.scope.product ? item.scope.repo : '',checkout ? item.scope.worktree : ''].filter(Boolean).join(' · ');
          return <div className="product-choice" key={workspacePath(item.scope)}>
            <button type="button" title={item.scope.repo+' · '+item.scope.worktree} onClick={()=>openProduct(item)}>
              <span><strong>{productName(item.scope.product)}</strong>
                {where && <small>{where}</small>}</span>
              <ArrowRight size={20} aria-hidden="true"/>
            </button>
          </div>;
        })}
      </div>
    </div></main>
  </div>;

  const workspace = { current, workspaces, choose, reload: reloadIndex, reloading, error };
  // One navigation, search box and header action for every page of a product with a guide.
  const productNav = handbook ? <HandbookNav authenticated={!scoped} agent={canUseAgent} data={context} route={route} navigate={navigate}
    afterNavigate={focusPage} preferences={preferences} live={!!current && !workspacePath(current.scope).includes('/preview/')} /> : undefined;
  const productSearch = handbook ? (route.view !== 'atlas' && route.section==='search' ? null : <QuickSearch key={current && workspacePath(current.scope)} index={searchIndex} disabled={!context.index} connection={current ? {path:workspacePath(current.scope),capture:route.capture} : undefined} suggest={(query,ranked) => handbookSuggestions(context.index, query,ranked,searchIndex)}
    pick={id => navigate(handbookRecord(context.index, id))} submit={(query,selection) => navigate({...handbookSearch(query),...selection})} />) : undefined;
  const agentAction = handbook && canUseAgent && !route.capture && <button className="button agent-task"
    onClick={() => navigate({ ...clearedSelection, view: 'atlas', section: 'tasks', id: route.id })}
    aria-label="Add agent task" title="Add agent task">
    <Bot size={17} aria-hidden="true" /><span>Agent task</span>
  </button>;
  if (route.view === 'atlas') {
    // Atlas links always require a complete scope. Never select the first available product.
    if (!current || route.capture) return <div className="content">
      <Empty title="This workspace or snapshot is unavailable">
        <p>Use the current product link from the product guide. Historical captures open in the product guide.</p>
        <button className="button" onClick={() => setRoute({ ...clearedSelection, view: 'guide' })}>Open product guide</button>
      </Empty>
    </div>;
    // An older record link waits for the guide, then opens the record's page instead of loading the tool first.
    const redirect = handbook ? recordFromExplorer(route, kind => sectionOfKind(kind)?.id) : undefined;
    if (redirect && (!context.index || context.index.byId.has(redirect.id!))) return <p className="content" role="status">Opening…</p>;
    return <Suspense fallback={<p role="status">Opening…</p>}><Atlas contextLoaded={!!context.index} key={workspacePath(current.scope)} path={workspacePath(current.scope)}
      role={session.role} workspace={workspace} route={route} navigate={navigate}
      navigation={productNav} search={productSearch} action={agentAction || undefined}/></Suspense>;
  }

  const productCurrent = view === 'record' ? route.node?.kind === 'feature' ? 'features'
    : route.node?.kind === 'business-rule' ? 'rules' : 'operations' : view;
  return (
    <>
      <WorkspaceShell workspace={workspace} route={route} navigate={navigate} main={main} contextLoaded={!!context.index}
        action={agentAction || undefined}
        navigation={handbook ? productNav
          : <nav className="navigation" aria-label="Workspace sections">
          <span className="nav-group">Find</span>
          <button type="button" aria-current={view === 'search' ? 'page' : undefined} onClick={() => browse('search')}><Search size={18} aria-hidden="true" /><span>Search</span></button>
          <span className="nav-group">Understand</span>
          {(Object.keys(productViews) as Array<keyof typeof productViews>).map(id => {
            const { icon: Icon, label } = productViews[id];
            return <button type="button" key={id} aria-label={id === 'operations' ? 'Business Operations' : label}
              aria-current={productCurrent === id ? 'page' : undefined} onClick={() => browse(id)}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>;
          })}
          {!scoped && <>
            <span className="nav-group">Maintain</span>
            {(Object.keys(setupViews) as SetupView[]).map(id => {
              const { icon: Icon, label } = setupViews[id];
              return <button type="button" key={id} aria-current={view === id ? 'page' : undefined} onClick={() => browse(id)}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>;
            })}
          </>}
        </nav>}
        search={handbook ? productSearch
            : <MastheadSearch key={current ? workspacePath(current.scope) : 'empty'} navigate={navigate}
              path={!scoped && current ? workspacePath(current.scope) : undefined} inventoryId={current?.inventory_id} />}
      >
        {notice && <div className="content inline-error"><p className="feedback success" role="status">{notice}</p></div>}
        {handbook && current ? <Handbook key={workspacePath(current.scope)} data={context} route={route} navigate={navigate}
          scope={current.scope} path={workspacePath(current.scope)} owner={session.role === 'owner'} agent={canUseAgent} scoped={scoped}/>
          : scoped ? <Empty title="No product guide available"><p>Open your assigned product with a current workspace link.</p></Empty>
          : current && catalogView(view) ? <CatalogView key={workspacePath(current.scope)} path={workspacePath(current.scope)}
          inventory={current} route={effectiveRoute} navigate={navigate} onEdit={(node, inventory) => {
            setEdit({ seed: { kind: node.kind, record: { kind: node.kind, key: node.key, title: node.title, summary: node.summary, evidence: node.evidence } }, inventory });
          }} />
          : current ? <WorkspaceView key={workspacePath(current.scope)} path={workspacePath(current.scope)}
            owner={session.role === 'owner'} view={view as SetupView} setView={next => navigate({ view: next })} reloadIndex={reloadIndex} />
            : <div className="content no-workspaces">
              <Empty title={route.scope ? 'Workspace unavailable' : 'No attached workspaces'}><p>
                {route.scope ? 'Choose an available workspace or check the link.' : 'Attach an app from the host CLI, then reload the workspace list.'}
              </p></Empty>
              {<SetupInstructions />}
            </div>}
      </WorkspaceShell>
      {edit && current && <NewDraft endpoint={workspacePath(current.scope)} seed={edit.seed}
        inventory={edit.inventory} close={() => setEdit(undefined)} onSaved={proposal => {
          setEdit(undefined);
          navigate({ view: 'queue', node: undefined });
          setNotice('Draft #' + proposal.id + ' is ' + proposal.state + '.');
        }} />}
    </>
  );
}

function App() {
  const [session, setSession] = useState<WorkspaceIndex>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getJson<WorkspaceIndex>(indexPath, { signal: controller.signal })
      .then(setSession)
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, []);
  if (session) return <Portal session={session} />;
  return <main className="content"><Brand />{error
    ? <><Failure message={error} /><button className="button" onClick={() => location.reload()}>Retry</button></>
    : <p role="status">Opening local workspace…</p>}</main>;
}

createRoot(document.getElementById('root')!).render(<App />);
