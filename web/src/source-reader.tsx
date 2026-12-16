import {useEffect, useMemo, useRef, useState} from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-csharp';
import 'prismjs/components/prism-cshtml';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-sql';
import type {Excerpt} from './reader-evidence';
import './readers.css';

export interface EvidenceChoice {excerpt: Excerpt; label: string; related?: boolean}
const languages:Record<string,[string,string]> = {
  ts:['typescript','TypeScript'],mts:['typescript','TypeScript'],cts:['typescript','TypeScript'],tsx:['tsx','TSX'],js:['javascript','JavaScript'],
  jsx:['jsx','JSX'],mjs:['javascript','JavaScript'],cjs:['javascript','JavaScript'],cs:['csharp','C#'],
  razor:['cshtml','Razor'],cshtml:['cshtml','Razor'],html:['markup','HTML'],htm:['markup','HTML'],xml:['markup','XML'],
  py:['python','Python'],json:['json','JSON'],yaml:['yaml','YAML'],yml:['yaml','YAML'],css:['css','CSS'],sql:['sql','SQL'],
};

export function resolveSource(ref:Excerpt) {
  const ext = ref.path.split('.').pop()?.toLowerCase() || '';
  const declared = (ref.language || '').toLowerCase();
  const language = languages[declared] || Object.values(languages).find(([grammar,name])=>declared===grammar || declared===name.toLowerCase()) || languages[ext];
  const end = ref.end ?? ref.start + ref.code.split('\n').length-1;
  let pinned: URL | undefined;
  if (ref.url && URL.canParse(ref.url)) {
    const url = new URL(ref.url);
    if (url.protocol==='https:' && !url.username && !url.password && url.hostname==='github.com' && /^\/[^/]+\/[^/]+\/blob\/[a-f\d]{40,64}\//i.test(url.pathname)
      && (!ref.revision || url.pathname.split('/')[4]===ref.revision)) pinned=url;
  }
  return {end,language:language?.[1] || 'Plain text',grammar:language?.[0],pinned:pinned?.href,
    editor:pinned ? 'https://vscode.dev/github'+pinned.pathname+'#L'+(ref.line || ref.start) : undefined};
}

type Segment={type:string;text:string};
function linesOfCode(ref:Excerpt, grammar?:string) {
  const lines:Segment[][]=[[]];
  function append(value:string|Prism.Token|Array<string|Prism.Token>, type='') {
    if (Array.isArray(value)) {value.forEach(token=>append(token,type));return;}
    if (typeof value!=='string') {append(value.content,value.type);return;}
    value.split('\n').forEach((text,i)=>{
      if (i) lines.push([]);
      if (text) lines[lines.length-1].push({type,text});
    });
  }
  if (grammar && Prism.languages[grammar]) append(Prism.tokenize(ref.code,Prism.languages[grammar]));
  else append(ref.code);
  return lines;
}

function Pane({choice,wrap,capture,worktree}:{choice:EvidenceChoice;wrap:boolean;capture?:string;worktree?:string}) {
  const e=choice.excerpt;
  const source=resolveSource(e);
  const lines=useMemo(()=>linesOfCode(e,source.grammar),[e,source.grammar]);
  return <section className="cx-source-pane" aria-label={choice.label}>
    <header><strong>{choice.label}</strong><div className="cx-file-path">{e.path}</div>
      <small>{source.language} · lines {e.start}–{source.end}{e.symbol && ' · '+e.symbol}</small></header>
    <div className={'cx-code-scroll'+(wrap?' cx-code-wrap':'')} tabIndex={0} aria-label={choice.label+' code'}>
      <pre><code>{lines.map((line,i)=><span className={'cx-source-line'+(e.start+i===e.line?' cx-source-anchor':'')} key={i}><span className="cx-line-number" aria-hidden="true">{e.start+i}</span><span>{line.map((s,j)=><span key={j} className={s.type?'token '+s.type:undefined}>{s.text}</span>)}{i<lines.length-1?'\n':''}</span></span>)}</code></pre>
    </div>
    <footer>{e.revision && <span title={e.revision}>Revision <code>{e.revision.slice(0,12)}</code></span>}
      {!e.revision && e.digest && <span title={e.digest}>Captured file <code>{e.digest.slice(0,12)}</code></span>}
      {worktree && <span>Worktree <code>{worktree}</code></span>}{capture && <span title={capture}>Capture <code>{capture.slice(0,12)}</code></span>}
      {source.pinned && <a target="_blank" rel="noreferrer" href={source.pinned}>Open pinned source</a>}
      {source.pinned && <a target="_blank" rel="noreferrer" href={source.pinned.replace('/blob/','/blame/')}>View line history</a>}
      {source.editor && <a target="_blank" rel="noreferrer" href={source.editor}>Open in VS Code</a>}
    </footer>
  </section>;
}

export function SourceReader({choices,capture,worktree}:{choices:EvidenceChoice[];capture?:string;worktree?:string}) {
  const [selected,setSelected]=useState(0);
  const [other,setOther]=useState(1);
  const [related,setRelated]=useState(false);
  const [wrap,setWrap]=useState(false);
  const [compare,setCompare]=useState(false);
  const [room,setRoom]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  // Each pane needs space for 64 monospace columns plus a line-number gutter and margins.
  useEffect(()=>{
    if (!root.current) return;
    const element=root.current;
    const observer=new ResizeObserver(()=>setRoom(element.clientWidth>=1250));
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const available=choices.map((c,i)=>({c,i})).filter(({c})=>related || !c.related);
  const left=available.find(({i})=>i===selected) || available[0];
  const rest=available.filter(({i})=>i!==left?.i);
  const right=rest.find(({i})=>i===other) || rest[0];
  if (!left) return null;
  return <div className="cx-source-reader" ref={root}>
    <div className="cx-tools">
      <label>Source <select value={left.i} onChange={e=>setSelected(Number(e.target.value))}>{available.map(({c,i})=><option key={i} value={i}>{c.label} · {c.excerpt.path.split('/').pop()}:{c.excerpt.line || c.excerpt.start}</option>)}</select></label>
      <label><input type="checkbox" checked={wrap} onChange={e=>setWrap(e.target.checked)}/> Wrap lines</label>
      {room && rest.length>0 && <button type="button" aria-pressed={compare} onClick={()=>setCompare(!compare)}>Compare files</button>}
      {choices.some(c=>c.related) && <label><input type="checkbox" checked={related} onChange={e=>setRelated(e.target.checked)}/> Related issue evidence</label>}
      {room && compare && right && <label>Compare with <select value={right.i} onChange={e=>setOther(Number(e.target.value))}>{rest.map(({c,i})=><option key={i} value={i}>{c.label} · {c.excerpt.path.split('/').pop()}:{c.excerpt.start}</option>)}</select></label>}
    </div>
    <div className={'cx-source-panes'+(room && compare && right?' cx-compare':'')}><Pane choice={left.c} wrap={wrap} worktree={worktree} capture={capture}/>
      {room && compare && right && <Pane choice={right.c} wrap={wrap} worktree={worktree} capture={capture}/>}
    </div>
  </div>;
}
