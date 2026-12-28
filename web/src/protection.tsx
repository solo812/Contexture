import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { diffWordsWithSpace } from 'diff';
import { Lock, LockOpen, ArrowUpRight, Check, ChevronRight, Files, Link2, Minus, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { errorText, getJson } from './api';
import { Dialog, Failure } from './components';
import { businessRuleHint, recordKind, sectionOfKind, type ContextIndex, type ContextRecord } from './context-model';
import { clearedSelection, routeHash, type Navigate, type Route } from './routes';
import './protection.css';

const pathsField = 'Protected paths';
const pathLines = (value = '') => value.split('\n').map(path=>path.trim()).filter(Boolean);
export function isProtected(record: ContextRecord) {
  return record.kind === 'business-rule' && !record.generated &&
    (record.ruleLock?.locked ?? !!record.fields[pathsField]?.trim());
}
export const reviewTarget = (id: string): Partial<Route> => ({
  ...clearedSelection, view: 'guide', section: 'business-rules', review: true, id,
});

/** Who decides, as Git knows them. */
export interface Person { email: string; name?: string | null }

type Related = Pick<ContextRecord, 'id'|'kind'|'title'|'summary'|'generated'>;
type State = 'pending'|'approved'|'denied'|'superseded';
export interface Revision {
  revision: number; state: State; author: string; created_at: string; fingerprint: string;
  field: string; before: string; after: string; reason: string; implications: string;
  paths: string[]; open?: string[]; related: Related[]; snapshot: string; stale: boolean;
  before_commit?: string; review_by?: Person | null; reviewer?: string; email?: string; reviewed_at?: string; note?: string; identity?: string; expires_at?: number;
}
export interface Subject {
  id: string; version: number; locked?:boolean; summary_field: string | null; paths: string[];
  open: string[]; related: Related[]; revisions: Revision[]; phrase: string; credential_required: boolean;
}
type ReviewItem = Pick<Revision, 'revision'|'state'|'created_at'> & {id:string;title:string};

function date(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString(undefined, {
    dateStyle: 'medium', timeStyle: 'long',
  });
}
function Status({ state }: {state: State}) {
  return <span data-state={state} className="pr-state">{{pending:'Needs review', approved:'Approved', denied:'Denied', superseded:'Superseded'}[state]}</span>;
}

const personKey = 'contexture.person';
function remembered(): Person | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(personKey) ?? 'null');
    return typeof value?.email === 'string' && value.email ? value : undefined;
  } catch { return undefined; }
}
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+$/.test(value);
export const called = (person: Person) => person.name?.trim() || person.email;
/** The plugin passes the checkout's Git email with a review. Without one the page asks once and remembers the answer. */
export function useReviewer(given?: Person | null) {
  const [own,setOwn] = useState(remembered);
  const [typed,setTyped] = useState<string>();
  const known = typed === undefined ? (given?.email ? given : own) : undefined;
  const person: Person = known ?? {email:(typed ?? '').trim()};
  return {
    person, known:!!known, typed:typed ?? '', setTyped, edit:()=>setTyped(person.email),
    keep:() => {
      if (known) return;
      try { localStorage.setItem(personKey,JSON.stringify(person)); } catch { /* Private browsing keeps nothing. */ }
      setOwn(person);
    },
  };
}
export function ReviewerLine({reviewer:r}: {reviewer:ReturnType<typeof useReviewer>}) {
  return r.known ? <p className="pr-who">Recorded as {r.person.name ? r.person.name+' · '+r.person.email : r.person.email}.{' '}
    <button type="button" className="text-button" onClick={r.edit}>Change</button></p> :
    <label className="field">Your Git email<input type="email" value={r.typed} required maxLength={254} autoComplete="email" onChange={e=>r.setTyped(e.target.value)}/>
      <span>It is recorded with your decision. This browser remembers it.</span></label>;
}
export const instruction = (phrase:string) => 'Please type "'+phrase+'" below to overwrite this locked protection.';
const plain = (value:string) => value.replace(/\s+/g,' ').trim().toLowerCase();
export const typedPhrase = (value:string, phrase:string) => plain(value) === plain(phrase);
export function PhraseField({phrase,value,change}: {phrase:string;value:string;change:(value:string)=>void}) {
  return <label className="field">{instruction(phrase)}<input value={value} maxLength={400} autoComplete="off" autoCapitalize="off" spellCheck={false}
    onChange={e=>change(e.target.value)}/></label>;
}
export function OwnerToken({required}:{required:boolean}) {
  return required ? <label className="field">Owner token<input type="password" autoComplete="off" name="credential" required/></label> : null;
}

// One request drives both the navigation count and the list. Never show the
// previous workspace's count while another product is loading.
export function useApprovalQueue(path:string|undefined,index?:ContextIndex,approvalView?:string) {
  const [result,setResult]=useState<{path:string;reviews?:ReviewItem[];error?:string}>();
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!path || !index) return;
    let controller:AbortController;
    const load=()=>{
      controller?.abort();
      controller=new AbortController();
      const {signal}=controller;
      getJson<{reviews:ReviewItem[]}>(path+'/context/protection',{signal}).then(({reviews})=>{
        if(!signal.aborted)setResult({path,reviews});
      }).catch(e=>{if(!signal.aborted)setResult({path,error:errorText(e)});});
    };
    load();
    window.addEventListener('focus',load);
    return ()=>{controller.abort();window.removeEventListener('focus',load);};
  },[path,index,attempt,approvalView]);
  const current=path && result?.path===path ? result : undefined;
  const pending=current?.reviews?.filter(item=>{
    const rule=index?.byId.get(item.id);
    return item.state==='pending' && rule && isProtected(rule);
  });
  return {pending,error:current?.error,reload:()=>setAttempt(v=>v+1)};
}

export function ProtectionList({queue, product, navigate, children}: {
  children?:ReactNode; queue:ReturnType<typeof useApprovalQueue>; product:string; navigate: Navigate;
}) {
  const {pending,error,reload}=queue;
  return <div className="content hb pr-page">
    <header className="page-heading catalog-heading">
      <div><p className="catalog-crumb">{product} / Business rules</p><h1>Rule approvals {pending && <span className="nav-count">{pending.length}</span>}</h1></div>
      <button className="button" onClick={reload}><RefreshCw size={15}/>Reload</button>
    </header>
    {error ? <Failure message={error}/> : !pending ? <p role="status">Loading approvals…</p> :
      <section className="panel pr-list" aria-label="Pending changes">
        {!pending.length && <p>No protected rules are waiting for approval.</p>}
        {pending.map(item=><button key={item.id} onClick={()=>navigate(reviewTarget(item.id))}>
          <div><strong>{item.title}</strong><small>Revision {item.revision} · {date(item.created_at)}</small></div>
          <Status state={item.state}/><ChevronRight size={16}/>
        </button>)}
      </section>}
    {children}
  </div>;
}

export function Compare({before,after}:{before:string;after:string}) {
  const words = useMemo(() => diffWordsWithSpace(before, after, {maxEditLength: 1500}), [before,after]);
  return <div className="pr-compare">
    <section><h3><Minus size={15}/>Before</h3>
      <p>{!before ? <em>No previous value</em> : words?.map(({added,removed,value},i) =>
        added ? null : removed ? <del key={i}>{value}</del> : value) ?? before}</p>
    </section>
    <section><h3><Plus size={15}/>After</h3>
      <p>{!after ? <em>Value removed</em> : words?.map(({added,removed,value},i) =>
        removed ? null : added ? <ins key={i}>{value}</ins> : value) ?? after}</p>
    </section>
  </div>;
}

export function RuleLock({record,path,reload}:{record:ContextRecord;path:string;reload:()=>void}) {
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const locked=isProtected(record);
  const action=locked ? 'Unlock' : 'Lock';
  const hint=locked ? 'Rule may evolve as needed' : 'Protect this rule from accidental changes';
  const Icon=locked ? Lock : LockOpen;
  async function toggle(){
    setBusy(true); setProblem('');
    try {
      await getJson(path+'/context/rule-lock',{body:{id:record.id,version:record.version,locked:!locked}});
      reload();
    } catch(e){ setProblem(errorText(e)); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="pr-lock" data-locked={locked} disabled={busy} onClick={toggle}
      aria-label={action} title={hint} aria-describedby="pr-lock-hint">
      <Icon size={17} aria-hidden="true"/><strong>{locked?'Locked':'Unlocked'}</strong>
      <span className="pr-lock-action">{action}</span>
      <span id="pr-lock-hint" className="sr-only">{hint}</span>
    </button>
    {problem && <span className="feedback warning" role="alert">{problem} <button type="button" className="text-button" onClick={reload}>Reload</button></span>}
  </>;
}

function Scope({related,paths,open=[],route}:{related:Related[]; paths:string[]; open?:string[]; route:Route}) {
  return <div className="pr-scope">
    <section>
      <h3><Link2 size={15}/>Related work ({related.length})</h3>
      {related.map(item => <a className="pr-related" key={item.id} href={routeHash({...route,...clearedSelection,view:'guide',section:sectionOfKind(item.kind)?.id,id:item.id})} target="_blank" rel="noreferrer">
        {item.title} <small>{recordKind(item)}</small> <ArrowUpRight size={13}/>
      </a>)}
    </section>
    <section>
      <h3><Files size={15}/>Protected files ({paths.length})</h3>
      {paths.length ? paths.map(path => <code key={path}>{path}</code>) : <p>No files in this scope.</p>}
      {!!open.length && <div className="pr-open"><h3>Left open ({open.length})</h3>
        {open.map(path => <code key={path}>{path}</code>)}</div>}
    </section>
  </div>;
}

function Preview({revision:r, route, beforeCommit}:{revision:Revision;route:Route;beforeCommit?:string}) {
  const [details,setDetails]=useState(false);
  const link=r.before_commit ?? beforeCommit;
  const files=r.field===pathsField;
  const unchanged=r.before===r.after;
  return <>
    <div className="pr-story">
      {link && /^https:\/\/github\.com\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+\/commit\/[0-9a-f]{40}$/.test(link) &&
        <div className="pr-before"><h3>Before</h3><a href={link} target="_blank" rel="noreferrer">View previous version on GitHub <ArrowUpRight size={14}/></a></div>}
      <h3>What changes</h3>
      {files ? <p>{r.after.trim() ? 'Changes to '+r.paths.length+' files will require approval.' : 'Approval removes the file mapping. The rule stays locked until an owner unlocks it.'}</p> :
        unchanged ? <p>The wording stays the same. This request changes how the rule is applied.</p> :
        <p>{r.field==='Related records' ? 'The work this rule applies to will change.' : r.after || 'Remove the current value.'}</p>}
      <h3>Why this change</h3><p>{r.reason}</p>
      <h3>Who is affected and what to check</h3><p>{r.implications}</p>
      {!!r.open?.length && <p className="feedback warning">{r.open.length} related {r.open.length===1?'file will':'files will'} remain open to changes without approval.</p>}
    </div>
    <button className="text-button" type="button" onClick={()=>setDetails(true)}>View exact changes and evidence <ArrowUpRight size={14}/></button>
    {details && <Dialog title={'Changes and evidence · Revision '+r.revision} busy={false} close={()=>setDetails(false)}>
      <div className="dialog-body pr-page pr-preview">
        <h3>{r.field}</h3><Compare before={r.before} after={r.after}/>
        <Scope paths={r.paths} open={r.open} related={r.related} route={route}/>
        <p>Fingerprint <code>{r.fingerprint}</code></p>
        <p>Source snapshot <code>{r.snapshot}</code></p>
      </div>
      <footer className="dialog-actions"><button className="button" onClick={()=>setDetails(false)}>Done</button></footer>
    </Dialog>}
    {r.reviewer && <div className="pr-signed">
      <h3>{r.state === 'approved' ? 'Approved' : 'Denied'} by {r.reviewer}</h3>
      <small>{[r.email !== r.reviewer && r.email, r.reviewed_at && date(r.reviewed_at)].filter(Boolean).join(' · ')}</small>
      {r.identity?.startsWith('named at launch') && <p>Nobody was at the screen. The person or pipeline that started the run named this rule.</p>}
      {r.note && <p>{r.note}</p>}
      {r.expires_at && r.field!==pathsField && <small>Approval window ends {date(new Date(r.expires_at*1000).toISOString())}. Other changes can invalidate it earlier.</small>}
    </div>}
  </>;
}

function FileChoices({record,value,change}:{record:ContextRecord;value:string;change:(value:string)=>void}) {
  const rows = pathLines(value), named = rows.filter(path=>path[0]!=='!');
  const implementing = new Set<string>();
  const files = new Map<string,string>();
  // Use only evidence in this reader's projection. Keep unmapped manual entries
  // when toggling a suggestion and leave validation to the indexed-path check.
  for (const item of record.evidence ?? []) {
    const path = item?.path?.trim();
    if (path && !/[\r\n]/.test(path)) files.set(path,item.role || 'Source reference');
  }
  for (const line of (record.fields['Implemented in'] || '').split('\n')) {
    const path = line.split(' · ')[0].trim();
    if (!path) continue;
    implementing.add(path);
    if (!files.has(path)) files.set(path,'Implementation');
  }
  const covers = (path:string) => named.includes(path) || !!named.length && implementing.has(path) && !rows.includes('!'+path);
  function toggle(path:string, on:boolean) {
    const rest = rows.filter(row => row !== path && row !== '!'+path);
    const keeps = rest.some(row => row[0] !== '!');
    change((on ? [...rest,path] : implementing.has(path) && keeps ? [...rest,'!'+path] : keeps ? rest : []).join('\n'));
  }
  return <fieldset className="pr-choices">
    <legend>Files linked to this rule</legend>
    <p>{files.size ? 'Select the files that enforce this rule. ' : 'No files are linked yet. Ask the team for the paths that enforce this rule. '}
      Files that implement the rule are covered together. Clear one to leave it open, and reviewers will see that it is.
      Protection covers the whole file, including unrelated edits. Approving this list does not approve a code change.</p>
    {[...files].map(([path,role])=><label key={path}>
      <input type="checkbox" checked={covers(path)} onChange={event=>toggle(path,event.target.checked)}/>
      <span>{role}<code>{path}</code></span>
    </label>)}
  </fieldset>;
}

function Draft({record,data,endpoint,close,saved}:{
  record:ContextRecord;data:Subject;endpoint:string;close:()=>void;saved:(message:string)=>void;
}) {
  const prior = data.revisions[0];
  const pending = prior?.state === 'pending';
  const studio = record.fields['Studio schema'] === '1';
  const editable = studio ? ['Canonical text','Title','Related records','Condition','Rationale','Authority','Exception','Implementation'] :
    [...(record.editable || []),'Agent context'].filter(field => !['Access','Source access','Approved by','Lifecycle','Candidate decisions','Rule mapping status'].includes(field));
  const fields = new Set(data.paths.length ? [...(data.summary_field ? [data.summary_field] : []), ...editable, pathsField] : [pathsField]);
  const firstField = pending && fields.has(prior.field) ? prior.field : [...fields][0];
  const [field,setField] = useState(firstField);
  const [values,setValues] = useState<Record<string,string>>(pending ? {[prior.field]:prior.after} : {});
  const [reason,setReason] = useState(pending ? prior.reason : '');
  const [implications,setImplications] = useState(pending ? prior.implications : '');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const before = field === pathsField ? pathLines(record.fields[pathsField]).join('\n') : record.fields[field] ?? '';
  const value = values[field] ?? before;
  async function save(e:FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await getJson<{revision:number}>(endpoint, {body:{
        id:record.id,version:data.version,revision:prior?.revision ?? 0,field,value,reason,implications,
      }});
      saved('Revision ' + result.revision + ' is ready for owner review.');
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <form className="pr-draft panel" onSubmit={save}>
    <h2>{pending ? 'Revise proposal' : !data.paths.length ? 'Request protection' : 'Propose a change'}</h2>
    {pending && <p>This will replace revision {prior.revision}. Its contents stay in the review history.</p>}
    <label className="field">Change to<select value={field} onChange={e=>setField(e.target.value)}>
      {[...fields].map(name => <option key={name}>{name}</option>)}
    </select></label>
    {field===pathsField && <FileChoices record={record} value={value} change={paths=>setValues({...values,[field]:paths})}/>}
    <label className="field">{field===pathsField ? 'Protected files' : 'Proposed value'}
      <textarea rows={4} maxLength={65536} required={field===data.summary_field || !data.paths.length} value={value}
        readOnly={field===data.summary_field && !editable.includes(field)} onChange={e=>setValues({...values,[field]:e.target.value})}/>
      {field===pathsField ? <span>You can also enter exact indexed paths from the repository root, one per line, up to 100. Put ! before an implementing file to leave it open.{!!data.paths.length && ' Clear all paths to request removal.'}</span> :
        field===data.summary_field && <span>Keep the wording unchanged to request an implementation change only.</span>}
    </label>
    {['Canonical text','Title'].includes(field) && <p className="hb-note">{businessRuleHint}</p>}
    <Compare before={before} after={value}/>
    <p className="hb-note">Describe the effect on people and the outcome they need. Keep file names and technical checks in the evidence.</p>
    <label className="field">Why this change<textarea placeholder="What problem does this solve for people?" required rows={2} value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000}/></label>
    <label className="field">Implications and checks<textarea required rows={3} value={implications} onChange={e=>setImplications(e.target.value)}
      maxLength={6000} placeholder="Who is affected? What could go wrong? What outcome should people see?"/></label>
    {error && <Failure message={error}/>}
    <div className="page-actions">
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Submit for review'}</button>
      <button className="button" type="button" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function Decision({revision:r, endpoint, data, blocked, saved, children}:{
  revision:Revision; endpoint:string; data:Subject; blocked:boolean; saved:(message:string)=>void; children:ReactNode;
}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [typed,setTyped] = useState('');
  const [note,setNote] = useState('');
  // When this review was opened, kept with the decision as the review time (UTC).
  const [openedAt] = useState(()=>new Date().toISOString());
  const reviewer = useReviewer(r.review_by);
  async function decide(form:HTMLFormElement, accept:boolean) {
    if (accept && !typedPhrase(typed,data.phrase)) return setError(instruction(data.phrase));
    if (!accept && !note.trim()) return setError('Add a note that says why. It is kept with your decision.');
    if (!form.reportValidity()) return;
    const {email,name} = reviewer.person;
    setBusy(true); setError('');
    try {
      await getJson(endpoint+'/decide', {
        body: {id:data.id, revision:r.revision, fingerprint:r.fingerprint, accept, email, name:name ?? null, confirm:accept ? typed : '', note:note.trim(), opened_at:openedAt},
        receiptCredential: data.credential_required ? String(new FormData(form).get('credential') ?? '').trim() : undefined,
      });
      reviewer.keep();
      saved('Revision ' + r.revision + (accept ? ' approved.' : ' denied.'));
    } catch(e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <form className="pr-decide" onSubmit={e=>{e.preventDefault();void decide(e.currentTarget,true);}}>
    <PhraseField phrase={data.phrase} value={typed} change={setTyped}/>
    <label className="field">Description<textarea value={note} maxLength={2000} rows={2} onChange={e=>setNote(e.target.value)}/>
      <span>Optional when you approve. Needed when you deny. Kept with your decision, with your Git email and the times you opened and decided this review (UTC).</span></label>
    <ReviewerLine reviewer={reviewer}/>
    <OwnerToken required={data.credential_required}/>
    <small>{r.field === pathsField ? 'Approving changes which files are protected. It doesn’t allow any code edits.' :
      'Approving updates the guide and lets agents edit the protected files until the change is committed.'} Denying leaves the rule as it is.</small>
    {error && <Failure message={error}/>}
    <div className="pr-actions">
      <button className="button primary" type="submit" disabled={busy || blocked || r.stale}><Check size={16}/>{busy ? 'Saving…' : 'Approve change'}</button>
      <button className="button pr-deny" type="button" disabled={busy || blocked} onClick={e=>void decide(e.currentTarget.form!,false)}><X size={16}/>Deny change</button>
      {children}
    </div>
  </form>;
}

export function RuleReview({path, index, record, route, owner, navigate, reload, error, live}:{
  path:string;index:ContextIndex;record:ContextRecord;route:Route;owner:boolean;navigate:Navigate;reload:()=>void;error:string;
  /** The live workspace's implementation, verification and related records can be shown as parts of this page. */
  live?:boolean;
}) {
  const [data,setData] = useState<Subject>();
  const [problem,setProblem] = useState('');
  const [message,setMessage] = useState('');
  const [draftOpen,setEditing] = useState<boolean>();
  const [selected,setSelected]=useState<number>();
  const editing = !!draftOpen && !!route.review && isProtected(record);
  const [changed,setChanged] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const endpoint = path + '/context/protection';
  useEffect(() => {
    const controller = new AbortController();
    setProblem('');
    getJson<Subject>(endpoint+'?id='+encodeURIComponent(record.id), {signal:controller.signal})
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(e => { if (!controller.signal.aborted) setProblem(errorText(e)); });
    return () => controller.abort();
  }, [endpoint,record.id,record.ruleLock?.history.length,refresh]);
  useEffect(()=>{setEditing(false); setSelected(undefined); setMessage('');}, [route.review,route.ruleHistory,record.ruleLock?.history.length]);
  const latest = data?.revisions[0];
  // Preserve the review snapshot. The current index only supplies a display label for generated source analyses.
  const withKinds = (rows:Related[]) => rows.map(row => ({...row, generated:row.generated ?? index.byId.get(row.id)?.generated}));
  // Returning from an agent may mean a newer revision exists. Keep the displayed text pinned until the reader reloads.
  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    const check = async () => {
      try {
        const next = await getJson<Subject>(endpoint+'?id='+encodeURIComponent(record.id), {signal:controller.signal});
        if (controller.signal.aborted) return;
        const revision = next.revisions[0];
        if (data.version!==next.version || data.locked!==next.locked || latest?.fingerprint!==revision?.fingerprint ||
          latest?.state!==revision?.state || latest?.stale!==revision?.stale) setChanged(true);
      } catch (e) { if (!controller.signal.aborted) setProblem(errorText(e)); }
    };
    window.addEventListener('focus',check);
    return () => { controller.abort(); window.removeEventListener('focus',check); };
  }, [data, latest, endpoint, record.id]);
  const outdated = data && (data.version !== record.version || (data.locked!==undefined && data.locked!==isProtected(record)));
  function update(notice:string) {
    setMessage(notice); setChanged(false); setEditing(false);
    setData(undefined); setRefresh(v=>v+1); reload();
  }
  const history=!!route.ruleHistory;
  const review=!!route.review && !history;
  const locked=isProtected(record);
  const showing=history ? data?.revisions.find(row=>row.revision===selected) : locked && latest?.state!=='superseded' ? latest : undefined;
  const blocked=changed || !!problem || !!error || !!outdated;
  const go=(next:Partial<Route>)=>navigate({review:undefined,ruleHistory:undefined,tab:undefined,feedback:undefined,part:undefined,path:undefined,step:undefined,...next});
  const part=!review && !history && route.part && route.part!=='source' ? route.part : undefined;
  const revise = <button type="button" className="button" disabled={blocked || !locked} onClick={() => setEditing(true)}>
    <Pencil size={15}/>{latest?.state==='pending' ? 'Revise proposal' : data?.paths.length ? 'Propose change' : 'Protect files'}
  </button>;
  const events=[
    ...(record.ruleLock?.history ?? []).map(e=>({at:e.at,label:e.locked?'Rule locked':'Rule unlocked'})),
    ...(record.history ?? []).filter(e=>!('review_revision' in e)).map(e=>({at:e.at,label:e.field+' · '+e.actor})),
  ].sort((a,b)=>b.at.localeCompare(a.at));
  return <>
    <div className="hb-reader-switch pr-tabs" role="group" aria-label="Record view">
      <button aria-pressed={!review && !history && !part && route.tab!=='evidence'} onClick={()=>go({})}>Rule</button>
      {live && ([['implementation','Implementation'],['verification','Verification'],['related','Related']] as const).map(([id,label])=>
        <button key={id} aria-pressed={part===id} onClick={()=>go({part:id})}>{label}</button>)}
      <button aria-pressed={review} onClick={()=>go({review:true})}>Review{locked && latest?.state==='pending' && <span className="pr-dot" aria-hidden="true" title="Needs review"/>}</button>
      <button aria-pressed={history} onClick={()=>go({ruleHistory:true})}>History</button>
      <button aria-pressed={route.tab==='evidence'} onClick={()=>go({tab:'evidence'})}>AI &amp; source data</button>
    </div>
    {!review && !history && !part && route.tab!=='evidence' && locked &&
      <div className="pr-notice">
        <span>Changes to this rule require approval.</span>
        {latest?.state==='pending' && <button className="text-button" onClick={()=>go({review:true})}>Review pending change <ChevronRight size={15}/></button>}
      </div>}
    {(review || history) && <section className="pr-page pr-inline" aria-label={history?'Rule history':'Rule review'}>
      <div className="pr-line">
        <h2>{history?'History':showing?.state==='pending'?'Proposed change':'Review'}</h2>

        <button className="text-button" disabled={editing} onClick={() => update('')}><RefreshCw size={14}/>Reload</button>
      </div>
      {(problem || error) && <Failure message={problem || error}/>}
      {message && <p role="status" className="feedback success">{message}</p>}
      {!data && !problem && <p role="status">Loading rule review…</p>}
      {changed && <p role="alert" className="feedback warning">This review has changed. {editing ? 'Copy your edits and cancel, then reload to compare the latest revision.' : 'Reload to review the latest revision.'}</p>}
      {outdated && <p role="alert" className="feedback warning">The guide and review differ. Reload before making a decision.</p>}
      {data && !outdated && <>
        {history && <div className="pr-history">
          {events.map((e,i)=><p key={i}><strong>{e.label}</strong> · {date(e.at)}</p>)}
          {data.revisions.map(r=><button type="button" key={r.revision} aria-pressed={selected===r.revision} onClick={()=>setSelected(r.revision)}>
            Revision {r.revision} <Status state={r.state}/><small>{r.reviewer || r.author} · {date(r.reviewed_at || r.created_at)}</small>
          </button>)}
          {!events.length && !data.revisions.length && <p>No changes recorded yet.</p>}
        </div>}
        {review && !locked ? <div className="pr-preview">
          <h3>No approval needed</h3>
          <p>This rule is unlocked. You can edit it directly.</p>
          <button className="button" onClick={()=>go({})}>Open rule</button>
        </div> : editing ? <Draft data={data} record={record} endpoint={endpoint} close={() => setEditing(false)} saved={update}/> :
        showing ? <div className="pr-preview">
          <div className="pr-line"><Status state={showing.state}/><strong>Revision {showing.revision}</strong>
            <small>{showing.author} · {date(showing.created_at)}</small></div>
          {showing.stale && <p className="feedback warning" role="alert">The work changed since this request was made. Choose Revise proposal and submit it again before approving.</p>}
          <Preview key={showing.fingerprint} revision={{...showing,related:withKinds(showing.related)}} route={route}
            beforeCommit={!history && showing.state==='pending' && !showing.stale ? record.beforeCommit : undefined}/>
          {review && (showing.state==='pending' && owner && locked ?
            <Decision key={'decide-'+showing.fingerprint} revision={showing} endpoint={endpoint} data={data} blocked={blocked} saved={update}>{revise}</Decision> :
            <>{showing.state==='pending' && <p>An owner must confirm this revision.</p>}<div className="pr-actions">{revise}</div></>)}
        </div> : review && <div className="pr-preview">
          <h3>{data.paths.length ? 'File changes require approval' : 'No pending changes'}</h3>
          <p>{record.fields[data.summary_field || ''] || record.summary}</p>
          {revise}
          <button className="text-button" onClick={()=>go({tab:'evidence'})}>View related work and source data</button>
        </div>}
      </>}
    </section>}
  </>;
}
