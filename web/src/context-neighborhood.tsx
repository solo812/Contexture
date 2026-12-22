import {routeHash,type Route,type Navigate} from './routes';
import { useState } from 'react';
import { Network } from 'lucide-react';
import { Dialog } from './components';
import { kindName, type ContextIndex, type ContextRecord } from './context-model';
import { edgesBetween, labelFrom, ontology, originLabels, type Origin, type TypedEdge } from './ontology';

/** The relations between two records, read from the ontology: recorded first, then inferred, then a plain link. */
export function relationsBetween(a: ContextRecord, b: ContextRecord): TypedEdge[] {
  return edgesBetween(ontology, a, b);
}

/** How a relation was established, in words so it does not rely on colour or line style. */
export function OriginBadge({origin}:{origin:Origin}) {
  return <span className="hb-origin" data-origin={origin}>{originLabels[origin]}</span>;
}

export function RelationLegend() {
  return <ul className="hb-relation-legend" aria-label="How relationships are drawn">
    {(['authored','inferred','link'] as Origin[]).map(origin=><li key={origin}>
      <svg width="28" height="8" aria-hidden="true"><line className="hb-edge" data-origin={origin} x1="1" y1="4" x2="27" y2="4"/></svg>
      {origin==='authored'?'Recorded relation (solid)':origin==='inferred'?'Inferred from the record kinds (dashed)':'Untyped link (dotted)'}
    </li>)}
  </ul>;
}

export function ContextNeighborhood({record,index,open,route}:{
  route:Route;record:ContextRecord; index:ContextIndex; open:(record:ContextRecord)=>void;
}) {
  const [stack,setStack] = useState<string[]>([]);
  const [query,setQuery] = useState('');
  const current = index.byId.get(stack.at(-1) ?? '');
  const close = () => {setStack([]);setQuery('');};
  const visit = (id:string) => {setStack([...stack,id]);setQuery('');};
  const linked = current ? index.neighbors(current).filter(r=>(r.title+' '+r.key+' '+r.kind).toLowerCase().includes(query.toLowerCase())) : [];
  return <>
    <button className="button" onClick={()=>visit(record.id)}><Network size={15}/>Explore connections</button>
    {current && <Dialog title="Concept Explorer" close={close} busy={false}><div className="dialog-body">
      <div className="hb-graph-focus"><small>{kindName(current.kind)}</small><h3>{current.title}</h3><code>{current.key}</code></div>
      <label className="field">Filter connected records<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <a href={routeHash({...route,id:current.id,tab:'relationships',edge:undefined})} target="_blank" rel="noreferrer">Open full graph</a><p>{linked.length} {linked.length===1?'connection':'connections'}</p>
      <ul className="hb-graph-branches">{linked.map(r=>{
        const edges=relationsBetween(current,r);
        const first=edges[0];
        const outgoing=first ? first.from===current.id : current.links.includes(r.id);
        return <li key={r.id} data-origin={first?.origin}><button onClick={()=>visit(r.id)}><small>{outgoing?'→':'←'} {first ? edges.map(e=>labelFrom(e,current.id)).join(' · ') : 'relates to'} {first && <OriginBadge origin={first.origin}/>}</small>
          <strong>{r.title}</strong><span>{kindName(r.kind)} · {r.key}</span></button></li>;
      })}</ul>
    </div><footer className="dialog-actions">{stack.length>1 && <button className="button" onClick={()=>{setStack(stack.slice(0,-1));setQuery('');}}>Back one record</button>}
      <button className="button primary" onClick={()=>{close();open(current);}}>Open this record</button></footer></Dialog>}
  </>;
}

interface PairEdge {id:string; from:ContextRecord; to:ContextRecord; relations:TypedEdge[]}

export function NeighborhoodPage({record,index,route,navigate}:{record:ContextRecord;index:ContextIndex;route:Route;navigate:Navigate}) {
  const depth=route.depth ?? 1;
  const nodes=[record];
  const seen=new Set([record.id]);
  let frontier=[record];
  for(let level=0;level<depth;level++){
    const next:ContextRecord[]=[];
    for(const r of frontier) for(const neighbor of index.neighbors(r)){
      if(!seen.has(neighbor.id) && nodes.length<80){seen.add(neighbor.id);nodes.push(neighbor);next.push(neighbor);}
    }
    frontier=next;
  }
  const edgeId=(a:string,b:string)=>a+' / '+b;
  // One line per connected pair, drawn in the direction of its first relation.
  const edges:PairEdge[]=[];
  const paired=new Set<string>();
  for(const a of nodes) for(const b of index.neighbors(a)){
    if(!seen.has(b.id)) continue;
    const pair=a.id<b.id?a.id+'\n'+b.id:b.id+'\n'+a.id;
    if(paired.has(pair)) continue;
    paired.add(pair);
    const relations=relationsBetween(a,b);
    if(!relations.length) continue;
    const forward=relations[0].from===a.id;
    const [from,to]=forward?[a,b]:[b,a];
    edges.push({id:edgeId(from.id,to.id),from,to,relations});
  }
  const points=new Map(nodes.map((r,i)=>{
    const angle=2*Math.PI*(i-1)/Math.max(1,nodes.length-1);
    return [r.id,i===0?{x:360,y:240}:{x:360+290*Math.cos(angle),y:240+198*Math.sin(angle)}];
  }));
  const edge=edges.find(e=>e.id===route.edge || edgeId(e.to.id,e.from.id)===route.edge);
  const sentence=(e:PairEdge)=>e.relations.map(r=>r.label).join(' and ');
  return <section className="panel hb-dossier"><header><h2>{record.title} · Connections</h2><button className="button" onClick={()=>navigate({tab:undefined,edge:undefined})}>Return to record</button></header>
    <label className="field">Relationship depth<select value={depth} onChange={e=>navigate({depth:Number(e.target.value),edge:undefined})}>{[1,2,3].map(d=><option key={d}>{d}</option>)}</select></label>
    <RelationLegend/>
    <svg viewBox="0 0 720 480" role="img" aria-label={'Connections around '+record.title}>
      {edges.map(e=>{const a=points.get(e.from.id)!,b=points.get(e.to.id)!;return <line key={e.id} className="hb-edge" data-origin={e.relations[0].origin} data-selected={edge===e} x1={a.x} y1={a.y} x2={b.x} y2={b.y} onClick={()=>navigate({edge:e.id})}><title>{e.from.title} {sentence(e)} {e.to.title} ({originLabels[e.relations[0].origin]})</title></line>;})}
      {nodes.map((r,i)=>{const {x,y}=points.get(r.id)!;return <g key={r.id}><circle cx={x} cy={y} r={i===0?9:6} fill="var(--primary)"/><title>{r.title}</title>{nodes.length<15 && <text x={x} y={y+18} textAnchor="middle" fontSize="10">{r.title.slice(0,35)}</text>}</g>;})}</svg>
    {nodes.length===80 && <p>Showing the first 80 connected records. Open a record to explore its neighbors.</p>}
    {edge && <p><strong>{edge.from.title}</strong> {sentence(edge)} <strong>{edge.to.title}</strong> <OriginBadge origin={edge.relations[0].origin}/><br/>
      {edge.relations[0].origin==='authored' ? 'Recorded in Relations' : edge.relations[0].origin==='inferred' ? 'Inferred: the two record kinds allow only this relation' : 'Untyped link'} · {index.revision}</p>}
    <details open><summary>{edges.length} {edges.length===1?'relationship':'relationships'}</summary><ul className="hb-relation-list">{edges.map(e=><li key={e.id} data-origin={e.relations[0].origin}><button className="text-button" onClick={()=>navigate({edge:e.id})}>{e.from.title} <em>{sentence(e)}</em> {e.to.title}</button> <OriginBadge origin={e.relations[0].origin}/></li>)}</ul></details>
  </section>;
}
