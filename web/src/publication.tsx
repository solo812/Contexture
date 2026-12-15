import {useState} from 'react';
import {getJson,errorText,type WorkspaceIndex,type Scope} from './api';
import {Dialog,Failure} from './components';
import type {ContextRecord} from './context-model';

interface Policy {revision:number;record_version:number;customer_key:string;title:string;summary:string;production_evidence:string;enabled:boolean;reason:string}

export function Publication({record,path}:{record:ContextRecord;path:string}) {
  const [policy,set]=useState<Policy>();
  const [error,fail]=useState('');
  const [busy,setBusy]=useState(false);
  const [review,setReview]=useState(false);
  const [choices,setChoices]=useState<Scope[]>([]);
  const currentScope=path.split('/workspaces/')[1];
  const [target,setTarget]=useState(currentScope);
  async function open(destination=currentScope) {
    fail('');setBusy(true);setReview(false);
    try {
      const workspaces=await getJson<WorkspaceIndex>('/api/v1/workspaces');
      setChoices(workspaces.workspaces.map(w=>w.scope));setTarget(destination);
      const existing=await getJson<Policy|null>(path+'/context/publication?id='+encodeURIComponent(record.id)+'&destination='+encodeURIComponent(destination));
      set(existing ? {...existing,reason:''} : {revision:0,record_version:record.version!,customer_key:record.key,title:'',summary:'',production_evidence:'',enabled:true,reason:''});
    } catch(e){fail(errorText(e));} finally {setBusy(false);}
  }
  async function save() {
    if(!policy)return;
    setBusy(true);fail('');
    try {
      const draft={customer_key:policy.customer_key,title:policy.title,summary:policy.summary,production_evidence:policy.production_evidence,enabled:policy.enabled,revision:policy.revision,reason:policy.reason};
      const [repo,worktree,product]=target.split('/');
      await getJson(path+'/context/publication',{body:{...draft,destination:{repo,worktree,product},id:record.id,version:record.version}});
      set(undefined);
    } catch(e){fail(errorText(e));} finally {setBusy(false);}
  }
  return <><button className="button" disabled={busy} onClick={()=>void open()}>Customer publication</button>
    {error && !policy && <Failure message={error}/>}
    {policy && <Dialog title="Customer publication" busy={busy} close={()=>set(undefined)}>
      <form onSubmit={e=>{e.preventDefault();if(review)void save();else setReview(true);}}><div className="dialog-body">
        <p><strong>Engineering record</strong> {record.title} · version {record.version}</p>
        <label className="field">Customer workspace<select disabled={busy || review} value={target} onChange={e=>void open(e.target.value)}>{choices.map(s=>{const key=[s.repo,s.worktree,s.product].join('/');return <option key={key} value={key}>{s.product} · {s.repo} / {s.worktree}</option>;})}</select></label>
        {target!==currentScope && <p>This decision approves applicability separately for the selected destination. Supply its production evidence.</p>}
        {policy.record_version!==record.version && <p>Source changed since approval. Review the wording against this version.</p>}
        {review ? <section><h3>Customer preview</h3>{policy.enabled ? <><h4>{policy.title}</h4><p>{policy.summary}</p><code>{policy.customer_key}</code></> : <p>Excluded from customer answers and related links.</p>}
          <button type="button" className="text-button" onClick={()=>setReview(false)}>Revise</button></section> : <>
          {([['customer_key','Public key'],['title','Customer title'],['summary','Customer explanation'],['production_evidence','Production verification evidence'],['reason','Approval or exclusion reason']] as const).map(([k,label])=><label key={k} className="field">{label}<textarea required maxLength={4000} rows={k==='summary'?4:1} value={policy[k]} onChange={e=>set({...policy,[k]:e.target.value})}/></label>)}
          <label><input type="checkbox" checked={policy.enabled} onChange={e=>set({...policy,enabled:e.target.checked})}/> Include approved wording for this product</label></>}
        {error && <Failure message={error}/>}</div><footer className="dialog-actions"><button className="button primary" disabled={busy}>{review?'Apply publication decision':'Preview customer wording'}</button></footer></form>
    </Dialog>}</>;
}
