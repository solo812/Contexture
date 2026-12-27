import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { diffWordsWithSpace } from 'diff';
import { Lock, LockOpen, ArrowUpRight, Check, ChevronRight, Files, KeyRound, Link2, Minus, Pencil, Plus, RefreshCw, X } from 'lucide-react';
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

type Related = Pick<ContextRecord, 'id'|'kind'|'title'|'summary'|'generated'>;
type State = 'pending'|'approved'|'denied'|'superseded';
export interface Revision {
  revision: number; state: State; author: string; created_at: string; fingerprint: string;
  field: string; before: string; after: string; reason: string; implications: string;
  paths: string[]; open?: string[]; related: Related[]; snapshot: string; stale: boolean;
  before_commit?: string; reviewer?: string; reviewed_at?: string; note?: string; identity?: string; expires_at?: number;
}
export interface Subject {
  id: string; version: number; locked?:boolean; summary_field: string | null; paths: string[];
  open: string[]; related: Related[]; revisions: Revision[]; approvers: string[]; credential_required: boolean;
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

const minimum = 12;
export function NewPasscode() {
  return <>
    <label className="field">New approval passcode<input type="password" name="passcode" required minLength={minimum} maxLength={200} autoComplete="new-password"/>
      <span>At least {minimum} characters. Use a phrase you don’t use anywhere else, and never give it to an agent. It can’t be recovered.</span></label>
    <label className="field">Repeat passcode<input type="password" name="repeat" required maxLength={200} autoComplete="new-password"/></label>
  </>;
}
export function OwnerToken({required}:{required:boolean}) {
  return required ? <label className="field">Owner token<input type="password" autoComplete="off" name="credential" required/></label> : null;
}
// Read every field, then clear the secrets before anything else can fail.
function secrets(form: HTMLFormElement) {
  const input = new FormData(form);
  form.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(field => { field.value = ''; });
  return (name:string) => String(input.get(name) ?? '');
}
export const mismatch = (get:(name:string)=>string) => get('passcode') === get('repeat') ? '' : 'The passcodes don’t match. Enter them again.';
export async function enrol(endpoint:string, get:(name:string)=>string, credentialRequired:boolean, sponsor?:string) {
  return getJson<{approvers:string[]}>(endpoint+'/approver', {
    body:{name:get('name').trim(), passcode:get('passcode'), ...(sponsor ? {sponsor, sponsor_passcode:get('sponsor')} : {})},
    receiptCredential:credentialRequired ? get('credential').trim() : undefined,
  });
}

function Approvers({names, endpoint, credentialRequired, changed}:{
  names:string[]; endpoint:string; credentialRequired:boolean; changed:()=>void;
}) {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [sponsor,setSponsor] = useState(names[0] ?? '');
  async function add(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const get = secrets(e.currentTarget);
    if (mismatch(get)) return setError(mismatch(get));
    setBusy(true); setError('');
    try { await enrol(endpoint,get,credentialRequired,sponsor || undefined); setOpen(false); changed(); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <section className="panel pr-list">
    <h2><KeyRound size={18}/>Approvers <span>{names.length}</span></h2>
    <p>{names.length ? names.join(', ')+'. Commit contexture/approvers.json so every checkout and release check knows who can approve.' :
      'No one can approve yet. Set an approval passcode before agents start work.'}</p>
    <button type="button" className="button" onClick={()=>{setSponsor(names[0] ?? '');setOpen(true);}}><Plus size={15}/>{names.length ? 'Add approver' : 'Set approval passcode'}</button>
    {open && <Dialog title={names.length ? 'Add an approver' : 'Set an approval passcode'} busy={busy} close={()=>setOpen(false)}>
      <form onSubmit={add}><div className="dialog-body">
        <label className="field">Approver’s name<input name="name" required maxLength={120} autoComplete="name"/></label>
        <NewPasscode/>
        {!!names.length && <>
          <label className="field">Confirmed by<select value={sponsor} onChange={e=>setSponsor(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select></label>
          <label className="field">{sponsor}’s passcode<input type="password" name="sponsor" required maxLength={200} autoComplete="off"/></label>
        </>}
        <OwnerToken required={credentialRequired}/>
        {error && <Failure message={error}/>}
      </div><footer className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save approver'}</button>
      </footer></form>
    </Dialog>}
  </section>;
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
      await getJson(path+'/context/rule-lock',{body:{id:record.id,version:record.version,locked:!locked,sequence:record.ruleLock?.history.length ?? 0}});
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
      <small>{r.reviewed_at && date(r.reviewed_at)}</small>
      <p>{r.note}</p>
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

function Decision({revision:r, endpoint, data, accept, close, saved, record}:{
  revision:Revision; endpoint:string; data:Subject; accept:boolean; close:()=>void; saved:(message:string)=>void; record:ContextRecord;
}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [approvers,setApprovers] = useState(data.approvers);
  const [reviewer,setReviewer] = useState(data.approvers[0] ?? '');
  const action = accept ? 'Approve' : 'Deny';
  async function decide(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const get = secrets(e.currentTarget);
    if (!approvers.length && mismatch(get)) return setError(mismatch(get));
    setBusy(true);
    setError('');
    try {
      let name = reviewer;
      if (!approvers.length) {
        const result = await enrol(endpoint,get,data.credential_required);
        name = get('name').trim();
        setApprovers(result.approvers);
        setReviewer(name);
      }
      await getJson(endpoint+'/decide', {
        body: {id:data.id, revision:r.revision, fingerprint:r.fingerprint, accept, reviewer:name, passcode:get('passcode'), note:get('note')},
        receiptCredential: data.credential_required ? get('credential').trim() : undefined,
      });
      saved('Revision ' + r.revision + (accept ? ' approved.' : ' denied.'));
    } catch(e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <Dialog title={action+' revision '+r.revision+'?'} busy={busy} close={close}>
    <form onSubmit={decide}>
      <div className="dialog-body">
        <strong>{record.title}</strong>
        <p>{!accept ? 'This closes the proposal. The rule stays unchanged.' : r.field === pathsField ? 'This changes which files are protected and records your decision. It doesn’t allow any code edits.' :
          'This updates the guide, records your decision, and lets agents edit the protected files for up to 24 hours.'}</p>
        {approvers.length ? <>
          <label className="field">Approver<select value={reviewer} onChange={e=>setReviewer(e.target.value)}>{approvers.map(n=><option key={n}>{n}</option>)}</select></label>
          <label className="field">Approval passcode<input type="password" name="passcode" required maxLength={200} autoComplete="off"/></label>
        </> : <>
          <p className="feedback warning">No one can approve yet. Choose a passcode only you know. It signs this decision and every later one.</p>
          <label className="field">Your name<input name="name" required maxLength={120} autoComplete="name"/></label>
          <NewPasscode/>
        </>}
        <label className="field">Decision note<textarea name="note" required maxLength={2000} rows={3}/></label>
        <OwnerToken required={data.credential_required}/>
        <small>Contexture signs the decision with your passcode and records the time. The passcode is never stored. Omit sensitive information.</small>
        {error && <Failure message={error}/>}
      </div>
      <footer className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
        <button className={'button ' + (accept ? 'primary' : 'danger')} disabled={busy} type="submit">{busy ? 'Checking…' : 'Confirm '+(accept ? 'approval' : 'denial')}</button>
      </footer>
    </form>
  </Dialog>;
}

export function RuleReview({path, index, record, route, owner, navigate, reload, error, live}:{
  path:string;index:ContextIndex;record:ContextRecord;route:Route;owner:boolean;navigate:Navigate;reload:()=>void;error:string;
  /** The live workspace's implementation, verification and related records can be shown as parts of this page. */
  live?:boolean;
}) {
  const [data,setData] = useState<Subject>();
  const [problem,setProblem] = useState('');
  const [message,setMessage] = useState('');
  const [decision,setDecision] = useState<boolean>();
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
  useEffect(()=>{setDecision(undefined); setEditing(false); setSelected(undefined); setMessage('');}, [route.review,route.ruleHistory,record.ruleLock?.history.length]);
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
    setMessage(notice); setChanged(false); setDecision(undefined); setEditing(false);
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
    {route.tab==='evidence' && owner && data && <div className="pr-page">
      <Approvers names={data.approvers} credentialRequired={data.credential_required} endpoint={endpoint} changed={()=>update('Approvers updated.')}/>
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
          {review && <div className="pr-actions">
            {showing.state === 'pending' && (owner ? <>
              <button type="button" className="button primary" disabled={showing.stale || blocked || !locked} onClick={() => setDecision(true)}><Check size={16}/>Approve change</button>
              <button type="button" className="button pr-deny" disabled={blocked} onClick={() => setDecision(false)}><X size={16}/>Deny change</button>
            </> : <p>An owner must confirm this revision.</p>)}
            {revise}
          </div>}
          {review && decision !== undefined && locked && !blocked && !(decision && showing.stale) && showing.state==='pending' &&
            <Decision revision={showing} accept={decision} record={record} endpoint={endpoint} data={data} saved={update} close={() => setDecision(undefined)}/>}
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
