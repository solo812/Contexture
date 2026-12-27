// Page inventory: every real page and every tab of a page in a consuming app, read from its source.
// No hand-written map and no code is run. Routes follow the reference grammar:
// "/:tenant/Customers/Details/:id??view=air-testing" (path, optional last param, then the tab's query condition).
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {aspnet,razorLayout,razorRefs} from './pages/aspnet.mjs';
import {merge} from './pages/handlers.mjs';
import {surface} from './pages/surface.mjs';
import {describe,initialisms,retitle,words} from './pages/text.mjs';
import {web,webRefs} from './pages/web.mjs';

export {words};

const MAX_DEPTH=3,SHARED_DEPTH=2,GLOBAL=8;
const templateFile=/\.(cshtml|razor|html?|[jt]sx|vue|svelte)$/i;
const scriptFile=/\.[mc]?[jt]sx?$/i;
const byText=(a,b)=>a<b?-1:a>b?1:0;

// files: [{path,layer}] already filtered to safe, eligible, tracked source paths.
// options.bytes(path) reads a staged or committed snapshot; the working tree is the default.
// options.roots keeps only pages whose template lies under one of the product's source roots.
// Returns sorted pages; the array's `unresolved` property lists views and actions left out, each with a reason.
// Its `surface` property, worked out when first read, lists what a browser can meet: see pages/surface.mjs.
export function pages(root,files,{roots=[],bytes}={}){
  const ctx=context(root,files,bytes);
  const raw=[],unresolved=[],actions=[];let rendered=new Map();
  if(ctx.paths.some(p=>/\.(cs|cshtml)$/i.test(p))){
    const found=aspnet(ctx);
    raw.push(...found.pages,...found.razorPages);
    unresolved.push(...found.unresolved);rendered=found.rendered;actions.push(...found.actions);
  }
  const fromWeb=web(ctx);
  raw.push(...fromWeb.pages);unresolved.push(...fromWeb.unresolved);actions.push(...fromWeb.actions);

  const referrers=reverseRefs(ctx);
  const out=new Map(),used=new Set(),meta=new Map(),spelled=new Map();
  const inRoots=path=>!roots.length||roots.some(r=>path.startsWith(r.replace(/\/+$/,'')+'/'));
  for(const page of raw){
    if(!inRoots(page.template))continue;
    const done=finish(ctx,page,referrers,page.own!==false);
    for(const p of done.reached)used.add(p);
    for(const alias of page.aliases||[])if(!spelled.has(alias.toLowerCase()))spelled.set(alias.toLowerCase(),[alias,page.route]);
    meta.set(done.page,{controller:page.controller?.name});
    for(const tab of done.tabs)meta.set(tab,{controller:page.controller?.name,parent:done.page});
    for(const record of [done.page,...done.tabs]){
      const key=record.route.toLowerCase();
      const prior=out.get(key);
      if(!prior||byText(record.template,prior.template)<0)out.set(key,record);
    }
  }
  // Full views that no page shows. A view a page renders only in some cases, such as an error, counts as shown.
  for(const path of ctx.paths){
    if(!/\.cshtml$/i.test(path)||/(^|\/)_[^/]*$|\/(Shared|Components|EditorTemplates|DisplayTemplates)\//i.test(path)||used.has(path)||rendered.get(path)==='get')continue;
    if(!unresolved.some(u=>u.template===path))unresolved.push({template:path,reason:rendered.has(path)?'only a form post renders this view':'no route renders this view'});
  }
  const list=[...out.values()].sort((a,b)=>byText(a.route,b.route)||byText(a.template,b.template));
  retitle(list,initialisms(ctx.paths.filter(p=>templateFile.test(p)&&ctx.layer.get(p)!=='tests').map(ctx.text)));
  list.unresolved=unresolved.sort((a,b)=>byText(a.template||a.handler||'',b.template||b.handler||'')||byText(a.action||'',b.action||''));
  // Another page can own the longer address. It keeps it.
  const aliases=Object.fromEntries([...spelled].filter(([key,[,route]])=>!out.has(key)&&out.has(route.toLowerCase()))
    .map(([,pair])=>pair).sort((a,b)=>byText(a[0],b[0])));
  let found;
  Object.defineProperty(list,'surface',{get:()=>found??={...surface(ctx,list,meta,actions),...(Object.keys(aliases).length?{aliases}:{})}});
  return list;
}

function context(root,files,bytes){
  const paths=withoutCopies([...new Set(files.map(f=>f.path))].sort(byText));
  const layer=new Map(files.map(f=>[f.path,f.layer]));
  const lowered=new Map(paths.map(p=>[p.toLowerCase(),p]));
  const byBase=new Map();
  for(const p of paths){const b=p.slice(p.lastIndexOf('/')+1).toLowerCase();(byBase.get(b)||byBase.set(b,[]).get(b)).push(p)}
  const texts=new Map(),refs=new Map();
  const read=bytes||(path=>workingTree(root,path));
  const ctx={paths,layer,
    text(path){
      if(!texts.has(path)){let value='';try{value=read(path)?.toString()||''}catch{value=''}texts.set(path,value)}
      return texts.get(path);
    },
    has:path=>lowered.get(path.toLowerCase()),
    // The path ending in `suffix` that shares the most leading folders with `from`.
    find(suffix,from=''){
      const want='/'+suffix.toLowerCase().replace(/^\/+/,'');
      const list=(byBase.get(want.slice(want.lastIndexOf('/')+1))||[]).filter(p=>('/'+p.toLowerCase()).endsWith(want));
      if(list.length<2)return list[0];
      const near=p=>{const a=p.split('/'),b=from.split('/');let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;return i};
      return list.reduce((best,p)=>near(p)>near(best)?p:best);
    },
    // A project can link files in from another folder; then only the tail of an app path matches.
    findLoose(suffix,from){
      const parts=suffix.replace(/^~?\/+/,'').split('/');
      for(let i=0;parts.length-i>=3;i++){const hit=ctx.find(parts.slice(i).join('/'),from);if(hit)return hit}
    },
    refs(path,text){
      if(text===undefined&&refs.has(path))return refs.get(path);
      const value=/\.cshtml$/i.test(path)?razorRefs(ctx,path,text):templateFile.test(path)||scriptFile.test(path)?webRefs(ctx,path,text):{partials:[],scripts:[]};
      if(text===undefined)refs.set(path,value);
      return value;
    },
  };
  return ctx;
}
// A folder that keeps old files at their original repository paths (x/old/core/web/...) is a copy, not app code:
// three or more of its files end in the full path of another file.
function withoutCopies(paths){
  const all=new Set(paths),count=new Map();
  for(const p of paths){
    const segs=p.split('/');
    for(let i=1;i<=segs.length-3;i++)if(all.has(segs.slice(i).join('/'))){const prefix=segs.slice(0,i).join('/')+'/';count.set(prefix,(count.get(prefix)||0)+1);break}
  }
  const copies=[...count].filter(([,n])=>n>=3).map(([p])=>p);
  return copies.length?paths.filter(p=>!copies.some(c=>p.startsWith(c))):paths;
}
// Regular files only, no links, at most 512 KB, like the refresh's own reader.
function workingTree(root,path){
  if(path.split('/').some(s=>!s||s==='.'||s==='..'))return;
  const file=join(root,path),stat=lstatSync(file,{throwIfNoEntry:false});
  if(!stat?.isFile()||stat.size>512*1024||realpathSync(file)!==file)return;
  return readFileSync(file);
}
function reverseRefs(ctx){
  const map=new Map();
  for(const path of ctx.paths){
    if(!templateFile.test(path)||ctx.layer.get(path)==='tests')continue;
    const {partials,scripts}=ctx.refs(path);
    for(const p of [...partials,...scripts])(map.get(p)||map.set(p,new Set()).get(p)).add(path);
  }
  return map;
}

// Files of a page: its own template tree, bounded shared partials, scripts and handlers. Then its tabs.
// A page that only borrows another page's template gets that template in its files and nothing more.
// A handler file with line spans stays out of primary: its spans say which lines are the page's.
function finish(ctx,page,referrers,owner){
  const handler=page.handler||[],spanned=new Set(handler.map(s=>s.path));
  const roots=[page.template,...page.loaders.flatMap(l=>l.templates)];
  const handlers=[...page.handlers,...page.loaders.map(l=>l.handler)];
  const tree=owner?walk(ctx,roots,referrers,MAX_DEPTH):{depth:new Map([[page.template,0]]),scripts:new Map()};
  const own=owner?ownership(tree,roots,referrers):new Set();
  const primary=new Set(handlers.filter(p=>!spanned.has(p))),files=new Set(handlers);
  for(const [path,depth] of tree.depth){
    if(own.has(path)){primary.add(path);files.add(path)}
    else if(depth<=SHARED_DEPTH)files.add(path);
  }
  for(const [script,parent] of tree.scripts){if(own.has(parent))primary.add(script);if(files.has(parent))files.add(script)}
  const layout=/\.cshtml$/i.test(page.template)?razorLayout(ctx,page.template):page.layout||null;
  const record={route:page.route,title:page.title,description:describe(ctx.text(page.template)),template:page.template,
    files:sorted(files),primary:sorted(primary),handler,calls:sorted(new Set(page.calls||[])),view:null,layout};
  return {page:record,tabs:owner?tabs(ctx,page,[...own],tree,referrers).map(t=>({...t,layout})):[],reached:tree.depth.keys()};
}
const sorted=set=>[...set].sort(byText);
function walk(ctx,roots,referrers,max){
  const depth=new Map(roots.map(r=>[r,0])),scripts=new Map(),queue=[...roots];
  while(queue.length){
    const path=queue.shift(),d=depth.get(path);
    const {partials,scripts:list}=ctx.refs(path);
    // A script or partial most templates load is the app's own plumbing, not part of a page.
    for(const s of list)if(!scripts.has(s)&&(referrers.get(s)?.size||0)<=GLOBAL)scripts.set(s,path);
    if(d>=max)continue;
    for(const p of partials){
      if(depth.has(p)||(referrers.get(p)?.size||0)>GLOBAL)continue;
      depth.set(p,d+1);queue.push(p);
    }
  }
  return {depth,scripts};
}
// A partial is the page's own when every template that uses it is the page's own.
function ownership(tree,roots,referrers){
  const own=new Set(roots);
  for(let changed=true;changed;){
    changed=false;
    for(const path of tree.depth.keys()){
      if(own.has(path))continue;
      const from=referrers.get(path);
      if(from&&[...from].every(p=>own.has(p))){own.add(path);changed=true}
    }
  }
  return own;
}

// Tabs: the page reads a query value and its own templates carry a set of literal values for it.
function tabs(ctx,page,own,tree,referrers){
  const texts=own.filter(p=>templateFile.test(p)).map(p=>({path:p,text:clean(ctx.text(p))}));
  const scripts=[...tree.scripts].filter(([,parent])=>own.includes(parent)).map(([s])=>ctx.text(s));
  const names=new Set(page.query);
  for(const text of [...scripts,...texts.map(t=>t.text)]){
    for(const m of text.matchAll(/searchParams\s*\.\s*(?:get|has|getAll)\s*\(\s*["'`]([\w-]+)["'`]|URLSearchParams\([^)]*\)\s*\.\s*get\(\s*["'`]([\w-]+)["'`]|Query\s*\[\s*"([\w-]+)"\s*\]|useSearchParams\b[\s\S]{0,400}?\.get\(\s*["'`]([\w-]+)["'`]/g))names.add(m[1]||m[2]||m[3]||m[4]);
  }
  if(!names.size)return [];
  const tail=page.route.split('?')[0].split('/').filter(s=>s&&!s.startsWith(':')).pop();
  const result=[];
  for(const name of [...names].sort(byText)){
    const values=new Map(),controls=[];
    const add=(v,label)=>{if(/^[A-Za-z0-9][\w-]{0,60}$/.test(v||''))values.set(v,values.get(v)||label||'')};
    for(const {text} of texts){
      for(const tag of tags(text)){
        if(!isControl(tag.attrs))continue;
        const value=attrValue(tag.attrs,name);
        if(value){controls.push(tag);add(value,plain(inner(text,tag)))}
      }
      for(const m of text.matchAll(/["'`](\?[^"'`#\s]*)/g))for(const [k,v] of pairs(m[1]))if(k===name)add(v);
      if(tail)for(const m of text.matchAll(new RegExp('/'+tail.replace(/[^\w-]/g,'\\$&')+'\\?([^"\'`#\\s]*)','gi')))for(const [k,v] of pairs(m[1]))if(k===name)add(v);
    }
    if(values.size<2)continue;
    for(const [value,label] of [...values].sort((a,b)=>byText(a[0],b[0]))){
      const parts=new Set(),scriptsHere=new Set(),snippets=[];
      for(const kind of ['case','element'])for(const {path,text} of texts)for(const snippet of panels(text,value,controls,kind)){
        snippets.push(snippet);
        const r=ctx.refs(path,snippet);
        r.partials.filter(p=>(referrers.get(p)?.size||0)<=GLOBAL).forEach(p=>parts.add(p));r.scripts.forEach(s=>scriptsHere.add(s));
      }
      // The tab's main template is the first one no other template shares.
      // Server side: the branch that serves this value, or the action a literal endpoint in the tab names.
      const branch=page.branch?.(value)||{handler:[],calls:[]};
      const handler=[...branch.handler],calls=new Set(branch.calls);
      for(const text of [...snippets,...[...scriptsHere].map(ctx.text)]){
        const e=ctx.aspnet?.endpoints(text);if(!e)continue;
        handler.push(...e.handler);e.templates.forEach(t=>parts.add(t));e.calls.forEach(c=>calls.add(c));
      }
      const direct=[...parts],uses=p=>referrers.get(p)?.size||0;
      const main=direct.filter(p=>templateFile.test(p)).sort((a,b)=>uses(a)-uses(b))[0];
      const sub=walk(ctx,direct,referrers,SHARED_DEPTH);
      const files=new Set([...sub.depth.keys(),...sub.scripts.keys(),...scriptsHere]);
      const common=ctx.aspnet?.common||new Set();
      result.push({route:page.route+'?'+name+'='+value,title:label||words(value),description:'',template:main||page.template,
        files:sorted(files),primary:sorted(new Set([...direct,...scriptsHere])),handler:merge(handler),
        calls:sorted(new Set([...calls].filter(c=>!common.has(c)))),view:{name,value},layout:null});
    }
  }
  return result;
}
const clean=text=>text.replace(/@\*[\s\S]*?\*@/g,'').replace(/<!--[\s\S]*?-->/g,'').replace(/\{\/\*[\s\S]*?\*\/\}/g,'');
function* tags(text){
  for(const m of text.matchAll(/<([A-Za-z][\w.:-]*)((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^{}]*\})*)>/g))yield {name:m[1],attrs:m[2],index:m.index,end:m.index+m[0].length};
}
function isControl(attrs){
  if(/\brole\s*=\s*["']tab["']|\bdata-bs-toggle\s*=\s*["'](tab|pill)["']/.test(attrs))return true;
  const cls=/\bclass(?:Name)?\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1]||'';
  return cls.split(/\s+/).some(c=>c==='nav-link'||/(^|[-_])tab$/i.test(c));
}
function attrValue(attrs,name){
  const n=name.toLowerCase().replace(/[^\w-]/g,'');
  for(const m of attrs.matchAll(/\b(data-[\w-]+|asp-route-[\w-]+|href|to)\s*=\s*["']([^"']*)["']/g)){
    const key=m[1].toLowerCase(),v=m[2];
    if(key.startsWith('data-')&&(key==='data-'+n||key.endsWith('-'+n)))return v;
    if(key==='asp-route-'+n)return v;
    if((key==='href'||key==='to')&&v.startsWith('?'))for(const [k,x] of pairs(v))if(k===name)return x;
  }
}
function pairs(query){
  return query.replace(/^\?/,'').split(/&(?:amp;)?/).map(p=>p.split('=')).filter(p=>p.length===2&&p[0]&&p[1]&&!/[@{$]/.test(p[1]));
}
function inner(text,tag){
  const close=new RegExp('<(/?)'+tag.name.replace(/[.]/g,'\\.')+'\\b[^>]*>','g');close.lastIndex=tag.end;
  let depth=1,m;
  while((m=close.exec(text))){if(m[1])depth--;else if(!m[0].endsWith('/>'))depth++;if(!depth)return text.slice(tag.end,m.index)}
  return text.slice(tag.end,tag.end+2000);
}
// Visible label: Razor and JSX expressions and markup removed.
function plain(html){
  let out=html;
  for(const re of [/@await\s+[\w.<>]+\s*\(/,/@\(/,/\{/]){
    for(let m;(m=re.exec(out));){
      const open=m.index+m[0].length-1,pair=out[open]==='('?')':'}';let d=0,j=open;
      for(;j<out.length;j++){if(out[j]===out[open])d++;else if(out[j]===pair&&!--d)break}
      out=out.slice(0,m.index)+' '+out.slice(j+1);
    }
  }
  return out.replace(/@[A-Za-z_][\w.]*/g,' ').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#?\w+;/g,'').replace(/\s+/g,' ').trim();
}
// Text that shows one tab value: switch cases and elements carrying that value.
function* panels(text,value,controls,kind){
  const esc=value.replace(/[^\w-]/g,'\\$&');
  if(kind==='case')for(const m of text.matchAll(new RegExp('\\bcase\\s+["\']'+esc+'["\']\\s*:','g'))){
    const lineStart=text.lastIndexOf('\n',m.index)+1,indent=m.index-lineStart;
    let end=text.length;
    const next=/\bcase\s+["'][^"']*["']\s*:|\bdefault\s*:/g;next.lastIndex=m.index+m[0].length;
    const n=next.exec(text);if(n)end=n.index;
    const shut=new RegExp('\\n[ \\t]{0,'+Math.max(0,indent-1)+'}\\}','g');shut.lastIndex=m.index;
    const s=shut.exec(text);if(s&&s.index<end)end=s.index;
    yield text.slice(m.index,end);
  }
  if(kind==='element')for(const tag of tags(text)){
    if(controls.some(c=>c.index===tag.index)||isControl(tag.attrs))continue;
    if(new RegExp('\\b(?:data-[\\w-]+|id)\\s*=\\s*["\']'+esc+'["\']').test(tag.attrs))yield inner(text,tag);
  }
}
