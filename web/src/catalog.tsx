import {catalogFields,catalogResults} from './search-fields';
import {SearchControls} from './search-controls';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, Clipboard, FileCode2, GitFork, Network, Pencil, Search, X,
} from 'lucide-react';
import { errorText, getJson, type Catalog, type CatalogNode, type Inventory } from './api';
import {
  catalogLabels, connections, defaultFilters, domainName, edgeId, filters, lead, recordId,
  sameRecord, singularKind, type Connection,
} from './catalog-model';
import { CatalogExplorer } from './catalog-graph';
import { productName } from './guide-model';
import { OperationFeatures } from './operation-rules';
import { Empty, EvidenceList, Failure, StatePill, TypeIcon } from './components';
import { exploreRecord, openRecord, routeHash, type Navigate, type RecordTab, type Route } from './routes';

const availabilityLabels = {
  local: 'Local sample',
  production: 'Production',
  conditional: 'Conditional rollout',
  staging: 'Staging',
  unknown: 'Availability unknown',
};

export function catalogView(view: Route['view']): boolean {
  return Object.hasOwn(catalogLabels, view);
}

function Freshness({ node }: {node: CatalogNode}) {
  return <StatePill tone={node.current_inventory ? 'good' : 'warning'}>{node.current_inventory ? 'Reviewed' : 'Earlier inventory'}</StatePill>;
}

function PreviewType({ node }: { node: CatalogNode }) {
  return <div className="preview-type"><TypeIcon kind={node.kind} /><span>{singularKind[node.kind]}</span></div>;
}

function RelatedList({ items, onOpen }: {
  items: Connection[];
  onOpen: (item: CatalogNode) => void;
}) {
  return (
    <ul className="record-links">
      {items.map(({ node, edge, outgoing }) => (
        <li key={edgeId(edge)}>
          <button type="button" onClick={() => onOpen(node)}>
            <TypeIcon kind={node.kind} />
            <span><strong>{node.title}</strong><small>{outgoing ? edge.label : edge.inverse_label}</small></span>
            <ChevronRight size={16} className="record-chevron" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Preview({ node, catalog, inventory, navigate }: {
  node: CatalogNode;
  catalog: Catalog;
  inventory: Inventory;
  navigate: Navigate;
}) {
  // An operation shows its features and rules in place, so those are left out of the short connection list.
  const operation = node.kind === 'business-operation';
  const related = connections(catalog, node).filter(item => !operation || (item.node.kind !== 'feature' && item.node.kind !== 'business-rule'));
  const actions = (
    <div className="preview-actions">
      <button type="button" className="button primary" onClick={() => navigate(openRecord(node))}>Open {singularKind[node.kind].toLowerCase()}</button>
      <button type="button" className="button" onClick={() => navigate(exploreRecord(node))}><Network size={16} /> Explore</button>
    </div>
  );
  return (
    <aside className={'panel catalog-preview' + (operation ? ' operation-preview' : '')} aria-label="Record preview">
      <div className="preview-heading">
        <PreviewType node={node} />
        <code>{node.key}</code>
      </div>
      <h2>{node.title}</h2>
      <p className="preview-description">{lead(node)}</p>
      {operation && <>{actions}<OperationFeatures key={recordId(node)} operation={node} catalog={catalog} navigate={navigate} /></>}
      {related.length > 0 && <section className="preview-connections" aria-labelledby="preview-connected">
        <h3 id="preview-connected">Connected</h3>
        <RelatedList items={related.slice(0, 4)} onOpen={record => navigate(openRecord(record))} />
      </section>}
      <dl className="preview-facts">
        <div><dt>Domain</dt><dd>{domainName(node)}</dd></div>
        <div><dt>Product</dt><dd>{productName(inventory.scope.product)}</dd></div>
        <div><dt>Status</dt><dd><Freshness node={node} /></dd></div>
      </dl>
      {!operation && actions}
    </aside>
  );
}

function CatalogDirectory({ catalog, inventory, route, navigate }: {
  catalog: Catalog;
  inventory: Inventory;
  route: Route;
  navigate: Navigate;
}) {
  const query = route.query ?? '';
  const selection = route.filter ?? defaultFilters[route.view] ?? '';
  const index=useMemo(()=>catalogFields(catalog),[catalog]);
  const matches=useMemo(()=>catalogResults(catalog,index,query,{criteria:{...route.criteria,area:route.domain},sort:route.sort}),
    [catalog,index,query,route.criteria,route.domain,route.sort]);
  const options=useMemo(()=>new Map(catalog.nodes.filter(n=>!selection||n.kind===selection)
    .map(n=>[recordId(n),index.get(recordId(n))!])),[catalog,index,selection]);
  const results = selection ? matches.filter(result => result.node.kind === selection) : matches;
  const selected = results.find(result => sameRecord(result.node, route.node))?.node ?? results[0]?.node;
  const searching = route.view === 'search';
  const filtered = query || route.domain || Object.values(route.criteria ?? {}).some(Boolean);
  const emptyTitle = filtered ? 'No matching records' : 'No reviewed records in this view';
  const descriptions: Partial<Record<Route['view'], string>> = {
    operations: 'Browse the outcomes your product supports. Open an operation to see how it starts, which rules apply, and where to find the evidence.',
    features: 'Browse product capabilities and follow them to the operations, rules, and screens they support.',
    rules: 'Browse reviewed business rules and see where they apply.',
    search: 'Find an operation, feature, rule, or linked source by title, description, or record ID.',
  };
  return (
    <>
      <header className="page-heading catalog-heading">
        <div><p className="catalog-crumb">Workspace / {catalogLabels[route.view]}</p><h1>{catalogLabels[route.view]}</h1><p>{descriptions[route.view]}</p></div>
        {selected && <button type="button" className="button" onClick={() => navigate(exploreRecord(selected))}><Network size={16} /> View as graph</button>}
      </header>
      <div className="catalog-search">
        <Search size={18} aria-hidden="true" />
        <input aria-label="Filter catalog by name, ID or description" type="search" value={query}
          placeholder="Filter by name, ID or description"
          onChange={event => navigate({ query: event.target.value, node: undefined }, true)} />
        {query && <button type="button" aria-label="Clear catalog filter" className="icon-button" onClick={() => navigate({ query: undefined, node: undefined })}><X size={16} /></button>}
      </div>
      <SearchControls index={options} selection={{criteria:{...route.criteria,area:route.domain},sort:route.sort}}
        change={({criteria:{area,...criteria},sort})=>navigate({criteria,domain:area,sort,node:undefined})}/>
      <div className="catalog-filters" aria-label="Record type">
        {filters.map(({id, title}) => {
          const count = id ? matches.filter(item => item.node.kind === id).length : matches.length;
          return count === 0 && id && id !== selection ? null :
            <button type="button" key={id} aria-pressed={id === selection} onClick={() => navigate({ filter: id, node: undefined })}>
              {title} <span>{count}</span>
            </button>;
        })}
      </div>
      <div className={'catalog-directory' + (selected?.kind === 'business-operation' ? ' operation-directory' : '')}>
        <section className="catalog-results" aria-label="Catalog results">
          <p className="results-count" aria-live="polite">{results.length} {results.length === 1 ? 'record' : 'records'} · {route.domain || 'All areas'}</p>
          {results.length > 0 ? (
            <ul className="panel catalog-rows">
              {results.map(({node, reason}) => (
                <li key={recordId(node)}>
                  <button type="button" aria-pressed={sameRecord(node, selected)}
                    onClick={() => navigate({ node: { kind: node.kind, key: node.key } })}
                    onDoubleClick={() => navigate(openRecord(node))}>
                    <TypeIcon kind={node.kind} />
                    <span className="catalog-row-text"><strong>{node.title}</strong><small>
                      {searching && reason ? reason : domainName(node)} <span aria-hidden="true">·</span> {singularKind[node.kind]}
                    </small></span>
                    <ChevronRight size={16} className="record-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty title={emptyTitle}><p>{filtered
            ? 'Try another search or clear the filters.'
            : 'Accepted, evidence-backed records appear here when they are ready.'}</p>
          {filtered && <button type="button" className="button small" onClick={() => navigate({ query: undefined, domain: undefined, criteria:undefined, sort:undefined, node: undefined })}>Clear filters</button>}</Empty>}
        </section>
        {selected && <Preview node={selected} catalog={catalog} inventory={inventory} navigate={navigate} />}
      </div>
    </>
  );
}

const detailTabs: { key: RecordTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'paths', label: 'Entry paths' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'evidence', label: 'Evidence' },
];

function RecordPaths({ record, catalog, route, navigate }: {
  record: CatalogNode;
  catalog: Catalog;
  route: Route;
  navigate: Navigate;
}) {
  const paths = record.entry_paths ?? [];
  const selected = paths.find(path => path.key === route.path) ?? paths[0];
  if (!selected) return <Empty title="No reviewed entry paths"><p>Use Relationships to see documented connections for this record.</p></Empty>;
  const stepNumber = Math.min(route.step ?? 0, Math.max(0, selected.steps.length - 1));
  const step = selected.steps[stepNumber];
  const related = step?.node && catalog.nodes.find(node => sameRecord(node, step.node));
  return (
    <div className="path-layout">
      <section className="panel record-section">
        <h2>Entry paths</h2>
        <ul className="path-controls" aria-label="Entry paths">
          {paths.map(path => <li key={path.key}><button type="button" aria-pressed={selected.key === path.key}
            onClick={() => navigate({ path: path.key, step: 0 })}>{path.title}<ChevronRight size={15} /></button></li>)}
        </ul>
      </section>
      <section className="panel record-section">
        <h2>{selected.title}</h2>
        <p>{selected.summary}</p>
        <ol className="entry-steps" aria-label="Entry path steps">
          {selected.steps.map((item, index) => (
            <li key={index}><button type="button" aria-pressed={index === stepNumber} onClick={() => navigate({ path: selected.key, step: index })}>
              <span className="step-number">{index + 1}</span><span>{item.title}</span><ChevronRight size={15} />
            </button></li>
          ))}
        </ol>
      </section>
      {step && <section className="panel record-section step-evidence">
        <h2>{step.title}</h2><p>{step.summary}</p>
        {related && <button type="button" className="button small" onClick={() => navigate(openRecord(related))}>{related.title} <ArrowUpRight size={15} /></button>}
        {Boolean(step.evidence?.length) && <><h3>Source evidence</h3><EvidenceList evidence={step.evidence ?? []} /></>}
      </section>}
    </div>
  );
}

function RecordDetail({ node, catalog, inventory, route, navigate, onEdit }: {
  node: CatalogNode;
  catalog: Catalog;
  inventory: Inventory;
  route: Route;
  navigate: Navigate;
  onEdit?: (node: CatalogNode) => void;
}) {
  const tab = route.tab ?? 'overview';
  const related = connections(catalog, node);
  const features = related.filter(item => item.node.kind === 'feature');
  const rules = related.filter(item => item.node.kind === 'business-rule');
  const behavior = related.filter(item => item.node.kind !== 'feature' && item.node.kind !== 'business-rule'
    && item.node.kind !== 'endpoint' && item.node.kind !== 'document');
  const paths = node.entry_paths ?? [];
  const [notice, setNotice] = useState('');
  const recordUrl = () => new URL(routeHash({ ...route, scope: inventory.scope, node }), window.location.href).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(recordUrl());
      setNotice('Record link copied.');
    } catch {
      setNotice(recordUrl());
    }
  }
  const operation = node.kind === 'business-operation';
  const sections = [
    { label: 'Supporting features', items: operation ? [] : features },
    { label: 'Governing rules', items: operation ? [] : rules },
    { label: 'Related behavior', items: behavior },
  ].filter(section => section.items.length);
  return (
    <>
      <header className="page-heading catalog-heading record-heading">
        <div>
          <button type="button" className="text-button record-back"
            onClick={() => navigate({ view: 'operations', filter: undefined, tab: undefined, path: undefined, step: undefined, edge: undefined })}><ArrowLeft size={15} /> Business Operations</button>
          <div className="record-header-meta"><PreviewType node={node} /><code>{node.key}</code><Freshness node={node} />
            {node.availability && <StatePill>{availabilityLabels[node.availability] ?? node.availability}</StatePill>}</div>
          <h1>{node.title}</h1><p>{lead(node)}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="button" onClick={() => void copy()}><Clipboard size={16} /> Copy link</button>
          <button type="button" className="button" onClick={() => navigate(exploreRecord(node))}><Network size={16} /> Explore</button>
          {onEdit && <button type="button" className="button" onClick={() => onEdit(node)}><Pencil size={15} /> Edit</button>}
        </div>
      </header>
      {notice && <p className="feedback" role="status">{notice}</p>}
      <div className="record-tabs" aria-label="Record sections">
        {detailTabs.filter(item => item.key !== 'paths' || node.kind === 'business-operation' || paths.length > 0).map(({key, label}) =>
          <button type="button" key={key} aria-current={tab === key ? 'page' : undefined}
            onClick={() => navigate({ tab: key, path: undefined, step: undefined })}>{label}</button>)}
      </div>
      {tab === 'overview' && <div className={operation ? 'operation-overview' : 'record-overview'}>
        {operation && <>
          <section className="panel operation-summary">
            <div><h2>What it does</h2><p>{node.summary}</p></div>
            <dl className="operation-facts">
              <div><dt>Domain</dt><dd>{domainName(node)}</dd></div>
              <div><dt>Product</dt><dd>{productName(inventory.scope.product)}</dd></div>
              <div><dt>Reviewed version</dt><dd>{node.version}</dd></div>
            </dl>
          </section>
          <OperationFeatures operation={node} catalog={catalog} navigate={navigate} />
        </>}
        <div className={operation ? 'record-overview' : 'operation-overview-contents'}>
          <div className="record-stack">
            {!operation && <section className="panel record-section">
              <h2>About this record</h2><p>{node.summary}</p>
              <dl className="preview-facts">
                <div><dt>Domain</dt><dd>{domainName(node)}</dd></div>
                <div><dt>Product</dt><dd>{productName(inventory.scope.product)}</dd></div>
                <div><dt>Reviewed version</dt><dd>{node.version}</dd></div>
              </dl>
            </section>}
            {operation && <section className="panel record-section">
              <h2>Where it starts</h2>
              {paths.length > 0 ? <ul className="path-controls" aria-label="How the operation starts">
                {paths.map(path => <li key={path.key}><button type="button" onClick={() => navigate({ tab: 'paths', path: path.key, step: 0 })}>
                  <GitFork size={18} /><span><strong>{path.title}</strong><small>{path.summary}</small></span><ChevronRight size={15} />
                </button></li>)}
              </ul> : <p>No reviewed entry path is recorded yet.</p>}
            </section>}
          </div>
          <div className="record-stack">
            {sections.map(section => <section className="panel record-section" key={section.label}>
              <h2>{section.label}</h2><RelatedList items={section.items} onOpen={record => navigate(openRecord(record))} />
            </section>)}
            <section className="panel record-section"><h2>Source evidence</h2><p>{node.evidence.length} {node.evidence.length === 1 ? 'location supports' : 'locations support'} this record.</p>
              <button type="button" className="button small" onClick={() => navigate({ tab: 'evidence' })}><FileCode2 size={16} /> Review evidence</button>
            </section>
          </div>
        </div>
      </div>}
      {tab === 'paths' && <RecordPaths record={node} catalog={catalog} route={route} navigate={navigate} />}
      {tab === 'relationships' && <section className="panel record-section">
        <h2>Direct relationships</h2>{related.length > 0 ? <RelatedList items={related} onOpen={record => navigate(openRecord(record))} /> : <p>No reviewed relationships are recorded.</p>}
        {related.length > 0 && <button type="button" className="button small" onClick={() => navigate(exploreRecord(node))}><Network size={16} /> Open graph</button>}
      </section>}
      {tab === 'evidence' && <section className="panel record-section"><h2>Source evidence</h2>
        {node.evidence.length > 0 ? <EvidenceList evidence={node.evidence} /> : <p>No source evidence is attached.</p>}
      </section>}
    </>
  );
}

export function CatalogView({ path, inventory, route, navigate, onEdit }: {

  path: string;
  inventory: Inventory;
  route: Route;
  navigate: Navigate;
  onEdit?: (node: CatalogNode, inventoryId: number) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    getJson<Catalog>(path + '/catalog', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setCatalog(result);
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    });
    return () => controller.abort();
  }, [path, inventory.inventory_id, attempt]);

  if (!catalog) return <div className="content">
    {error ? <><Failure message={error} /><button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>Reload catalog</button></>
      : <p className="feedback loading" role="status">Loading the product catalog…</p>}
  </div>;

  const selected = catalog.nodes.find(node => sameRecord(node, route.node));
  const focus = selected ?? catalog.nodes.find(node => node.kind === 'business-operation') ?? catalog.nodes[0];
  return (
    <div className="content catalog-content">
      {error && <Failure message={error} />}
      {catalog.truncated && <p role="status" className="feedback warning">This workspace contains more records than the catalog can show at once.</p>}
      {catalog.published_inventory_id && catalog.published_inventory_id !== catalog.inventory_id && <p role="status" className="feedback warning">The catalog relationships were reviewed against an earlier inventory.</p>}
      {route.view === 'explorer' ? <CatalogExplorer catalog={catalog} focus={focus} route={route} navigate={navigate} />
        : route.view === 'record' ? selected ? <RecordDetail key={recordId(selected)} node={selected} catalog={catalog} inventory={inventory}
          route={route} navigate={navigate} onEdit={onEdit ? node => onEdit(node, catalog.inventory_id) : undefined} />
          : <Empty title="Record unavailable"><p>The selected record does not exist in this workspace.</p>
            <button type="button" className="button small" onClick={() => navigate({ view: 'operations', node: undefined })}>Browse operations <ArrowRight size={15} /></button></Empty>
          : <CatalogDirectory catalog={catalog} inventory={inventory} route={route} navigate={navigate} />}
    </div>
  );
}
