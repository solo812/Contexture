import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, MessagesSquare, Plus, RefreshCw, Send } from 'lucide-react';
import { errorText, formatDate, getJson } from './api';
import { sectionOfKind } from './context-model';
import { routeHash } from './routes';
import './feedback.css';

const categories = {question:'Question', enhancement:'Enhancement', 'must-change':'Must change'};
const states = {open:'Open', 'in-progress':'In progress', completed:'Completed'};
const priorities = {urgent:'Urgent', high:'High', normal:'Normal', low:'Low'};
interface Thread {
  id:string; record:string; title:string; version:number; kind:keyof typeof categories;
  status:keyof typeof states; priority:keyof typeof priorities; updated_at:string;
  messages:{author:string; role:string; at:string; body:string; priority:keyof typeof priorities; status:keyof typeof states}[];
}
const options = (values:Record<string,string>) => Object.entries(values).map(([key,label])=>
  <option key={key} value={key}>{label}</option>);

interface InboxData {threads:Thread[]; role:'agent'|'owner'; credential_required:boolean}
function Compose({thread,record,save,access}:{thread?:Thread;record:string;access:InboxData;
  save:(data:object,credential:string)=>Promise<void>}) {
  const [pending,setPending]=useState(false);
  const [problem,setProblem]=useState('');
  const last=useRef({payload:'',request:''});
  async function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=e.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    if(thread?.status===data.status)delete data.status;
    if(thread?.priority===data.priority)delete data.priority;
    const credential=String(data.credential||'').trim();
    delete data.credential;
    const draft={...data,...(thread?{id:thread.id,version:thread.version}:{record})};
    const payload=JSON.stringify(draft);
    if(last.current.payload!==payload)last.current={payload,request:crypto.randomUUID()};
    setPending(true);setProblem('');
    try{
      await save({...draft,request:last.current.request},credential);
      form.reset();
      last.current={payload:'',request:''};
    }catch(error){setProblem(errorText(error))}
    finally{setPending(false)}
  }
  return <form onSubmit={send} onInput={()=>setProblem('')}>
    {!thread&&<label className="fb-wide">Subject<input required maxLength={160} name="title" placeholder="What should change?" /></label>}
    <label>Your name<input name="author" required maxLength={80} autoComplete="name" /></label>
    {thread?(access.role==='owner'&&<label>Status<select key={thread.version} name="status" defaultValue={thread.status}>{options(states)}</select></label>):
      <label>Type<select name="kind">{options(categories)}</select></label>}
    {(!thread||access.role==='owner')&&<label>Priority<select key={thread?.version} name="priority" defaultValue={thread?.priority??'normal'}>{options(priorities)}</select></label>}
    <label className="fb-wide">{thread?'Reply or explain the change':'Details'}
      <textarea name="body" required maxLength={4000} rows={3} placeholder="Describe the situation and the result you need." />
    </label>
    {access.credential_required&&<label className="fb-wide">Owner credential
      <input type="password" name="credential" autoComplete="off" required minLength={32} maxLength={128}/>
    </label>}
    <div className="fb-wide fb-foot"><small>Shared with local owners and agents. Leave out sensitive data.</small>
      <button disabled={pending}><Send size={15}/>{pending?'Saving…':thread?'Post update':'Send request'}</button></div>
    {problem&&<p className="fb-wide" role="alert">{problem}</p>}
  </form>
}

type Props={path:string;record?:string;autoOpen?:boolean};
export function Feedback(props:Props){
  return <Inbox key={props.path+'|'+props.record} {...props}/>;
}
function Inbox({path,record,autoOpen}:Props) {
  const base=path+'/context/feedback';
  const [inbox,setInbox]=useState<InboxData>();
  const threads=inbox?.threads;
  const [priority,setPriority]=useState('');
  const [notice,setNotice]=useState('');
  const [repo,worktree,product]=path.split('/').slice(-3).map(decodeURIComponent);
  const scope={repo,worktree,product};
  const selected=record?null:new URLSearchParams(window.location.hash.split('?')[1]).get('id');
  const queue=(id?:string)=>routeHash({view:'guide',scope,section:'feedback',id});
  const [problem,setProblem]=useState('');
  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [creating,setCreating]=useState(Boolean(autoOpen));
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(autoOpen){setCreating(true);panel.current?.scrollIntoView({block:'center'});}
  },[autoOpen]);
  useEffect(()=>{
    const controller=new AbortController();
    setProblem('');
    getJson<InboxData>(base+(record?'?record='+encodeURIComponent(record):''),{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setInbox(result)})
      .catch(error=>{if(!controller.signal.aborted)setProblem(errorText(error))});
    return ()=>controller.abort();
  },[base,record,refresh]);
  async function save(body:object,credential:string){
    const result=await getJson<Thread>(base,{body,receiptCredential:credential});
    setInbox(old=>old&&({...old,threads:[result,...old.threads.filter(r=>r.id!==result.id)]}));
    if(result.version===1)setCreating(false);
    setNotice(result.version===1?'Request sent.':'Update posted.');
    setFilter('');setSearch('');setPriority('');
    setRefresh(n=>n+1);
  }
  const visible=threads?.filter(t=>(!selected||t.id===selected)&&(!priority||t.priority===priority)&&(!filter||t.status===filter)&&
    [t.title,t.record,t.priority,categories[t.kind],...t.messages.flatMap(m=>[m.author,m.body])].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <section className={'fb-inbox'+(record?' fb-inline':'')} ref={panel} aria-label="Stakeholder requests">
    <div className="fb-top"><MessagesSquare size={21}/>
      {record?<h3>Requests {threads?.length? '('+threads.length+')':''}</h3>:<h1>Requests</h1>}
      <button type="button" aria-label="Refresh requests" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/></button>
      {record&&<button type="button" onClick={()=>setCreating(v=>!v)} aria-expanded={creating}>
        {!creating&&<Plus size={15}/>}{creating?'Cancel':'New request'}</button>}
    </div>
    {notice&&<p role="status">{notice}</p>}
    {creating&&record&&inbox&&<Compose record={record} save={save} access={inbox}/>}
    {selected&&<a href={queue()}>All requests</a>}
    {!record&&!selected&&<div className="fb-tools">
      <input type="search" aria-label="Search requests" placeholder="Search records, priorities and replies" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Filter priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">All priorities</option>{options(priorities)}</select>
      <select aria-label="Filter requests" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All statuses</option>{options(states)}</select>
    </div>}
    {problem?<p role="alert">{problem}</p>:!threads?<p role="status">Checking requests…</p>:!visible?.length&&!creating&&
      <p>{record?'Ask a question or suggest a change here.':threads.length?'No matching conversations.':'Open a guide record to start a conversation.'}</p>}
    {inbox&&visible?.map(t=><details key={t.id} open={selected===t.id||undefined}>
      <summary><span className="fb-marker" data-priority={t.priority}>{priorities[t.priority]}</span>
        <span><strong>{t.title}</strong><small>{categories[t.kind]} · {record?'':t.record+' · '}{states[t.status]} · {formatDate(t.updated_at)}</small></span>
        <MessagesSquare size={15}/>{t.messages.length}<ChevronDown size={16}/></summary>
      <div className="fb-links">
        {!record&&<a href={routeHash({view:'guide',scope,section:sectionOfKind(t.record.split(':')[0])?.id,id:t.record})}>View {t.record}</a>}
        {!selected&&<a href={queue(t.id)}>Open conversation</a>}
        <code>{t.id}</code>
      </div>
      {t.messages.map((m,i)=><article key={i}><strong>{m.role==='agent'?'Agent':'Owner'}</strong> · <bdi>{m.author}</bdi>
        <small>{formatDate(m.at)} · {priorities[m.priority]} · {states[m.status]}</small><p>{m.body}</p></article>)}
      <Compose thread={t} record={t.record} save={save} access={inbox}/>
    </details>)}
  </section>
}
