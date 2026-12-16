import {mappedRules,mappingStatus} from './mapping-review';
import { useState } from 'react';
import type {ContextIndex, ContextRecord} from './context-model';

interface Row {path:string; category:string; status:string; reason:string; records:string[]}
export function CaptureCoverage({record,index,open}:{record:ContextRecord; index:ContextIndex; open:(r:ContextRecord)=>void}) {
  const [category,setCategory]=useState('Markdown');
  const [filter,setFilter]=useState('');
  let inventory: {revision:string; dirty?:boolean; rows:Row[]};
  try {
    inventory=JSON.parse(record.fields.Inventory);
    if (!Array.isArray(inventory.rows)) throw new Error();
  } catch {return <p>The capture inventory could not be read.</p>;}
  const rows=inventory.rows.filter(r=>r.category===category);
  const operations=index.byKind.get('operation') || [];
  const states=operations.map(r=>({r,status:mappingStatus(r,mappedRules(index,r).length)}));
  return <section className="hb-block"><h3>Operation rule review</h3>
    {['needs review','reviewed none','mapped'].map(status=><details key={status}><summary>{states.filter(s=>s.status===status).length} / {states.length} operations · {status}</summary>
      {states.filter(s=>s.status===status).map(({r})=><p key={r.id}><button className="text-button" onClick={()=>open(r)}>{r.title}</button></p>)}</details>)}
    <h3>Source inventory</h3><p>Git revision <code>{inventory.revision}</code> · {inventory.dirty===undefined ? 'Worktree status unknown' : inventory.dirty ? 'Local changes present' : 'Clean worktree'}</p>
    <label className="field">Inventory<select value={category} onChange={e=>setCategory(e.target.value)}>{[...new Set(inventory.rows.map(r=>r.category))].map(c=><option key={c}>{c}</option>)}</select></label>
    <p>{rows.filter(r=>r.status==='Mapped').length} individually mapped / {rows.length} tracked paths</p>
    <label className="field">Filter paths or dispositions<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <table><thead><tr><th>Path</th><th>Disposition</th><th>Evidence</th></tr></thead><tbody>{rows.filter(r=>(r.path+' '+r.status).toLowerCase().includes(filter.toLowerCase())).map(r=><tr key={r.path}><td>{r.path}</td><td>{r.status} {r.reason}</td><td>{r.records.map(id=>{const item=index.byId.get(id);return item && <button key={id} className="text-button" onClick={()=>open(item)}>{item.title}</button>;})}</td></tr>)}</tbody></table>
  </section>;
}
