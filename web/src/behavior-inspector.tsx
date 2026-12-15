import {useState} from 'react';
import {sectionOfKind,type ContextIndex,type ContextRecord} from './context-model';
import {excerpts} from './reader-evidence';
import {routeHash,type Navigate,type Route} from './routes';

interface Scenario {id:string; target:string; level:string; state:string; assertion:string; test?:string; run?:string; run_revision?:string; evidence_date?:string; skip?:string; scope:string[]}
interface Entry {id:string; title:string; route:string; placement:string; steps:{title:string; path:string; line:number; rules?:string[]; failure?:string; states?:string[]}[]}
function rows<T>(raw:string|undefined):T[] {
  try {const values=JSON.parse(raw || '[]');return Array.isArray(values)?values:[];} catch {return [];}
}
export function BehaviorInspector({record,index,route,navigate}:{record:ContextRecord;index:ContextIndex;route:Route;navigate:Navigate}) {
  const [state,setState]=useState('');
  const scenarios=new Map<string,Scenario>();
  for(const item of index.records) for(const s of rows<Scenario>(item.fields['Behavior scenarios'])) {
    if(item.id===record.id || s.scope?.includes(record.id)) scenarios.set(s.id,s);
  }
  const entries=rows<Entry>(record.fields['Entry paths']);
  const entry=entries.find(e=>e.id===route.path) ?? entries[0];
  const step=entry?.steps[route.step ?? 0];
  const selected={...route,id:record.id,path:entry?.id,step:route.step};
  const items=Array.from(scenarios.values()).filter(s=>!state || s.state===state);
  const anchors=step ? excerpts(record).filter(e=>e.path===step.path && e.start<=step.line && (e.end ?? e.line)>=step.line) : [];
  return <>
    {entry && <section className="hb-block"><h3>Entry paths</h3>
      <label className="field">Screen and placement<select value={entry.id} onChange={e=>navigate({...selected,path:e.target.value,step:0})}>{entries.map(e=><option key={e.id} value={e.id}>{e.route} · {e.placement}</option>)}</select></label>
      <ol>{entry.steps.map((s,i)=><li key={i}><button className="text-button" aria-pressed={step===s} onClick={()=>{setState('');navigate({...selected,step:i});}}>{s.title}</button></li>)}</ol>
      {step && <><code>{step.path}:{step.line}</code>{anchors.map((a,i)=><pre key={i}>{a.code}</pre>)}</>}
      {step && <><h4>Governing rules</h4>{step.rules?.length ? <ul>{step.rules.map(id=>{const rule=index.byId.get(id);return rule && <li key={id}><a href={routeHash({...route,id,section:sectionOfKind(rule.kind)?.id,path:undefined,step:undefined})}>{rule.title}</a></li>;})}</ul> : <p>No direct rule mapped to this step.</p>}
        <h4>Failure path</h4><p>{step.failure || 'Unknown for this step'}</p>
        {step.states?.map(s=><button key={s} className="text-button" onClick={()=>setState(s)}>Inspect {s} assertions</button>)}</>}
      <a href={routeHash(selected)} target="_blank" rel="noreferrer">Open selection in a new tab</a>
    </section>}
    <details className="hb-block" open={state ? true : undefined}><summary>Test coverage by behavior</summary>
      {scenarios.size>0 && <label className="field">UI state<select value={state} onChange={e=>setState(e.target.value)}><option value="">All states</option>{[...new Set(Array.from(scenarios.values()).map(s=>s.state))].map(s=><option key={s}>{s}</option>)}</select></label>}
      {['Unit','Integration','UI'].map(level=>{const scoped=items.filter(s=>s.level===level);return <details key={level}><summary>{level} · {scoped.length ? scoped.filter(s=>s.test && !s.skip).length+' / '+scoped.length+' mapped' : record.fields[level+' applicability']==='None' ? '0 / 0 · none applicable' : scenarios.size && state ? 'No recorded obligations for this state' : 'Applicability unknown'}</summary>
        {scoped.map(s=><section key={s.id}><strong>{s.assertion}</strong><p>{s.target} · {s.state}</p><p>{s.test || 'Missing assertion'} · {s.run && s.run_revision && index.revision.includes(s.run_revision) ? s.run+' · '+(s.evidence_date || 'Date unknown') : s.run ? 'Run from another or unknown revision' : 'Run unavailable'}{s.skip && ' · Skipped: '+s.skip}</p></section>)}</details>;})}
    </details>
  </>;
}
