import {useEffect, useRef, useState} from 'react';
import {Bold, FileText, Heading2, ImagePlus, Italic, Link2, List, ListOrdered, Pencil, Quote, Redo2, Undo2} from 'lucide-react';
import DOMPurify from 'dompurify';
import {errorText, getJson} from './api';
import type {ContextRecord} from './context-model';
import './detail-editor.css';

type Detail = {html:string; revision:string; path:string};
const embedded=/^data:image\/(?:png|jpeg|webp|gif);base64,/i;
const tags=['p','br','div','h2','h3','ul','ol','li','blockquote','pre','code','b','strong','i','em','u','s','strike','a','img'];
function clean(html:string){
  const fragment=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:tags,
    ALLOWED_ATTR:['src','href'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false}) ?? document.createDocumentFragment();
  for(const el of fragment.querySelectorAll('*')){
    const href=el.getAttribute('href'),src=el.getAttribute('src');
    el.removeAttribute('href');el.removeAttribute('src');
    if(el.tagName==='A'&&href?.startsWith('https://'))el.setAttribute('href',href);
    if(el.tagName==='IMG'){
      if(!src?.startsWith('data:image/jpeg;base64,')){el.remove();continue}
      el.setAttribute('src',src);el.setAttribute('alt','');
    }
  }
  const box=document.createElement('div');
  box.append(fragment);
  return box.innerHTML;
}

async function imageTag(file:Blob){
  const bitmap=await createImageBitmap(file);
  try{
    const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return '<img src="'+canvas.toDataURL('image/jpeg',.75)+'" alt="">';
  }finally{bitmap.close()}
}

const toolbar=[
  ['Undo','undo',Undo2],['Redo','redo',Redo2],['Heading','formatBlock',Heading2],
  ['Bold','bold',Bold],['Italic','italic',Italic],['Bulleted list','insertUnorderedList',List],
  ['Numbered list','insertOrderedList',ListOrdered],['Quote','formatBlock',Quote],['Link','createLink',Link2],
] as const;

export function DetailEditor({path,record,canEdit}:{path:string;record:ContextRecord;canEdit:boolean}){
  const [doc,setDoc]=useState<Detail>();
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const [saved,setSaved]=useState(false);
  const editor=useRef<HTMLDivElement>(null);
  const editingVersion=useRef(record.version);
  const picker=useRef<HTMLInputElement>(null);
  const endpoint=path+'/context/detail';
  useEffect(()=>{
    const controller=new AbortController();
    getJson<Detail>(endpoint+'?id='+encodeURIComponent(record.id),{signal:controller.signal})
      .then(data=>setDoc({...data,html:clean(data.html)}))
      .catch(e=>{if(!controller.signal.aborted)setProblem(errorText(e))});
    return ()=>controller.abort();
  },[endpoint,record.id]);
  useEffect(()=>{
    if(editing && editor.current){
      editor.current.innerHTML=doc?.html||'';
      editor.current.focus();
    }
  },[editing,doc]);
  function command(action:string,value?:string){
    editor.current?.focus();
    if(action==='createLink'){
      const href=window.prompt('Link address (https://)');
      if(!href)return;
      if(!href.startsWith('https://')||!URL.canParse(href)){setProblem('Enter a valid HTTPS address.');return}
      if(window.getSelection()?.isCollapsed){
        const link=document.createElement('a');
        link.href=href;link.textContent=href;
        document.execCommand('insertHTML',false,link.outerHTML);
      }
      else document.execCommand('createLink',false,href);
      return;
    }
    document.execCommand(action,false,value);
  }
  async function insert(files:Blob[],fragment?:DocumentFragment){
    if(!editor.current||busy)return;
    const target=editor.current;
    const selection=window.getSelection();
    const range=selection?.rangeCount&&target.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():null;
    setBusy(true);setProblem('');
    try{
      let html='';
      if(fragment){
        for(const img of fragment.querySelectorAll('img')){
          const uri=img.getAttribute('src')||'';
          if(!embedded.test(uri)){img.remove();continue}
          const bytes=Uint8Array.from(atob(uri.slice(uri.indexOf(',')+1)),c=>c.charCodeAt(0));
          img.outerHTML=await imageTag(new Blob([bytes],{type:uri.slice(5,uri.indexOf(';'))}));
        }
        const box=document.createElement('div');box.append(fragment);
        html=clean(box.innerHTML);
      }else{
        for(const file of files)html+=await imageTag(file);
        if(html)html+='<br>';
      }
      if(!target.isConnected)return;
      target.focus();
      if(range&&selection){selection.removeAllRanges();selection.addRange(range)}
      if(html)document.execCommand('insertHTML',false,html);
    }catch{setProblem('Unable to read the image. Try a PNG or JPEG.')}
    finally{setBusy(false)}
  }
  function paste(event:React.ClipboardEvent<HTMLDivElement>){
    event.preventDefault();
    if(busy)return;
    const data=event.clipboardData;
    const files=Array.from(data.files).filter(f=>f.type.startsWith('image/'));
    if(files.length){void insert(files);return}
    const html=data.getData('text/html');
    if(!html){
      const text=data.getData('text/plain');
      if(!embedded.test(text.trim())){command('insertText',text);return}
      const fragment=document.createDocumentFragment();
      const image=document.createElement('img');
      image.src=text.trim();fragment.append(image);
      void insert([],fragment);return;
    }
    // Clipboard HTML can carry embedded images without a separate file item.
    const fragment=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:tags,ALLOWED_ATTR:["src","href"]}) ?? document.createDocumentFragment();
    void insert([],fragment);
  }
  async function save(){
    if(!doc||!editor.current)return;
    setProblem('');setBusy(true);
    try{
      const html=clean(editor.current.innerHTML);
      const next=await getJson<Detail>(endpoint,{body:{id:record.id,version:editingVersion.current,revision:doc.revision,html}});
      setDoc({...next,html:clean(next.html)});setEditing(false);setSaved(true);
    }catch(e){setProblem(errorText(e))}
    finally{setBusy(false)}
  }
  if(!doc)return problem?<p role="alert">{problem}</p>:null;
  if(!doc.html&&!canEdit)return null;
  return <section className="cx-detail" aria-label="Detailed context">
    <div className="cx-detail-head"><FileText size={18}/><strong>Detailed context</strong>
      {!editing && canEdit && <button className="text-button" onClick={()=>{editingVersion.current=record.version;setEditing(true);setSaved(false)}}><Pencil size={14}/>{doc.html?'Edit details':'Add details'}</button>}
    </div>
    {editing ? <>
      <div className="cx-format" role="group" aria-label="Formatting">
        {toolbar.map(([label,action,Icon])=><button type="button" key={label} title={label} aria-label={label} disabled={busy}
          onMouseDown={e=>e.preventDefault()} onClick={()=>{
            const tag=label==='Heading'?'h2':'blockquote';
            command(action,action==='formatBlock'?(document.queryCommandValue(action)===tag?'p':tag):undefined);
          }}><Icon size={17}/></button>)}
        <button title="Insert image" aria-label="Insert image" disabled={busy} onMouseDown={e=>e.preventDefault()} onClick={()=>picker.current?.click()}><ImagePlus size={17}/></button>
        <input type="file" ref={picker} hidden multiple accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={e=>{void insert(Array.from(e.target.files||[]));e.target.value=''}}/>
      </div>
      <div className="cx-detail-body" contentEditable role="textbox" aria-label="Detailed context editor" aria-multiline="true"
        ref={editor} onPaste={paste} onDrop={e=>{e.preventDefault();void insert(Array.from(e.dataTransfer.files))}}/>
      <small>Paste or insert images. Contexture fits them within 1,600 × 1,600 pixels and saves them in this HTML file.</small>
      <div className="cx-detail-actions"><button className="button" disabled={busy} onClick={()=>{setEditing(false);setProblem('')}}>Cancel</button>
        <button className="button primary" disabled={busy||!canEdit} onClick={save}>Save details</button></div>
    </> : doc.html && <div className="cx-detail-body" dangerouslySetInnerHTML={{__html:doc.html}}/>}
    {problem&&<p role="alert">{problem}</p>}
    {saved&&<small role="status">Details saved.</small>}
    {(doc.html||editing)&&<small className="cx-detail-file">{doc.path}</small>}
  </section>;
}
