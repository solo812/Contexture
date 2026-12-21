import {useEffect, useRef, useState, type ReactNode} from 'react';
import {AlertTriangle, ArrowRight, Check, ChevronLeft, ChevronRight, Clipboard, GitPullRequest, Inbox, RefreshCw, ShieldCheck} from 'lucide-react';
import {getJson, errorText, type Role} from './api';
import {plainTitle} from './guide-model';
import type {Projection} from './atlas';
import {clearedSelection, type Route, type Navigate} from './routes';
import './cases.css';

interface Props { path:string; route:Route; navigate:Navigate }
interface Card { id:string; title:string; kind:string; summary:string; owner:string; audience:string; implementation:string; version:number; stale_note:boolean }
interface Callers { total:number; items:{id:string;title:string;current:boolean}[] }
interface Investigation {
  owner:string; actors:string; scope:string; impact:string; gap:string; hold?:string;
  total:number; unverified:number; failed:number;
  release?:{revision:string; effect:string; action:string};
}
interface Item {
  id:string; record?:Card; rule?:Card; work:string; initial:string; placement:string;
  reports:number; state:string; updated_at:string; investigation:Investigation; group_count:number;
}
interface CaseRef {id:string; version:number}
interface Match extends CaseRef {state:string; rule:string; work:string; initial:string; reports:number}
interface Check { id:string; status:string; assertion:string; actual:string; duration_ms:number }
interface Run { id:string; environment:string; input:string; evidence:string; results:Check[] }
interface Intent {
  paths:string[]; intended:string; fingerprint:string; checks:Record<string,string>; suite:Record<string,string>; versions:Record<string,string>; digest:string; brief:string; base:string;
}
interface Attempt {
  digest:string; patch:string; author:string; intent:string; diff:string; paths:string[]; replay?:Run; replay_digest:string;
  approvals:string[]; merged:string; post_merge?:Run; environment:string; verified?:boolean; rolled_back:boolean;
}
interface Event { at:string; action:string; actor:string; detail:{ after?:CaseRef; reason?:string; intent?:Intent; observation?:string; run?:string; check?:string; evidence?:string; revision?:string; passed?:boolean; affected_versions?:Record<string,string>; reconciled?:Record<string,{effect:string;version:number}>;
  review?:string; rule?:string; decision?:string; version?:number; result_version?:number } }
interface Draft { id:string; output:string }
interface Incident extends Omit<Item,'record'|'rule'|'investigation'|'group_count'> {
  record:string; rule:string; version:number; reporter:string; extra:string[]; intent?:Intent; attempts:Attempt[]; events:Event[];
}
interface Outcome {id:string; criterion:string; then:string; status:string; level:string; last_failure?:string}
interface Data {
  owner:boolean; role:Role; reporting:boolean; base:string; capture:string; total:number; cases:Item[];
  verification?:{candidate:string;revision:string;placement:string};
  case?:Incident; record?:Card; linked:Card[]; linked_total:number; paths:string[]; options:Card[]; evidence:Outcome[];
  policy?:Card; work?:Card; inventory:string; features:string[]; investigation:Investigation; effects?:Record<string,string>; callers:Record<string,Callers>;
  changed:string[]; stale:string[]; approved:boolean; can_verify:boolean; drafts?:Draft[]; matches?:Match[];
  /** Rules whose product or rule page disagrees with them. Sent by newer services; older ones omit it. */
  differences?:Difference[];
}
interface Difference { id:string; kind:'differs'|'drift'; record:string; title:string; rule?:string; source?:string; updated_at?:string;
  sentence:string; page_text?:string; record_text?:string }
type Action = {action:string; [key:string]:unknown};
type Send = (change:Action, credential?:string, match?:CaseRef)=>Promise<boolean>;
type Go = (section:string, id?:string, edge?:string, only?:string,path?:string,step?:number)=>void;
const observation:Record<string,string>={
  'unexpected-result':'Unexpected result','missing-warning':'Missing warning','wrong-recipient':'Wrong recipient',
  'missing-action':'An action was missing','wrong-decision':'A rule gave the wrong result',
  'failed-assertion':'An assertion failed','unexpected-side-effect':'An unexpected action occurred'
};
const labels:Record<string,string>={
  reported:'Decision needed',held:'On hold',reopened:'Reopened',changes:'More checks needed',rejected:'Rejected',
  confirmed:'Scope confirmed',candidate:'Awaiting replay',blocked:'Replay blocked',review:'In review',
  handoff:'Ready for handoff',merged:'Merge observed',tested:'Merged build passed',deployed:'Deployment observed',
  verified:'Reporter verified',accepted:'Owner accepted'
};
const stages=['Report','Intent','Proposal','Test replay','Approvals','Release','Context'];
const positions:Record<string,number>={confirmed:2,candidate:3,blocked:3,review:4,handoff:5,merged:5,tested:5,deployed:6,verified:6,accepted:6};
const date=(raw:string)=>new Date(raw).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const badge=(state:string)=> <span className="cs-badge" data-state={state}>{labels[state]??state}</span>;
const button=(label:string,run:()=>unknown,primary=false,disabled=false)=>
  <button type="button" className={primary?'cs-primary':''} disabled={disabled} onClick={run}>{label}{primary&&<ArrowRight size={15}/>}</button>;

export function Cases(props:Props) {
  const {path,route}=props;
  return <CasePage key={JSON.stringify([path,route.id,route.edge,route.path,route.step])} {...props}/>;
}

function CasePage({path,route,navigate}:Props) {
  const [data,setData]=useState<Data>(), [attempt,reload]=useState(0), [pending,setPending]=useState(false);
  const [error,setError]=useState(''), [message,setMessage]=useState(''), [loading,setLoading]=useState(true);
  const last=useRef<{serialized:string;request:string}|null>(null);
  const mounted=useRef(false);
  const offset=route.step??0;
  const endpoint=path+'/context/cases';
  const go:Go=(section,id,edge,only,path,step)=>navigate({...clearedSelection,view:'atlas',section,id,edge,only,path,step,
    caseRecord:section==='studio'&&edge?route.id:undefined});
  useEffect(()=>{
    mounted.current=true;
    const controller=new AbortController();
    const query=new URLSearchParams({offset:String(offset)});
    if(route.id) query.set('record',route.id);
    if(route.edge) query.set('id',route.edge);
    else if(route.id) query.set('placement',route.path??'');
    setLoading(true);
    getJson<Data>(endpoint+'?'+query,{signal:controller.signal}).then(next=>{
      if(!controller.signal.aborted){setData(next);setError('');}
    }).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>{mounted.current=false;controller.abort();};
  },[attempt,endpoint,route.id,route.edge,route.path,offset]);
  const send:Send=async(change,credential,match)=>{
    if(pending||!data)return false;
    const item=data.case;
    const payload={id:item?.id??match?.id??'',version:item?.version??match?.version??0,change};
    const serialized=JSON.stringify(payload);
    if(last.current?.serialized!==serialized)last.current={serialized,request:crypto.randomUUID()};
    setError('');setPending(true);setMessage('');
    try {
      const resp=await getJson<{id:string;state:string;version:number}>(endpoint+(credential?'/receipts':''),
        {receiptCredential:credential,body:{...payload,request:last.current.request}});
      if(!mounted.current)return false;
      last.current=null;
      if(!item)go('cases',data.record?.id,resp.id);
      else {setMessage('Saved · '+labels[resp.state]+' · v'+resp.version);reload(v=>v+1);}
      return true;
    }catch(e){if(mounted.current)setError(errorText(e));return false;}
    finally{if(mounted.current)setPending(false);}
  };
  return <div className="cs-shell">
    <div className="cs-top">
      {route.id||route.edge?<button onClick={()=>go('cases')}><ChevronLeft size={15}/> Reported discrepancies</button>:<span><Inbox size={16}/> Cases</span>}
      <button onClick={()=>reload(v=>v+1)} disabled={pending||loading}><RefreshCw size={14}/> Refresh</button>
    </div>
    {error&&<div role="alert" className="cs-warning">{error} {button('Reload',()=>reload(v=>v+1))}</div>}
    <span role="status" className="cs-muted">{pending?'Saving…':loading?'Loading evidence…':message}</span>
    {data&&<fieldset disabled={pending||loading} className="cs-body">
      {data.case?<CaseDetail data={data} item={data.case} send={send} go={go} path={path}/>:
        <>
          <h1>{data.record?data.record.title:'Reported discrepancies'}</h1>
          <p className="cs-muted">{data.record?'Reports and decisions linked to this record.':'Start with a disagreement. Compare the policy, observed behavior and test evidence.'}</p>
          {data.record?<Report data={data} record={data.record} send={send} placement={route.path??''} go={go}/>:
            <div className="cs-row">{data.reporting&&button('Choose a record to report',()=>go('features'),true)}{button('Review test coverage',()=>go('coverage'))}</div>}
          <Differences items={data.differences??[]} go={go}/>
          <InboxList data={data} go={go} offset={offset} page={step=>navigate({step})}/>
        </>}
    </fieldset>}
  </div>;
}

function Report({data,record,placement,send,go}:{data:Data;record:Card;placement:string;send:Send;go:Go}) {
  const rules=data.linked.filter(r=>['business-rule','architecture-rule','decision'].includes(r.kind));
  const policies=rules.filter(r=>r.kind!=='decision');
  const works=data.linked.filter(r=>['todo','work'].includes(r.kind));
  const [rule,setRule]=useState(policies.length===1?policies[0].id:rules.length===1?rules[0].id:''),[work,setWork]=useState(works.length===1?works[0].id:'');
  const [issue,setIssue]=useState('unexpected-result');
  const [choice,setChoice]=useState('');
  const matches=(data.matches??[]).filter(c=>c.rule===rule&&c.work===work);
  const open=matches.filter(c=>!['accepted','rejected'].includes(c.state));
  const closed=!!matches.length&&!open.length;
  const options=closed?matches:open;
  const existing=options.length===1?options[0]:options.find(c=>c.id===choice);
  const submit=()=>{
    const after=closed&&existing?{id:existing.id,version:existing.version}:undefined;
    return send({action:'report',record:record.id,placement,observation:issue,rule,work,capture:data.capture,after},
      undefined,closed?undefined:existing);
  };
  const select=(title:string,list:Card[],value:string,update:(id:string)=>void)=><label>{title}
    <select value={value} onChange={e=>update(e.target.value)}>
      <option value="">No linked {title.toLowerCase()}</option>
      {list.map(r=><option key={r.id} value={r.id}>{r.title} · {r.id}</option>)}
    </select></label>;
  if(data.role==='reader')return <p>Your reader account can view existing cases.</p>;
  if(!data.reporting)return <p>Reporting is disabled. You can still read existing cases.</p>;
  return <details className="cs-box" open={!!placement||!data.total}>
    <summary>Report a discrepancy</summary>
    <div className="cs-pad">
      <label>What happened?<select value={issue} onChange={e=>setIssue(e.target.value)}>
        {Object.entries(observation).map(([key,title])=><option key={key} value={key}>{title}</option>)}
      </select></label>
      <div className="cs-pair">{select('Decision',rules,rule,setRule)}{select('Work item',works,work,setWork)}</div>
      <p className="cs-muted">This attaches your account role, {record.id} v{record.version}, the snapshot at {data.base.slice(0,12)},
        {placement?' placement '+placement+',':''} the selected references and “{observation[issue]}”. No form values or customer details are collected.</p>
      {options.length>1&&<label>{closed?'Which closed case does this follow?':'Which open case does this belong to?'}
        <select value={existing?.id??''} onChange={e=>setChoice(e.target.value)}>
          <option value="">Select a matching case</option>
          {options.map(c=><option key={c.id} value={c.id}>{observation[c.initial]} · {labels[c.state]} · {c.id}</option>)}
        </select>
      </label>}
      {existing&&(closed?
        <p>The matching case is closed. Open it to review or reopen the decision, or start a separate case linked to it.</p>:
        <p>Matching case found. This observation will join {existing.reports} existing {existing.reports===1?'report':'reports'}.</p>)}
      <div className="cs-row">
        {button(closed?'Start new case':open.length?'Add observation':'Submit report',submit,true,!!options.length&&!existing)}
        {existing&&button('Open match',()=>go('cases',record.id,existing.id))}
        {button('Back to record',()=>go('features',record.id))}
      </div>
    </div>
  </details>;
}

const risks:Record<string,string>={
  'wrong-recipient':'Someone outside the intended audience may receive a message.',
  'missing-warning':'People may miss a required follow-up.',
  'missing-action':'People may be unable to finish the task.',
  'wrong-decision':'A decision may contradict the governing policy.',
  'failed-assertion':'The expected outcome may be missing.',
  'unexpected-side-effect':'The action may have additional consequences.'
};
function ContextFacts({info,initial}:{info:Investigation;initial:string}){
  const {owner,actors,total,unverified,failed,gap,impact,hold,release}=info;
  const unknowns=[
    !owner&&'Owner unassigned',!actors&&'Affected roles unknown',gap,
    !total?'No applicable assertions':unverified?`${unverified} of ${total} outcomes need verification`:'',
    !!failed&&`${failed} failed or conflicting`,
  ].filter(Boolean);
  return <span className="cs-context">
    <span><b>Owner</b> {owner||'Unassigned'} · <b>Affected actors</b> {actors||'Unknown'}</span>
    <span><b>Consequence</b> {impact||risks[initial]||'Confirm the impact with the reporter.'}</span>
    <span><b>Needs verification</b> {unknowns.join(' · ')||'Compare the report with the passing checks.'}</span>
    {hold&&<span className="cs-attention"><b>On hold</b> {hold}</span>}
    {release&&<span className={release.action==='accept'?'':'cs-attention'}><b>Release</b> {release.effect} · {release.revision.slice(0,12)}</span>}
  </span>;
}

/** Disagreements between a rule, the product and its rule page come first: each needs an owner decision. */
function Differences({items,go}:{items:Difference[];go:Go}) {
  if(!items.length)return null;
  return <section className="cs-box cs-group" aria-label="Needs a decision">
    <div className="cs-head"><AlertTriangle size={16}/><strong>Needs a decision</strong><small>{items.length} {items.length===1?'rule':'rules'}</small></div>
    {items.map(item=><div key={item.id} className="cs-item">
      <span><strong>{item.kind==='drift'?'Rule page wording has changed':'Product and rule disagree'} · {plainTitle(item.title||item.record)}</strong>
        <span className="cs-context"><span>{item.sentence}</span></span>
        {item.kind==='drift'&&item.page_text&&<details><summary>Compare wording</summary>
          <p><b>Rule page</b> {item.page_text}</p>{item.record_text&&<p><b>This rule</b> {item.record_text}</p>}</details>}
        <small>{[item.rule,item.source,item.updated_at&&date(item.updated_at)].filter(Boolean).join(' · ')}</small>
      </span>
      {button('Open rule',()=>go('rules',item.record))}
    </div>)}
  </section>;
}

function InboxList({data,go,offset,page}:{data:Data;go:Go;offset:number;page:(step:number)=>void}) {
  const groups=new Map<string,Item[]>();
  for(const item of data.cases){
    const key=JSON.stringify([item.rule?.id??item.record?.id??item.id,item.investigation.scope]);
    groups.set(key,[...(groups.get(key)??[]),item]);
  }
  if(!data.total)return <p className="cs-box cs-pad">No reports in this view.{data.reporting&&' Open a feature or rule to report a discrepancy.'}</p>;
  return <>
    {Array.from(groups,([key,list])=><section className="cs-box cs-group" key={key}>
      <div className="cs-head">{list.some(i=>!['accepted','rejected'].includes(i.state))?<AlertTriangle size={16}/>:<Check size={16}/>}
        <strong>{list[0].rule?.title??list[0].record?.title??'Record unavailable'}</strong>
        <span>Scope · {list[0].investigation.scope}</span>
        <small>{list[0].group_count} {list[0].group_count===1?'case':'cases'}</small>
      </div>
      {list[0].rule&&<p className="cs-pad">{list[0].rule.summary}</p>}
      {list.map(item=><button key={item.id} data-case-id={item.id} className="cs-item" onClick={()=>go('cases',item.record?.id,item.id)}>
        <span><strong>{observation[item.initial]} · {item.record?.title}</strong>
          <ContextFacts info={item.investigation} initial={item.initial}/>
          <small>{item.placement||'Portal'} · {item.work||'No linked work'} · {item.reports} {item.reports===1?'report':'reports'} · {date(item.updated_at)}</small>
        </span>
        {badge(item.state)}<ChevronRight size={16}/>
      </button>)}
    </section>)}
    <div className="cs-row"><span>{offset+1}–{offset+data.cases.length} of {data.total}</span>
    {button('Previous',()=>page(Math.max(0,offset-24)),false,!offset)}
    {button('Next',()=>page(offset+24),false,offset+24>=data.total)}</div>
  </>;
}

function Panel({title,children,tag}:{title:string;children:ReactNode;tag?:ReactNode}){
  return <section className="cs-box"><div className="cs-head"><h2>{title}</h2>{tag}</div><div className="cs-pad">{children}</div></section>;
}

// Use only fixed, status-appropriate sentences for copy. Internal records,
// branch names, observations and the discussion never enter the draft.
function supportDraft(state:string,release?:Investigation['release']){
  if(state==='accepted')return 'We verified a correction for the reported behavior. Please let us know if the problem happens again.';
  if(state==='rejected')return 'We reviewed your report and closed it without a change. Please let us know if you see a different result.';
  if(state==='reopened'||release&&release.action!=='accept')
    return 'We reopened your report. We’ll check the behavior again and follow up.';
  if(state==='held')return 'Your report is on hold. We’ll follow up after reviewing the next step.';
  if(state==='verified')return 'The reported behavior has been checked. We’ll follow up when the review is complete.';
  return 'We recorded your report. We’ll follow up after the team reviews the outcome.';
}

function CaseDetail({item,data,send,go,path}:{item:Incident;data:Data;send:Send;go:Go;path:string;}){
  const [reason,setReason]=useState(''), [confirmConflict,setConflict]=useState('');
  const [copied,setCopied]=useState('');
  const record=data.record!;
  const policy=data.policy;
  const {investigation:info}=data;
  const stage=positions[item.state]??1;
  const latest=item.attempts.at(-1);
  const stale=data.stale.length>0;
  const canRule=data.owner && stage<=4 && item.state!=='rejected';
  const propose=['confirmed','candidate','blocked','review'].includes(item.state)&&!stale;
  const act:Send=async(change,credential)=>{
    const done=await send({...change,reason},credential);
    if(done)setReason('');
    return done;
  };
  const action=(title:string,change:Action,primary=false,blocked=false)=>button(title,()=>act(change),primary,!reason.trim()||blocked);
  const reply=supportDraft(item.state,info.release);
  const open=(id:string)=>go(id.startsWith('document:')?'guides':id.startsWith('test:')?'coverage':
    id.startsWith('operation:')?'operations':id.startsWith('todo:')?'studio':id.startsWith('note:')?'studio':'features',id);
  return <>
    <p className="cs-muted" data-case-id={item.id}>{observation[item.initial]} · {item.placement||'Portal'} · {item.reports} {item.reports===1?'report':'reports'}</p>
    <div className="cs-top"><h1>{record.title}</h1>{badge(item.state)}</div>
    <ol className="cs-stages" aria-label="Case progress">{stages.map((name,i)=><li key={name} aria-current={stage===i?'step':undefined}>
      <b>{stage>i?<Check size={13}/>:i+1}</b>{name}
    </li>)}</ol>
    {stale&&<p className="cs-warning">Review again before proceeding. Changed inputs include {data.stale.join(', ')}. Earlier checks are historical.</p>}
    <div className="cs-columns">
      <div>
        {data.effects&&info.release&&<Panel title="Updated context" tag={<code>{info.release.revision.slice(0,12)}</code>}>
          {info.release.action==='accept'?
            <p>Owner acceptance recorded. Merged evidence stays separate from the current product guide’s test results. Guide publication requires a fresh review.</p>:
            <p className="cs-warning">{info.release.effect} Recheck the linked guidance before relying on it.</p>}
          {Object.entries(data.effects).map(([id,effect])=><button className="cs-item" key={id}
            onClick={()=>open(id)}>
            <span>{id}<small>{effect}</small></span><ChevronRight size={15}/>
          </button>)}
        </Panel>}
        <Panel title="Intent and evidence" tag={<code>{data.base.slice(0,12)}</code>}>
          <ContextFacts info={info} initial={item.initial}/>
          <div className="cs-fact"><small>Governing decision</small>
            {policy?<><strong>{policy.title} · v{policy.version}</strong><p>{policy.summary}</p></>:<p>No decision selected. Confirm scope with the owner.</p>}
          </div>
          <div className="cs-fact"><small>Implementation</small>
            {(record.implementation||policy?.implementation)&&<p>{record.implementation||policy?.implementation}</p>}
            <Comparison key={data.capture} data={data} record={record} path={path} go={go}/>
            {button('Trace the record',()=>go(record.kind==='operation'?'operations':'features',record.id))}
          </div>
          <div className="cs-fact"><small>Test evidence</small>
            {data.evidence.length?data.evidence.map(e=><button className="cs-item" key={e.id+e.criterion} onClick={()=>go('coverage',e.id)}>
              <span>{e.then}<small>{e.id} · {e.criterion} · {e.level}{e.last_failure?' · Prior failure #'+e.last_failure:''}</small></span>{badge(e.status)}
            </button>):<p>No applicable assertions found. The outcome is unverified.</p>}
            {info.total>data.evidence.length&&<p>Showing {data.evidence.length} of {info.total} outcomes. Open the record for full coverage.</p>}
          </div>
        </Panel>
        {item.intent&&<Panel title="Approved scope" tag={<code>{item.intent.base.slice(0,12)}</code>}>
          <p>{item.intent.paths.join(' · ')}</p>
          <details><summary>{Object.keys(item.intent.suite).length} required outcomes</summary>
            {Object.entries(item.intent.suite).map(([id,text])=><p key={id}><strong>{id}</strong> · {text}</p>)}
          </details>
          <details><summary>Exact inputs and digests</summary><pre>{JSON.stringify(item.intent,null,2)}</pre></details>
          {propose&&data.owner&&button('Add agent task',()=>go('tasks',record.id,item.id),true)}
        </Panel>}
        {latest&&<Panel title="Candidate history" tag={<GitPullRequest size={17}/>}>
          {item.attempts.length>1&&<CompareAttempts key={latest.digest} data={data} item={item} open={open}/>}
          {item.attempts.slice().reverse().map((a,index)=>
            <details key={a.digest} open={index===0}>
              <summary>Attempt {item.attempts.length-index} · {a.patch.slice(0,10)} · {a.author}</summary>
              <div className="cs-diff">{a.diff.split('\n').map((line,i)=><code key={i} data-prefix={line[0]}>{line}</code>)}</div>
              {a.replay?<CheckResults run={a.replay} title="Candidate replay" intent={getIntent(item,a)}/>:<p>No replay received.</p>}
              {a.approvals.length>0&&<p>Recorded reviews · {a.approvals.join(', ')}</p>}
              {a.merged&&<p>Merge observed · {a.merged}</p>}
              {a.post_merge&&<CheckResults run={a.post_merge} title="Merged build" intent={getIntent(item,a)}/>}
              {a.environment&&<p>Deployment observed · {a.environment}{a.rolled_back?' · Rolled back':''}</p>}
              {typeof a.verified==='boolean'&&<p>Reporter verification · {a.verified?'Confirmed':'Failed'}</p>}
              <details><summary>Receipt references</summary><pre>{JSON.stringify({id:item.id,version:item.version,candidate:a.digest,replay:a.replay_digest,patch:a.patch,intent:a.intent},null,2)}</pre></details>
            </details>)}
        </Panel>}
        {data.role!=='reader'&&<Panel title={data.owner?'Owner review':'Discuss this case'}>
          <label>Reason or question<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={1200}
            placeholder="Describe the impact or the reason for your decision"/></label>
          <p className="cs-muted">Use internal, sanitized wording. A reason is required for each action.</p>
          <div className="cs-row">
            {action('Add comment',{action:'comment'})}
            {canRule&&action('Pause for review',{action:'hold'})}
            {canRule&&action('Reject',{action:'reject'})}
            {(data.owner||data.can_verify)&&['accepted','verified','rejected','deployed','tested','merged','handoff'].includes(item.state)&&action('Reopen',{action:'reopen'})}
            {data.owner&&item.rule&&button('Propose new wording',()=>go('studio',item.rule,item.id,'edit'))}
          </div>
          {canRule&&<ConfirmScope key={item.intent?.digest??item.extra.join(',')} data={data} item={item} send={act} disabled={!reason.trim()} endpoint={path+'/context/cases'}/>}
          {propose&&item.intent&&<Propose key={item.intent.digest} intent={item.intent.digest} send={act} disabled={!reason.trim()} drafts={data.owner?data.drafts:undefined}/>}
          {item.state==='deployed'&&(data.verification?<div>
            <p>Check the deployed build <code>{data.verification.revision.slice(0,12)}</code> at {data.verification.placement||'the original placement'}.</p>
            <div className="cs-row">
              {action('Confirm at original placement',{action:'verify',...data.verification,passed:true},true)}
              {action('Verification failed',{action:'verify',...data.verification,passed:false})}
            </div>
          </div>:<p>Waiting for the original reporter to verify the deployed build.</p>)}
          {latest&&<>
            {item.state==='candidate'&&<p>Awaiting a trusted runner. The selected files have not been changed.</p>}
            {item.state==='blocked'&&<p className="cs-warning">Replay blocked. Inspect each failed or missing check and submit a new candidate.</p>}
            {item.state==='review'&&!stale&&<Review latest={latest} send={act} disabled={!reason.trim()}/>}
            {item.state==='review'&&data.owner&&action('Authorize handoff',{action:'handoff',candidate:latest.digest,replay:latest.replay_digest},true,!data.approved||stale)}
            {data.owner&&['candidate','review','blocked','handoff'].includes(item.state)&&action('Cancel candidate',{action:'cancel',candidate:latest.digest})}
            {['handoff','merged','tested'].includes(item.state)&&<p>Awaiting independent evidence of {item.state==='handoff'?'merge':item.state==='merged'?'a post-merge run':'deployment'}. This service performs no release actions.</p>}
            {item.state==='verified'&&data.owner&&<>
              {!!data.changed.length&&<label className="cs-warning"><input type="checkbox" checked={confirmConflict===data.capture} onChange={e=>setConflict(e.target.checked?data.capture:'')}/>
                I reviewed the changes to {data.changed.join(', ')}. Preserve the author’s edits. A changed rule, target, test or work item requires reopening.</label>}
              {action('Accept verified result',{action:'accept',candidate:latest.digest,capture:data.capture,acknowledge:data.changed},true,!!data.changed.length&&confirmConflict!==data.capture)}
            </>}
          </>}
        </Panel>}
      </div>
      <aside>
        <Panel title="Case details" tag={<Inbox size={16}/>}>
          <p>Scope · {info.scope}</p>
          {data.work&&<p>Linked work · {data.work.title}</p>}
          {item.events[0]?.detail.after&&button('Open prior case',()=>go('cases',record.id,item.events[0].detail.after?.id))}
          {[...new Set([record.id,item.rule,item.work,...data.features,...Object.keys(item.intent?.versions??{})])].filter(Boolean).map(id=>
            <button className="cs-item" key={id} onClick={()=>open(id)}>{id}<ChevronRight size={14}/></button>)}
          {data.linked.some(r=>['note','document','decision'].includes(r.kind))&&<details>
            <summary>Linked guidance and decisions</summary>
            {data.linked.filter(r=>['note','document','decision'].includes(r.kind)).map(r=>
              <button className="cs-item" key={r.id} onClick={()=>open(r.id)}>
                <span>{r.title}<small>{r.id}{r.stale_note?' · Stale note · Recheck before using':''}</small></span>
              </button>)}
          </details>}
          <small>{item.id} · v{item.version}</small>
        </Panel>
        <Panel title="Activity">
          <ol className="cs-history">{item.events.slice().reverse().map((entry,i)=><li key={i}>
            <small>{entry.actor} · {date(entry.at)}</small><strong>{entry.action==='wording'?'Wording review':entry.action}</strong>
            {entry.action==='wording'&&<>
              <p>{entry.detail.decision==='accept'?'Accepted':entry.detail.decision==='defer'?'Deferred':'Rejected'} · {entry.detail.rule} v{entry.detail.version}
                {entry.detail.decision==='accept'&&' → v'+entry.detail.result_version}</p>
              {entry.detail.review&&<details><summary>Review reference</summary><code>{entry.detail.review}</code></details>}
            </>}
            <p>{entry.detail.observation?observation[entry.detail.observation]:entry.detail.reason||entry.detail.evidence||entry.detail.run}</p>
            {entry.detail.revision&&<p><code>{entry.detail.revision.slice(0,12)}</code>{typeof entry.detail.passed==='boolean'&&(entry.detail.passed?' · Passed':' · Failed')}</p>}
            {entry.detail.affected_versions&&<details><summary>Release scope · {Object.keys(entry.detail.affected_versions).length}</summary>
              {Object.keys(entry.detail.affected_versions).map(id=>{
                const prior=entry.detail.reconciled?.[id];
                return <button className="cs-item" key={id} onClick={()=>open(id)}>
                  <span>{id}{prior&&<small>v{prior.version} · {prior.effect}</small>}</span>
                </button>;
              })}
            </details>}
            {entry.detail.check&&<p>Required regression · {entry.detail.check}</p>}
            {entry.action==='confirm'&&entry.detail.intent&&<details><summary>Scope</summary><pre>{JSON.stringify(entry.detail.intent,null,2)}</pre></details>}
          </li>)}</ol>
        </Panel>
        <Panel title="Reply draft" tag={<ShieldCheck size={16}/>}>
          <p className="cs-reply">{reply}</p><small>Review before use. Nothing has been sent.</small>
          <button onClick={async()=>{try{await navigator.clipboard.writeText(reply);setCopied('Copied')}catch{setCopied('Select the draft text to copy it.')}}}><Clipboard size={14}/> Copy reply</button>
          <small role="status">{copied}</small>
        </Panel>
      </aside>
    </div>
  </>;
}

function Comparison({data,record,path,go}:{data:Data;record:Card;path:string;go:Go}){
  const [detail,setDetail]=useState<Projection['detail']>(),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    getJson<Projection>(path+'/context/explore',{signal:controller.signal,body:{id:record.id}}).then(result=>{
      if(controller.signal.aborted)return;
      if(result.inventory!==data.inventory||result.detail?.version!==record.version){
        setError('Source or record changed. Refresh before comparing the implementation.');
      }else setDetail(result.detail);
    }).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return ()=>controller.abort();
  },[path,record.id,record.version,data.inventory]);
  if(error)return <p>{error}</p>;
  if(!detail)return <p>Loading source…</p>;
  if(!detail.spans.length)return <p>No accessible implementation evidence. Verify the source path with the owner.</p>;
  const placed=detail.branches.find(b=>b.id===data.case?.placement);
  const branches=placed?[placed]:detail.branches;
  const boundary=branches.find(b=>b.boundary&&b.boundary.rule===data.policy?.id);
  const exact=boundary?.boundary&&boundary.steps[boundary.boundary.step-1];
  const section=record.kind==='operation'?'operations':'features';
  return <div className="cs-source">
    {detail.spans.map((span,i)=>{
      const applicable=branches.filter(b=>b.steps.some(s=>s.span===i&&s.rules.includes(data.policy?.id??'')));
      const branch=applicable.length===1?applicable[0]:undefined;
      const step=branch?.steps.findIndex(s=>s.span===i&&s.rules.includes(data.policy?.id??''));
      const line=exact?.span===i?exact.line:null;
      return <details key={i} open={!!line||!!applicable.length}>
        <summary>{span.title||span.path} · {span.status} source</summary>
        <small>{span.path} · {span.line}–{span.end}</small>
        {line&&span.excerpt&&<code className="cs-attention">{span.excerpt.split('\n')[line-span.line]}</code>}
        {span.excerpt?<pre>{span.excerpt}</pre>:<p>Excerpt unavailable. Check this source before drawing a conclusion.</p>}
        {branch&&step!==undefined&&step>=0?
          button('Open step · '+branch.steps[step].title,()=>go(section,record.id,undefined,'overview',branch.id,step+1)):
          button('Open implementation',()=>go(section,record.id,undefined,'implementation'))}
      </details>;
    })}
  </div>;
}

function getIntent(item:Incident,a:Attempt){
  return item.events.find(e=>e.action==='confirm'&&e.detail.intent?.digest===a.intent)?.detail.intent;
}

function CompareAttempts({data,item,open}:{data:Data;item:Incident;open:(id:string)=>void}){
  const latest=item.attempts.length-1;
  const [pair,setPair]=useState([latest-1,latest]);
  return <details className="cs-comparison" open>
    <summary>Compare approaches</summary>
    <p>These are saved proposals. File matches identify possible callers in the current inventory. Confirm runtime behavior separately.</p>
    <div className="cs-pair">
      {pair.map((index,side)=>{
        const a=item.attempts[index];
        const intent=getIntent(item,a);
        const other=item.attempts[pair[1-side]];
        const unknowns=[
          intent?.fingerprint!==data.inventory&&'Source inventory changed',
          data.investigation.gap,
          !a.replay&&'Replay pending',
          a.paths.some(path=>!data.callers[path]?.total)&&'Some files have no mapped callers',
          a.paths.some(path=>data.callers[path]?.items.some(c=>!c.current))&&'Recheck unverified source references',
          'Dynamic callers and other products require separate review.'
        ].filter(Boolean);
        return <div className="cs-approach" key={side}>
          <label>{side===0?'First approach':'Second approach'}
            <select value={index} onChange={e=>{
              const value=Number(e.target.value);
              setPair(pair.map((n,i)=>i===side?value:n===value?index:n));
            }}>
              {item.attempts.map((option,n)=><option key={option.digest} value={n}>Attempt {n+1} · {option.patch.slice(0,10)}</option>)}
            </select>
          </label>
          <strong>Intended result</strong>
          <p>{intent?.intended||'Review the required outcomes below.'}</p>
          <strong>Changed files and possible callers</strong>
          {a.paths.map(path=>{
            const matches=data.callers[path];
            return <div key={path}>
              <code>{path}</code>
              <small>{other.paths.includes(path)?'Both approaches':'Only this approach'} · {matches?.total??0} mapped</small>
              {matches?.items.map(c=><button className="cs-item" key={c.id} onClick={()=>open(c.id)}>
                <span>{c.title}<small>{c.id} · {c.current?'Current source':'Unverified source'}</small></span>
              </button>)}
              {matches?.total>matches?.items.length&&<small>First {matches.items.length} shown</small>}
            </div>;
          })}
          <strong>Unknowns</strong>
          <p>{unknowns.join(' · ')}</p>
          <strong>Required checks</strong>
          {Object.entries(intent?.suite??{}).map(([id,expectation])=>{
            const result=a.replay?.results.find(r=>r.id===id);
            return <div key={id}>
              <small>{id}</small>
              <p>{expectation}</p>
              {badge(result?.status??'not run')}
              {result&&<small>{result.actual}</small>}
            </div>;
          })}
        </div>;
      })}
    </div>
  </details>;
}
function CheckResults({run,title,intent}:{run:Run;title:string;intent?:Intent}){
  return <div className="cs-fact"><strong>{title} · {run.id}</strong>
    <small>{run.environment} · Input {run.input} · Evidence {run.evidence}</small>
    {run.results.map(r=><details key={r.id}>
      <summary>{r.id} {badge(r.status)}</summary>
      <p>Expected · {intent?.suite[r.id]??'Unavailable'}</p>
      <pre>{r.assertion}</pre><p>{r.actual} · {r.duration_ms} ms</p>
    </details>)}
  </div>;
}

function ConfirmScope({data,item,send,disabled,endpoint}:{data:Data;item:Incident;send:Send;disabled:boolean;endpoint:string;}){
  const [query,setQuery]=useState(''),[error,setError]=useState(''),[choices,setChoices]=useState<Data>();
  const scope=item.intent??(item.state==='changes'?item.events.slice().reverse().find(e=>e.action==='confirm')?.detail.intent:undefined);
  const [paths,setPaths]=useState<string[]>(scope?.paths??[]);
  const [checks,setChecks]=useState<string[]>([...new Set([...item.extra,...Object.keys(scope?.checks??{})])]);
  const [affected,setAffected]=useState<string[]>(Object.keys(scope?.versions??{}).filter(id=>![item.record,item.rule,item.work,...checks].includes(id)));
  useEffect(()=>{
    if(!query){setChoices(undefined);setError('');return;}
    const ctl=new AbortController();
    const timer=setTimeout(()=>{
      const p=new URLSearchParams({record:item.record,q:query});
      getJson<Data>(endpoint+'?'+p,{signal:ctl.signal}).then(res=>{
        if(ctl.signal.aborted)return;
        if(res.capture!==data.capture){setError('The source changed. Refresh before confirming.');return;}
        setError('');setChoices(res);
      }).catch(e=>{if(!ctl.signal.aborted)setError(errorText(e));});
    },250);
    return ()=>{clearTimeout(timer);ctl.abort();};
  },[data.capture,item.record,query,endpoint]);
  const options=choices??data;
  const cards=[...new Map([...(query?[]:data.linked),...options.options].map(r=>[r.id,r])).values()];
  function picker(title:string,list:string[],set:(ids:string[])=>void,available:string[]){
    return <details open={title!=='Affected guidance'}><summary>{title} · {list.length}</summary>
      <div className="cs-options">{[...new Set([...list,...available])].map(id=>
        <label key={id}><input type="checkbox" checked={list.includes(id)} disabled={item.extra.includes(id)}
          onChange={e=>set(e.target.checked?[...list,id]:list.filter(v=>v!==id))}/>
          <span>{id}<small>{cards.find(c=>c.id===id)?.title}</small></span>
        </label>)}
        {!list.length&&!available.length&&<p>No matches. Try another search or add the missing records first.</p>}
      </div></details>;
  }
  return <details open={!item.intent||!!data.stale.length}><summary>Keep the decision and confirm scope</summary>
    <p>Choose the files and mandatory regression tests. Changing scope requires fresh evidence and independent reviews.</p>
    {!!item.extra.length&&<p>Reviewers require all {item.extra.length} checks from the previous suite and revision requests.</p>}
    <label>Find a file, test or guide<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search this product"/></label>
    {error&&<p role="alert">{error}</p>}
    {picker('Permitted files',paths,setPaths,options.paths)}
    {picker('Required tests',checks,setChecks,cards.filter(r=>r.kind==='test').map(r=>r.id))}
    {picker('Affected guidance',affected,setAffected,cards.filter(r=>['document','note','decision','business-rule','architecture-rule','component','feature','operation','diagram','shared-code','symbol'].includes(r.kind)&&![item.rule,item.record].includes(r.id)).map(r=>r.id))}
    {button('Confirm scope and prepare brief',()=>send({action:'confirm',capture:data.capture,paths,checks,affected}),true,disabled||!paths.length||!checks.length||!!error)}
  </details>;
}

function Propose({intent,send,disabled,drafts}:{intent:string;send:Send;disabled:boolean;drafts?:Draft[]}){
  const [diff,setDiff]=useState('');
  return <details><summary>Propose a candidate</summary>
    {drafts?.map(d=><details key={d.id}>
      <summary>Review agent draft · {d.id.slice(0,10)}</summary>
      <pre>{d.output}</pre>
      <p>Check the exact changes and remove private details. The saved candidate will be visible to authorized readers of this case.</p>
      {button('Load into editor',()=>setDiff(d.output.match(/```(?:diff|patch)?\s*\n([\s\S]*?)```/i)?.[1]??d.output))}
    </details>)}
    <label>Unified diff<textarea rows={8} placeholder={'--- a/path\n+++ b/path\n@@ -1 +1 @@\n-old\n+new'} value={diff} onChange={e=>setDiff(e.target.value)}/></label>
    <p>Use only the approved paths. Remove private data before submitting. A new attempt replaces the current selection and requires a fresh replay.</p>
    {button('Save for replay',async()=>{if(await send({action:'candidate',intent,diff}))setDiff('');},true,disabled||!diff.trim())}
  </details>;
}

function Review({latest,send,disabled}:{latest:Attempt;send:Send;disabled:boolean}){
  const [check,setCheck]=useState('');
  const secret=useRef<HTMLInputElement>(null);
  async function submit(change:Action){
    const value=secret.current?.value;
    if(value&&secret.current){secret.current.value='';await send(change,value);}
  }
  return <details><summary>Independent engineering or QA review</summary>
    <p>Use your individual review credential for this receipt. Your credential determines the reviewer role.</p>
    <label>Review credential<input type="password" autoComplete="off" ref={secret}/></label>
    {button('Approve this replay',()=>submit({action:'approve',candidate:latest.digest,replay:latest.replay_digest}),false,disabled)}
    <label>Request another regression test<input placeholder="test:record-key" value={check} onChange={e=>setCheck(e.target.value)}/></label>
    {button('Request changes',()=>submit({action:'revise',candidate:latest.digest,check}),false,disabled||!check)}
  </details>;
}
