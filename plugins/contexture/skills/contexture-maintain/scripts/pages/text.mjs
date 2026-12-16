// Plain words for page titles and descriptions: names split into words, initialisms written as the app writes them,
// generic and repeated titles made specific, and a page's own static intro sentence.
const stop=new Set(('a an as at be by do go he if in is it me my no of on or so to up us we all and any are but can did for '+
  'get got had has her him his how its let may new nor not now off old one our out own see set she the too two use was way '+
  'who why yes yet you add due end top big few per via id ok am pm').split(' '));

// "ServiceDetails" -> "Service details"; words whose capitals appear in `initialisms` keep them ("Ppe" -> "PPE").
export function words(name,initialisms=new Set()){
  const parts=String(name).replace(/[_-]+/g,' ').match(/[A-Z]{2,}(?![a-z])|[A-Z]?[a-z0-9]+|[A-Z]/g)||[String(name)];
  return parts.map((w,i)=>/^[A-Z]{2,}$/.test(w)||initialisms.has(w.toUpperCase())?w.toUpperCase():i?w.toLowerCase():w[0].toUpperCase()+w.slice(1).toLowerCase()).join(' ');
}
// Words the app's visible text writes in capitals (PPE, SCBA, NFPA, AI) at least twice and almost never otherwise,
// so an ordinary word shown in capitals somewhere ("AIR") stays a word.
export function initialisms(texts){
  const caps=new Map(),plain=new Map();
  for(const text of texts)for(const part of text.replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g,'').matchAll(/>([^<>@{}]+)</g))
    for(const m of part[1].matchAll(/\b([A-Za-z][a-z]*|[A-Z]{2,5})s?\b/g)){
      const w=m[1];
      if(/^[A-Z]{2,5}$/.test(w))caps.set(w,(caps.get(w)||0)+1);
      else if(w.length>=2&&w.length<=5)plain.set(w.toUpperCase(),(plain.get(w.toUpperCase())||0)+1);
    }
  return new Set([...caps].filter(([w,n])=>n>=2&&!stop.has(w.toLowerCase())&&(plain.get(w)||0)*3<n).map(([w])=>w));
}
// Initialisms inside an existing title: "Ppe place" -> "PPE place".
export const fixCase=(title,set)=>title.replace(/\b[A-Za-z][a-z]{1,4}\b/g,w=>set.has(w.toUpperCase())&&!stop.has(w.toLowerCase())?w.toUpperCase():w);

const generic=/^(new|add|create|edit|detail|details|show|view|index|list|count|inbox|studio|queue|catalog|topic|thread|brief|status|run|tag|place|print|home)$/i;
const singular=w=>w.replace(/ies$/,'y').replace(/(ch|sh|x|ss)es$/,'$1').replace(/([^suic])s$/,'$1');
const lower=w=>w.toLowerCase();
const cap=w=>w&&w[0].toUpperCase()+w.slice(1);

// Generic one-word titles and titles several pages share say what they are about, from the route's own section.
export function retitle(list,set){
  const pagesOnly=list.filter(p=>!p.view);
  const seen=new Map();
  for(const p of pagesOnly)for(const s of new Set(literals(p.route)))seen.set(s,(seen.get(s)||0)+1);
  const frame=s=>pagesOnly.length>=20&&(seen.get(s)||0)>pagesOnly.length*0.25;
  const sections=route=>literals(route).filter(s=>!frame(s));
  const subject=(route,word)=>{
    const segs=sections(route),i=segs.findIndex(s=>lower(s)===lower(word||''));
    const at=i>=0?i-1:segs.length-1;
    if(at<0)return '';
    const prev=segs[at-1],adjacent=prev&&adjacentIn(route,prev,segs[at])&&!/s$/i.test(prev);
    return words((adjacent?prev+' ':'')+segs[at],set).toLowerCase();
  };
  const name=(word,route)=>{
    const w=lower(word),s=subject(route,word);
    if(!s)return;
    if(/^(new|add|create)$/.test(w))return cap(w)+' '+singular(s);
    if(w==='edit')return 'Edit '+singular(s);
    if(/^(detail|details|show|view)$/.test(w))return cap(singular(s))+' details';
    return cap(singular(s))+' '+w;
  };
  for(const p of pagesOnly)if(generic.test(p.title.trim()))p.title=name(p.title.trim(),p.route)||p.title;
  const groups=new Map();
  for(const p of pagesOnly)(groups.get(lower(p.title))||groups.set(lower(p.title),[]).get(lower(p.title))).push(p);
  // Pages that still share a title are told apart by the route section only they have: "Runtime (Service)".
  for(const group of groups.values()){
    if(group.length<2)continue;
    const shared=literals(group[0].route).filter(s=>group.every(p=>literals(p.route).includes(s)));
    for(const p of group){
      const own=literals(p.route).filter(s=>!shared.includes(s)).map(s=>words(s,set)).find(w=>!lower(p.title).includes(singular(lower(w))));
      if(!own)continue;
      const base=p.title.replace(/^Edit\s+/i,'').replace(/\s+details?$/i,'');
      if(/^(new|add|create)$/i.test(own))p.title='New '+lower(base);
      else if(/^edit$/i.test(own))p.title='Edit '+singular(lower(base));
      else p.title+=' ('+own+')';
    }
  }
  for(const p of list)p.title=fixCase(p.title,set);
}
const literals=route=>route.split('?')[0].split('/').filter(s=>s&&!s.startsWith(':'));
const adjacentIn=(route,a,b)=>route.split('?')[0].split('/').some((s,i,all)=>s===a&&all[i+1]===b);

// The page's own static intro sentence, or ''.
export function describe(text){
  const body=text.replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/g,'');
  const tries=[];
  const set=/(?:ViewData\s*\[\s*"Description"\s*\]|ViewBag\.Description)\s*=\s*"([^"]+)"\s*;/.exec(body);if(set)tries.push(set[1]);
  const header=/Partial(?:Async)?\s*\(\s*"[^"]*Header[^"]*"|<partial\b[^>]*name\s*=\s*"[^"]*Header|\bnew\s+\w*Header\w*\s*\{/.exec(body);
  if(header){
    const near=body.slice(header.index,header.index+3000);
    const m=/\b(?:DescriptionText|Description|Subtitle|Lead|Summary|Intro)\s*=\s*(?:"([^"]+)"\s*[,}\n]|@<text>\s*(?:<p\b[^>]*>)?([^<@]+)<\/|@<p\b[^>]*>([^<@]+)<\/p>)/.exec(near);
    if(m)tries.push(m[1]||m[2]||m[3]);
  }
  const meta=/<meta\s+name\s*=\s*["']description["']\s+content\s*=\s*["']([^"']+)["']/i.exec(body);if(meta)tries.push(meta[1]);
  const h1=/<h1\b[^>]*>[\s\S]*?<\/h1>/i.exec(body);
  if(h1){
    const after=/^(?:\s|<\/?(?:div|header|span|hgroup)\b[^>]*>)*<p\b([^>]*)>([^<]*)<\/p>/i.exec(body.slice(h1.index+h1[0].length,h1.index+h1[0].length+400));
    if(after&&!/modal|empty|invalid|validation|alert|toast|error|form-text/i.test(after[1]))tries.push(after[2]);
  }
  for(const t of tries){
    const s=t.replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#39;|&rsquo;/g,'’').replace(/\s+/g,' ').trim();
    if(s.length>=25&&s.length<=300&&/^[A-Z0-9"“]/.test(s)&&/[.!?]["”]?$/.test(s)&&!/[@{}<>]/.test(s))return s;
  }
  return '';
}
