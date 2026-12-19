import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {ContextIndex,ContextRecord} from './context-model';
import './readers.css';

function decodeLabel(text:string) {
  return text.replace(/#(\d{1,7});/g,(original,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):original)
    .replace(/<br\s*\/?\s*>/gi,' ').trim();
}

export function diagramTitle(record:ContextRecord,field:string) {
  const authored=record.fields[field+' title'];
  if (authored?.trim()) return authored;
  if (field!=='Request and response') return field;
  const source=record.fields[field] || '';
  const parties=Array.from(source.matchAll(/^\s*participant\s+\w+\s+as\s+(.+)$/gm),m=>decodeLabel(m[1]));
  return parties.length ? parties.join(' → ')+' sequence' : 'Interaction sequence';
}

export function diagramLinks(record:ContextRecord,field:string,index:ContextIndex,open:(target:ContextRecord)=>void) {
  const rows:unknown=(()=>{try{return JSON.parse(record.fields[field+' links'] || '[]');}catch{return [];}})();
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row):DiagramLink[]=>{
    if (!row || typeof row.id!=='string' || typeof row.node!=='string') return [];
    const target=index.byId.get(row.id);
    return target ? [{id:row.id,node:row.node,label:target.title,open:()=>open(target)}] : [];
  });
}

function textOfDiagram(source:string) {
  const labels=new Map<string,string>();
  const steps:string[]=[];
  const sequence=/^\s*sequenceDiagram\b/.test(source);
  for (const raw of source.split('\n')) {
    const line=raw.trim();
    if (!line || line.startsWith('%%')) continue;
    if (sequence) {
      const part=line.match(/^participant\s+(\w+)\s+as\s+(.+)/);
      if (part) {labels.set(part[1],decodeLabel(part[2]));continue;}
      const message=line.match(/^(\w+)\s*-{1,2}>>?\s*(\w+)\s*:\s*(.+)/);
      if (message) {steps.push((labels.get(message[1])||message[1])+' → '+(labels.get(message[2])||message[2])+': '+decodeLabel(message[3]));continue;}
      const note=line.match(/^note\s+.+?:\s*(.+)/i);
      if (note) steps.push(decodeLabel(note[1]));
    } else {
      const node=line.match(/^(\w+)\s*\[\s*"([^"]+)"\s*\]/);
      if (node) {const label=decodeLabel(node[2]);steps.push(label);labels.set(node[1],label);}
      const branch=line.match(/^(\w+)\s*-->\s*\|"([^"]+)"\|\s*(\w+)/);
      if (branch) steps.push(decodeLabel(branch[2])+': '+(labels.get(branch[1])||branch[1])+' → '+(labels.get(branch[3])||branch[3]));
    }
  }
  return steps;
}

interface LocatedNode {id:string;label:string;x:number;y:number;width:number;height:number}
type DiagramLink={id:string;node?:string;label:string;open:()=>void};
type Graphic={uri:string;width:number;height:number;nodes:LocatedNode[]};
function locateNodes(root:Element,box:number[]) {
  const nodes:LocatedNode[]=[];
  for (const group of root.querySelectorAll('g.node')) {
    const rect=group.querySelector('rect.label-container');
    const width=Number(rect?.getAttribute('width')),height=Number(rect?.getAttribute('height'));
    if (!(width>0 && height>0)) continue;
    const id=group.id.match(/flowchart-(.+)-\d+$/)?.[1];
    if (!id) continue;
    let x=-box[0],y=-box[1],valid=true;
    for(let el:Element|null=group;el && el!==root;el=el.parentElement){
      const t=el.getAttribute('transform');
      if (!t) continue;
      const move=t.match(/^translate\(\s*([-+.\deE]+)[,\s]+([-+.\deE]+)\s*\)$/);
      if (!move) {valid=false;break;}
      x+=Number(move[1]);y+=Number(move[2]);
    }
    if (!valid) continue;
    const label=Array.from(group.querySelectorAll('text .text-outer-tspan'),el=>el.textContent?.trim() || '').join(' ');
    nodes.push({id,label,x,y,width,height});
  }
  return nodes;
}
type View={zoom:number;x:number;y:number};
const original:View={zoom:1,x:0,y:0};
const positions=new Map<string,View>();
const bound=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

export function Diagram({source,title='Repository architecture diagram',revision='',steps,links=[]}:{
  source:string;title?:string;revision?:string;steps?:string[];links?:DiagramLink[];
}) {
  const key=revision+'\n'+title+'\n'+source;
  return <DiagramView key={key} {...{source,title,viewKey:key,steps,links}}/>;
}

function DiagramView({source,title,viewKey,steps,links}:{
  source:string;title:string;viewKey:string;steps?:string[];links:DiagramLink[];
}) {
  const id=useId().replace(/[^a-zA-Z0-9]/g,'');
  const initial=useRef(positions.get(viewKey) || original);
  const root=useRef<HTMLElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const [image,setImage]=useState<Graphic>();
  const [failed,setFailed]=useState(false);
  const [zoom,setZoom]=useState(initial.current.zoom);
  const [full,setFull]=useState(false);
  const [screenError,setScreenError]=useState(false);
  const drag=useRef<{x:number;y:number;left:number;top:number}|undefined>(undefined);
  const desired=useRef<{x:number;y:number}|undefined>({x:initial.current.x,y:initial.current.y});
  const text=useMemo(()=>steps?.length?steps:textOfDiagram(source),[steps,source]);
  function remember() {
    const el=viewport.current;
    if (el && image && el.clientWidth && el.clientHeight) {
      if (positions.size>180) positions.delete(positions.keys().next().value!);
      positions.set(viewKey,{zoom,x:el.scrollLeft,y:el.scrollTop});
    }
  }
  useEffect(()=>{
    let active=true;
    if (source.length>30000 || /%%\{|^---|^\s*click\s/im.test(source)) {setFailed(true);return;}
    void import('mermaid').then(async ({default:mermaid})=>{
      // The SVG is displayed as an image, so it cannot inherit the portal's CSS variables.
      const theme=getComputedStyle(document.documentElement);
      const color=(name:string)=>theme.getPropertyValue(name).trim();
      mermaid.initialize({
        startOnLoad:false,securityLevel:'strict',flowchart:{htmlLabels:false},htmlLabels:false,suppressErrorRendering:true,fontSize:16,
        look:'classic',theme:'base',themeVariables:{
          primaryColor:color('--primary-tint'),primaryBorderColor:color('--primary'),primaryTextColor:color('--ink'),
          lineColor:color('--ink-2'),secondaryColor:color('--surface-sunken'),tertiaryColor:color('--canvas'),
          noteBkgColor:color('--surface-sunken'),noteBorderColor:color('--ink-2'),noteTextColor:color('--ink'),
        },
      });
      const {svg}=await mermaid.render('diagram'+id,source);
      const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
      const box=(doc.documentElement.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (box.length!==4 || !box.every(Number.isFinite) || box[2]<=0 || box[3]<=0) throw Error('Invalid diagram bounds');
      const [width,height]=box.slice(2);
      const element=doc.documentElement;
      element.setAttribute('width',String(width));element.setAttribute('height',String(height));element.removeAttribute('style');
      if (active) setImage({uri:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(element)),width,height,nodes:locateNodes(element,box)});
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[id,source]);
  useLayoutEffect(()=>{
    const el=viewport.current;
    if (!image || !el) return;
    function restore() {
      if (!el || !el.clientWidth || !desired.current) return;
      el.scrollTo(desired.current.x,desired.current.y);
      desired.current=undefined;
      remember();
    }
    restore();
    const observer=new ResizeObserver(restore);observer.observe(el);
    return ()=>observer.disconnect();
  },[image,zoom]); // Reapply once the zoom or first visible layout has taken effect.
  useEffect(()=>{
    const change=()=>setFull(document.fullscreenElement===root.current);
    document.addEventListener('fullscreenchange',change);
    return ()=>document.removeEventListener('fullscreenchange',change);
  },[]);
  function scale(next:number,reset=false) {
    const el=viewport.current;
    if (!el || !image) return;
    const coord=(size:number,physical:number,offset:number)=>physical*zoom<=size?physical/2:(offset+size/2)/zoom;
    const x=coord(el.clientWidth,image.width,el.scrollLeft),y=coord(el.clientHeight,image.height,el.scrollTop);
    desired.current=reset?{x:0,y:0}:{x:x*next-el.clientWidth/2,y:y*next-el.clientHeight/2};
    if (next===zoom) {el.scrollTo(desired.current.x,desired.current.y);desired.current=undefined;remember();}
    else setZoom(next);
  }
  function goToNode(node:LocatedNode) {
    const el=viewport.current;
    if (!el) return;
    const next=Math.max(1,zoom);
    const position={x:node.x*next-el.clientWidth/2,y:node.y*next-el.clientHeight/2};
    if (next===zoom) {el.scrollTo(position.x,position.y);remember();}
    else {desired.current=position;setZoom(next);}
    el.focus({preventScroll:true});
  }
  function fit(){
    const el=viewport.current;
    if (el && image) scale(Math.min(2,(el.clientWidth-2)/image.width,(el.clientHeight-2)/image.height),true);
  }
  async function fullscreen(){
    setScreenError(false);
    try {
      if (document.fullscreenElement===root.current) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {setScreenError(true);}
  }
  return <section className="cx-diagram" ref={root} aria-label={title}>
    {image && <><div className="cx-tools">
      <button type="button" aria-label="Zoom out" disabled={zoom<=.5} onClick={()=>scale(bound(Math.round(zoom*4-1)/4,.5,2))}>−</button>
      <output aria-label="Diagram zoom">{Math.round(zoom*100)}%</output>
      <button type="button" aria-label="Zoom in" disabled={zoom>=2} onClick={()=>scale(bound(Math.round(zoom*4+1)/4,.5,2))}>+</button>
      <button type="button" onClick={fit}>Fit</button><button type="button" onClick={()=>scale(1,true)}>Reset</button>
      <button type="button" aria-pressed={full} disabled={!document.fullscreenEnabled} onClick={()=>void fullscreen()}>{full?'Exit full screen':'Full screen'}</button>
      {screenError && <span role="status">The browser blocked full screen.</span>}
    </div>
    <div className="cx-diagram-viewport" ref={viewport} tabIndex={0} role="region" aria-label={title+' · use arrow keys to pan'} onScroll={remember}
      onPointerDown={e=>{if(e.pointerType==='mouse' && e.button===0 && !(e.target as Element).closest('button')){drag.current={x:e.clientX,y:e.clientY,left:e.currentTarget.scrollLeft,top:e.currentTarget.scrollTop};e.currentTarget.setPointerCapture(e.pointerId);}}}
      onPointerMove={e=>{const p=drag.current;if(p)e.currentTarget.scrollTo(p.left+p.x-e.clientX,p.top+p.y-e.clientY);}}
      onPointerUp={()=>{drag.current=undefined;}} onLostPointerCapture={()=>{drag.current=undefined;}}
      onKeyDown={e=>{const delta:Record<string,[number,number]>={ArrowLeft:[-64,0],ArrowRight:[64,0],ArrowDown:[0,64],ArrowUp:[0,-64]};
        if(delta[e.key]){e.preventDefault();e.currentTarget.scrollBy(...delta[e.key]);}}}>
      <div className="cx-diagram-stage"><div className="cx-node-layer"><img alt={title} className="hb-diagram" draggable={false} src={image.uri} style={{width:image.width*zoom,height:image.height*zoom}}/>
        {links.map(link=>{const node=image.nodes.find(n=>n.id===link.node);return node && <button type="button" className="cx-diagram-hotspot" key={link.node+link.id} aria-label={link.label} title={link.label} onClick={link.open} style={{left:(node.x-node.width/2)*zoom,top:(node.y-node.height/2)*zoom,width:node.width*zoom,height:node.height*zoom}}/>;})}
      </div></div>
    </div></>}
    {!image && !failed && <p role="status">Rendering diagram…</p>}
    {failed && <p>Diagram could not be rendered. The captured source is available below.</p>}
    <details className="cx-diagram-text"><summary>{text.length?'Text steps':'Diagram source'}</summary>
      {text.length?<ol>{text.map((s,i)=>{const node=image?.nodes.find(n=>n.label===s);return <li key={i}>{node?<button type="button" className="text-button" onClick={()=>goToNode(node)}>{s}</button>:s}</li>;})}</ol>:<pre>{source}</pre>}
      {failed && text.length>0 && <pre>{source}</pre>}
      {links.length>0 && <ul>{links.map(l=><li key={(l.node || '')+l.id}><button type="button" onClick={l.open}>{l.label}</button></li>)}</ul>}
    </details>
  </section>;
}
