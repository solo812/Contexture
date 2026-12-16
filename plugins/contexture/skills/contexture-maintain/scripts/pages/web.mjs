// JavaScript apps: React Router, Next.js (app and pages routers), Express and static HTML, read statically.
import {words} from './text.mjs';

const component=/\.([jt]sx|vue|svelte)$/i,module=/\.([mc]?[jt]sx?|vue|svelte)$/i;
const dirOf=p=>p.slice(0,p.lastIndexOf('/')+1);
const normal=p=>{const out=[];for(const s of p.split('/')){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s)}return out.join('/')};
const exts=['','.tsx','.ts','.jsx','.js','.mjs','.vue','.svelte','/index.tsx','/index.ts','/index.jsx','/index.js'];
const stripJs=text=>text.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/(^|[^:\\])\/\/[^\n]*/g,'$1');

function resolveModule(ctx,from,spec){
  if(!spec.startsWith('.'))return;
  const base=normal(dirOf(from)+spec);
  for(const e of exts){const hit=ctx.has(base+e);if(hit)return hit}
}
// Local imports by binding name: default, named and lazy(() => import()).
function imports(ctx,path){
  const text=stripJs(ctx.text(path)),map=new Map();
  for(const m of text.matchAll(/\bimport\s+([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?\s*from\s*["']([^"']+)["']/g)){
    const target=resolveModule(ctx,path,m[3]);if(!target)continue;
    if(m[1])map.set(m[1],target);
    for(const n of (m[2]||'').split(','))if(n.trim())map.set(n.trim().split(/\s+as\s+/).pop(),target);
  }
  for(const m of text.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*(?:React\.)?lazy\s*\(\s*\(\)\s*=>\s*import\s*\(\s*["']([^"']+)["']/g)){
    const target=resolveModule(ctx,path,m[2]);if(target)map.set(m[1],target);
  }
  return map;
}
// Components and modules a file (or a piece of it) uses; HTML files list their scripts.
export function webRefs(ctx,path,text){
  const partials=[],scripts=[];
  const add=(list,p)=>p&&p!==path&&!list.includes(p)&&list.push(p);
  if(/\.html?$/i.test(path)){
    for(const m of (text??ctx.text(path)).matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/g)){
      const src=m[1].split(/[?#]/)[0];
      if(/^(https?:)?\/\//.test(src))continue;
      add(scripts,src.startsWith('/')?ctx.find(src.slice(1),path):ctx.has(normal(dirOf(path)+src)));
    }
    return {partials,scripts};
  }
  if(!module.test(path))return {partials,scripts};
  const map=imports(ctx,path);
  const body=text===undefined?null:stripJs(text);
  for(const [name,target] of map){
    if(body&&!new RegExp('<'+name+'\\b|\\b'+name+'\\b\\s*[,}]|Component\\s*:\\s*'+name+'\\b').test(body))continue;
    add(component.test(target)?partials:scripts,target);
  }
  return {partials,scripts};
}

export function web(ctx){
  const pages=[],unresolved=[];
  const code=ctx.paths.filter(p=>module.test(p)&&ctx.layer.get(p)!=='tests');
  nextApp(ctx,code,pages);
  nextPages(ctx,code,pages);
  for(const path of code)if(/\b(?:create(?:Browser|Hash|Memory)Router|useRoutes)\s*\(|<Route\b/.test(ctx.text(path)))reactRouter(ctx,path,pages,unresolved);
  for(const path of code)if(/\.(get|route)\s*\(\s*["'`]\//.test(ctx.text(path)))express(ctx,path,pages);
  staticHtml(ctx,pages,unresolved);
  return {pages,unresolved,actions:serverActions(ctx,code)};
}

// Server actions a browser can call: Express routes of every verb under their literal
// app.use() mount, and Next.js route handlers and API pages.
const verbsOf=list=>list.length?[...new Set(list)].sort():['*'];
function serverActions(ctx,code){
  const out=[],mounts=new Map();
  const routers=code.filter(p=>/\.\s*(?:get|post|put|delete|patch|all|use|route)\s*\(\s*["'`]\//.test(ctx.text(p)));
  for(const path of routers){
    const text=stripJs(ctx.text(path)),map=imports(ctx,path);
    for(const m of text.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*require\s*\(\s*["']([^"']+)["']\s*\)/g)){const t=resolveModule(ctx,path,m[2]);if(t)map.set(m[1],t)}
    for(const m of text.matchAll(/\.\s*use\s*\(\s*["'`](\/[^"'`$]*)["'`]\s*,\s*(?:require\s*\(\s*["']([^"']+)["']\s*\)|([\w$]+))/g)){
      const target=m[2]?resolveModule(ctx,path,m[2]):map.get(m[3]);
      if(target)(mounts.get(target)||mounts.set(target,[]).get(target)).push(m[1]);
    }
  }
  for(const path of routers){
    const text=stripJs(ctx.text(path)),found=[];
    for(const m of text.matchAll(/\.\s*(get|post|put|delete|patch|all)\s*\(\s*["'`](\/[^"'`$]*)["'`]\s*,/g))found.push([m[2],m[1]==='all'?[]:[m[1].toUpperCase()]]);
    for(const m of text.matchAll(/\.\s*route\s*\(\s*["'`](\/[^"'`$]*)["'`]\s*\)((?:\s*\.\s*(?:get|post|put|delete|patch|all)\s*\((?:[^()]|\([^()]*\))*\))+)/g))
      found.push([m[1],[...m[2].matchAll(/\.\s*(get|post|put|delete|patch)\s*\(/g)].map(x=>x[1].toUpperCase())]);
    for(const prefix of mounts.get(path)||['']){
      for(const [route,methods] of found){
        if(/[()[\]]/.test(route))continue;
        const full=(prefix.replace(/\/+$/,'')+route).replace(/\/+/g,'/').replace(/(.)\/$/,'$1');
        out.push({route:full.replace(/\/\*$/,'/*'),methods:verbsOf(methods),path});
      }
    }
  }
  for(const path of code){
    const app=/^(.*?(?:^|\/)app\/)(.*\/)?route\.[jt]s$/.exec(path);
    if(app){
      const text=ctx.text(path);
      const methods=[...text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\b/g)].map(m=>m[1]);
      if(methods.length)out.push({route:join((app[2]||'').split('/').filter(Boolean).map(segment)),methods:verbsOf(methods),path});
      continue;
    }
    const api=/^(?:.*?\/)?pages\/(api\/.*)\.[jt]s$/.exec(path);
    if(api&&/export\s+default\b/.test(ctx.text(path)))out.push({route:join(api[1].split('/').filter(s=>s!=='index').map(segment)),methods:['*'],path});
  }
  return out;
}
const page=(ctx,route,template,handlers=[])=>({route,template,handlers,query:new Set(),loaders:[],layout:null,
  title:jsTitle(ctx.text(template))||words(template.split('/').filter(s=>!/^(page|index|route)\.\w+$/i.test(s)&&!/^[[(@]/.test(s)).pop()?.replace(/\.\w+$/,'')||'Home')});
function jsTitle(text){
  const meta=/\btitle\s*:\s*["'`]([^"'`$]+)["'`]/.exec(/export\s+const\s+metadata[\s\S]{0,300}/.exec(text)?.[0]||'');
  if(meta)return meta[1];
  const m=/<title>([^<{@$]+)<\/title>/i.exec(text)||/<h1\b[^>]*>([^<{@$]+)<\/h1>/i.exec(text);
  return m?.[1].replace(/\s+/g,' ').trim()||undefined;
}
// Next.js segment -> route grammar.
function segment(s){
  if(/^\(.*\)$/.test(s)||s.startsWith('@'))return '';
  let m;
  if((m=/^\[\[\.\.\.(\w+)\]\]$/.exec(s)))return ':'+m[1]+'?';
  if((m=/^\[(?:\.\.\.)?(\w+)\]$/.exec(s)))return ':'+m[1];
  return s;
}
const join=list=>'/'+list.filter(Boolean).join('/');
function nextApp(ctx,code,pages){
  for(const path of code){
    const m=/^(.*?(?:^|\/)app\/)(.*\/)?page\.[jt]sx?$/.exec(path);
    if(!m||!code.some(p=>p.startsWith(m[1]+'layout.')))continue;
    const segs=(m[2]||'').split('/').filter(Boolean);
    if(segs.some(s=>s.startsWith('_')))continue;
    const p=page(ctx,join(segs.map(segment)),path);
    for(let dir=dirOf(path);dir.length>=m[1].length&&!p.layout;dir=dirOf(dir.slice(0,-1)))p.layout=code.find(x=>dirOf(x)===dir&&/\/layout\.[jt]sx?$/.test(x))||null;
    p.query=searchNames(ctx.text(path));
    pages.push(p);
  }
}
function nextPages(ctx,code,pages){
  for(const path of code){
    const m=/^(.*?(?:^|\/)pages\/)(.*)\.[jt]sx?$/.exec(path);
    if(!m||/(^|\/)(_app|_document|_error|_middleware)$|^api(\/|$)/.test(m[2]))continue;
    if(!code.some(p=>p.startsWith(m[1]+'_app.')||p.startsWith(m[1]+'_document.'))&&!/from\s+["']next\//.test(ctx.text(path)))continue;
    const segs=m[2].split('/').filter(s=>s!=='index');
    const p=page(ctx,join(segs.map(segment)),path);
    p.layout=code.find(x=>x.startsWith(m[1]+'_app.'))||null;
    p.query=searchNames(ctx.text(path));
    pages.push(p);
  }
}
const searchNames=text=>new Set([...text.matchAll(/\b(?:searchParams|query)\s*(?:\.\s*get\s*\(\s*["'`]([\w-]+)|\.\s*([\w$]+)\b|\[\s*["'`]([\w-]+))/g)].map(m=>m[1]||m[3]||(m[2]&&!/^(get|has|set|toString|entries|keys|forEach)$/.test(m[2])?m[2]:null)).filter(Boolean));

// <Route path element> trees and route objects.
function reactRouter(ctx,path,pages,unresolved){
  const text=stripJs(ctx.text(path)),map=imports(ctx,path);
  const file=name=>map.get(name)||(new RegExp('(?:function|const)\\s+'+name+'\\b').test(text)?path:null);
  // A route with children only frames them (its element is their layout); a leaf or index route is a page.
  const add=(route,name,layout)=>{
    if(/\*/.test(route))return;
    const target=file(name);
    if(!target){unresolved.push({handler:path,action:name,reason:'component '+name+' is not imported from a local file'});return}
    const p=page(ctx,route.replace(/\/+/g,'/').replace(/(.)\/$/,'$1'),target);
    p.layout=layout&&file(layout)||null;
    p.query=searchNames(ctx.text(target));
    pages.push(p);
  };
  const stack=[];
  for(const m of text.matchAll(/<Route\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*?)(\/?)>|<\/Route>/g)){
    if(m[0]==='</Route>'){stack.pop();continue}
    const attrs=m[1],own=/\bpath\s*=\s*(?:["']([^"']*)["']|\{\s*["'`]([^"'`]*)["'`]\s*\})/.exec(attrs);
    const parent=stack[stack.length-1]?.path??'',layout=stack[stack.length-1]?.name;
    const value=own?(own[1]??own[2]):'';
    const full=value.startsWith('/')?value:parent.replace(/\/$/,'')+'/'+value;
    const name=/\belement\s*=\s*\{\s*<\s*([\w$.]+)/.exec(attrs)?.[1]||/\bComponent\s*=\s*\{\s*([\w$]+)/.exec(attrs)?.[1];
    if(name&&m[2]&&(own||/\bindex\b/.test(attrs)))add(full||'/',name,layout);
    if(!m[2])stack.push({path:full,name:name||layout});
  }
  for(const m of text.matchAll(/\b(?:create(?:Browser|Hash|Memory)Router|useRoutes)\s*\(\s*\[/g))objects(text,m.index+m[0].length-1,'',null,add);
}
function objects(text,open,parent,layout,add){
  let depth=0,start=-1;
  for(let i=open;i<text.length;i++){
    const c=text[i];
    if(c==='['||c==='{'||c==='('){if(c==='{'&&depth===1)start=i;depth++}
    else if(c===']'||c==='}'||c===')'){
      depth--;
      if(c==='}'&&depth===1&&start>=0){route(text,start,i,parent,layout,add);start=-1}
      if(depth===0)return;
    }
  }
}
function route(text,start,end,parent,layout,add){
  const body=text.slice(start,end+1);
  // Keys at the object's own level only.
  let flat='',d=0;
  for(const c of body){
    if('[{('.includes(c)){d++;flat+=d<=2?c:' ';continue}
    if(']})'.includes(c)){flat+=d<=2?c:' ';d--;continue}
    flat+=d===1?c:' ';
  }
  const own=/\bpath\s*:\s*["'`]([^"'`]*)["'`]/.exec(flat)?.[1];
  const full=own===undefined?parent:own.startsWith('/')?own:parent.replace(/\/$/,'')+'/'+own;
  const name=/\belement\s*:\s*<\s*([\w$.]+)/.exec(flat)?.[1]||/\bComponent\s*:\s*([\w$]+)/.exec(flat)?.[1];
  const kids=/\bchildren\s*:\s*\[/.exec(flat);
  if(name&&!kids&&(own!==undefined||/\bindex\s*:\s*true/.test(flat)))add(full||'/',name,layout);
  if(kids)objects(text,start+kids.index+kids[0].length-1,full,name||layout,add);
}

// app.get('/path', ...) that renders a view or sends an HTML file.
function express(ctx,path,pages){
  const text=stripJs(ctx.text(path));
  for(const m of text.matchAll(/\b[\w$]+\s*\.\s*get\s*\(\s*["'`](\/[^"'`]*)["'`]\s*,([\s\S]*?)(?=\n\s*[\w$]+\s*\.\s*(?:get|post|put|delete|use|listen|patch)\s*\(|$)/g)){
    const view=/\bres\s*\.\s*render\s*\(\s*["'`]([^"'`]+)["'`]/.exec(m[2])?.[1];
    const file=/\bsendFile\s*\([^)]*?["'`]([^"'`]+\.html?)["'`]/.exec(m[2])?.[1];
    let template;
    if(view)template=['.html','.htm'].map(e=>ctx.find('views/'+view+e,path)).find(Boolean);
    if(file)template=ctx.has(normal(dirOf(path)+file.replace(/^\//,'')))||ctx.find(file.replace(/^[./]+/,''),path);
    if(!template||/\*/.test(m[1]))continue;
    pages.push(page(ctx,m[1],template,[path]));
  }
}
// Full HTML documents under a served folder (public, static, www, site, wwwroot).
function staticHtml(ctx,pages,unresolved){
  const claimed=new Set(pages.map(p=>p.template));
  for(const path of ctx.paths){
    if(!/\.html?$/i.test(path)||claimed.has(path)||['tests','documentation'].includes(ctx.layer.get(path)))continue;
    const text=ctx.text(path);
    if(!/<html\b|<!doctype\s+html/i.test(text)){unresolved.push({template:path,reason:'HTML fragment with no route in the product source'});continue}
    const m=/(?:^|\/)(?:public|static|www|site|wwwroot)\/(.*)$/.exec(path);
    if(!m){unresolved.push({template:path,reason:'no route serves this file'});continue}
    pages.push(page(ctx,'/'+m[1].replace(/(^|\/)index\.html?$/i,'').replace(/\/$/,''),path));
  }
}
