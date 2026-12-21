import {domainName, normalize, oneEdit, recordId, search, type SearchHit} from './catalog-model';
import type {Catalog, CatalogNode} from './api';
import type {ContextIndex} from './context-model';
import {otherChoice,roleChoices} from './guide-model';
import {screensOf} from './navigation';

export const labels = {
  area:'Functional area', audience:'Audience', role:'Role', feature:'Feature', endpoint:'Endpoint', screen:'Screen',
};
export type Field = keyof typeof labels;
export type Criteria = Partial<Record<Field,string>>;
export const fields = Object.keys(labels) as Field[];
export const orders = {rank:'Relevance', az:'Title A–Z', za:'Title Z–A', area:'Functional area'};
export type Order = keyof typeof orders;
export interface Selection { criteria: Criteria; sort?: Order }
type Row = Partial<Record<Field, Map<string,string>>>;
export type SearchIndex = Map<string,Row>;
function add(row:Row, field:Field, value:string, label=value) {
  if (!value.trim()) return;
  (row[field] ??= new Map()).set(value.trim(), label.trim());
}

export function catalogFields(catalog:Catalog): SearchIndex {
  const rows:SearchIndex = new Map();
  const nodes=new Map(catalog.nodes.map(n=>[recordId(n),n]));
  for(const [id,n] of nodes) {
    const row:Row={};
    rows.set(id,row);
    add(row,'area',domainName(n));
    for(const label of n.audiences ?? []) for(const name of roleChoices(label)) add(row,'audience',name);
    for(const label of n.roles ?? []) for(const name of roleChoices(label)) add(row,'role',name);
  }
  function link(id:string, target?:CatalogNode) {
    const row=rows.get(id);
    if(!target || !row) return;
    if(target.kind==='feature'||target.kind==='endpoint'||target.kind==='screen')
      add(row,target.kind,recordId(target),target.title);
  }
  for(const [id,n] of nodes) {
    link(id,n);
    for(const path of n.entry_paths ?? []) for(const step of path.steps)
      if(step.node) link(id,nodes.get(recordId(step.node)));
  }
  for(const edge of catalog.edges) {
    if(edge.relation==='related-to') continue;
    const a=recordId(edge.from), b=recordId(edge.to);
    link(a,nodes.get(b));
    link(b,nodes.get(a));
  }
  // A shared screen can call unrelated endpoints. Only follow explicitly
  // linked features, never every request on a screen or a neighboring operation.
  for(const [id,n] of nodes) if(n.kind==='business-operation') {
    const row=rows.get(id)!;
    for(const feature of row.feature?.keys() ?? []) {
      const child=rows.get(feature)!;
      for(const key of ['endpoint','audience','role'] as const)
        for(const [value,label] of child[key] ?? []) add(row,key,value,label);
    }
  }
  return rows;
}

export function handbookFields(index:ContextIndex): SearchIndex {
  const rows:SearchIndex=new Map();
  const names:Record<string,Field>={'business area':'area','functional area':'area',area:'area',domain:'area',
    audience:'audience',audiences:'audience',role:'role',roles:'role',actor:'role',actors:'role',
    endpoint:'endpoint',endpoints:'endpoint','api endpoint':'endpoint','api endpoints':'endpoint'};
  for(const r of index.records) {
    const row:Row={};
    rows.set(r.id,row);
    // A rule applies on the screens its features and operations appear on, not only those it links.
    if(r.kind==='business-rule'||r.kind==='architecture-rule')
      for(const {record:screen} of screensOf(index,r)) add(row,'screen',screen.id,screen.title || screen.key);
    for(const target of [r,...index.neighbors(r)]) {
      if(target.kind==='feature'||target.kind==='endpoint'||target.kind==='screen')
        add(row,target.kind,target.id,target.title || target.key);
      if(target!==r && !(r.kind==='operation' && target.kind==='feature')) continue;
      for(const [name,raw] of Object.entries(target.fields ?? {})) {
        const field=name.trim().toLowerCase();
        if(!Object.hasOwn(names,field))continue;
        const key=names[field];
        if(!key || (target!==r && key==='area')) continue;
        // Role and audience values are often sentences. Filter on their short names; anything else is "Other".
        for(const value of key==='role'||key==='audience' ? roleChoices(raw) : raw.split(/[\n;]+/)) add(row,key,value);
      }
    }
  }
  return rows;
}

export function accepts(row:Row | undefined, criteria:Criteria) {
  return fields.every(key=>!criteria[key] || (criteria[key]==='?' ? !row?.[key]?.size : row?.[key]?.has(criteria[key]!)));
}

export function choices(index:SearchIndex, criteria:Criteria, key:Field) {
  const options=new Map<string,{label:string;count:number}>();
  const other={...criteria,[key]:undefined};
  for(const row of index.values()) {
    const eligible=accepts(row,other);
    const values=row[key] ?? new Map([['?', 'Unspecified']]);
    for(const [value,label] of values){
      if(!options.has(value))options.set(value,{label,count:0});
      if(eligible) options.get(value)!.count++;
    }
  }
  if(criteria[key] && !options.has(criteria[key])) options.set(criteria[key],{label:criteria[key],count:0});
  const last=(value:string)=>value==='?'?2:value===otherChoice?1:0;
  return [...options].sort(([a,x],[b,y])=>last(a)-last(b) || x.label.localeCompare(y.label));
}

export function fieldMatch(row:Row|undefined, title:string, query:string) {
  if(!row || !query.trim())return false;
  const values=fields.flatMap(key=>[...row[key]?.values() ?? []]);
  const words=normalize([title,...values].join(' ')).split(' ');
  const normalized=normalize(query);
  return !!normalized && normalized.split(' ').every(term=>words.some(word=>word.startsWith(term)||oneEdit(term,word)));
}

export function sortResults<T>(items:T[],sort:Order|undefined,index:SearchIndex,id:(item:T)=>string,title:(item:T)=>string){
  if(!sort || sort==='rank')return items;
  const area=(item:T)=>index.get(id(item))?.area?.keys().next().value ?? '';
  return [...items].sort((a,b)=>(sort==='area' && area(a).localeCompare(area(b))) ||
    (sort==='za'?-1:1)*title(a).localeCompare(title(b),undefined,{numeric:true}));
}

export function catalogResults(catalog:Catalog, index:SearchIndex, query:string, selection:Selection) {
  const hits:SearchHit[]=search(catalog,query);
  if(query.trim()){
    const found=new Set(hits.map(h=>recordId(h.node)));
    for(const node of catalog.nodes) {
      const id=recordId(node);
      if(!found.has(id)&&fieldMatch(index.get(id),node.title,query))
        hits.push({node,reason:'Matching field or link',rank:40});
    }
  }
  return sortResults(hits.filter(h=>accepts(index.get(recordId(h.node)),selection.criteria)),
    selection.sort,index,h=>recordId(h.node),h=>h.node.title);
}
