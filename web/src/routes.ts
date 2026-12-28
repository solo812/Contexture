import {fields,orders,type Criteria,type Order} from './search-fields';
import { useEffect, useState } from 'react';
import { type Scope, type Kind, type RecordRef } from './api';
import { isKind } from './catalog-model';

export type View = 'operations' | 'features' | 'rules' | 'explorer' | 'search' | 'record' | 'plan' | 'queue' | 'records' | 'guide' | 'atlas';
export type RecordTab = 'overview' | 'paths' | 'relationships' | 'evidence';
export type Direction = 'both' | 'incoming' | 'outgoing';
export type GraphMode = 'graph' | 'list';
export type RecordPart = 'implementation' | 'verification' | 'related' | 'history' | 'source';
export const recordParts: RecordPart[] = ['implementation', 'verification', 'related', 'history', 'source'];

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
  /** Which part of a record page is open: implementation, verification, related, history or source. */
  part?: RecordPart;
  handbookOperation?: string;
  handbookFeature?: string;
  handbookOrder?: 'az' | 'operation' | 'feature';
  capture?:string;
  /** A commit that waits for a person. */
  change?:string;
  sourceSearch?:boolean;
  facets?: Record<string, string>;
}

/** Selection state that must not carry over between sections or workspaces. */
export const clearedSelection: Partial<Route> = {
  change:undefined, review:undefined, ruleHistory:undefined, feedback:undefined, criteria:undefined, sort:undefined, sourceSearch:undefined, node: undefined, query: undefined, filter: undefined, domain: undefined, tab: undefined, path: undefined,
  handbookOperation: undefined, handbookFeature: undefined, handbookOrder: undefined,
  cursor: undefined, presentation: undefined, diagram: undefined,
  step: undefined, edge: undefined, caseRecord: undefined, section: undefined, id: undefined, only: undefined, part: undefined, facets: undefined,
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
    change: /^[a-f0-9]{24}$/.exec(query.get('change') ?? '')?.[0],
    only: query.get('only') ?? undefined,
    part: recordParts.find(part => part === query.get('part')),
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
  if (route.change) params.set('change',route.change);
  if (route.only) params.set('only', route.only);
  if (route.part) params.set('part', route.part);
  for (const [field, value] of Object.entries(route.facets ?? {})) params.append('f', field + '=' + value);
  return '#' + route.view + (params.size ? '?' + params.toString() : '');
}

interface TrailState {
  prev?: string;
  scroll?: {y: number; list: number};
  /** Which collapsible sections in the page were open, by position. */
  open?: number[];
  /** The control the reader used to leave, by its text and its position among controls with that text. */
  focus?: {text: string; nth: number};
}

const controls = () => [...document.querySelectorAll<HTMLElement>('main button, main summary, main a[href]')];
const label = (element: Element) => (element.textContent ?? '').trim();

/** Where the reader is in the page, so Back can put them there again. */
function place(): Pick<TrailState, 'scroll' | 'open' | 'focus'> {
  const open = [...document.querySelectorAll('main details')].flatMap((d, i) => (d as HTMLDetailsElement).open ? [i] : []);
  const active = document.activeElement instanceof HTMLElement && document.activeElement.closest('main') ? document.activeElement : undefined;
  const text = active ? label(active) : '';
  const nth = active ? controls().filter(c => label(c) === text).indexOf(active) : -1;
  return {scroll: {y: window.scrollY, list: listPane()?.scrollTop ?? 0}, open, focus: text && nth >= 0 ? {text, nth} : undefined};
}

const listPane = () => document.querySelector<HTMLElement>('.hb-list-pane');

/** The page this one was opened from inside the portal, if any. A fresh deep link has none. */
export function previousPage(): string | undefined {
  return (window.history.state as TrailState | null)?.prev;
}

/** The record a page in the trail shows, read from its address. */
export function recordIn(hash: string | undefined): string | undefined {
  return hash ? new URLSearchParams(hash.split('?')[1] ?? '').get('id') ?? undefined : undefined;
}

/** Go back along the trail, or run the fallback when the page was opened directly. */
export function goBack(fallback: () => void) {
  if (previousPage()) window.history.back();
  else fallback();
}

// Return to the same place in a list and on the page after Back, once the restored view has rendered.
function restoreScroll() {
  const state = window.history.state as TrailState | null;
  if (!state?.scroll) return;
  const hash = window.location.hash;
  // The restored page renders, then moves focus to its heading. Wait until it is in place and apply the reader's state after that.
  let tries = 0;
  const apply = () => {
    if (window.location.hash !== hash) return;
    const details = [...document.querySelectorAll<HTMLDetailsElement>('main details')];
    const target = state.focus && controls().filter(c => label(c) === state.focus!.text)[state.focus.nth];
    const ready = details.length > Math.max(-1, ...(state.open ?? [])) && (!state.focus || target);
    if (!ready && ++tries < 20) { window.setTimeout(apply, 50); return; }
    for (const i of state.open ?? []) if (details[i]) details[i].open = true;
    const focusTarget = state.focus && controls().filter(c => label(c) === state.focus!.text)[state.focus.nth];
    focusTarget?.focus({preventScroll: true});
    window.scrollTo(0, state.scroll!.y);
    const list = listPane();
    if (list) list.scrollTop = state.scroll!.list;
  };
  requestAnimationFrame(() => window.setTimeout(apply, 0));
}

export function useRoute(): [Route, Navigate] {
  const [route, setRoute] = useState(sessionRoute);
  useEffect(() => {
    const read = () => { setRoute(sessionRoute()); restoreScroll(); };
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
    const state = (window.history.state as TrailState | null) ?? {};
    if (replace) window.history.replaceState(state, '', hash);
    else {
      // Remember where the reader was, so Back restores the same list, filters and position.
      window.history.replaceState({...state, ...place()}, '', window.location.href);
      window.history.pushState({prev: window.location.hash} satisfies TrailState, '', hash);
    }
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

/** Explorer sections that are tools of their own. An id there selects something inside the tool, not a record page. */
export const explorerTools = ['studio', 'coverage', 'guides', 'cases', 'tasks', 'indexing'];
const partOfTab: Record<string, RecordPart> = {
  implementation: 'implementation', tests: 'verification', rules: 'related', work: 'related', docs: 'related', history: 'history',
};

/**
 * An older explorer link to one record opens that record's page in the product guide, on the matching part.
 * Tool links and filtered lists keep their own destination and return undefined.
 */
export function recordFromExplorer(route: Route, sectionOf: (kind: string) => string | undefined): Partial<Route> | undefined {
  if (route.view !== 'atlas' || !route.id || !route.id.includes(':') || explorerTools.includes(route.section ?? '')) return undefined;
  const section = sectionOf(route.id.split(':')[0]);
  if (!section) return undefined;
  const traced = route.path || route.step || route.diagram ? 'implementation' : undefined;
  // A rule has its own History, with approvals and lock changes, so an older History link opens that.
  if (route.only === 'history' && route.id.startsWith('business-rule:'))
    return { ...clearedSelection, view: 'guide', section, id: route.id, ruleHistory: true };
  return { ...clearedSelection, view: 'guide', section, id: route.id, path: route.path, step: route.step, diagram: route.diagram,
    part: partOfTab[route.only ?? ''] ?? traced, presentation: route.presentation };
}
