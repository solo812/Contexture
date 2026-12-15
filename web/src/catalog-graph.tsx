import { ArrowRight, ArrowUpRight, GitFork, List, Network } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import type { Catalog, CatalogEdge, CatalogNode } from './api';
import { Empty, EvidenceList, StatePill, TypeIcon } from './components';
import { edgeId, lead, recordId, sameRecord, singularKind } from './catalog-model';
import { exploreRecord, openRecord, type Navigate, type Route } from './routes';

const MAX_GRAPH_NODES = 32;
const WIDTH = 238;
const HEIGHT = 60;
const COLUMN_GAP = 154;
const ROW_GAP = 78;

function activate(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

interface ExploredNode { node: CatalogNode; level: number }

function explore(catalog: Catalog, focus: CatalogNode, route: Route) {
  const depth = route.depth ?? 1;
  const direction = route.direction ?? 'both';
  const index = new Map(catalog.nodes.map(node => [recordId(node), node]));
  const found = new Map<string, ExploredNode>([[recordId(focus), {node: focus, level: 0}]]);
  const edges = new Map<string, CatalogEdge>();
  const branches = direction === 'both' ? [-1, 1] : direction === 'incoming' ? [-1] : [1];
  for (const way of branches) {
    let layer = new Set([recordId(focus)]);
    const visited = new Set(layer);
    for (let hop = 1; hop <= depth && layer.size; hop++) {
      const next = new Set<string>();
      for (const edge of catalog.edges) {
        const near = recordId(way === -1 ? edge.to : edge.from);
        if (!layer.has(near)) continue;
        const far = recordId(way === -1 ? edge.from : edge.to);
        const node = index.get(far);
        if (!node) continue;
        edges.set(edgeId(edge), edge);
        if (!found.has(far)) found.set(far, { node, level: hop * way });
        if (!visited.has(far)) next.add(far);
      }
      for (const id of next) visited.add(id);
      layer = next;
    }
  }
  return { nodes: [...found.values()], edges: [...edges.values()] };
}

function short(text: string, capacity: number) {
  return text.length > capacity ? text.slice(0, capacity - 1).trimEnd() + '…' : text;
}

function GraphCanvas({ nodes, edges, active, select, selected }: {
  nodes: ExploredNode[];
  edges: CatalogEdge[];
  active: CatalogNode;
  select: Navigate;
  selected?: string;
}) {
  const limited = nodes.slice(0, MAX_GRAPH_NODES);
  const levels = Array.from(new Set(limited.map(item => item.level))).sort((a, b) => a - b);
  const columns = levels.map(level => limited.filter(item => item.level === level));
  const rows = Math.max(1, ...columns.map(column => column.length));
  const height = Math.max(290, rows * ROW_GAP + 62);
  const width = levels.length * WIDTH + (levels.length - 1) * COLUMN_GAP + 54;
  const positions = new Map<string, { x: number; y: number; level: number }>();
  columns.forEach((column, columnIndex) => column.forEach((item, row) => {
    positions.set(recordId(item.node), {
      x: 27 + columnIndex * (WIDTH + COLUMN_GAP),
      y: (height - column.length * ROW_GAP) / 2 + row * ROW_GAP,
      level: item.level,
    });
  }));
  return (
    <>
      <div className="graph-viewport" tabIndex={0} aria-label="Scrollable relationship graph">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Directed relationship graph">
          <defs>
            <marker id="relationship-arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto">
              <path d="M1 1 L7 4 L1 7Z" fill="currentColor" />
            </marker>
          </defs>
          {levels.map((level, index) => (
            <text key={level} x={27 + index * (WIDTH + COLUMN_GAP)} y={22} className="graph-column-label">
              {level === 0 ? 'Focus' : (level < 0 ? 'Incoming' : 'Outgoing') + (Math.abs(level) > 1 ? ' · ' + Math.abs(level) + ' hops' : '')}
            </text>
          ))}
          {edges.map(edge => {
            const from = positions.get(recordId(edge.from));
            const to = positions.get(recordId(edge.to));
            if (!from || !to || from.level === to.level) return null;
            const reversed = from.x > to.x;
            const x1 = from.x + (reversed ? 0 : WIDTH);
            const x2 = to.x + (reversed ? WIDTH + 5 : -5);
            const y1 = from.y + HEIGHT / 2;
            const y2 = to.y + HEIGHT / 2;
            const mx = (x1 + x2) / 2;
            const near = sameRecord(edge.to, active) ? from : to;
            const labelY = near.y + HEIGHT / 2 - 6;
            const labelX = near === from ? from.x + WIDTH + COLUMN_GAP / 2 : to.x - COLUMN_GAP / 2;
            const edgeKey = edgeId(edge);
            const choose = () => select({ edge: edgeKey });
            return (
              <g key={edgeKey} className={'graph-edge' + (selected === edgeKey ? ' selected' : '')}>
                <path
                  d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`}
                  className={to.level <= 0 ? 'graph-edge-incoming' : undefined}
                  markerEnd="url(#relationship-arrow)"
                />
                <g role="button" tabIndex={0} onClick={choose} onKeyDown={event => activate(event, choose)}
                  aria-label={'Inspect relationship: ' + edge.label + ' · ' + edge.from.key + ' to ' + edge.to.key}>
                  <rect x={labelX - 67} y={labelY - 15} width="134" height="21" rx="6" />
                  <text x={labelX} y={labelY} textAnchor="middle">{short(edge.label, 22)}</text>
                </g>
              </g>
            );
          })}
          {limited.map(({node, level}) => {
            const point = positions.get(recordId(node))!;
            const choose = () => select(exploreRecord(node));
            return (
              <g key={recordId(node)} role="button" tabIndex={0}
                className={'graph-node' + (level === 0 ? ' current' : '')}
                data-kind={node.kind} transform={`translate(${point.x} ${point.y})`}
                aria-label={'Focus ' + node.title}
                onClick={choose} onKeyDown={event => activate(event, choose)}>
                <rect width={WIDTH} height={HEIGHT} rx="8" />
                <rect width="5" height="32" x="1" y="14" rx="2" className="graph-node-rail" />
                <text x="18" y="24" className="graph-node-title">{short(node.title, 31)}</text>
                <text x="18" y="44" className="graph-node-type">{singularKind[node.kind]}</text>
                <title>{node.title}</title>
              </g>
            );
          })}
        </svg>
      </div>
      {nodes.length > limited.length && <p className="graph-note">Showing {limited.length} of {nodes.length} concepts. Open List to see all links in this view.</p>}
    </>
  );
}

export function CatalogExplorer({ catalog, focus, route, navigate }: {
  catalog: Catalog;
  focus?: CatalogNode;
  route: Route;
  navigate: Navigate;
}) {
  if (!focus) return <Empty title="No concepts to explore"><p>Reviewed records will appear here after they are added to this workspace.</p></Empty>;
  const {nodes, edges} = explore(catalog, focus, route);
  const records = new Map(nodes.map(item => [recordId(item.node), item.node]));
  const activeEdge = edges.find(edge => edgeId(edge) === route.edge);
  const edgeCurrent = catalog.published_inventory_id === catalog.inventory_id;
  return (
    <>
      <header className="page-heading catalog-heading">
        <div><p className="catalog-crumb">Workspace / Explore</p><h1>Concept Explorer</h1>
          <p>Follow documented relationships across operations, features, rules and screens.</p></div>
      </header>
      <div className="explorer-layout">
        <section className="panel graph-panel" aria-label="Concept explorer">
          <div className="graph-toolbar">
            <label htmlFor="graph-focus" className="visually-hidden">Focus concept</label>
            <select id="graph-focus" value={recordId(focus)} onChange={event => {
              const next = catalog.nodes.find(node => recordId(node) === event.target.value);
              if (next) navigate(exploreRecord(next));
            }}>
              {catalog.nodes.map(node => <option key={recordId(node)} value={recordId(node)}>{node.title}</option>)}
            </select>
            <div className="view-switch" aria-label="Graph display">
              <button type="button" aria-pressed={route.mode !== 'list'} onClick={() => navigate({ mode: 'graph' })}><Network size={15} /> Graph</button>
              <button type="button" aria-pressed={route.mode === 'list'} onClick={() => navigate({ mode: 'list' })}><List size={15} /> List</button>
            </div>
            <select aria-label="Relationship direction" value={route.direction ?? 'both'} onChange={event => {
              navigate({ direction: event.target.value as Route['direction'], edge: undefined });
            }}><option value="both">Both directions</option><option value="incoming">Incoming</option><option value="outgoing">Outgoing</option></select>
            <select aria-label="Relationship depth" value={route.depth ?? 1} onChange={event => navigate({ depth: Number(event.target.value), edge: undefined })}>
              <option value="1">1 hop</option><option value="2">2 hops</option><option value="3">3 hops</option>
            </select>
          </div>
          {edges.length === 0 ? <div className="graph-empty"><Empty title="No relationships in this view"><p>Try a different direction or choose another concept.</p></Empty></div>
            : route.mode !== 'list' ? <GraphCanvas nodes={nodes} edges={edges} active={focus} select={navigate} selected={route.edge} />
              : <ul className="graph-list" aria-label="Relationship list">
                {edges.map(edge => (
                  <li key={edgeId(edge)}>
                    <button type="button" className="text-button" onClick={() => navigate(exploreRecord(edge.from))}>{records.get(recordId(edge.from))?.title}</button>
                    <button type="button" className="relation-label" aria-pressed={edgeId(edge) === route.edge}
                      onClick={() => navigate({ edge: edgeId(edge) })}><ArrowRight size={14} />{edge.label}</button>
                    <button type="button" className="text-button" onClick={() => navigate(exploreRecord(edge.to))}>{records.get(recordId(edge.to))?.title}</button>
                  </li>
                ))}
              </ul>}
          <p className="graph-note" aria-live="polite">{nodes.length} {nodes.length === 1 ? 'concept' : 'concepts'} · {edges.length} {edges.length === 1 ? 'relationship' : 'relationships'} · {focus.title}</p>
        </section>
        <aside className="panel catalog-preview graph-aside" aria-label="Relationship evidence">
          {activeEdge ? <>
            <h2>Relationship evidence</h2>
            <p className="preview-description">{records.get(recordId(activeEdge.from))?.title} <strong>{activeEdge.label}</strong> {records.get(recordId(activeEdge.to))?.title}.</p>
            <StatePill tone={edgeCurrent ? 'good' : 'warning'}>{edgeCurrent ? 'Reviewed link' : 'Earlier inventory'}</StatePill>
            {activeEdge.evidence.length > 0 ? <EvidenceList evidence={activeEdge.evidence} /> : <p className="muted">No evidence attached to this relationship.</p>}
            <button type="button" className="button small" onClick={() => navigate({ edge: undefined })}>Back to concept</button>
          </> : <>
            <div className="preview-type"><TypeIcon kind={focus.kind} /><span>{singularKind[focus.kind]}</span></div>
            <h2>{focus.title}</h2>
            <p className="preview-description">{lead(focus)}</p>
            <button type="button" className="button primary" onClick={() => navigate(openRecord(focus))}>Open record <ArrowUpRight size={15} /></button>
          </>}
        </aside>
      </div>
    </>
  );
}
