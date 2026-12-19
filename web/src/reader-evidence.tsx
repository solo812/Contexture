import { Dialog } from './components';
import { useState, type ReactNode } from 'react';
import { SourceReader,type EvidenceChoice } from './source-reader';
import { formatDate } from './api';
import type { ContextRecord } from './context-model';
import { listed } from './guide-model';

export interface Excerpt {
  kind: string;
  title?: string;
  outcome?: string;
  path: string;
  line: number;
  start: number;
  end?: number;
  code: string;
  symbol?: string;
  language?: string;
  role?: string;
  digest?: string;
  applies_to?: string[];
  level?: string;
  state?: string;
  placement?: string;
  revision?: string;
  url?: string;
}

export function excerpts(record: ContextRecord): Excerpt[] {
  try {
    const raw: unknown = JSON.parse(record.fields['Source excerpts'] || '[]');
    return Array.isArray(raw) ? raw.filter(e => e && typeof e.path === 'string' && typeof e.code === 'string' && Number.isInteger(e.start)) : [];
  } catch { return []; }
}

/** Traced evidence for a record. Notes between agents, such as what is still unverified, show only when notes is on. */
export function ReaderEvidence({record, canonical, editCanonical, notes = true, summaryOnly=false}: {summaryOnly?:boolean; record: ContextRecord; canonical?: string; editCanonical?: ReactNode; notes?: boolean}) {
  const [active, setActive] = useState<Excerpt>();
  const evidence = excerpts(record);
  const tests = evidence.filter(e => e.kind === 'test');
  const sources = evidence.filter(e => e.kind !== 'test');
  const fields = record.fields;
  const sha = fields['Canonical updated commit'];
  const url = fields['Canonical updated link'];
  const location = (e: Excerpt) => <button className="text-button" onClick={()=>setActive(e)}>{e.kind === 'test' ? 'View test source' : e.path + ' · ' + e.start + '–' + (e.end ?? e.start + e.code.split('\n').length - 1)}</button>;
  return <>
    {(tests.length > 0 || record.kind.endsWith('-rule') && !listed(fields.Tests).length) && <section className="hb-block"><h3>What the tests check</h3>
      {tests.length ? <><ul>{tests.map((e,i) => <li key={i}>{e.outcome || e.title || 'Assertion awaiting review'}{!summaryOnly && <><br/>{location(e)}</>}</li>)}</ul><small>Written assertions · run evidence unavailable</small></>
      : <p>No individual test is linked to this record.</p>}</section>}
    {notes && fields['Coverage gap'] && <section className="hb-block"><h3>Still unverified</h3><p>{fields['Coverage gap']}</p></section>}
    {!summaryOnly && (canonical || sources.length > 0) && <details className="hb-block"><summary>{record.kind === 'business-rule' ? 'Enforcement and source' : 'Source evidence'} ({sources.length})</summary>
      {canonical && <><blockquote className="hb-wording">{canonical}</blockquote>{editCanonical}</>}
      {sources.length > 0 && <ul>{sources.map((e,i)=><li key={i}>{e.symbol || e.role} {location(e)}</li>)}</ul>}</details>}
    {active && <Dialog title={active.kind==='test'?'Test source':'Implementation source'} close={()=>setActive(undefined)} busy={false}>
      <div className="dialog-body"><SourceReader choices={[{excerpt:active,label:active.role || active.title || active.symbol || active.kind}]}/></div>
      <footer className="dialog-actions"><button className="button" onClick={()=>setActive(undefined)}>Done</button></footer></Dialog>}
    {fields['Hash check']==='Changed since capture' && <p className="feedback warning">The checkout changed since capture. Review the rule wording.</p>}
    {(fields['Canonical updated at'] || sha) && <footer className="hb-block"><strong>Last changed</strong> {fields['Canonical updated at'] && formatDate(fields['Canonical updated at'])} {fields['Canonical updated by']} {!summaryOnly && url?.startsWith('https://github.com/') && sha && <a href={url} target="_blank" rel="noreferrer">{shortCommit(sha)}</a>}</footer>}
  </>;
}

export function shortCommit(sha:string) { return sha.length>=12 ? sha.slice(0,6)+'…'+sha.slice(-6) : sha; }

export function OperationEvidence({record,gaps,capture,worktree}:{record:ContextRecord;gaps:ContextRecord[];capture?:string;worktree?:string}) {
  const choices:EvidenceChoice[]=[];
  const unique=new Map<string,EvidenceChoice>();
  function add(e:Excerpt,related=false) {
    const key=[e.path,e.start,e.end,e.digest || e.revision || e.code].join('\n');
    const prior=unique.get(key);
    if(prior){
      if(!related) prior.related=false;
      if(e.role) prior.label=e.role;
      return;
    }
    const choice={excerpt:e,label:e.role || e.title || e.symbol || 'Source',related};
    unique.set(key,choice);
    choices.push(choice);
  }
  for (const gap of gaps) {
    const slices=excerpts(gap).filter(e=>e.kind==='implementation' || e.role);
    for (const e of slices) add(e,!Array.isArray(e.applies_to)||!e.applies_to.includes(record.id));
  }
  for (const e of excerpts(record)) if (e.kind!=='test') add(e);
  choices.sort((a,b)=>Number(Boolean(a.related))-Number(Boolean(b.related)));
  if (!choices.length) return <p>No source excerpt has been attached to this record.</p>;
  // If all excerpts concern a different operation, keep that boundary visible and allow inspection.
  if (choices.every(c=>c.related)) return <details><summary>Related issue evidence</summary><SourceReader choices={choices.map(c=>({...c,related:false}))} capture={capture} worktree={worktree}/></details>;
  return <section className="hb-block" aria-label="Code evidence"><h3>Code evidence</h3><SourceReader key={record.id+'@'+(capture || record.version)} choices={choices} capture={capture} worktree={worktree}/></section>;
}
