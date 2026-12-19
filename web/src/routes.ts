import {fields,orders,type Criteria,type Order} from './search-fields';
import { useEffect, useState } from 'react';
import { type Scope, type Kind, type RecordRef } from './api';
import { isKind } from './catalog-model';

export type View = 'operations' | 'features' | 'rules' | 'explorer' | 'search' | 'record' | 'plan' | 'queue' | 'records' | 'guide' | 'atlas';
export type RecordTab = 'overview' | 'paths' | 'relationships' | 'evidence';
export type Direction = 'both' | 'incoming' | 'outgoing';
export type GraphMode = 'graph' | 'list';

const views: View[] = ['operations', 'features', 'rules', 'explorer', 'search', 'record', 'plan', 'queue', 'records', 'guide', 'atlas'];
const tabs: RecordTab[] = ['overview', 'paths', 'relationships', 'evidence'];
const directions: Direction[] = ['both', 'incoming', 'outgoing'];

export interface Route {
  view: View;
  scope?: Scope;
  node?: RecordRef;
  query?: string;
  criteria?: Criteria;
  sort?: Order;
  filter?: Kind | '';
  domain?: string;
  tab?: RecordTab;
  path?: string;
  step?: number;
  mode?: GraphMode;
  depth?: number;
  direction?: Direction;
  edge?: string;
  review?: boolean;
  ruleHistory?: boolean;
  feedback?: boolean;
  caseRecord?: string;
  /** Authenticated Atlas navigation and handbook selection. */
  cursor?: string;
  presentation?: string;
  diagram?: string;
  section?: string;
  id?: string;
  only?: string;
  handbookOperation?: string;
  handbookFeature?: string;
  handbookOrder?: 'az' | 'operation' | 'feature';
  capture?:string;
  sourceSearch?:boolean;
  facets?: Record<string, string>;
}

/** Selection state that must not carry over between sections or workspaces. */
export const clearedSelection: Partial<Route> = {
  review:undefined, ruleHistory:undefined, feedback:undefined, criteria:undefined, sort:undefined, sourceSearch:undefined, node: undefined, query: undefined, filter: undefined, domain: undefined, tab: undefined, path: undefined,
  handbookOperation: undefined, handbookFeature: undefined, handbookOrder: undefined,
  cursor: undefined, presentation: undefined, diagram: undefined,
  step: undefined, edge: undefined, caseRecord: undefined, section: undefined, id: undefined, only: undefined, facets: undefined,
};

export type Navigate = (changes: Partial<Route>, replace?: boolean) => void;

function sessionRoute(): Route {
  const [fragment, params] = window.location.hash.slice(1).split('?');
  // Previously shared record links still resolve to the same product and selection.
  const name = fragment === 'handbook' ? 'guide' : fragment;
  const query = new URLSearchParams(params);
  const kind = query.get('kind');
  const key = query.get('key');
  const repo = query.get('repo');
  const worktree = query.get('worktree');
  const product = query.get('product');
  const filter = query.get('type');
  const criteria:Criteria={};
  for(const field of fields) {
    const value=query.get('by-'+field);
    if(value) criteria[field]=value;
  }
  const order=query.get('sort');
  const tab = query.get('tab') as RecordTab;
  const direction = query.get('direction') as Direction;
  const step = Number(query.get('step') || 0);
  const depth = Number(query.get('depth') || 1);
  const facets: Record<string, string> = {};
  for (const entry of query.getAll('f')) {
    const split = entry.indexOf('=');
    if (split > 0) facets[entry.slice(0, split)] = entry.slice(split + 1);
  }
  return {
    view: views.includes(name as View) ? name as View : 'operations',
    scope: repo && worktree && product ? { repo, worktree, product } : undefined,
    node: isKind(kind) && key ? { kind, key } : undefined,
    criteria:Object.keys(criteria).length?criteria:undefined,
    sort:order && Object.hasOwn(orders,order)?order as Order:undefined,
    query: query.get('q') ?? undefined,
    filter: filter === 'all' ? '' : isKind(filter) ? filter : undefined,
    domain: query.get('domain') ?? undefined,
    tab: tabs.includes(tab) ? tab : undefined,
    path: query.get('path') ?? undefined,
    step: Number.isSafeInteger(step) && step >= 0 ? step : undefined,
    mode: query.get('mode') === 'list' ? 'list' : undefined,
    depth: depth === 2 || depth === 3 ? depth : undefined,
    direction: directions.includes(direction) ? direction : undefined,
    edge: query.get('edge') ?? undefined,
    ruleHistory: query.get('history') === '1',
    review: query.get('review') === '1',
    feedback: query.get('feedback') === '1',
    caseRecord: query.get('caseRecord') ?? undefined,
    cursor: query.get('cursor') ?? undefined,
    presentation: query.get('as') ?? undefined,
    diagram: query.get('diagram') ?? undefined,
    section: query.get('section') ?? undefined,
    id: query.get('id') ?? undefined,
    handbookOperation: query.get('op') ?? undefined,
    handbookFeature: query.get('feature') ?? undefined,
    handbookOrder: (['az','operation','feature'] as const).find(order => order === query.get('order')),
    sourceSearch:query.get('source')==='1',
    capture: query.get('capture') ?? undefined,
    only: query.get('only') ?? undefined,
    facets: Object.keys(facets).length ? facets : undefined,
  };
}

export function routeHash(route: Route): string {
  const params = new URLSearchParams();
  if (route.scope) {
    params.set('repo', route.scope.repo);
    params.set('worktree', route.scope.worktree);
    params.set('product', route.scope.product);
  }
  if (route.node) {
    params.set('kind', route.node.kind);
    params.set('key', route.node.key);
  }
  if(route.sort && route.sort!=='rank')params.set('sort',route.sort);
  for(const field of fields)if(route.criteria?.[field])params.set('by-'+field,route.criteria[field]!);
  if (route.query) params.set('q', route.query);
  if (route.filter !== undefined) params.set('type', route.filter || 'all');
  if (route.domain) params.set('domain', route.domain);
  if (route.tab && route.tab !== 'overview') params.set('tab', route.tab);
  if (route.path) params.set('path', route.path);
  if (route.step) params.set('step', String(route.step));
  if (route.mode === 'list') params.set('mode', 'list');
  if (route.depth && route.depth !== 1) params.set('depth', String(route.depth));
  if (route.direction && route.direction !== 'both') params.set('direction', route.direction);
  if (route.edge) params.set('edge', route.edge);
  if (route.ruleHistory) params.set('history','1');
  if (route.review) params.set('review','1');
  if (route.feedback) params.set('feedback','1');
  if (route.caseRecord) params.set('caseRecord', route.caseRecord);
  if (route.cursor) params.set('cursor', route.cursor);
  if (route.presentation) params.set('as', route.presentation);
  if (route.diagram) params.set('diagram', route.diagram);
  if (route.section) params.set('section', route.section);
  if (route.id) params.set('id', route.id);
  if (route.handbookOperation) params.set('op', route.handbookOperation);
  if (route.handbookFeature) params.set('feature', route.handbookFeature);
  if (route.handbookOrder) params.set('order', route.handbookOrder);
  if(route.sourceSearch)params.set('source','1');
  if (route.capture) params.set('capture',route.capture);
  if (route.only) params.set('only', route.only);
  for (const [field, value] of Object.entries(route.facets ?? {})) params.append('f', field + '=' + value);
  return '#' + route.view + (params.size ? '?' + params.toString() : '');
}

export function useRoute(): [Route, Navigate] {
  const [route, setRoute] = useState(sessionRoute);
  useEffect(() => {
    const read = () => setRoute(sessionRoute());
    window.addEventListener('popstate', read);
    window.addEventListener('hashchange', read);
    return () => {
      window.removeEventListener('popstate', read);
      window.removeEventListener('hashchange', read);
    };
  }, []);
  const navigate: Navigate = (changes, replace) => {
    const next = { ...route, ...changes };
    const hash = routeHash(next);
    if (window.location.hash === hash) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', hash);
    setRoute(next);
  };
  return [route, navigate];
}

export function openRecord(node: RecordRef): Partial<Route> {
  return { view: 'record', node, tab: undefined, path: undefined, step: undefined, edge: undefined };
}

export function exploreRecord(node?: RecordRef): Partial<Route> {
  return { view: 'explorer', node, edge: undefined };
}
