import {routeHash,type Route,type Navigate} from './routes';
import { useState } from 'react';
import { Network } from 'lucide-react';
import { Dialog } from './components';
import { kindName, type ContextIndex, type ContextRecord } from './context-model';

function relation(origin: ContextRecord, target: ContextRecord) {
  if (origin.kind === 'operation' && target.kind === 'feature') return 'uses feature';
  if (origin.kind === 'operation' && ['business-rule','architecture-rule'].includes(target.kind)) return 'maps to rule';
  if (target.kind === 'feature' && ['business-rule','architecture-rule'].includes(origin.kind)) return 'belongs to feature';
  if (target.kind === 'tag') return 'tagged with';
  return 'references';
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
        const outgoing=current.links.includes(r.id);
        return <li key={r.id}><button onClick={()=>visit(r.id)}><small>{outgoing?'→':'←'} {outgoing?relation(current,r):relation(r,current)}</small>
          <strong>{r.title}</strong><span>{kindName(r.kind)} · {r.key}</span></button></li>;
      })}</ul>
    </div><footer className="dialog-actions">{stack.length>1 && <button className="button" onClick={()=>{setStack(stack.slice(0,-1));setQuery('');}}>Back one record</button>}
      <button className="button primary" onClick={()=>{close();open(current);}}>Open this record</button></footer></Dialog>}
  </>;
}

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
  const edges=nodes.flatMap(from=>from.links.filter(to=>seen.has(to)).map(to=>({from,to:index.byId.get(to)!})));
  const points=new Map(nodes.map((r,i)=>{
    const angle=2*Math.PI*(i-1)/Math.max(1,nodes.length-1);
    return [r.id,i===0?{x:360,y:240}:{x:360+290*Math.cos(angle),y:240+198*Math.sin(angle)}];
  }));
  const edgeId=(a:string,b:string)=>a+' / '+b;
  const edge=edges.find(e=>edgeId(e.from.id,e.to.id)===route.edge);
  return <section className="panel hb-dossier"><header><h2>{record.title} · Connections</h2><button className="button" onClick={()=>navigate({tab:undefined,edge:undefined})}>Return to record</button></header>
    <label className="field">Relationship depth<select value={depth} onChange={e=>navigate({depth:Number(e.target.value),edge:undefined})}>{[1,2,3].map(d=><option key={d}>{d}</option>)}</select></label>
    <svg viewBox="0 0 720 480" role="img" aria-label={'Connections around '+record.title}>
      {edges.map(e=>{const a=points.get(e.from.id)!,b=points.get(e.to.id)!;return <line key={edgeId(e.from.id,e.to.id)} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={edge===e?'#225cbb':'#8fa0b3'} strokeWidth={edge===e?4:2} onClick={()=>navigate({edge:edgeId(e.from.id,e.to.id)})}><title>{e.from.title} {relation(e.from,e.to)} {e.to.title}</title></line>;})}
      {nodes.map((r,i)=>{const {x,y}=points.get(r.id)!;return <g key={r.id}><circle cx={x} cy={y} r={i===0?9:6} fill="#25529a"/><title>{r.title}</title>{nodes.length<15 && <text x={x} y={y+18} textAnchor="middle" fontSize="10">{r.title.slice(0,35)}</text>}</g>;})}</svg>
    {nodes.length===80 && <p>Showing the first 80 connected records. Open a record to explore its neighbors.</p>}
    {edge && <p><strong>{edge.from.title}</strong> {relation(edge.from,edge.to)} <strong>{edge.to.title}</strong><br/>Recorded on {edge.from.id} · {edge.from.source} · {index.revision}</p>}
    <details open><summary>{edges.length} {edges.length===1?'relationship':'relationships'}</summary><ul>{edges.map(e=><li key={edgeId(e.from.id,e.to.id)}><button className="text-button" onClick={()=>navigate({edge:edgeId(e.from.id,e.to.id)})}>{e.from.title} → {e.to.title}</button></li>)}</ul></details>
  </section>;
}
