import {useState} from 'react';
import {errorText,getJson} from './api';
import {Dialog} from './components';
import {governingRules,type ContextIndex,type ContextRecord} from './context-model';
import type {OpenRecord} from './handbook-paths';
import {excerpts} from './reader-evidence';

interface Candidate {id:string; fingerprint?:string; title:string; type:string; basis:string; scope:string; next_check:string; anchors:number[]}
interface Decision {action:string; reason:string; rule?:string; observation?:Candidate}
type ReviewAccess={path:string;reload:()=>void};
export function mappedRules(index:ContextIndex,record:ContextRecord) {
  return index.neighbors(record).filter(r=>r.kind==='business-rule');
}
export function mappingStatus(record:ContextRecord,count:number) {
  return count ? 'mapped' : record.fields['Rule mapping status']==='reviewed none' ? 'reviewed none' : 'needs review';
}
export function OperationRules({record,index,open,access}:{record:ContextRecord;index:ContextIndex;open:OpenRecord;access?:ReviewAccess}){
  const rules=mappedRules(index,record);
  const refs=excerpts(record);
  const [review,setReview]=useState<{action:string;candidate?:Candidate}>();
  const [rule,setRule]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  let candidates:Candidate[], decisions:Record<string,Decision>;
  try {
    candidates = JSON.parse(record.fields['Rule candidates'] ?? '[]');
    decisions = JSON.parse(record.fields['Candidate decisions'] ?? '{}');
    if (!Array.isArray(candidates) || !candidates.every(c=>typeof c?.id==='string' && Array.isArray(c.anchors))
        || !decisions || typeof decisions!=='object' || Array.isArray(decisions)
        || !Object.values(decisions).every(d=>typeof d?.action==='string' && typeof d.reason==='string')) {
      throw new Error('Invalid mapping data');
    }
  } catch {
    return <p role="alert">Invalid rule candidates or decisions. Check the operation record before reviewing it.</p>;
  }
  function start(action:string,candidate?:Candidate){
    setReview({action,candidate});setRule(action==='accept'?candidate!.id:'');setReason('');setError('');
  }
  async function save(){
    if(!access || !review)return;
    setBusy(true);
    try{
      await getJson(access.path+'/context/rule-review',{body:{id:record.id,version:record.version,action:review.action,candidate:review.candidate?.id,rule:rule||undefined,reason}});
      setReview(undefined);access.reload();
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  const status=mappingStatus(record,rules.length);
  const openCandidates=candidates.filter(c=>!decisions[c.id] || decisions[c.id].observation?.fingerprint!==c.fingerprint);
  const groups=governingRules(index,record);
  return <section className="hb-block operation-rules" id="operation-rules"><h3>{groups.some(group=>group.feature)?'Features and governing rules':'Governing rules'}</h3>
    <strong>{rules.length} mapped{rules.length===0 && ' · '+(status==='reviewed none'?'reviewed, none applicable':'needs review')}</strong>
    {!rules.length && <p>{status==='reviewed none'?'The owner reviewed this operation and found no applicable business rule.':'No business rule has been linked to this operation.'}</p>}
    <div className="hb-operation-branches">{groups.map(({feature,rules})=><section className="hb-operation-branch" key={feature?.id ?? 'direct'}>
      {feature ? <h4><button className="text-button" onClick={()=>open(feature,record)}>{feature.title}</button></h4>
        : groups.length>1 && <h4>Rules linked directly to this operation</h4>}
      {rules.length ? <ul>{rules.map(rule=><li key={rule.id}>
        <button className="text-button" onClick={()=>open(rule,record,feature)}>{rule.title}</button>
      </li>)}</ul> : <p className="hb-note">No governing rules linked</p>}
    </section>)}</div>
    {access && <div className="hb-actions"><button className="button" onClick={()=>start('link')}>Link existing rule</button>
      {!rules.length && !openCandidates.length && status!=='reviewed none' && <button className="button" onClick={()=>start('reviewed none')}>Record reviewed zero</button>}</div>}
    {candidates.length>0 && <><h4>Source observations for review</h4>{candidates.map(c=><details key={c.id}><summary>{c.title} <small>· {openCandidates.includes(c)?'candidate':decisions[c.id]?.action==='dismiss'?'dismissed':'reviewed'}</small></summary>
      <p>{c.type} · {c.scope}</p><p>{c.basis}</p><p>{c.next_check}</p>
      {c.anchors.map(i=>refs[i] && <details key={i}><summary>{refs[i].path} · line {refs[i].line}</summary><pre>{refs[i].code}</pre></details>)}
      {decisions[c.id] && <p>Decision reason · {decisions[c.id].reason}</p>}
      {access && openCandidates.includes(c) && <div className="hb-actions">{[['link','Link existing'],['accept','Accept as new'],['dismiss','Dismiss with reason']].map(([a,label])=><button className="button" key={a} onClick={()=>start(a,c)}>{label}</button>)}</div>}
    </details>)}</>}
    {review && <Dialog title={review.candidate?.title || 'Review governing rules'} close={()=>setReview(undefined)} busy={busy}>
      <form onSubmit={e=>{e.preventDefault();void save();}}><div className="dialog-body">
      {review.action==='link' && <label className="field">Business rule<select required value={rule} onChange={e=>setRule(e.target.value)}><option value="">Select a rule</option>{(index.byKind.get('business-rule') || []).map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>}
      {review.action==='accept' && <label className="field">Stable key for new rule<input required pattern="[A-Za-z0-9-]+" maxLength={80} value={rule} onChange={e=>setRule(e.target.value)}/></label>}
      <label className="field">Reason for this decision<textarea required value={reason} onChange={e=>setReason(e.target.value)}/></label>{error && <p role="alert">{error}</p>}</div>
      <footer className="dialog-actions"><button className="button" type="submit" disabled={busy}>Save decision</button></footer></form></Dialog>}
  </section>;
}
