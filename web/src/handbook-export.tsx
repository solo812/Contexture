import { Download } from 'lucide-react';
import {type ContextIndex} from './context-model';
import {images} from './document-reader';
import {excerpts} from './reader-evidence';
import {type Scope} from './api';

function save(content:string,format:string,scope:Scope) {
  const url=URL.createObjectURL(new Blob([content],{type:format==='html'?'text/html;charset=utf-8':'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download=scope.product+'-product-guide.'+format;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function HandbookExport({index,scope}:{index:ContextIndex;scope:Scope}) {
  function download(format:'html'|'md'){
    const html=format==='html';
    const escape=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
    const literal=(text:string)=>html?'<pre>'+escape(text)+'</pre>':text.split('\n').map(line=>'    '+line).join('\n');
    const heading=(text:string,level:number)=>html?'<h'+level+'>'+escape(text)+'</h'+level+'>':'#'.repeat(level)+' '+text.replace(/[^\p{L}\p{N} ._-]/gu,' ');
    const ids=new Map(index.records.map((r,i)=>[r.id,'record-'+(i+1)]));
    const link=(id:string)=>{const r=index.byId.get(id);if(!r)return '';return html?'<a href="#'+ids.get(id)+'">'+escape(r.title)+'</a>':'['+r.title.replace(/[\[\]<>\\]/g,'')+'](#'+ids.get(id)+')';};
    const parts=[html?'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;;style-src &#39;unsafe-inline&#39;;img-src data:"><style>body{font:16px/1.5 system-ui;max-width:85ch;margin:auto;padding:2em}pre{white-space:pre-wrap;overflow-wrap:anywhere}article{border-top:1px solid #ccc;margin-top:2em}</style>':'',heading(scope.product+' product guide',1),literal('Internal engineering context · '+scope.worktree+' · '+index.revision+(index.capture?' · '+index.capture:''))];
    parts.push(index.records.map(r=>link(r.id)).join(html?' · ':'\n\n'));
    for(const r of index.records){
      parts.push(html?'<article id="'+ids.get(r.id)+'">':'<a id="'+ids.get(r.id)+'"></a>',heading(r.title,2),literal(r.summary));
      for(const [name,value] of Object.entries(r.fields)){
        if(!value || ['Handbook title','Handbook summary','Source excerpts','Image attachments'].includes(name))continue;
        parts.push(heading(name,3),!html && ['Process flow','Request and response'].includes(name) ? '```mermaid\n'+value+'\n```' : literal(value));
      }
      for(const a of images(r)){
        const url='data:image/png;base64,'+a.data;
        parts.push(html?'<img width="650" src="'+url+'" alt="'+escape(a.alt)+'">':'![Captured diagram]('+url+')');
      }
      for(const e of excerpts(r))parts.push(heading(e.kind+' · '+e.path+' · '+e.start,3),literal(e.code));
      parts.push(heading('Linked records',3),index.neighbors(r).map(n=>link(n.id)).join(html?' · ':'\n\n'),html?'</article>':'');
    }
    save(parts.join('\n\n'),format,scope);
  }
  return <details className="hb-export"><summary className="button" aria-label="Export product guide" title="Export product guide"><Download size={15}/></summary><div><button className="text-button" onClick={()=>download('md')}>Download Markdown</button><button className="text-button" onClick={()=>download('html')}>Download offline HTML</button></div></details>;
}
