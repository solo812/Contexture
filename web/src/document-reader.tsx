import {useEffect,useRef,useState} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import DOMPurify from 'dompurify';
import type {ContextIndex,ContextRecord} from './context-model';
import {excerpts} from './reader-evidence';
import {Diagram} from './diagram-reader';
export {Diagram,diagramTitle,diagramLinks} from './diagram-reader';

function headingKey(text:string) {
  return text.normalize('NFKC').toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu,'').replace(/\s+/g,'-') || 'heading';
}
function headingLink(id:string) {
  const url=new URL(window.location.href);
  const [view,query='']=url.hash.slice(1).split('?');
  const params=new URLSearchParams(query);
  params.set('docHeading',id);url.hash=view+'?'+params;
  return url.href;
}

export function DocumentReader({record,index,open}:{record:ContextRecord;index:ContextIndex;open:(r:ContextRecord)=>void}) {
  const [tab,setTab]=useState('Read document');
  const [outline,setOutline]=useState<{key:string;label:string}[]>([]);
  const article=useRef<HTMLDivElement>(null);
  const body=record.fields['Document body'] || record.fields['Detail document'];
  const assets=images(record);
  const refs=excerpts(record);
  const pinned=refs.find(r=>r.url?.startsWith('https://github.com/') && r.path===record.source)?.url;
  const base=pinned?.split('#')[0];
  useEffect(()=>{
    const seen=new Map<string,number>();
    if (!article.current) return;
    const headings=Array.from(article.current.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')).map(el=>{
      const label=el.textContent?.trim() || 'Heading';
      const original=headingKey(label);const count=seen.get(original) || 0;
      seen.set(original,count+1);
      const key=count?original+'-'+count:original;
      el.id='doc-heading-'+key;el.tabIndex=-1;return {key,label};
    });
    setOutline(headings);
    const target=new URLSearchParams(window.location.hash.split('?')[1]).get('docHeading');
    if (target) document.getElementById('doc-heading-'+target)?.scrollIntoView({block:'start'});
  },[record.id,body,tab]);
  if(!body && !assets.length)return null;
  function resolve(target?:string) {
    if(!target || target.startsWith('#'))return undefined;
    try {
      const url=new URL(target,base);
      return ['http:','https:'].includes(url.protocol) ? url.href : undefined;
    }catch{return undefined;}
  }
  function focusHeading(id:string) {
    const el=document.getElementById('doc-heading-'+id);
    if (!el) return;
    history.replaceState(null,'',headingLink(id));
    el.scrollIntoView({block:'start'});el.focus({preventScroll:true});
  }
  function sectionLink(value:string,children:React.ReactNode) {
    let id:string;
    try {id=decodeURIComponent(value.slice(1));}catch{id=value.slice(1);}
    if (!outline.some(h=>h.key===id)) return <span>{children} <small>(unresolved heading)</small></span>;
    return <a href={headingLink(id)} onClick={event=>{if(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;event.preventDefault();focusHeading(id);}}>{children}</a>;
  }
  function sourceLink(href:string|undefined,children:React.ReactNode) {
    if (href?.startsWith('#')) return sectionLink(href,children);
    const url=resolve(href);
    if (url) return <a href={url} target="_blank" rel="noreferrer">{children}</a>;
    if (href && !/^[a-z][\w+.-]*:/i.test(href)) {
      try {
        const relative=new URL(href,'https://contexture.invalid/'+record.source).pathname.slice(1);
        const linked=index.records.find(r=>r.kind==='document' && r.source===decodeURIComponent(relative));
        if (linked) return <button className="text-button" onClick={()=>open(linked)}>{children}</button>;
      } catch { /* Show the unresolved source reference below. */ }
    }
    return <span>{children} <small>(unresolved source link)</small></span>;
  }
  const linked=index.neighbors(record).filter(r=>r.id!==record.id);
  return <section className="hb-block"><div className="hb-reader-switch">{['Read document','Source','Used by'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    {tab==='Read document' && <>
      {outline.length>0 && <details className="cx-document-outline"><summary>Document outline ({outline.length})</summary><ol>{outline.map(h=><li key={h.key}>{sectionLink('#'+h.key,h.label)}</li>)}</ol></details>}
      <div ref={article}>{record.fields['Document format']?.toLowerCase()==='html' || /^\s*<(?:!doctype|html|article|section|p|h[1-6])\b/i.test(body) ?
        <div dangerouslySetInnerHTML={{__html:DOMPurify.sanitize(body,{ALLOWED_TAGS:['p','ul','ol','li','strong','em','h1','h2','h3','h4','h5','h6','table','tr','td','th','pre','code','blockquote','br'],ALLOWED_ATTR:[]})}}/> :
        <Markdown remarkPlugins={[remarkGfm]} components={{
          pre:({children})=><div className="cx-markdown-pre">{children}</div>,
          code:({className,children})=>className==='language-mermaid'?<Diagram source={String(children)} revision={index.capture || index.revision}/>:<code>{children}</code>,
          a:({href,children})=>sourceLink(href,children),
          img:({src,alt})=>sourceLink(typeof src==='string'?src:undefined,alt || 'Open image asset'),
        }}>{body}</Markdown>}</div>
      {assets.map(a=><figure key={a.path}><img className="hb-diagram" src={'data:image/png;base64,'+a.data} alt={a.alt}/><figcaption>{a.alt}</figcaption></figure>)}
    </>}
    {tab==='Source' && <><code>{record.source} · {index.revision}</code>{pinned && <p><a href={pinned} target="_blank" rel="noreferrer">Open pinned source</a></p>}<pre>{body}</pre></>}
    {tab==='Used by' && (linked.length?<ul>{linked.map(r=><li key={r.id}><button className="text-button" onClick={()=>open(r)}>{r.title}</button></li>)}</ul>:<p>No linked record is captured for this document.</p>)}
  </section>;
}

export function images(record:ContextRecord):{path:string;alt:string;data:string}[] {
  try {
    const rows=JSON.parse(record.fields['Image attachments'] || '[]');
    return Array.isArray(rows)?rows.filter(a=>a && typeof a.path==='string' && typeof a.alt==='string' && typeof a.data==='string' && a.data.startsWith('iVBORw0KGgo') && /^[a-zA-Z0-9+/=]+$/.test(a.data)):[];
  } catch {return [];}
}
