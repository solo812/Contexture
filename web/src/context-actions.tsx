import { useEffect, useState, type FormEvent } from 'react';
import { getJson, errorText } from './api';
import { clearedSelection } from './routes';
import { Inbox, Plus, ScrollText } from 'lucide-react';
import { Dialog, Failure } from './components';
import { businessRuleHint, sectionOfKind, sections, type ContextIndex } from './context-model';
import type { Navigate } from './routes';

type Mode = 'new' | 'review' | 'decisions';
type Proposal = {id: number; author: string; draft: {id: string; field: string; value: string; reason: string}};
export function ContextActions({index, path, owner, reload, navigate, selected, defaultKind}: {
  index: ContextIndex; path: string; owner: boolean; reload: () => void;
  navigate: Navigate; selected?: string; defaultKind?:string;
}) {
  const [mode, setMode] = useState<Mode>();
  const [kind,setKind] = useState('business-rule');
  const [area,setArea] = useState('');
  const [title,setTitle] = useState('');
  const [key,setKey] = useState('');
  const [flow,setFlow]=useState('');
  const [sequence,setSequence]=useState('');
  const diagrammed=kind==='operation' || kind==='feature';
  const [body,setBody] = useState('');
  const [reason,setReason] = useState('');
  const [link,setLink] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  type Baseline={id:string;digest:string;title:string;text:string;source?:string};
  const [baselines,setBaselines]=useState<Baseline[]>([]);
  const [proposals,setProposals] = useState<Proposal[]>([]);
  const [revision,bump] = useState(0);
  function open(m:Mode, initialKind?:string) {if(initialKind)setKind(initialKind);setError('');setReason('');setMode(m);setLink(selected || '');}
  function visit(id:string) {
    const target=index.byId.get(id);
    navigate({view:'guide',section:sectionOfKind(target?.kind ?? id.split(':')[0])?.id,id,query:undefined,facets:undefined});
    setMode(undefined);
  }
  useEffect(()=>{
    if(mode!=='review') return;
    const controller=new AbortController();
    getJson<{proposals:Proposal[],baselines?:Baseline[]}>(path+'/context/proposals',{signal:controller.signal})
      .then(data=>{setProposals(data.proposals);setBaselines(data.baselines??[]);}).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return ()=>controller.abort();
  },[mode,path,revision]);
  async function create(event:FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response=await getJson<{id:string}>(path+'/context/create',{body:{kind,key,title,business_area:kind==='operation'?area:undefined,summary:body,process_flow:diagrammed && flow.trim()?flow:undefined,request_sequence:diagrammed && sequence.trim()?sequence:undefined,links:link?[link]:[],reason}});
      reload(); visit(response.id);setTitle('');setKey('');setBody('');setFlow('');setSequence('');
    } catch(e){setError(errorText(e));} finally {setBusy(false);}
  }
  async function decide(id:number|Baseline,accept:boolean) {
    setBusy(true);setError('');
    try {await getJson(path+'/context/decide',{body:typeof id==='number'?{id,accept,reason}:{baseline:id.id,digest:id.digest,accept,reason}});setReason('');bump(i=>i+1);reload();}
    catch(e){setError(errorText(e));}finally {setBusy(false);}
  }
  const queues = [
    {name:'Product risks and gaps',records:index.byKind.get('gap') ?? []},
    {name:'Questions awaiting an answer', records:index.records.filter(r=>r.kind==='todo' && /question/i.test(r.fields.Type || '') && !r.fields.Answer?.trim())},
    {name:'Blocked plans',records:index.records.filter(r=>r.kind==='work' && r.fields.Status==='Blocked')},
    {name:'Canonical text changed',records:index.records.filter(r=>r.fields['Hash check']==='Changed since capture')},
    {name:'Operations awaiting rule review',records:index.records.filter(r=>r.kind==='operation' && r.fields['Rule mapping status']!=='reviewed none' && !index.neighbors(r).some(n=>n.kind==='business-rule'))},
    {name:'Awaiting review',records:index.records.filter(r=>r.fields.Status?.toLowerCase()==='needs review')},
  ];
  return <>
    <button className="button" onClick={()=>open('decisions')}><Inbox size={15}/>Documentation checklist</button>
    {owner && selected?.startsWith('gap:') && <button className="button" onClick={()=>open('new','todo')}>Create work from gap</button>}
    {owner && <><button className="button" onClick={()=>open('review')}><ScrollText size={15}/>Proposed changes</button>
      <button className="button primary" onClick={()=>open('new',defaultKind==='coverage'||defaultKind==='decision'?'business-rule':defaultKind)}><Plus size={15}/>New record</button></>}
    {mode && <Dialog title={mode==='new'?'Create a context record':mode==='review'?'Review proposed changes':'Documentation checklist'} busy={busy} close={()=>setMode(undefined)}>
      {mode==='new' ? <form onSubmit={create}><div className="dialog-body">
        <label className="field">Record type<select value={kind} onChange={e=>setKind(e.target.value)}>
          {sections.filter(s=>['operation','feature','screen','business-rule','architecture-rule','agent-rule','todo','work','document','start','tag','idea','design','gap','note','job'].includes(s.kind)).map(s=><option key={s.kind} value={s.kind}>{s.singular}</option>)}
        </select></label>
        {kind==='operation' && <label className="field">Business area<input required maxLength={120} list="business-areas" value={area} onChange={e=>setArea(e.target.value)}/><datalist id="business-areas">{[...new Set(index.records.map(r=>r.fields['Business area']).filter(Boolean))].map(a=><option key={a}>{a}</option>)}</datalist></label>}
        <label className="field">Stable key<input required pattern="[A-Za-z0-9\-]+" maxLength={80} value={key} onChange={e=>setKey(e.target.value)}/></label>
        <label className="field">Title<input required maxLength={300} value={title} onChange={e=>setTitle(e.target.value)}/></label>
        {kind==='business-rule' && <p className="hb-note">{businessRuleHint}</p>}
        <label className="field">Full text<textarea required rows={5} value={body} onChange={e=>setBody(e.target.value)}/></label>
        {diagrammed && <><label className="field">Mermaid process flow<textarea rows={4} value={flow} placeholder={'flowchart TD\n  A[Request received] --> B[Outcome]'} onChange={e=>setFlow(e.target.value)}/></label>
          <label className="field">Mermaid request and response<textarea rows={4} value={sequence} placeholder={'sequenceDiagram\n  Caller->>Handler: Request\n  Handler-->>Caller: Result'} onChange={e=>setSequence(e.target.value)}/></label><small>Empty diagrams are marked as awaiting review.</small></>}
        <label className="field">Related record<input list="context-link-choices" value={link} onChange={e=>setLink(e.target.value)}/><datalist id="context-link-choices">{index.records.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</datalist></label>
        <label className="field">Reason<input required value={reason} onChange={e=>setReason(e.target.value)}/></label>
        {error && <Failure message={error}/>}</div><footer className="dialog-actions"><button className="button primary" disabled={busy}>Create record</button></footer></form> :
        <div className="dialog-body">{error && <Failure message={error}/>}
          {owner && <button className="text-button" onClick={()=>{setMode(undefined);navigate({...clearedSelection,view:'guide',section:'reviews'});}}>Rule approvals</button>}
          {mode==='decisions' ? queues.map(q=><details key={q.name} open={q===queues[0]}><summary>{q.name} ({q.records.length})</summary>
            {!q.records.length && <p>No records meet this queue’s criteria in this worktree.</p>}<ul>{q.records.map(r=><li key={r.id}><button className="text-button" onClick={()=>visit(r.id)}>{r.title}</button></li>)}</ul></details>) :
          proposals.length===0 && baselines.length===0 ? <p>No pending standard proposals.</p> : <>
            <label className="field">Review reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label>
            {baselines.map(rule=><section key={rule.id}>
              <h3>{rule.title}</h3><p>Confirm the first product guide snapshot of this existing rule. This keeps the application behavior unchanged.</p>
              <p>{rule.text}</p><small>{rule.source}</small>
              <button className="button primary" disabled={busy || !reason.trim()} onClick={()=>void decide(rule,true)}>Confirm this baseline</button>
            </section>)}
            {proposals.map(p=><section key={p.id}><h3>{index.byId.get(p.draft.id)?.title}</h3><p>{p.author} proposed changing {p.draft.field}.</p>
              <p><strong>Current</strong> {index.byId.get(p.draft.id)?.fields[p.draft.field]}</p><p><strong>Proposed</strong> {p.draft.value}</p><p>{p.draft.reason}</p>
              <button className="button" disabled={busy || !reason.trim()} onClick={()=>void decide(p.id,false)}>Reject</button>
              <button className="button primary" disabled={busy || !reason.trim()} onClick={()=>void decide(p.id,true)}>{p.draft.id.startsWith('business-rule:')?'Confirm this exact rule change':'Accept change'}</button></section>)}</>}
        </div>}
    </Dialog>}
  </>;
}
