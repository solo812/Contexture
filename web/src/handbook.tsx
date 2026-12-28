import {accepts,fieldMatch,handbookFields,sortResults,type SearchIndex} from './search-fields';
import {SearchControls} from './search-controls';
import {directoryOrders, FeatureRules, PathDirectory, RecordPath, RuleApplicability, RuleDecisions, type OpenRecord} from './handbook-paths';
import {OperationRules} from './mapping-review';
import {useHandbookRanking,type RankedMatch} from './handbook-search';
import { Telemetry } from './telemetry';
import { HandbookExport } from './handbook-export';
import { readerGroups } from './record-fields';
import { Diagram, DocumentReader, diagramTitle, diagramLinks } from './document-reader';
import {DetailEditor} from './detail-editor';
import { Publication } from './publication';
import { CaptureCoverage } from './capture-coverage';
import { BehaviorInspector } from './behavior-inspector';
import { ReaderEvidence, OperationEvidence, shortCommit } from './reader-evidence';
import { ContextNeighborhood, NeighborhoodPage } from './context-neighborhood';
import { termList } from './ontology';
import { useOntology } from './ontology-data';
import { preferredTerm, screensOf, viaText } from './navigation';
import { answered, Connections, RecordFindings, RuleAnswer, ScreenAnswer, TermsRow, TermUsage, TestTargets, VerificationSummary } from './record-answers';
import { ProductMap } from './product-map';
import { ChangeWarning, HandledChanges } from './change-warning';
import { isProtected, ProtectionList, RuleLock, RuleReview, useApprovalQueue } from './protection';
import { Feedback } from './feedback';
import { ContextActions } from './context-actions';
import { Children, Fragment, isValidElement, lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import {
  ArrowLeft, BookA, Eye, FileCheck2, FlaskConical, MessagesSquare, Network, AppWindow, ChartNoAxesCombined, Info, Bot, Boxes, CalendarClock, ChevronRight, CircleDashed, ClipboardCopy, Compass, DraftingCompass,
  Bookmark, BookmarkCheck, ChevronDown, Code2, Inbox, Layers,
  FileText, GitFork, Lightbulb, Link2, ListTodo, Milestone, PenTool, Pencil, Plus, RefreshCw, Scale, Search, StickyNote, Tag, X,
} from 'lucide-react';
import { ApiError, errorText, formatDate, getJson, onWorkspaceChange, refreshing, type Scope } from './api';
import { productName } from './guide-model';
import { Dialog, Empty, Failure, StaleBuild, type Suggestion } from './components';
import {
  businessRuleHint, applyFacets, buildIndex, canonicalText, defaultSection, facetsFor, fieldEntries, fieldRole,
  fieldValue, fieldsWithRole, groupByKind, isRule, kindName, recordKind,
  searchRecords, searchSection, sectionFor, sectionOfKind, sections, statusOf,
  taskContext, type ContextIndex, type ContextPayload, type ContextRecord, type Hit, type Section,
} from './context-model';
import { clearedSelection, goBack, previousPage, recordIn, routeHash, type Navigate, type RecordPart, type Route } from './routes';
import { restoredScroll, type Preferences } from './preferences';
import { agentField, isDocumented, ownerText, ruleCode, type GuideStatus } from './guide-model';
import { CoveragePage, DecisionNotices, FeatureFiles, RuleReference, traced, useGuideStatus } from './guide-views';
import './handbook.css';

// Live details load with the explorer's code only when a reader opens them.
const RecordInvestigation = lazy(() => import('./record-investigation').catch(() => ({ default: StaleBuild })));

const kindIcons: Record<string, typeof Compass> = {
  decision: FileCheck2, test: FlaskConical, screen: AppWindow, coverage: ChartNoAxesCombined, start: Compass, operation: GitFork, feature: Boxes, 'business-rule': Scale, 'architecture-rule': DraftingCompass,
  todo: ListTodo, idea: Lightbulb, gap: CircleDashed, tag: Tag, note: StickyNote, work: Milestone, design: PenTool,
  'agent-rule': Bot, job: CalendarClock, document: FileText, term: BookA,
};

function KindIcon({ kind, size = 18 }: {kind: string; size?: number}) {
  const Icon = kindIcons[kind] ?? FileText;
  return <Icon size={size} aria-hidden="true" />;
}

export interface ContextData {
  approvals: ReturnType<typeof useApprovalQueue>;
  index?: ContextIndex;
  /** The raw response, for the service's coverage and drift when it sends them with the records. */
  payload?: ContextPayload;
  error: string;
  loading: boolean;
  reload: () => void;
}

/** Loads the workspace context. Earlier data stays on screen while a reload is in progress. */
export function useContextData(path: string | undefined, capture?:string, authenticated=false, approvalView?:string): ContextData {
  const live=authenticated && !capture ? path : undefined;
  if(path) path += '/context' + (capture ? '/captures/'+encodeURIComponent(capture) : '');
  const [loaded, setLoaded] = useState<{path: string; payload: ContextPayload}>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getJson<ContextPayload>(path, { signal: controller.signal }).then(payload => {
      if (controller.signal.aborted) return;
      if (!payload || !Array.isArray(payload.records)) throw new ApiError(502, 'The workspace context was not in the expected format.');
      setLoaded({ path, payload });
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [path, attempt]);
  // A record saved in Record studio or elsewhere changes the guide, its search and the navigation counts.
  useEffect(() => path && !capture ? onWorkspaceChange(() => setAttempt(value => value + 1)) : undefined, [path, capture]);
  const payload = loaded && loaded.path === path ? loaded.payload : undefined;
  const index = useMemo(() => payload && buildIndex(payload), [payload]);
  const approvals=useApprovalQueue(live,index,approvalView);
  return { index, payload, approvals, error: path ? error : '', loading, reload: () => setAttempt(value => value + 1) };
}

interface Location {
  section: string;
  record?: ContextRecord;
  /** The link names a record this context does not contain. */
  unknown: boolean;
}

function locate(route: Route, index?: ContextIndex): Location {
  const record = route.id ? index?.byId.get(route.id) : undefined;
  const named = ['memory','map','feedback','reviews'].includes(route.section ?? '') || route.section === searchSection || sectionFor(route.section) ? route.section : undefined;
  const section = named ?? (record ? sectionOfKind(record.kind)?.id ?? searchSection : defaultSection);
  return { section, record, unknown: Boolean(index && !record && route.id) };
}

function openTarget(record: ContextRecord, operation?: ContextRecord, feature?: ContextRecord): Partial<Route> {
  return { ...clearedSelection, view: 'guide', section: sectionOfKind(record.kind)?.id ?? searchSection, id: record.id,
    handbookOperation: operation?.id, handbookFeature: feature?.id };
}

// Guide lists with a live filter page: role, shared code, risk and linked records, or every rule type together.
const filterPage: Record<string, [string, string]> = {
  features: ['features', 'More filters: role, shared code, risk'],
  operations: ['operations', 'More filters: role, shared code, risk'],
  'business-rules': ['rules', 'Search all rules and decisions'],
  decisions: ['rules', 'Search all rules and decisions'],
};

/** Tools that live on their own pages and work on the current workspace only. */
type Tool = { id: string; label: string; icon: ReactNode; agent?: boolean; manage?: boolean };
const tools: Record<string, Tool> = {
  coverage: { id: 'coverage', label: 'Run evidence', icon: <FlaskConical size={16} aria-hidden="true"/> },
  cases: { id: 'cases', label: 'Reported discrepancies', icon: <Inbox size={18} aria-hidden="true"/> },
  shared: { id: 'shared', label: 'Shared code', icon: <Code2 size={18} aria-hidden="true"/> },
  guides: { id: 'guides', label: 'Published guides', icon: <FileText size={18} aria-hidden="true"/> },
  studio: { id: 'studio', label: 'Record studio', icon: <Pencil size={18} aria-hidden="true"/> },
  tasks: { id: 'tasks', label: 'Agent tasks', icon: <Bot size={18} aria-hidden="true"/>, agent: true },
  indexing: { id: 'indexing', label: 'Indexing', icon: <Layers size={18} aria-hidden="true"/> },
};
// The guide list each filter page belongs to, so the reader can see where they are.
const filterHome: Record<string, string> = { features: 'features', operations: 'operations', rules: 'business-rules', work: 'work' };

/**
 * The product's one navigation. Guide sections and the workspace tools sit together, grouped by what the reader wants
 * to do, so nobody has to know which view holds an answer.
 */
export function HandbookNav({ data, route, navigate, afterNavigate, authenticated, agent, preferences, live: workspaceLive = true }: {
  /** The workspace is read live, not from a preview. */
  live?: boolean;
  authenticated: boolean;
  /** The session may prepare agent tasks. */
  agent?: boolean;
  data: ContextData;
  route: Route;
  navigate: Navigate;
  afterNavigate: () => void;
  /** Pins and the saved view kept in this browser, when the live workspace is open. */
  preferences?: Preferences;
}) {
  const tool = route.view === 'atlas' ? route.section || 'features' : undefined;
  const current = tool ? filterHome[tool] ?? '' : locate(route, data.index).section;
  // Captures and previews are read from a fixed snapshot. Tools work on the live workspace only.
  const live = !route.capture && workspaceLive;
  const go = (section: string) => {
    navigate({ ...clearedSelection, view: 'guide', section });
    afterNavigate();
  };
  const open = (section: string) => {
    navigate({ ...clearedSelection, view: 'atlas', section });
    afterNavigate();
  };
  const index = data.index;
  const countOf = (section: Section) => !index ? undefined : section.id === 'work'
    ? ['todo','work','idea'].reduce((n,k)=>n+(index.byKind.get(k)?.length ?? 0),0)
    : section.id === 'coverage' ? undefined : index.byKind.get(section.kind)?.length ?? 0;
  // Sections this product has no records for wait behind one "Add more" entry, where an owner can still start them.
  const empty = (section: Section) => Boolean(index) && (section.id === 'coverage'
    ? !['feature','business-rule','screen'].some(kind => index!.byKind.has(kind)) : countOf(section) === 0);
  const listedSections = sections.filter(section => !['in-flight','ideas'].includes(section.id));
  const more = listedSections.filter(section => !['test','decision'].includes(section.kind) && empty(section));
  const isCurrent = (section: Section) => current === section.id || section.id==='work' && ['in-flight','ideas'].includes(current);
  const toolEntry = (item: Tool, sub = false) => live && (!item.agent || agent) && (!item.manage || authenticated) &&
    <button type="button" key={item.id} className={sub ? 'pr-subnav' : undefined} aria-current={tool === item.id ? 'page' : undefined}
      onClick={() => open(item.id)}>{!sub && item.icon}<span>{item.label}</span></button>;
  const entry = (section: Section) => {
    const count = countOf(section);
    return <Fragment key={section.id}><button type="button" aria-current={isCurrent(section) ? 'page' : undefined} onClick={() => go(section.id)}>
      <KindIcon kind={section.kind} /><span>{section.label}</span>
      {!!count && <span className="nav-count" aria-label={count + (count === 1 ? ' record' : ' records')}>{count}</span>}
    </button>
    {section.kind==='test' && toolEntry(tools.coverage, true)}
    {section.kind==='business-rule' && authenticated && live &&
      <button type="button" className="pr-subnav" aria-current={current==='reviews'?'page':undefined} onClick={()=>go('reviews')}>
        <span>Rule approvals</span>
        <span className="nav-count" aria-label="Pending changes">{data.approvals.pending?.length ?? (data.approvals.error?'?':'…')}</span>
      </button>}
    </Fragment>;
  };
  const shown = (group: string) => listedSections.filter(section => section.group === group && !empty(section));
  const sharedCode = ['component','symbol','shared-code'].some(kind => index?.byKind.has(kind));
  // Each group: its guide sections, then the tools that belong with them. Reference and maintenance fold away.
  const groups: [string, ReactNode[], boolean][] = [
    ['Product', shown('Product').map(entry), false],
    ['Rules', shown('Rules').map(entry), false],
    ['Needs attention', [...shown('Needs attention').map(entry), toolEntry(tools.cases),
      authenticated && live && <button type="button" key="feedback" aria-current={current === 'feedback' ? 'page' : undefined} onClick={() => go('feedback')}>
        <MessagesSquare size={18} aria-hidden="true"/><span>Stakeholder requests</span></button>], false],
    ['Reference', [...shown('Reference').map(entry), sharedCode && toolEntry(tools.shared), toolEntry(tools.guides)], true],
    ['Work and maintenance', [...shown('Work and maintenance').map(entry), toolEntry(tools.studio), toolEntry(tools.tasks),
      authenticated && <button type="button" key="memory" aria-current={current === 'memory' ? 'page' : undefined} onClick={()=>go('memory')}>
        <Bot size={18} aria-hidden="true"/><span>Agent memory</span></button>,
      toolEntry(tools.indexing)], true],
  ];
  const restore = () => {
    const { scroll, ...saved } = preferences!.saved!;
    const next: Route = { ...clearedSelection, view: 'atlas', scope: route.scope, ...saved };
    restoredScroll.set(routeHash(next), scroll);
    const same = routeHash(next) === window.location.hash;
    navigate({ ...clearedSelection, view: 'atlas', ...saved });
    afterNavigate();
    // Already on the saved list: nothing reloads, so return to the saved position here.
    if (same) window.setTimeout(() => window.scrollTo(0, scroll), 0);
  };
  return (
    <nav className="navigation hb-nav" aria-label="Product sections">
      <button type="button" aria-current={current === 'map' ? 'page' : undefined} onClick={() => go('map')}>
        <Network size={18} aria-hidden="true"/><span>Product map</span>
      </button>
      <button type="button" aria-current={current === searchSection ? 'page' : undefined} onClick={() => go(searchSection)}>
        <Search size={18} aria-hidden="true" /><span>Search</span>
      </button>
      {live && !!preferences?.pins.length && <button type="button" aria-current={tool === 'pins' ? 'page' : undefined} onClick={() => open('pins')}>
        <Bookmark size={18} aria-hidden="true"/><span>Pinned</span><span className="nav-count">{preferences.pins.length}</span>
      </button>}
      {live && preferences?.saved && <button type="button" onClick={restore}>
        <BookmarkCheck size={18} aria-hidden="true"/><span>Restore saved view</span>
      </button>}
      {groups.map(([group, items, folds]) => {
        const present = items.filter(Boolean);
        if (!present.length) return null;
        const body = <>{present}</>;
        return folds
          ? <details key={group} className="hb-nav-group hb-nav-fold" open={present.some(item => isValidElement(item) && navCurrent(item)) || undefined}>
              <summary className="nav-group">{group}<ChevronDown size={14} aria-hidden="true"/></summary>{body}</details>
          : <div key={group} role="group" aria-label={group} className="hb-nav-group">
              <span className="nav-group" aria-hidden="true">{group}</span>{body}</div>;
      })}
      {authenticated && more.length > 0 && <details className="nav-more" open={more.some(isCurrent) || undefined}>
        <summary><Plus size={18} aria-hidden="true" /><span>Add more</span></summary>
        <p>Nothing recorded yet. Open one to add the first record.</p>
        {more.map(entry)}
        {!sharedCode && toolEntry(tools.shared)}
      </details>}
    </nav>
  );
}

/** Whether a navigation entry, or the first entry in a fragment, marks the current page. */
function navCurrent(item: ReactElement): boolean {
  const props = item.props as { 'aria-current'?: string; children?: ReactNode };
  if (props['aria-current']) return true;
  return Children.toArray(props.children).some(child => isValidElement(child) && navCurrent(child));
}

export function handbookSuggestions(index: ContextIndex | undefined, query: string, ranked?:RankedMatch[], structure?:SearchIndex): Suggestion[] {
  if (!index) return [];
  const results = (ranked ?? []).flatMap(hit => {
    const record = index.byId.get(hit.id);
    return record ? [{ record, reason: hit.reason }] : [];
  });
  const found=new Set(results.map(r=>r.record.id));
  for(const hit of searchRecords(index,index.records,query)){
    if(!found.has(hit.record.id))results.push(hit);
    found.add(hit.record.id);
  }
  if(structure) for(const record of index.records)
    if(!found.has(record.id)&&fieldMatch(structure.get(record.id),record.title,query))results.push({record,reason:'Matching field or link'});
  // A word from the glossary brings its preferred term up, second so the best task match stays first.
  const preferred=preferredTerm(index,query);
  if(preferred){
    const at=results.findIndex(r=>r.record.id===preferred.term.id);
    if(at>=0)results.splice(at,1);
    results.splice(Math.min(1,results.length),0,{record:preferred.term,reason:''});
  }
  return results.map(({record,reason}) => ({
    id: record.id,
    title: record.title || record.key,
    caption: preferred?.term===record ? 'Preferred term'+(preferred.avoided ? ' · use instead of “'+preferred.matched+'”' : '')+' · '+(record.fields.Definition || record.summary || '').slice(0,200) : [recordKind(record), isProtected(record) ? 'Protected' : '',
      ownerText((record.kind==='business-rule' && record.fields['Canonical text']?.trim()) || record.summary || '').slice(0,250)
      || reason].filter(Boolean).join(' · '),
    icon: <span className="type-icon hb-type"><KindIcon kind={record.kind} /></span>,
  }));
}

export function handbookSearch(query: string): Partial<Route> {
  return { ...clearedSelection, view: 'guide', section: searchSection, query: query.trim() || undefined };
}

export function handbookRecord(index: ContextIndex | undefined, id: string): Partial<Route> {
  const record = index?.byId.get(id);
  return record ? openTarget(record) : handbookSearch('');
}

const urlOrToken = /([a-z-]+:[a-z0-9][a-z0-9-]*|https?:\/\/[^\s<>"')\]]+|[A-Za-z0-9][A-Za-z0-9_.-]*[A-Za-z0-9])/g;

/** Imported text with web addresses and unambiguous record IDs made navigable. The text itself is unchanged. */
function RichValue({ value, index, self, open }: {
  value: string;
  index: ContextIndex;
  self: ContextRecord;
  open: (record: ContextRecord) => void;
}) {
  const parts: ReactNode[] = [];
  let plain = '';
  value.split(urlOrToken).forEach((part, position) => {
    if (position % 2 === 0) { plain += part; return; }
    const matches = /[\d_-]/.test(part) ? index.byKey.get(part) : undefined;
    const target = index.byId.get(part) ?? (matches?.length === 1 && matches[0].id !== self.id ? matches[0] : undefined);
    const url = /^https?:\/\//.test(part);
    if (!target && !url) { plain += part; return; }
    if (plain) parts.push(plain);
    plain = '';
    parts.push(url
      ? <a key={position} href={part} target="_blank" rel="noreferrer noopener">{part}</a>
      : <button key={position} type="button" className="text-button hb-ref" title={kindName(target!.kind) + ': ' + target!.title} onClick={() => open(target!)}>{target!.title}</button>);
  });
  if (plain) parts.push(plain);
  return <span className="hb-value">{parts}</span>;
}

function EditField({ initial, propose, record, field, path, close, saved, reload }: {
  record: ContextRecord;
  field: string;

  path: string;
  close: () => void;
  propose:boolean;
  initial?:string;
  saved: (field: string) => void;
  reload: () => void;
}) {
  const original = fieldValue(record, field);
  const [value, setValue] = useState(initial ?? original);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{message: string; conflict: boolean}>();

  const [review,setReview]=useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!review) {setReview(true);return;}
    setBusy(true);
    setFailure(undefined);
    try {
      await getJson<unknown>(path + (propose ? '/context/proposals' : '/context/edit'), {
        body: { id: record.id, version: record.version, field, value, reason: reason.trim() },
      });
      saved(field);
    } catch (error) {
      setFailure({ message: errorText(error), conflict: error instanceof ApiError && error.status === 409 && !refreshing(error) });
      setBusy(false);
    }
  }

  return (
    <Dialog title={'Edit ' + field} close={close} busy={busy}>
      <form onSubmit={save}>
        <div className="dialog-body">
          <p className="muted">{kindName(record.kind)} <code>{record.key || record.id}</code> · version {record.version}. The change and your reason are kept in this record’s edit history.</p>
          {review ? <section><h3>Review diff</h3><div className="hb-change"><div><span>Before</span><p>{original}</p></div><div><span>After</span><p>{value}</p></div></div><p>{reason}</p><button className="text-button" type="button" onClick={()=>setReview(false)}>Revise edit</button></section> : <><label className="field">{field}
            <textarea rows={Math.min(14, Math.max(3, original.split('\n').length + 2))} value={value} disabled={busy}
              onChange={event => setValue(event.target.value)} />
          </label>
          {record.kind==='business-rule' && ['Title','Canonical text'].includes(field) && <p className="hb-note">{businessRuleHint}</p>}
          {field==='Detail document' && <label className="field">Import document<input type="file" accept=".html,.md,.mmd,.mermaid" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>65000){setFailure({message:'Choose a document under 65 KB.',conflict:false});return;}const text=await file.text();setValue(/\.(mmd|mermaid)$/i.test(file.name)?'```mermaid\n'+text+'\n```':text);}}/></label>}
          {field==='Related records' && <p>Enter one stable record ID per line, including tags and notes.</p>}
          <label className="field">Reason for the change
            <textarea rows={2} required value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
          </label>
          </>}{failure && <Failure message={failure.message} />}
          {failure?.conflict && <p className="muted">This record changed after you opened it. Reload it, then make the edit again.</p>}
        </div>
        <footer className="dialog-actions">
          {failure?.conflict && <button type="button" className="button" onClick={() => { reload(); close(); }}><RefreshCw size={15} />Reload record</button>}
          <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || value === original || !reason.trim()}>{busy ? 'Saving…' : review ? (propose?'Submit proposal':'Save change') : 'Review diff'}</button>
        </footer>
      </form>
    </Dialog>
  );
}

function RecordLinks({ records, open, caption }: {
  records: ContextRecord[];
  open: (record: ContextRecord) => void;
  caption?: (record: ContextRecord) => string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? records : records.slice(0, 40);
  return (
    <>
      <ul className="hb-links">
        {shown.map(record => (
          <li key={record.id}>
            <button type="button" onClick={() => open(record)}>
              <span className="hb-links-text">
                <strong>{record.title || record.key}</strong>
                <small>{[record.kind==='test' ? recordKind(record) : record.key, caption?.(record) ?? statusOf(record)].filter(Boolean).join(' · ')}</small>
              </span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {records.length > shown.length && <button type="button" className="button small" onClick={() => setAll(true)}>Show all {records.length}</button>}
    </>
  );
}

function RuleEntries({ rules, open }: {rules: ContextRecord[]; open: (record: ContextRecord) => void}) {
  const [detail,setDetail] = useState<ContextRecord>();
  const [preview,setPreview] = useState<string>();
  return <>
    <div className="hb-rule-scroll"><table className="hb-rule-register">
      <thead><tr><th>Business rule</th><th>Short description</th><th>History</th><th>Details</th></tr></thead>
      <tbody>{rules.map(rule => {
        const chars=Array.from(rule.summary);
        const latest=rule.history?.[0];
        const created=rule.history?.find(e=>e.field==='Created');
        return <tr key={rule.id}><th scope="row"><button className="text-button" onClick={()=>open(rule)}>{rule.title}</button></th>
          <td>{chars.length>150 ? chars.slice(0,149).join('')+'…' : rule.summary}
            <button className="icon-button" aria-label={'Preview '+rule.title} aria-expanded={preview===rule.id}
              onClick={()=>setPreview(preview===rule.id?undefined:rule.id)} onKeyDown={e=>{if(e.key==='Escape')setPreview(undefined);}}>
              <Eye size={15}/></button>
            {preview===rule.id && <span className="hb-description-tip" role="tooltip">{rule.summary}</span>}</td>
          <td>{!created && !latest && !rule.fields['Canonical created at'] && !rule.fields['Canonical updated at'] && !rule.fields['Created (Central)'] && !rule.fields['Last Updated (Central)'] ? '—' : (['created','updated'] as const).map(event=>{
            const prefix='Canonical '+event;
            const timestamp=rule.fields[prefix+' at'];
            const url=rule.fields[prefix+' link'];
            const sha=rule.fields[prefix+' commit'];
            return <div key={event}><small>{event==='created'?'Created':'Updated'}</small>
              {timestamp ? <><time dateTime={timestamp}>{formatDate(timestamp)}</time><span> · {rule.fields[prefix+' by']}</span>
                {url && /^https:\/\/github\.com\//.test(url) && <a href={url} target="_blank" rel="noreferrer"><code>{sha && shortCommit(sha)}</code></a>}</> :
                event==='created' ? (created?formatDate(created.at):rule.fields['Created (Central)'] || 'Unrecorded') :
                  latest?formatDate(latest.at):rule.fields['Last Updated (Central)'] || 'Unrecorded'}
              {sha==='Not committed' && <small>Not committed</small>}</div>;
          })}</td>
          <td><button className="icon-button" aria-label={'Details for '+rule.title} onClick={()=>setDetail(rule)}><Info size={16}/></button></td>
        </tr>;
      })}</tbody>
    </table></div>
    {detail && <Dialog title={detail.title} close={()=>setDetail(undefined)} busy={false}><div className="dialog-body">
      <p><code>{detail.key}</code> · {detail.source}{detail.row>0?' · row '+detail.row:''}</p>
      {canonicalText(detail) && <><h3>{sourceIsCode(detail) ? 'Enforcement evidence' : 'Canonical wording'}</h3><blockquote className="hb-wording">{canonicalText(detail)}</blockquote></>}
      <ReaderEvidence record={detail}/>
    </div><footer className="dialog-actions"><button className="button" onClick={()=>setDetail(undefined)}>Done</button>
      <button className="button primary" onClick={()=>{open(detail);setDetail(undefined);}}>Open rule</button></footer></Dialog>}
  </>;
}

function History({ record,restore }: {record: ContextRecord; restore?:(field:string,value:string)=>void}) {
  const edits = [...(record.history ?? [])].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  if (!edits.length) return null;
  return (
    <>
      <h4>Edits made in Contexture</h4>
      <ol className="hb-audit">
        {edits.map((edit, position) => (
          <li key={position}>
            <p><strong>{edit.field}</strong> · {edit.actor} · <time dateTime={edit.at}>{formatDate(edit.at)}</time></p>
            {restore && record.editable?.includes(edit.field) && <button className="text-button" onClick={()=>restore(edit.field,edit.previous)}>Restore previous value</button>}
            {edit.reason && <p className="hb-audit-reason">{edit.reason}</p>}
            <div className="hb-change">
              <div><span>Before</span><p>{edit.previous || <em>Empty</em>}</p></div>
              <div><span>After</span><p>{edit.value || <em>Empty</em>}</p></div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function sourceIsCode(record:ContextRecord) {
  return /\.(ts|js|cs|rs|py|html|sql|tsx|yaml|yml|json)(:\d+)?$/i.test(record.fields['Canonical source'] || record.source);
}

const priorityOrder:Record<string,string[]>={
  feature:['Availability','Configuration','Release verification','Audience'],
  screen:['Route','Placement','Audience','State'],
  'business-rule':['Applies when','Scope','Exception'],
  decision:['Previous','Decision','Owner','Status'],
  'architecture-rule':['Scope','Consequence','Owner'],
  'agent-rule':['Applies when','Authority','Applies to','Load timing'],
  job:['Trigger','Environment','What it starts','Schedule','Timezone','Enabled','Last run'],
  gap:['Consequence','Affected audience','Needs','Next verification','Owner'],
  note:['Runtime classification','Environment','Owner','Last verified'],
  design:['Lifecycle','Owner'],
  work:['Status','Owner','Branch','Blocker','Next action']
};
function priorityFields(record:ContextRecord){
  return (priorityOrder[record.kind] || []).filter(k=>record.fields[k]?.trim() && record.fields[k]!==record.summary);
}
function RecordPriority({record}:{record:ContextRecord}){
  // A bare record ID, such as a rule's Scope, is shown as a link elsewhere on the page.
  const fields=priorityFields(record).map(k=>[k,ownerText(record.fields[k])] as const).filter(([,value])=>value && !/^[a-z-]+:[a-z0-9-]+$/.test(value));
  return fields.length ? <dl className="hb-fields">{fields.map(([k,value])=><div key={k}><dt>{k}</dt><dd>{value}</dd></div>)}</dl> : null;
}
function WorkbookEvidence({record}:{record:ContextRecord}) {
  const workbook=record.fields['Workbook source'];
  if (!workbook) return null;
  let counts:Record<string,number>={};
  try { counts=JSON.parse(record.fields['Workbook counts'] || '{}'); } catch { /* Only display valid counts. */ }
  return <section className="hb-block"><h3>Workbook evidence</h3><p>{workbook}</p>
    <dl className="hb-facts">{[['unit','Unit tests'],['integration','Integration tests'],['playwright','Playwright tests'],['code_refs','Code references']].map(([k,label])=>Number.isInteger(counts[k]) && <div key={k}><dt>{label}</dt><dd>{counts[k]}</dd></div>)}</dl>
    <p>{record.fields['Verification status']}</p><p>{record.fields['Source reconciliation']}</p>
    {record.fields['Workbook wording'] && record.fields['Workbook wording'] !== record.summary &&
      <details><summary>Read full workbook wording</summary><p>{record.fields['Workbook wording']}</p></details>}
    {record.fields['Checkout rule wording'] && <details><summary>Compare checkout wording</summary><p>{record.fields['Checkout rule wording']}</p></details>}</section>;
}

function TestExplanation({fields, explore}: {fields:ContextRecord['fields']; explore?: () => void}) {
  if (fields.Criteria && !fields['Test analysis']) {
    type Criterion = {then:string; level?:string; path?:string; line?:number; assertion?:string};
    let rows:Criterion[] = [];
    try {
      const parsed = JSON.parse(fields.Criteria);
      if (Array.isArray(parsed)) rows = parsed.filter(r => typeof r?.then==='string' &&
        ['level','path','assertion'].every(k => r[k]===undefined || typeof r[k]==='string') &&
        (r.line===undefined || Number.isInteger(r.line)));
    } catch { /* Report unreadable criteria in the reader. */ }
    return <section className="hb-block hb-test" aria-label="Test explanation">
      <h3><FlaskConical size={18}/>What this test checks</h3>
      <dl><div><dt>Given</dt><dd>{fields.Given}</dd></div><div><dt>When</dt><dd>{fields.When}</dd></div></dl>
      <h4>Expected outcomes</h4>
      {rows.length ? <ul>{rows.map((r,i)=><li key={i}>
        {r.level && <span>{r.level}</span>}{r.then}
        {r.path && <div><code>{r.path}{r.line ? ' · Line '+r.line : ''}</code></div>}
        {r.assertion && <details><summary>Source assertion</summary><code>{r.assertion}</code></details>}
      </li>)}</ul> : <p className="feedback warning">No readable outcomes. Check the test source.</p>}
      <dl><div><dt>Execution</dt><dd>{fields.Execution || 'No run is recorded in the guide.'}
        {explore && <> <button type="button" className="text-button" onClick={explore}>Open run evidence</button></>}</dd></div></dl>
    </section>;
  }
  const [scenario,...inputs] = (fields.Scenario ?? '').split('\n');
  const assertions = fields['Expected outcomes']?.split('\n').filter(Boolean) ?? [];
  return <section className="hb-block hb-test" aria-label="Test explanation">
    <h3><FlaskConical size={18}/>What this test checks</h3>
    <p>{scenario}</p>
    {!!inputs.length && <div className="hb-test-inputs"><h4>Inputs</h4>{inputs.map((input,i) => <p key={i}>{input}</p>)}</div>}
    <div className="hb-test-source"><code>{fields['Source location']}</code><small>Static source review</small></div>
    <h4>Expected outcomes</h4>
    <ul>{assertions.map((check, i) => {
      const [,line,outcome] = /^Line (\d+) · (.+)$/.exec(check) ?? [];
      return <li key={i}>{line && <span>Line {line}</span>}{outcome || check}</li>;
    })}</ul>
    <dl>{['Failure means','Limits','Execution'].map(field =>
      <div key={field}><dt>{field}</dt><dd>{fields[field]}
        {field==='Execution' && explore && <> <button type="button" className="text-button" onClick={explore}>Open run evidence</button></>}</dd></div>)}</dl>
  </section>;
}

/** A term's meaning and the words around it. Words to avoid are named as such, not only struck through. */
function TermDetail({record, edit}: {record: ContextRecord; edit?: ReactNode}) {
  const definition = record.fields.Definition?.trim() || record.summary?.trim();
  const aliases = termList(record.fields.Aliases);
  const avoid = termList(record.fields.Avoid);
  const code = termList(record.fields['Code names']);
  return <section className="hb-block hb-term" aria-labelledby="hb-term-definition">
    <h3 id="hb-term-definition">Definition {edit}</h3>
    {definition ? <p className="hb-term-definition">{definition}</p> : <p className="hb-absent">No definition is recorded for this term.</p>}
    {(aliases.length > 0 || avoid.length > 0 || code.length > 0) && <dl>
      {aliases.length > 0 && <div><dt>Also called</dt><dd>{aliases.map(word => <span key={word} className="hb-tag">{word}</span>)}</dd></div>}
      {avoid.length > 0 && <div><dt>Words to avoid</dt><dd>{avoid.map(word => <span key={word} className="hb-tag"><s>{word}</s></span>)}</dd></div>}
      {code.length > 0 && <div><dt>Names used in code</dt><dd>{code.map(word => <code key={word}>{word}</code>)}</dd></div>}
    </dl>}
  </section>;
}

function Dossier({ route, record, index, scope, navigate, back, backLabel, edit, guide, ontologyPath, investigate }: {
  guide: GuideStatus;
  /** Live workspace access for the record's implementation, verification, related records and history. */
  investigate?: {path: string; owner: boolean; agent: boolean};
  /** Where the relationship findings are read from. Absent for captures and previews, which have no ontology route. */
  ontologyPath?: string;
  record: ContextRecord;
  index: ContextIndex;
  scope: Scope;
  navigate: Navigate;
  back: () => void;
  route: Route;
  backLabel: string;
  edit?: {path: string; reload: () => void; propose:boolean; error:string};
}) {
  const reviewing = !!(route.review || route.ruleHistory);
  const technical = !reviewing && (route.tab === 'evidence' || route.part === 'source');
  const part = !reviewing && investigate && route.part && route.part !== 'source' ? route.part : undefined;
  const showPart=(next?: RecordPart)=>navigate({tab:next==='source'?'evidence':undefined,part:next==='source'?undefined:next,id:record.id,path:undefined,step:undefined});
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(technical) root.current?.querySelector('#hb-provenance')?.scrollIntoView({block:'nearest'});},[technical]);
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState<{title: string; text: string}>();
  const [restoring,setRestoring]=useState<string>();
  const [editing, setEditing] = useState<string>();
  const openScoped: OpenRecord = (target, operation, feature) => navigate(openTarget(target, operation, feature));
  const open = (target: ContextRecord) => openScoped(target);

  useEffect(() => {
    setNotice('');
    const element = root.current;
    if (!element) return;
    // On narrow screens the list is hidden while a record is open, so move focus to the record.
    const list = element.parentElement?.querySelector<HTMLElement>('.hb-list-pane');
    if (!list || list.offsetParent === null) heading.current?.focus({ preventScroll: true });
    else {
      const selected = list.querySelector<HTMLElement>('.hb-rows [aria-current=true]');
      if (selected) {
        const delta = selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (delta < 0 || delta + selected.offsetHeight > list.clientHeight) list.scrollTop += delta - 12;
      }
    }
    if (!route.feedback && element.getBoundingClientRect().top < 0) element.scrollIntoView();
  }, [record.id]);

  const link = new URL(routeHash({ ...route, view: 'guide', scope, section: sectionOfKind(record.kind)?.id ?? searchSection, id: record.id }), window.location.href).href;
  async function copy(title: string, text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(done);
    } catch {
      setManual({ title, text });
    }
  }

  const near = index.neighbors(record);
  const analyzedTest = record.kind === 'test' && (record.fields['Test analysis'] === 'Static source review' || !!record.fields.Criteria);
  const operation = record.kind === 'operation';
  const feature = record.kind === 'feature';
  const businessRule = record.kind === 'business-rule';
  const reviewAccess = businessRule && !record.generated && typeof record.version==='number' ? edit : undefined;
  const detailed = operation || feature;
  const Heading = (operation || feature || businessRule) && route.section!==searchSection ? 'h1' : 'h2';
  const flat = (text: string) => text.replace(/\s+/g, ' ').replace(/…$/, '').trim();
  // A summary cut from the rule wording would repeat the wording shown in full below.
  const decision = businessRule ? record.fields.Requirement?.trim() || (flat(canonicalText(record)).startsWith(flat(record.summary)) ? '' : record.summary) : '';
  const isTraced = traced(index, record);
  const gaps = near.filter(item => item.kind === 'gap').sort((a,b)=>{
    const position=(id:string)=>record.links.indexOf(id)<0?Number.MAX_SAFE_INTEGER:record.links.indexOf(id);
    return position(a.id)-position(b.id);
  });
  const todos = feature ? near.filter(item => item.kind === 'todo') : [];
  const view = useOntology(ontologyPath, index);
  const shown = useMemo(() => answered(index, record), [index, record]);
  const showScreenRules = () => navigate({...clearedSelection, view: 'guide', section: searchSection, criteria: {screen: record.id}, only: 'business-rule'});
  const wording = canonicalText(record);
  const rationale = fieldsWithRole(record, 'rationale');
  const editable = edit && !isProtected(record) && typeof record.version === 'number' ? (record.editable ?? []).filter(f=>!['Candidate decisions','Rule mapping status'].includes(f)) : [];
  const entries = fieldEntries(record);
  const extra = editable.filter(name => !Object.hasOwn(record.fields ?? {}, name));
  const visible = [...entries, ...extra.map(name => [name, fieldValue(record, name)] as [string, string])]
    .filter(([name, value]) => (value.trim() || editable.includes(name)) && !(wording && name.trim().toLowerCase() === 'canonical text'));
  const empty = entries.filter(([name, value]) => !value.trim() && !editable.includes(name)).map(([name]) => name);

  const status = statusOf(record);
  const canonicalField = entries.find(([name]) => name.trim().toLowerCase() === 'canonical text')?.[0];
  const editButton = (name: string) => editable.includes(name) && (
    <button type="button" className="icon-button hb-edit" aria-label={'Edit ' + name} title={'Edit ' + name} onClick={() => setEditing(name)}><Pencil size={14} aria-hidden="true" /></button>
  );

  return (
    <article className={'panel hb-dossier'+(operation || feature || businessRule ? ' hb-task-detail' : '')} ref={root} aria-labelledby="hb-record-title">
      <button type="button" className="text-button hb-back" onClick={back}><ArrowLeft size={15} aria-hidden="true" /> {backLabel}</button>
      <RecordPath record={record} index={index} route={route} open={openScoped}/>
      <header className="hb-dossier-head">
        <div className="hb-meta">
          <span className="hb-kind"><KindIcon kind={record.kind} size={15} />{operation ? record.fields['Business area'] || kindName(record.kind) : kindName(record.kind)}</span>
          {record.key && !(operation || feature || businessRule || analyzedTest) && <code>{record.key}</code>}
          {businessRule && ruleCode(record) && <small className="hb-rule-id" title="Rule ID">{ruleCode(record)}</small>}
          {feature && !isDocumented(record) && <span className="hb-tag">Not documented yet</span>}
          {status && !businessRule && <span className="hb-tag">Recorded status: {status}</span>}
          {reviewAccess && !reviewAccess.propose ? <RuleLock path={reviewAccess.path} record={record} reload={reviewAccess.reload}/> :
            businessRule && !record.generated && <span className="hb-tag" data-locked={isProtected(record)}>{isProtected(record)?'Locked':'Unlocked'}</span>}
        </div>
        <Heading id="hb-record-title" ref={heading} tabIndex={-1}>{record.title || record.key}</Heading>
        {businessRule && decision && decision !== record.title && <p className="hb-rule-decision">{decision} {editButton('Requirement')}</p>}
        {!operation && !businessRule && !analyzedTest && record.kind!=='term' && ownerText(record.summary) && record.summary !== record.title && record.summary !== wording && <p className="hb-summary">{ownerText(record.summary)}</p>}
        <div className="hb-lead-actions">
          {businessRule && editable.includes('Canonical text') && <button className="text-button hb-map-link" onClick={()=>setEditing('Canonical text')}><Pencil size={14}/>{edit?.propose?'Suggest a change':'Edit rule'}</button>}
          <button className="text-button hb-map-link" onClick={()=>navigate({...clearedSelection,view:'guide',section:'map',id:record.id})}><Network size={14}/>View on map</button>
          {edit && <button className="text-button hb-map-link" onClick={() => {
            if (route.feedback) root.current?.querySelector('.fb-inbox')?.scrollIntoView({block:'center'});
            else navigate({id:record.id, review:undefined, ruleHistory:undefined, tab:undefined, feedback:true});
          }}><MessagesSquare size={14}/>Requests</button>}
          {operation && <button className="text-button hb-brief" onClick={()=>void copy('Agent brief',taskContext(index,record,scope,link),'Agent brief copied.')}>Copy agent brief</button>}
        <details className="hb-record-actions"><summary>Share and manage</summary><div className="hb-actions">
          {edit && !edit.propose && ['operation','feature','business-rule'].includes(record.kind) && <Publication record={record} path={edit.path}/>}
          {editable.includes('Related records') && <button className="button" onClick={()=>setEditing('Related records')}>Edit links and tags</button>}
          {editable.length>0 && <button className="button" onClick={()=>setEditing(editable.find(f=>fieldValue(record,f)===record.summary) || editable[0])}>{edit?.propose?'Propose correction':'Edit record'}</button>}
          <ContextNeighborhood route={{...route,scope}} record={record} index={index} open={open} />
          <button type="button" className="button primary" onClick={() => void copy('Task context', taskContext(index, record, scope, link), 'Task context copied.')}>
            <ClipboardCopy size={16} aria-hidden="true" />Copy task context
          </button>
          <button type="button" className="button" onClick={() => void copy('Link to this record', link, 'Link copied.')}><Link2 size={16} aria-hidden="true" />Copy current link</button>
          {index.capture && record.source!=='Contexture' && <button className="button" onClick={()=>void copy('Pinned version',new URL(routeHash({...route,scope,view:'guide',id:record.id,capture:index.capture}),location.href).href,'Pinned version copied.')}>Copy pinned version</button>}
        </div></details></div>
        <p className="hb-status" role="status">{notice}</p>
      </header>

      {reviewAccess ? <RuleReview index={index} path={reviewAccess.path} record={record} route={route} navigate={navigate}
        owner={!reviewAccess.propose} reload={reviewAccess.reload} error={reviewAccess.error} live={!!investigate}/> :
      <nav className="hb-reader-switch" aria-label="Record parts">
        {([['overview','Overview'],...(investigate ? [['implementation','Implementation'],['verification','Verification'],['related','Related'],['history','History']] : []),['source','AI & source data']] as [RecordPart|'overview',string][]).map(([id,label])=>{
          const on = id==='overview' ? !technical && !part : id==='source' ? technical : part===id;
          return <button key={id} aria-pressed={on} aria-current={on ? 'page' : undefined} onClick={()=>showPart(id==='overview' ? undefined : id)}>{label}</button>;
        })}
      </nav>}
      {part && investigate && <Suspense fallback={<p role="status">Loading live workspace details…</p>}>
        <RecordInvestigation path={investigate.path} id={record.id} part={part} route={route} navigate={navigate} owner={investigate.owner} agent={investigate.agent}/>
      </Suspense>}
      {!technical && !reviewing && !part && <>
      {analyzedTest && <TestExplanation fields={record.fields} explore={route.capture ? undefined : () => navigate({...clearedSelection, view: 'atlas', section: 'coverage', id: record.id})}/>}
      <DecisionNotices record={record} index={index} status={guide} open={open}/>
      {record.kind==='term' && <TermDetail record={record} edit={editButton('Definition')}/>}
      {record.kind==='term' && <TermUsage record={record} index={index} open={open} view={view}/>}
      {record.kind==='test' && <TestTargets record={record} index={index} open={open}/>}
      {record.kind==='screen' && <ScreenAnswer record={record} index={index} open={open} showRules={showScreenRules}/>}
      {!detailed && !businessRule && <DocumentReader record={record} index={index} open={open}/>}
      {record.kind==='coverage' && <CaptureCoverage record={record} index={index} open={open}/>}
      {operation && <>
        <section className="hb-block operation-outcome"><h3>Outcome</h3><p>{ownerText(record.summary) || record.summary}</p>
        {gaps.length>0 && <aside><h3>Known exceptions</h3><p>{ownerText(record.fields.Consequence || '')} <button className="text-button" onClick={()=>open(gaps[0])}>{gaps[0].title}</button></p></aside>}</section>
        <OperationRules record={record} index={index} open={openScoped} access={edit && !edit.propose ? edit : undefined}/>
        <nav className="hb-actions" aria-label="Operation detail sections">{[['operation-steps','Steps'],['operation-flow','Flow'],['operation-code','Code evidence'],['operation-tests','Tests and gaps']].filter(([id])=>(id!=='operation-steps' || record.fields['Business steps']) && (id!=='operation-flow' || record.fields['Process flow']) && (!['operation-code','operation-tests'].includes(id) || isTraced)).map(([id,label])=><button className="text-button" key={id} onClick={()=>{const target=document.getElementById(id);if(target instanceof HTMLDetailsElement)target.open=true;target?.scrollIntoView({block:'start'});target?.focus({preventScroll:true});}}>{label}</button>)}</nav>
        {record.fields['Business steps'] && <section className="hb-block" id="operation-steps" tabIndex={-1}><h3>How it works</h3><ol>{record.fields['Business steps'].split('\n').map((step,i)=><li key={i}>{step}</li>)}</ol></section>}
        {gaps.length>0 && <details className="hb-block"><summary>Exceptions ({gaps.length})</summary><RecordLinks records={gaps} open={open} caption={g=>ownerText(g.summary)}/></details>}
      </>}
      {!operation && <RecordPriority record={record}/>}
      {todos.length > 0 && <section className="hb-block">
        <h3>To-dos ({todos.length})</h3>
        <RecordLinks records={todos} open={open} caption={item => item.fields.Status || item.summary}/>
      </section>}
      {(feature || businessRule) && investigate && <DetailEditor key={investigate.path+record.id} path={investigate.path} record={record} canEdit={!!edit && !edit.propose && !isProtected(record) && !record.fields['Protected paths']?.trim()}/>}
      {feature && <FeatureRules record={record} index={index} route={route} open={openScoped}/>}
      {businessRule && <RuleReference record={record} index={index} open={open}/>}
      {businessRule && <RuleDecisions record={record}/>}
      {businessRule && <RuleApplicability record={record} index={index} open={openScoped}/>}
      {businessRule && <RuleAnswer record={record} index={index} open={open}/>}
      {(businessRule || feature || operation) && <VerificationSummary record={record} index={index} open={open}/>}
      {(businessRule || feature || operation || record.kind==='screen') && <TermsRow record={record} index={index} open={open}/>}
      {businessRule && isTraced && <ReaderEvidence record={record} notes={false} summaryOnly/>}
      {(detailed || businessRule) && <DocumentReader record={record} index={index} open={open}/>}
      {['Process flow','Request and response'].map(name=>record.fields[name] && <details key={name} id={name==='Process flow'?'operation-flow':undefined} tabIndex={-1} className="hb-block"><summary>{diagramTitle(record,name)}</summary>{editButton(name)}<Diagram source={record.fields[name]} title={diagramTitle(record,name)+' · '+record.title} revision={index.capture || index.revision} links={diagramLinks(record,name,index,open)} /></details>)}
      {operation && isTraced && <section id="operation-code" tabIndex={-1} className="hb-block"><h3>Code evidence</h3><OperationEvidence record={record} gaps={gaps} capture={index.capture} worktree={scope.worktree}/></section>}
      {['Requirement','Instruction','Decision'].filter(name=>record.fields[name] && record.fields[name]!==record.summary && !(businessRule && name==='Requirement')).map(name=><section className="hb-block" key={name}><h3>{name} {editButton(name)}</h3><p>{record.fields[name]}</p></section>)}
      {isTraced && ['operation','feature','business-rule','architecture-rule','screen'].includes(record.kind) && <div id="operation-tests" tabIndex={-1}><BehaviorInspector record={record} index={index} route={route} navigate={navigate}/></div>}
      {!isTraced && ['operation','feature','screen'].includes(record.kind) && <p className="hb-note hb-untraced">No code path has been traced for this {kindName(record.kind).toLowerCase()} yet.</p>}
      {feature && <FeatureFiles record={record}/>}
      {record.kind==='architecture-rule' && !record.fields.Decision && <section className="hb-block"><h3>Decision</h3><p>{record.summary}</p><h3>Applies to</h3><p>{record.fields.Scope || record.fields['Canonical source'] || record.source}</p><h3>Consequence</h3><p>{record.fields.Consequence || record.fields['Why it matters'] || 'Consequence awaiting review'}</p></section>}
      {record.kind==='agent-rule' && <section className="hb-block"><h3>Instruction authority</h3><p>{record.fields.Authority || 'Authority awaiting review'}</p><p>{record.fields['Applies when'] || record.fields['Load timing'] || 'Trigger awaiting review'}</p></section>}

      {!businessRule && (wording || isRule(record)) && <section className="hb-block" aria-labelledby="hb-canonical">
        <h3 id="hb-canonical">{sourceIsCode(record) ? 'Enforcement evidence' : 'Canonical wording'} {canonicalField && editButton(canonicalField)}</h3>
        {wording ? <blockquote className="hb-wording hb-wording-lead">{wording}</blockquote>
          : <p className="hb-absent">No canonical wording is recorded for this rule.</p>}

      </section>}

      {rationale.length > 0 && <section className="hb-block" aria-labelledby="hb-rationale">
        <h3 id="hb-rationale">Rationale</h3>
        {rationale.map(([name, value]) => <div key={name} className="hb-rationale"><span>{name}</span><p><RichValue value={value} index={index} self={record} open={open} /></p></div>)}
      </section>}

      <Connections record={record} index={index} open={open} shown={shown}/>
      <RecordFindings record={record} index={index} open={open} view={view}/>

      {!operation && gaps.length>0 && <section className="hb-block"><h3>Known gaps</h3><RecordLinks records={gaps} open={open} caption={gap=>ownerText(gap.summary)}/></section>}
      {Object.entries(readerGroups).map(([heading,names])=>{
        // Notes between documentation agents stay in the AI and source view.
        const fields=names.map(k=>[k,ownerText(record.fields[k] ?? '')] as const).filter(([k,value])=>!agentField(k) && !guide.agentFields.includes(k) && !priorityFields(record).includes(k) && value && record.fields[k]!==record.summary && !(operation && ['Observed behavior','Discrepancy'].includes(k)));
        return fields.length>0 && <section key={heading} className="hb-block"><h3>{heading}</h3><dl className="hb-fields">
          {fields.map(([k,value])=><div key={k}><dt>{k}{editButton(k)}</dt><dd><RichValue value={value} index={index} self={record} open={open}/></dd></div>)}</dl></section>;
      })}
      {(record.kind==='screen' || operation) && <Telemetry id={record.id} path={edit?.path}/>}
      {editable.includes('Detail document') && <button className="button" onClick={()=>setEditing('Detail document')}>Edit or attach detail document</button>}
      {!operation && !businessRule && isTraced && <ReaderEvidence record={record} notes={false}/>}
      </>}
      {technical && <>
      {businessRule && <RuleReference record={record} index={index} open={open} technical/>}
      {edit && supportsMemory(record) && <button className="button" onClick={()=>navigate({...clearedSelection,view:'guide',section:'memory',id:record.id})}>Manage agent memory</button>}
      <WorkbookEvidence record={record}/>
      <ReaderEvidence record={record} canonical={businessRule ? wording : undefined} editCanonical={businessRule && canonicalField && editButton(canonicalField)}/>
      <button className="button" onClick={()=>void copy('Record JSON',JSON.stringify(record,null,2),'Record JSON copied.')}>Copy full record JSON</button>
      <section className="hb-block" aria-labelledby="hb-fields">
        <h3 id="hb-fields">Record fields</h3>
        {visible.length > 0 ? <dl className="hb-fields">
          {visible.filter(([name])=>!['Source excerpts','Inventory','Behavior scenarios','Entry paths','Document body','Detail document','Image attachments'].includes(name)).map(([name, value]) => (
            <div key={name} className={fieldRole(name) === 'code' ? 'hb-field-code' : undefined}>
              <dt>{name}{editButton(name)}</dt>
              <dd>{value.trim() ? (['Agent context','Checkout references','Checkout rule wording','Workbook wording','Canonical text'].includes(name)
                ? value : <RichValue value={value} index={index} self={record} open={open} />) : <span className="hb-absent">Empty</span>}</dd>
            </div>
          ))}
        </dl> : <p className="hb-absent">This record has no other field values.</p>}
        {empty.length > 0 && <p className="hb-note">Empty in the source: {empty.join(', ')}.</p>}
      </section>

      <section className="hb-block" aria-labelledby="hb-provenance">
        <h3 id="hb-provenance">Source and history</h3>
        <dl className="hb-facts">
          <div><dt>Imported from</dt><dd>{record.source || index.source || 'Not recorded'}{record.row ? ' · row ' + record.row : ''}</dd></div>
          {index.revision && <div><dt>Context revision</dt><dd><code>{index.revision}</code></dd></div>}
          <div><dt>Record ID</dt><dd><code>{record.id}</code></dd></div>
          {typeof record.version === 'number' && <div><dt>Version</dt><dd>{record.version}</dd></div>}

        </dl>
        <History record={record} restore={edit && !edit.propose && !isProtected(record) ? (field,value)=>{setEditing(field);setRestoring(value);} : undefined} />
      </section>

      </>}
      {edit && (!businessRule || route.feedback) && <Feedback path={edit.path} record={record.id} autoOpen={route.feedback}/>}
      {manual && <Dialog title={manual.title} close={() => setManual(undefined)} busy={false}>
        <div className="dialog-body">
          <p className="muted">The browser blocked copying. Select the text below and copy it.</p>
          <textarea className="hb-manual" readOnly rows={14} value={manual.text} aria-label={manual.title} onFocus={event => event.currentTarget.select()} />
        </div>
        <footer className="dialog-actions"><button type="button" className="button" onClick={() => setManual(undefined)}>Done</button></footer>
      </Dialog>}
      {editing && edit && <EditField initial={restoring} propose={edit.propose} record={record} field={editing} path={edit.path} reload={edit.reload}
        close={() => {setEditing(undefined);setRestoring(undefined);}} saved={field => {
          setEditing(undefined);setRestoring(undefined);
          setNotice(edit.propose ? 'Correction submitted for review.' : 'Saved ' + field + '.');
          edit.reload();
        }} />}
    </article>
  );
}

const pageSize = 150;

function TodoGroups({ index, hits, selected, searching, pick }: {
  index: ContextIndex; hits: Hit[]; selected?: ContextRecord; searching: boolean; pick: OpenRecord;
}) {
  const groups = new Map<string, { title: string; items: Hit[] }>();
  for (const hit of hits) {
    const scope = index.byId.get(hit.record.fields.Scope);
    const features = scope?.kind === 'feature' ? [scope] : index.neighbors(hit.record).filter(r => r.kind === 'feature');
    for (const feature of features.length ? features : [undefined]) {
      const key = feature?.id || '';
      if (!groups.has(key)) groups.set(key, { title: feature?.title || 'Unassigned', items: [] });
      groups.get(key)!.items.push(hit);
    }
  }
  return [...groups].sort(([,a],[,b]) => a.title.localeCompare(b.title)).map(([id,{title,items}]) =>
    <section className="hb-area" key={id}>
      <h2>{title} ({items.length})</h2>
      <ResultList hits={items} selected={selected} searching={searching} showKind={false} pick={pick}/>
    </section>
  );
}

/** Back names where the reader came from: the previous record, list or search, or the section list for a fresh link. */
function trailLabel(index: ContextIndex, selected: ContextRecord, fallback: string): string {
  const prev = previousPage();
  if (!prev) return fallback;
  const from = index.byId.get(recordIn(prev) ?? '');
  if (from && from.id !== selected.id) return 'Back to ' + (from.title || from.key);
  const params = new URLSearchParams(prev.split('?')[1] ?? '');
  // Another part of this same record.
  if (from) return 'Back to ' + ({implementation:'Implementation',verification:'Verification',related:'Related',history:'History'}[params.get('part') ?? ''] ?? (params.get('tab')==='evidence' ? 'AI & source data' : 'Overview'));
  const section = params.get('section');
  if (section === searchSection) return 'Back to search results';
  if (section === 'map') return 'Back to the product map';
  if (prev.startsWith('#atlas')) return 'Back to ' + ({cases:'reported discrepancies',coverage:'run evidence',studio:'Record studio',tasks:'agent tasks',indexing:'indexing',pins:'pinned records',guides:'published guides'}[section ?? ''] ?? 'the previous page');
  const list = sectionFor(section ?? undefined);
  return list ? 'Back to ' + list.label.toLowerCase() : 'Back';
}

/** When a search uses a glossary word, name the preferred term without hiding the task results. */
function PreferredTerm({index, query, open}: {index: ContextIndex; query: string; open: (record: ContextRecord) => void}) {
  const found = preferredTerm(index, query);
  if (!found) return null;
  const {term, matched, avoided} = found;
  return <p className="hb-preferred" role="note"><BookA size={15} aria-hidden="true"/>
    {avoided ? <>The glossary says to avoid “{matched}”. The preferred term is </> : <>Glossary term: </>}
    <button type="button" className="text-button" onClick={() => open(term)}>{term.title}</button>
    {(term.fields.Definition || term.summary) && <span className="muted"> · {term.fields.Definition || term.summary}</span>}
  </p>;
}

function ResultList({ hits, selected, searching, showKind, pick }: {
  hits: Hit[];
  selected?: ContextRecord;
  searching: boolean;
  showKind: boolean;
  pick: (record: ContextRecord) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  const position = selected ? hits.findIndex(hit => hit.record.id === selected.id) : -1;
  const count = Math.max(limit, position + 1);
  return (
    <>
      <ul className="panel hb-rows">
        {hits.slice(0, count).map(({ record, reason }) => (
          <li key={record.id}>
            <button type="button" aria-current={record.id === selected?.id ? 'true' : undefined} onClick={() => pick(record)} onKeyDown={event=>{
              if (!showKind) return;
              const row=event.currentTarget.closest('li');
              if (event.key==='ArrowDown' || event.key==='ArrowUp') {
                event.preventDefault();
                const adjacent=event.key==='ArrowDown'?row?.nextElementSibling:row?.previousElementSibling;
                (adjacent?.querySelector('button') || event.currentTarget.closest('.hb-list-pane')?.querySelector<HTMLInputElement>('input[type=search]'))?.focus();
              }
              if (event.key==='Escape') event.currentTarget.closest('.hb-list-pane')?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
            }}>
              {showKind && <span className="type-icon hb-type"><KindIcon kind={record.kind} size={16} /></span>}
              <span className="hb-row-text">
                <strong>{record.title || record.key}</strong>
                {showKind && searching && ownerText(record.summary) && <small>{ownerText(record.summary)}</small>}
                <small>{[showKind ? kindName(record.kind) : '', record.kind==='test' ? [recordKind(record),record.fields['Source location']].filter(Boolean).join(' · ') : record.kind==='operation' ? ownerText(record.summary) || record.fields['Business area'] : '', reason && (searching || reason.startsWith('On ')) ? reason : statusOf(record)].filter(Boolean).join(' · ')}</small>
              </span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {hits.length > count && <button type="button" className="button small hb-more" onClick={() => setLimit(count + pageSize)}>
        Show {Math.min(pageSize, hits.length - count)} more of {hits.length}
      </button>}
    </>
  );
}

function StartHere({ records, index, navigate }: {records: ContextRecord[]; index: ContextIndex; navigate: Navigate}) {
  const open = (record: ContextRecord) => navigate(openTarget(record));
  return (
    <div className="hb-start">
      {records.map(record => {
        const fields = fieldEntries(record).filter(([name])=>['Business areas','Read first','Verification status','Known high-impact gaps'].includes(name));
        const labels:Record<string,string>={'Read first':'Where to start','Known high-impact gaps':'What can go wrong'};
        return (
          <article className="panel" key={record.id}>
            <header>
              <h2>{record.title || record.key}</h2>
              <button type="button" className="text-button" aria-label={'Source and history for ' + (record.title || record.key)} onClick={() => navigate({...openTarget(record),tab:'evidence'})}>Source and history</button>
            </header>
            <nav className="hb-actions" aria-label="Explore the product guide">{[['operations','Find how a task works'],['gaps','Investigate a problem'],['agent-rules','Prepare a change']].map(([section,label])=><button className="button" key={section} onClick={()=>navigate({...clearedSelection,view:'guide',section})}>{label}</button>)}</nav>
            <h3>What this product does</h3>{record.summary && <p className="hb-start-summary"><RichValue value={record.summary} index={index} self={record} open={open} /></p>}
            {fields.length > 0 && <dl className="hb-fields">
              {fields.map(([name, value]) => <div key={name}><dt>{labels[name] || name}</dt><dd><RichValue value={value} index={index} self={record} open={open} /></dd></div>)}
            </dl>}
          </article>
        );
      })}
    </div>
  );
}

const memoryField = 'Agent context';
function supportsMemory(r: ContextRecord) {
  return ['feature','operation','screen','business-rule','architecture-rule','note','start'].includes(r.kind);
}

function MemoryJson({record,path,capture}: {record:ContextRecord; path:string; capture?:string}) {
  const [full,setFull]=useState(false);
  const [brief,setBrief]=useState<string>();
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const request=new AbortController();
    getJson(path+'/context/lookup',{signal:request.signal,body:{id:record.id,brief:true,capture}})
      .then(data=>{if(!request.signal.aborted)setBrief(JSON.stringify(data,null,2))})
      .catch(err=>{if(!request.signal.aborted)setError(errorText(err))});
    return ()=>request.abort();
  },[path,record.id,capture]);
  const json=full?JSON.stringify(record,null,2):brief;
  return <section className="hb-block"><h3>Memory JSON</h3>
    <label className="field">JSON view<select value={full?'record':'brief'} onChange={e=>{setFull(e.target.value==='record');setMessage('')}}>
      <option value="brief">Agent brief</option>
      <option value="record">Full product guide record</option>
    </select></label>
    {json ? <><pre>{json}</pre>
      <button className="button" onClick={async()=>{
        try { await navigator.clipboard.writeText(json); setMessage('JSON copied.'); }
        catch { setMessage('Select the JSON above to copy it manually.'); }
      }}>Copy memory JSON</button><span role="status">{message}</span></> :
      error ? <Failure message={error}/> : <p role="status">Loading agent brief…</p>}
  </section>;
}

function AgentMemory({index,route,navigate,scope,path,owner,reload,loading,error}: {
  index: ContextIndex; route: Route; navigate: Navigate; scope: Scope; path: string;
  owner: boolean; reload: () => void; loading: boolean; error: string;
}) {
  const records = index.records;
  const [term,setTerm] = useState('');
  const [onlySaved,setOnlySaved] = useState(false);
  const [draft,setDraft] = useState<{record:ContextRecord; initial?:string}>();
  const [message,setMessage] = useState('');
  const hasMemory = (r:ContextRecord) => !!r.fields[memoryField]?.trim();
  const matches = records.filter(r=>(!onlySaved || hasMemory(r)) &&
    [r.id,r.title,r.fields[memoryField]].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a,b)=>Number(hasMemory(b))-Number(hasMemory(a)) || a.title.localeCompare(b.title));
  const selected = route.id ? matches.find(r=>r.id===route.id) : matches[0];
  const canWrite = !route.capture && !!selected && !isProtected(selected) && supportsMemory(selected) && typeof selected.version==='number';
  const value = selected?.fields[memoryField] || '';
  const history = selected?.history?.filter(e=>e.field===memoryField) || [];
  function select(id?:string) {
    setMessage('');
    navigate({...clearedSelection,view:'guide',section:'memory',id});
  }
  return <div className="content hb">
    <header className="page-heading catalog-heading">
      <div><p className="catalog-crumb">{productName(scope.product)} / Agent memory</p>
        <h1>Agent memory</h1>
        <p>Inspect the context agents receive with each record. Changes are saved in the product guide in Git. Keep credentials and personal data out.</p>
      </div>
      <div className="page-actions">
        <ContextActions index={index} path={path} owner={owner && !route.capture} reload={reload}
          navigate={navigate} selected={selected?.id} defaultKind="note"/>
        <button className="button" disabled={loading} onClick={reload}>Reload</button>
      </div>
    </header>
    {route.capture && <p className="feedback">Historical snapshot · Read only <button className="text-button" onClick={()=>navigate({capture:undefined})}>Open current version</button></p>}
    {error && <Failure message={error}/>}
    <div className="hb-layout memory-layout">
      <div className="hb-list-pane">
        <div className="hb-toolbar">
          <label className="field">Find a record or memory<input type="search" value={term} onChange={e=>{setTerm(e.target.value);select()}}/></label>
          <label><input type="checkbox" checked={onlySaved} onChange={e=>{setOnlySaved(e.target.checked);select()}}/> With agent notes only</label>
          <span className="muted">{matches.length} records · {records.filter(hasMemory).length} with agent notes in this product</span>
        </div>
        <ul className="hb-rows">{matches.map(r=><li key={r.id}>
          <button type="button" aria-current={selected?.id===r.id || undefined} onClick={()=>select(r.id)}>
            <KindIcon kind={r.kind}/><span className="hb-row-text"><strong>{r.title}</strong>
              <small>{kindName(r.kind)} · {hasMemory(r)?'Has agent note':supportsMemory(r)?'No agent note':'Read only'}</small></span>
          </button></li>)}</ul>
      </div>
      {!selected ? <p className="feedback">{route.id?'This record is unavailable in this view.':'No matching records.'}</p> :
        <article className="hb-dossier memory-record" key={selected.id}>
          <p className="catalog-crumb">{kindName(selected.kind)} · Version {selected.version}</p>
          <h2>{selected.title}</h2>
          <button className="text-button" onClick={()=>navigate(openTarget(selected))}>Open guide record</button>
          <section className="hb-block">
            <h3>Agent context</h3>
            <p className="memory-text">{value || 'No agent context saved for this record.'}</p>
            {canWrite && <div className="hb-actions">
              <button className="button primary" onClick={()=>setDraft({record:selected})}>{value?'Edit memory':'Add memory'}</button>
              {value && <button className="button" onClick={()=>setDraft({record:selected,initial:''})}>Clear memory</button>}
            </div>}
            {canWrite && <p className="muted">{!owner ?'Changes require owner review. ':''}Clearing removes this value from current agent briefs. History is retained.</p>}
            <p role="status">{message}</p>
          </section>
          <MemoryJson key={JSON.stringify([path,index.capture,selected.version])} record={selected}
            path={path} capture={route.capture || index.capture}/>
          {history.length>0 && <details className="hb-block"><summary>Memory history ({history.length})</summary>
            <History record={{...selected,history,editable:[memoryField]}}
              restore={canWrite && owner ? (_,initial)=>setDraft({record:selected,initial}) : undefined}/>
          </details>}
        </article>}
    </div>
    {draft && !route.capture && <EditField record={draft.record} field={memoryField} initial={draft.initial}
      propose={!owner} path={path} close={()=>setDraft(undefined)}
      reload={reload} saved={()=>{
        setMessage(!owner ?'Proposal submitted for owner review.':'Memory saved.');
        if(onlySaved)setOnlySaved(false);
        setTerm(''); setDraft(undefined); reload();
        navigate({...clearedSelection,view:'guide',section:'memory',id:draft.record.id});
      }}/>}
  </div>;
}

export function Handbook(props: Parameters<typeof HandbookPages>[0]) {
  const { data, route, navigate, path, owner, scoped } = props;
  return <><HandbookPages {...props}/>
    {route.change && owner && !scoped && !route.capture && <ChangeWarning key={route.change} path={path} changeKey={route.change} navigate={navigate} reload={data.reload}/>}</>;
}

function HandbookPages({ data, route, navigate, scope, path, owner, scoped, agent = owner }: {
  /** The session may prepare agent tasks. */
  agent?: boolean;
  data: ContextData;
  route: Route;
  navigate: Navigate;
  scope: Scope;

  path: string;
  owner: boolean;
  scoped: boolean;
}) {
  const { index, error, loading, reload } = data;
  const guide = useGuideStatus(path, data.payload, route.capture);
  const where = locate(route, index);
  const section = sectionFor(where.section);
  const searching = where.section === searchSection;
  const directoryKind = section?.kind === 'feature' || section?.kind === 'business-rule' ? section.kind : undefined;
  const query = route.query ?? '';
  const pool = useMemo(() => !index ? [] : section ? index.byKind.get(section.kind) ?? [] : index.records, [index, section]);
  const structured=searching || section?.kind==='operation';
  const structure=useMemo(()=>index && structured ? handbookFields(index) : undefined,[index,structured]);
  const options=useMemo(()=>new Map(pool.map(r=>[r.id,structure?.get(r.id) ?? {}])),[pool,structure]);
  const facets = useMemo(() => section ? facetsFor(pool).filter(f=>
    (!structured || !['Audience','Area','Business area'].includes(f.field)) && (!directoryKind || f.field!=='Business area')) : [], [pool, section, directoryKind,structured]);
  const ranked=useHandbookRanking({path,capture:route.capture},directoryKind ? '' : query,route.sourceSearch);
  const matches=useMemo(()=>{
    if(!index)return [];
    const filtered=applyFacets(pool,section ? route.facets : undefined)
      .filter(r=>!structure || accepts(structure.get(r.id),route.criteria ?? {}));
    const allowed=new Set(filtered.map(r=>r.id));
    const hits:Hit[]=[];
    for(const hit of ranked ?? []){
      const record=index.byId.get(hit.id);
      if(record && allowed.delete(record.id))hits.push({record,rank:hit.rank,reason:hit.reason});
    }
    for(const hit of searchRecords(index,filtered,query,route.sourceSearch))
      if(allowed.delete(hit.record.id))hits.push(hit);
    if(!structure)return hits;
    if(query.trim())for(const record of filtered)
      if(allowed.has(record.id)&&fieldMatch(structure.get(record.id),record.title,query))
        hits.push({record,rank:40,reason:'Matching field or link'});
    const screen=route.criteria?.screen ? index.byId.get(route.criteria.screen) : undefined;
    // Say how each result reaches the chosen screen, so an indirect match is not a mystery.
    if(screen)for(const hit of hits)if(!index.neighbors(hit.record).includes(screen)){
      const reached=screensOf(index,hit.record).find(item=>item.record.id===screen.id);
      if(reached && viaText(reached.via))hit.reason='On '+screen.title+' '+viaText(reached.via);
    }
    return sortResults(hits,route.sort,structure,h=>h.record.id,h=>h.record.title);
  },[ranked,index,pool,section,route.facets,route.criteria,route.sort,structure,query,route.sourceSearch]);
  if (!index) return (
    <div className="content">
      {error ? <><Failure message={error} /><button type="button" className="button" onClick={reload}><RefreshCw size={16} />Try again</button></>
        : <p className="feedback loading" role="status">Loading the product guide…</p>}
    </div>
  );

  const product = productName(scope.product);
  if (where.section==='map') return <ProductMap diagramPath={owner && !scoped && !route.capture && !path.includes('/preview/') ? path : undefined} index={index} product={product} route={route}
    navigate={navigate} loading={loading} error={error} reload={reload} open={record => navigate(openTarget(record))}/>;
  if (['reviews','feedback'].includes(where.section) || route.review || route.ruleHistory) {
    if (scoped || route.capture || !route.scope) return <div className="content"><Empty title="This view needs a current workspace">
      <p>Open the live guide for a specific workspace with agent or owner access.</p>
    </Empty></div>;
    if (where.section==='feedback') return <div className="content hb"><Feedback path={path}/></div>;
    if (where.section==='reviews') return <ProtectionList queue={data.approvals} navigate={navigate} product={product}><HandledChanges path={path}/></ProtectionList>;
    if (where.record?.kind!=='business-rule' || where.record.generated) return <div className="content"><Empty title="Rule unavailable">
      <p>Choose a written business rule in this workspace to review its protection.</p>
    </Empty></div>;
  }
  if (where.section==='memory' && scoped) return <div className="content"><p>Agent memory requires agent or owner access.</p></div>;
  if (where.section==='memory') return <AgentMemory key={route.capture || 'current'} index={index} route={route}
    navigate={navigate} scope={scope} path={path} owner={owner} reload={reload} loading={loading} error={error}/>;

  const kinds = searching ? groupByKind(matches.map(hit => hit.record)) : [];
  const hits = searching && route.only ? matches.filter(hit => hit.record.kind === route.only) : matches;
  const title = searching ? 'Search' : section!.label;
  const groupAreas = section?.kind==='operation' && (route.sort==='area' || (!query && (!route.sort || route.sort==='rank')));
  const asDocument = section?.id === 'start' && !where.record && !where.unknown;
  const coveragePage = section?.id === 'coverage' && !where.record && !where.unknown;
  const selected = where.record ?? (where.unknown || asDocument || coveragePage || searching || directoryKind || section?.kind==='operation' ? undefined : hits[0]?.record);
  const taskDetail = where.record && ['operation','feature','business-rule'].includes(where.record.kind) && !searching;
  const isTestDirectory = section?.kind==='test';
  const areas = [...new Set((index.byKind.get('operation') ?? []).map(record => record.fields['Business area']).filter(Boolean))].sort();
  const directoryArea = route.facets?.['Business area'];
  const filtered = Boolean(query || route.only || Object.keys(route.criteria ?? {}).length || (section && Object.keys(route.facets ?? {}).length));
  const pick: OpenRecord = (record, operation, feature) => {
    if (sectionOfKind(record.kind)?.id !== where.section && !searching) {
      navigate(openTarget(record, operation, feature));
      return;
    }
    navigate({view:'guide', section:where.section, id:record.id, review:undefined, ruleHistory:undefined, feedback:undefined, node:undefined, tab:undefined, path:undefined, step:undefined,
      handbookOperation:operation?.id, handbookFeature:feature?.id});
  };
  const back = () => navigate({ view: 'guide', section: where.section, id: undefined, review:undefined, ruleHistory:undefined, feedback:undefined, node: undefined, tab: undefined, path: undefined, step: undefined, handbookOperation: undefined, handbookFeature: undefined });
  const setFacet = (field: string, value: string) => {
    const next = { ...route.facets };
    if (value) next[field] = value; else delete next[field];
    navigate({ view: 'guide', section: where.section, facets: Object.keys(next).length ? next : undefined });
  };
  const clear = () => navigate({ view: 'guide', section: where.section, query: undefined, facets: undefined, criteria:undefined, sort:undefined, only: undefined });

  const directoryPool = directoryKind && !selected
    ? applyFacets(pool, Object.fromEntries(Object.entries(route.facets ?? {}).filter(([field])=>field!=='Business area')))
    : [];
  const exactDirectoryRecord = directoryPool.find(record => record.id.toLowerCase() === query.trim().toLowerCase());
  const directoryRecords = exactDirectoryRecord ? [exactDirectoryRecord] : searchRecords(index, directoryPool, query).map(hit=>hit.record);
  const toolbar = (
    <div className="hb-toolbar">
      <div className="catalog-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" aria-label={searching ? 'Search all records' : 'Filter ' + title.toLowerCase()} value={query} autoFocus={searching && !query}
          placeholder={searching ? 'Search titles, IDs, wording and fields' : 'Filter by title, ID, wording or any field'}
          onKeyDown={event=>{
            if (!searching || !hits.length) return;
            if (event.key==='Enter') {event.preventDefault();pick(hits[0].record);}
            if (event.key==='ArrowDown') {event.preventDefault();event.currentTarget.closest('.hb-list-pane')?.querySelector<HTMLButtonElement>('.hb-rows button')?.focus();}
          }}
          onChange={event => navigate({ view: 'guide', section: where.section, query: event.target.value || undefined, id:undefined }, true)} />
        {query && <button type="button" className="icon-button" aria-label="Clear text" onClick={() => navigate({ view: 'guide', section: where.section, query: undefined })}><X size={16} /></button>}
      </div>
      {structure && <SearchControls index={options} selection={{criteria:route.criteria ?? {},sort:route.sort}}
        change={value=>navigate({...value,id:undefined})}/>}
      {!route.id && !route.capture && !path.includes('/preview/') && filterPage[where.section] && <button type="button" className="text-button hb-more-filters"
        onClick={()=>navigate({...clearedSelection,view:'atlas',section:filterPage[where.section][0]})}>{filterPage[where.section][1]}</button>}
      {searching && <label><input type="checkbox" checked={route.sourceSearch} onChange={e=>navigate({sourceSearch:e.target.checked})}/> Search source paths and excerpts</label>}
      {searching && kinds.length > 1 && <div className="catalog-filters" role="group" aria-label="Record type">
        <button type="button" aria-pressed={!route.only} onClick={() => navigate({ view: 'guide', section: where.section, only: undefined })}>All <span>{matches.length}</span></button>
        {kinds.map(group => <button type="button" key={group.kind} aria-pressed={route.only === group.kind}
          onClick={() => navigate({ view: 'guide', section: where.section, only: group.kind })}>{group.label} <span>{group.records.length}</span></button>)}
      </div>}
      {directoryKind && !selected && <div className="hb-directory-controls">
        <label>Business area<select value={directoryArea ?? ''} onChange={event=>setFacet('Business area',event.target.value)}>
          <option value="">All business areas</option>{areas.map(area=><option key={area}>{area}</option>)}
        </select></label>
        <div className="hb-directory-order" role="group" aria-label="Directory order">
          {directoryOrders[directoryKind].map(([order,label],i)=><button key={order} className="button small"
            aria-pressed={(route.handbookOrder ?? directoryOrders[directoryKind][0][0])===order}
            onClick={()=>navigate({handbookOrder:i ? order : undefined})}>{label}</button>)}
        </div>
      </div>}
      {facets.length > 0 && <div className="hb-facets">
        {facets.map(facet => (
          <label key={facet.field}><span>{facet.field}</span>
            <select value={route.facets?.[facet.field] ?? ''} onChange={event => setFacet(facet.field, event.target.value)}>
              <option value="">Any</option>
              {facet.values.map(([value, count]) => <option key={value} value={value}>{value} ({count})</option>)}
            </select>
          </label>
        ))}
      </div>}
      {directoryKind && !selected && filtered && <button type="button" className="text-button" onClick={clear}>Clear filters</button>}
      {(!directoryKind || selected) && <p className="results-count" aria-live="polite">
        {hits.length === pool.length || !filtered ? hits.length + (hits.length === 1 ? ' record' : ' records') : hits.length + ' of ' + pool.length + ' records'}
        {filtered && <> · <button type="button" className="text-button" onClick={clear}>Clear filters</button></>}
      </p>}
    </div>
  );

  const nothing = pool.length === 0
    ? <Empty title={section?.id==='in-flight' ? 'No active plans for this worktree' : section ? 'No ' + title.toLowerCase() + ' in this context' : 'No records in this context'}><p>The context source holds no {section ? section.singular.toLowerCase() + ' ' : ''}records in this checkout. </p><p>{section?.about} {owner ? 'Use New record to add an entry.' : 'Scope: '+product}</p></Empty>
    : <Empty title="No matching records"><p>This workspace has no recorded match for the current query and filters.</p>
      {query.trim().split(/\s+/).length>2 && <button type="button" className="button small" onClick={()=>navigate({query:query.trim().split(/\s+/).filter(word=>!['why','my','is','the','who','can','i','see','are','what','does'].includes(word.toLowerCase())).slice(0,2).join(' ') || undefined})}>Try a shorter query</button>}<button type="button" className="button small" onClick={clear}>Clear filters</button></Empty>;

  return (
    <div className="content hb">
      <header className={'page-heading catalog-heading hb-directory-heading'+(taskDetail ? ' hb-compact-heading' : '')}>
        <div>
          <p className="catalog-crumb">{product} / {title}</p>
          <h1>{title}</h1>
          <p>{searching ? 'Search every record in this workspace: ' + index.records.length + ' across ' + index.byKind.size + ' types.' : section!.about}</p>
        </div>
        {selected?.kind!=='business-rule' && <div className="page-actions">
          <HandbookExport index={index} scope={scope}/>
          {!isTestDirectory && <ContextActions index={index} path={path} owner={owner && !route.capture} reload={reload} navigate={navigate} selected={selected?.id} defaultKind={section?.kind} />}
          <button type="button" className="icon-button" aria-label={loading ? 'Reloading…' : 'Reload'} title="Reload" disabled={loading} onClick={reload}><RefreshCw size={16} aria-hidden="true" /></button>
        </div>}
      </header>
      {error && <Failure message={error} />}
      {route.capture && <p className="feedback">Captured baseline · {index.revision} <button className="text-button" onClick={()=>navigate({capture:undefined})}>Open current version</button></p>}
      {where.unknown && <p className="feedback warning" role="status">The linked record is not in this context in this checkout. It may have been renamed or removed.</p>}
      {['work','in-flight','ideas'].includes(where.section) && <nav className="hb-reader-switch" aria-label="Work collections">{['work','in-flight','ideas'].map(id=>{const tab=sectionFor(id)!;return <button key={id} aria-pressed={id===where.section} onClick={()=>navigate({...clearedSelection,view:'guide',section:id})}>{tab.label} ({index.byKind.get(tab.kind)?.length || 0})</button>;})}</nav>}
      {route.tab==='relationships' && selected ? <NeighborhoodPage record={selected} index={index} route={route} navigate={navigate}/>
        : coveragePage ? <CoveragePage index={index} status={guide} ledgers={pool} path={path}
            ontologyPath={!route.capture && !path.includes('/preview/') ? path : undefined}
            showRecords={kind=>navigate({...clearedSelection,view:'guide',section:sectionOfKind(kind)?.id ?? searchSection})}
            ownerProduct={owner && !scoped && !route.capture && !path.includes('/preview/') ? scope.product : undefined}
            open={record=>navigate(openTarget(record))}/> : asDocument ? <>
        {(pool.length>1 || filtered) && toolbar}
        {hits.length ? <StartHere records={hits.map(hit => hit.record)} index={index} navigate={navigate} /> : nothing}
      </> : (
        <div className={'hb-layout' + ((section?.kind==='operation' || searching || directoryKind) && !selected?' hb-directory':'') + (taskDetail ? ' hb-task-layout' : '') + (where.record ? ' has-selection' : '')}>
          {!taskDetail && <div className="hb-list-pane">
            {section?.kind==='operation' && route.facets?.['Business area'] && <nav className="hb-area-nav" aria-label="Business areas"><button className="text-button" onClick={()=>setFacet('Business area','')}>All areas</button>{[...new Set(pool.map(r=>r.fields['Business area']).filter(Boolean))].sort().map(area=><button key={area} className="text-button" aria-pressed={route.facets?.['Business area']===area} onClick={()=>setFacet('Business area',area)}>{area}</button>)}</nav>}
            {(pool.length>0 || searching) && toolbar}
            {searching && <PreferredTerm index={index} query={query} open={pick}/>}
            <section aria-label={title + ' list'}>
              {section?.kind === 'todo' && hits.length ?
                <TodoGroups index={index} hits={hits} selected={selected} searching={Boolean(query)} pick={pick}/> :
              directoryKind && !selected && pool.length ? <PathDirectory index={index} kind={directoryKind} records={directoryRecords}
                area={directoryArea} order={route.handbookOrder} filtered={filtered} open={pick}/> : groupAreas && hits.length ? [...new Set(hits.map(h=>h.record.fields['Business area'] || 'Area awaiting review'))].sort().map(area=><section key={area} className="hb-area"><h2>{area}</h2><ResultList hits={hits.filter(h=>(h.record.fields['Business area'] || 'Area awaiting review')===area)} selected={selected} searching={Boolean(query)} showKind={false} pick={pick}/></section>) : hits.length ? <ResultList key={where.section} hits={hits} selected={selected} searching={Boolean(query)} showKind={searching} pick={pick} /> : nothing}
            </section>
          </div>}
          {selected && <Dossier guide={guide} route={route} key={selected.id} record={selected} index={index} scope={scope} navigate={navigate} back={()=>goBack(back)}
            backLabel={trailLabel(index, selected, searching ? 'Search results' : 'All ' + (section?.kind==='term' ? 'terms' : title.toLowerCase()))}
            edit={!scoped && !route.capture ? {path,reload,propose:!owner,error} : undefined}
            ontologyPath={!route.capture && !path.includes('/preview/') ? path : undefined}
            investigate={!route.capture && !path.includes('/preview/') ? {path, owner, agent} : undefined} />}
        </div>
      )}
    </div>
  );
}
