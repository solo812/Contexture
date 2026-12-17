import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { diffWordsWithSpace } from 'diff';
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Files, GitPullRequest, History, Link2, Minus, Pencil, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { errorText, getJson } from './api';
import { Dialog, Failure } from './components';
import { recordKind, sectionOfKind, type ContextIndex, type ContextRecord } from './context-model';
import { clearedSelection, routeHash, type Navigate, type Route } from './routes';
import './protection.css';

const pathsField = 'Protected paths';
export function isProtected(record: ContextRecord) {
  return record.kind === 'business-rule' && !!record.fields[pathsField]?.trim();
}
export const reviewTarget = (id: string): Partial<Route> => ({
  ...clearedSelection, view: 'guide', section: 'business-rules', review: true, id,
});

type Related = Pick<ContextRecord, 'id'|'kind'|'title'|'summary'|'generated'>;
type State = 'pending'|'approved'|'denied'|'superseded';
interface Revision {
  revision: number; state: State; author: string; created_at: string; fingerprint: string;
  field: string; before: string; after: string; reason: string; implications: string;
  paths: string[]; related: Related[]; snapshot: string; stale: boolean;
  reviewer?: string; reviewed_at?: string; note?: string; identity?: string; expires_at?: number;
}
interface Subject {
  id: string; version: number; summary_field: string | null; paths: string[];
  related: Related[]; revisions: Revision[]; credential_required: boolean;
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

export function ProtectionList({index, path, product, navigate}: {
  index: ContextIndex; path: string; product: string; navigate: Navigate;
}) {
  const [reviews, setReviews] = useState<ReviewItem[]>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    getJson<{reviews: ReviewItem[]}>(path + '/context/protection', {signal:controller.signal})
      .then(result => { if (!controller.signal.aborted) setReviews(result.reviews); })
      .catch(e => { if (!controller.signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [path,refresh]);
  const pending = reviews?.filter(r => r.state === 'pending') ?? [];
  const history = reviews?.filter(r => r.state !== 'pending') ?? [];
  const protectedRules = (index.byKind.get('business-rule') ?? []).filter(isProtected);
  const match = (item: {title:string; id:string}) => {
    const record = index.byId.get(item.id);
    const text = [item.title,item.id,record?.summary,record?.fields['Rule ID'],record?.fields[pathsField]].join(' ').toLowerCase();
    return filter.toLowerCase().trim().split(/\s+/).every(word => text.includes(word));
  };
  const rows = (items: ReviewItem[]) => items.filter(match).map(item => <button key={item.id} onClick={() => navigate(reviewTarget(item.id))}>
    <div><strong>{item.title}</strong><small>Revision {item.revision} · {date(item.created_at)}</small></div>
    <Status state={item.state}/><ChevronRight size={16}/>
  </button>);
  return <div className="content hb pr-page">
    <header className="page-heading catalog-heading">
      <div><p className="catalog-crumb">{product} / Rules</p><h1>Rule reviews</h1>
        <p>Review the exact change and its impact before work begins on protected files.</p></div>
      <div className="page-actions">
        <button className="button" onClick={() => setRefresh(v=>v+1)}><RefreshCw size={15}/>Reload</button>
        <button className="button primary" onClick={() => navigate({...clearedSelection, section: 'business-rules'})}>Browse rules</button>
      </div>
    </header>
    {error && <Failure message={error}/>}
    {!reviews && !error && <p role="status">Loading reviews…</p>}
    <input className="pr-filter" aria-label="Search rule reviews" placeholder="Find by wording, ID or protected file" type="search" value={filter} onChange={e=>setFilter(e.target.value)}/>
    {reviews && <section className="panel pr-list">
      <h2><GitPullRequest size={18}/>Awaiting decision <span>{pending.length}</span></h2>
      {pending.some(match) ? rows(pending) : <p>{filter ? 'No matching proposals.' : 'No proposals awaiting a decision.'}</p>}
    </section>}
    <section className="panel pr-list">
      <h2><ShieldCheck size={18}/>Protected rules <span>{protectedRules.length}</span></h2>
      <p>To lock a rule, browse rules, open one and choose <strong>Protect rule</strong>. Select its files and submit for review. Protection starts when an owner approves the mapping.</p>
      {!protectedRules.some(match) && <p>{filter ? 'No matching protected rules.' : 'No rules protected yet.'}</p>}
      {protectedRules.filter(match).map(item => <button key={item.id} onClick={() => navigate(reviewTarget(item.id))}>
        <div><strong>{item.title}</strong><small>{item.fields['Rule ID'] || item.id} · {item.summary}</small></div><ChevronRight size={16}/>
      </button>)}
    </section>
    {!!history.length && <section className="panel pr-list">
      <h2><History size={18}/>Latest decisions <span>{history.length}</span></h2>{rows(history)}
    </section>}
  </div>;
}

function Compare({before,after}:{before:string;after:string}) {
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

function Scope({related,paths,route}:{related:Related[]; paths:string[]; route:Route}) {
  return <div className="pr-scope">
    <section>
      <h3><Link2 size={15}/>Linked records ({related.length})</h3>
      {!related.length && <p>No related records are mapped. Check for unrecorded callers.</p>}
      {related.map(item => <details key={item.id}>
        <summary>{item.title} <small>{recordKind(item)}</small></summary>
        <p>{item.summary}</p><code>{item.id}</code>
        <a href={routeHash({...route,...clearedSelection,view:'guide',section:sectionOfKind(item.kind)?.id,id:item.id})} target="_blank" rel="noreferrer">Open current record <ArrowUpRight size={13}/></a>
      </details>)}
    </section>
    <section>
      <h3><Files size={15}/>Protected files ({paths.length})</h3>
      {paths.length ? paths.map(path => <code key={path}>{path}</code>) : <p>No files in this scope.</p>}
    </section>
  </div>;
}

function Preview({revision:r, route}:{revision:Revision;route:Route}) {
  return <>
    <h3>{r.field}{r.before === r.after && ' · Implementation only, wording unchanged'}</h3>
    <Compare before={r.before} after={r.after}/>
    {r.field === pathsField && !r.after.trim() && <p className="feedback warning">Approval removes protection for this rule.</p>}
    <div className="pr-story"><h3>Why this change</h3><p>{r.reason}</p>
      <h3>Implications and checks</h3><p>{r.implications}</p></div>
    <Scope paths={r.paths} related={r.related} route={route}/>
    <details className="pr-proof"><summary>Revision details</summary>
      <p>Submitted by {r.author} · {date(r.created_at)}</p>
      <p>Fingerprint <code>{r.fingerprint}</code></p>
      <p>Source snapshot <code>{r.snapshot}</code></p>
    </details>
    {r.reviewer && <div className="pr-signed">
      <h3>{r.state === 'approved' ? 'Approved' : 'Denied'} by {r.reviewer}</h3>
      <small>{r.reviewed_at && date(r.reviewed_at)} · {r.identity}</small>
      <p>{r.note}</p>
      {r.expires_at && r.field!==pathsField && <small>Approval window ends {date(new Date(r.expires_at*1000).toISOString())}. Other changes can invalidate it earlier.</small>}
    </div>}
  </>;
}

function FileChoices({record,value,change}:{record:ContextRecord;value:string;change:(value:string)=>void}) {
  const selected = value.split('\n').map(path=>path.trim()).filter(Boolean);
  const files = new Map<string,string>();
  // Use only evidence in this reader's projection. Keep unmapped manual entries
  // when toggling a suggestion and leave validation to the indexed-path check.
  for (const item of record.evidence ?? []) {
    const path = item?.path?.trim();
    if (path && !/[\r\n]/.test(path)) files.set(path,item.role || 'Source reference');
  }
  for (const line of (record.fields['Implemented in'] || '').split('\n')) {
    const path = line.split(' · ')[0].trim();
    if (path && !files.has(path)) files.set(path,'Implementation');
  }
  return <fieldset className="pr-choices">
    <legend>Files linked to this rule</legend>
    <p>{files.size ? 'Select the files that enforce this rule. ' : 'No files are linked yet. Ask the team for the paths that enforce this rule. '}
      Protection covers the whole file, including unrelated edits. Approving this list does not approve a code change.</p>
    {[...files].map(([path,role])=><label key={path}>
      <input type="checkbox" checked={selected.includes(path)}
        onChange={event=>change((event.target.checked ? [...selected,path] : selected.filter(p=>p!==path)).join('\n'))}/>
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
  const before = field === pathsField ? data.paths.join('\n') : record.fields[field] ?? '';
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
      {field===pathsField ? <span>You can also enter exact indexed paths from the repository root, one per line, up to 100.{!!data.paths.length && ' Clear all paths to request removal.'}</span> :
        field===data.summary_field && <span>Keep the wording unchanged to request an implementation change only.</span>}
    </label>
    <Compare before={before} after={value}/>
    <label className="field">Reason<textarea required rows={2} value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000}/></label>
    <label className="field">Implications and checks<textarea required rows={3} value={implications} onChange={e=>setImplications(e.target.value)}
      maxLength={6000} placeholder="Which workflows, other rules and tests could change? What must remain true?"/></label>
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
  const action = accept ? 'Approve' : 'Deny';
  async function decide(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = new FormData(form);
    const credential = form.querySelector<HTMLInputElement>('input[type=password]');
    if (credential) credential.value = '';
    setBusy(true);
    setError('');
    try {
      await getJson(endpoint+'/decide', {
        body: {id:data.id, revision:r.revision, fingerprint:r.fingerprint, accept, reviewer:input.get('reviewer'), note:input.get('note')},
        receiptCredential: data.credential_required ? String(input.get('credential')).trim() : undefined,
      });
      saved('Revision ' + r.revision + (accept ? ' approved.' : ' denied.'));
    } catch(e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <Dialog title={action+' revision '+r.revision+'?'} busy={busy} close={close}>
    <form onSubmit={decide}>
      <div className="dialog-body">
        <strong>{record.title}</strong>
        <p>{accept ? 'This applies the reviewed change to the guide and records your decision.' : 'This closes the proposal. The rule stays unchanged.'}</p>
        <label className="field">Your name<input name="reviewer" required maxLength={120} autoComplete="name"/></label>
        <label className="field">Decision note<textarea name="note" required maxLength={2000} rows={3}/></label>
        {data.credential_required && <label className="field">Owner token<input type="password" autoComplete="off" name="credential" required/></label>}
        <small>Your name is self-reported. Contexture records the decision time and access method. Omit sensitive information.</small>
        {error && <Failure message={error}/>}
      </div>
      <footer className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
        <button className={'button ' + (accept ? 'primary' : 'danger')} disabled={busy} type="submit">{busy ? 'Saving…' : 'Confirm '+(accept ? 'approval' : 'denial')}</button>
      </footer>
    </form>
  </Dialog>;
}

export function RuleReview({path, index, record, route, owner, navigate, reload, error, product}:{
  path:string;index:ContextIndex;record:ContextRecord;route:Route;owner:boolean;navigate:Navigate;reload:()=>void;error:string;product:string;
}) {
  const [data,setData] = useState<Subject>();
  const [problem,setProblem] = useState('');
  const [message,setMessage] = useState('');
  const [decision,setDecision] = useState<boolean>();
  const [draftOpen,setEditing] = useState<boolean>();
  // The first Protect rule click already expressed the intent to start a draft.
  // Never obscure a previous decision or an outstanding request on entry.
  const editing = draftOpen ?? (!!data && !data.paths.length && !data.revisions.length);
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
  }, [endpoint,record.id,refresh]);
  useEffect(() => { window.scrollTo(0,0); }, [record.id, refresh, editing]);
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
        if (data.version!==next.version || latest?.fingerprint!==revision?.fingerprint ||
          latest?.state!==revision?.state || latest?.stale!==revision?.stale) setChanged(true);
      } catch (e) { if (!controller.signal.aborted) setProblem(errorText(e)); }
    };
    window.addEventListener('focus',check);
    return () => { controller.abort(); window.removeEventListener('focus',check); };
  }, [data, latest, endpoint, record.id]);
  const outdated = data && data.version !== record.version;
  function update(notice:string) {
    setMessage(notice); setChanged(false); setDecision(undefined); setEditing(false);
    setData(undefined); setRefresh(v=>v+1); reload();
  }
  const revise = <button type="button" className="button" disabled={changed || !!problem} onClick={() => setEditing(true)}>
    <Pencil size={15}/>{latest?.state==='pending' ? 'Revise proposal' : data?.paths.length ? 'Propose change' : 'Protect rule'}
  </button>;
  return <div className="content hb pr-page">
    <button className="text-button pr-back" onClick={() => navigate({...clearedSelection, section:'reviews'})}><ArrowLeft size={14}/>Rule reviews</button>
    <header className="page-heading catalog-heading">
      <div><p className="catalog-crumb">{product} / {record.id}</p><h1>{record.title}</h1></div>
      <div className="page-actions">
        <button className="button" onClick={() => navigate({review:undefined})}>Open rule <ArrowUpRight size={15}/></button>
        <button className="button" disabled={editing} onClick={() => update('')}><RefreshCw size={15}/>Reload</button>
      </div>
    </header>
    {(problem || error) && <Failure message={problem || error}/>}
    {message && <p role="status" className="feedback success">{message}</p>}
    {!data && !problem && <p role="status">Loading rule review…</p>}
    {changed && <p role="alert" className="feedback warning">This review has changed. {editing ? 'Copy your edits and cancel, then reload to compare the latest revision.' : 'Reload to review the latest revision.'}</p>}
    {outdated && <p role="alert" className="feedback warning">The guide and review differ. Reload before making a decision.</p>}
    {data && !outdated && <>
      {(editing || latest?.field===pathsField) && <div className="pr-context">
        <strong>{data.paths.length ? 'Protected' : 'Not protected'} · Current rule</strong>
        <p>{record.fields[data.summary_field || ''] || record.summary}</p>
      </div>}
      {editing && <Draft data={data} record={record} endpoint={endpoint} close={() => setEditing(false)} saved={update}/>}
      {!latest ? <>
        <section className="panel pr-preview">
          <h2>{editing ? 'Current scope' : data.paths.length ? 'Protected rule' : 'Request protection'}</h2>
          {!editing && <p>{record.fields[data.summary_field || ''] || record.summary}</p>}
          {!editing && revise}
          <Scope related={withKinds(data.related)} paths={data.paths} route={route}/>
        </section>
      </> : <section className="panel pr-preview">
        <div className="pr-line">
          <Status state={latest.state}/><strong>Revision {latest.revision}</strong>
          <small>{latest.author} · {date(latest.created_at)}</small>
        </div>
        {latest.stale && <p className="feedback warning" role="alert">The source or related records changed. Review a new revision before approving.</p>}
        <Preview revision={{...latest,related:withKinds(latest.related)}} route={route}/>
        {!editing && <div className="pr-actions">
          {latest.state === 'pending' && (owner ? <>
            <button type="button" className="button primary" disabled={latest.stale || changed || !!error || !!problem} onClick={() => setDecision(true)}><Check size={16}/>Approve change</button>
            <button type="button" className="button pr-deny" disabled={changed || !!error || !!problem} onClick={() => setDecision(false)}><X size={16}/>Deny change</button>
          </> : <p>An owner must confirm this revision.</p>)}
          {revise}
        </div>}
        {decision !== undefined && !changed && latest.state==='pending' && <Decision revision={latest} accept={decision} record={record}
          endpoint={endpoint} data={data} saved={update} close={() => setDecision(undefined)}/>}
      </section>}
      {data.revisions.length > 1 && <section className="pr-history panel">
        <h2>Earlier revisions</h2>
        {data.revisions.slice(1).map(r => <details key={r.revision}>
          <summary>Revision {r.revision} <Status state={r.state}/> <small>{r.author} · {date(r.created_at)}</small></summary>
          <div className="pr-preview"><Preview revision={{...r,related:withKinds(r.related)}} route={route}/></div>
        </details>)}
      </section>}
    </>}
  </div>;
}
