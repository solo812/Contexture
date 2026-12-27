// ASP.NET Core MVC and Razor Pages: routes, actions and the Razor templates they render, read statically.
import {args,classes,close,constants,evaluate,lex,parseAttributes} from './csharp.mjs';
import {words} from './text.mjs';
import {branches,fieldTypes,injected,merge,methodSpan,typeIndex,uses} from './handlers.mjs';

const verbs={HttpGet:'GET',HttpPost:'POST',HttpPut:'PUT',HttpDelete:'DELETE',HttpPatch:'PATCH',HttpHead:'HEAD',HttpOptions:'OPTIONS'};
const simple=/^(string|int|long|short|byte|Guid|bool|DateTime|DateOnly|DateTimeOffset|decimal|double|float|uint|ulong)\??$/;
const dirOf=p=>p.slice(0,p.lastIndexOf('/')+1);
const strip=text=>text.replace(/@\*[\s\S]*?\*@/g,'').replace(/<!--[\s\S]*?-->/g,'');

// Razor template references: partial views, view components and scripts.
export function razorRefs(ctx,path,text=ctx.text(path)){
  const body=strip(text),partials=[],scripts=[],components=[];
  const add=(list,value)=>value&&!list.includes(value)&&value!==path&&list.push(value);
  for(const m of body.matchAll(/(?:\bPartial(?:Async)?|RenderPartial(?:Async)?)\s*\(\s*"([^"@{]+)"|<partial\b[^>]*?\bname\s*=\s*"([^"@{]+)"/g))
    add(partials,partialPath(ctx,m[1]||m[2],path));
  for(const m of body.matchAll(/Component\.InvokeAsync\s*\(\s*(?:"(\w+)"|nameof\(\s*(\w+)\s*\))|<vc:([\w-]+)/g)){
    const name=m[1]||m[2]?.replace(/ViewComponent$/,'')||m[3].replace(/(^|-)(\w)/g,(_,__,c)=>c.toUpperCase());
    for(const p of ctx.aspnet?.component(name)||[])add(components,p);
  }
  for(const m of body.matchAll(/<script\b[^>]*?\bsrc\s*=\s*"([^"@{]+)"/g))add(scripts,assetPath(ctx,m[1],path));
  return {partials:[...partials,...components],scripts};
}
// "~/x" and "/x" are served from the app's content or web root; match on the path suffix nearest the template.
export function assetPath(ctx,url,from){
  if(/^(https?:)?\/\//i.test(url))return;
  const clean=url.split(/[?#]/)[0].replace(/^~?\//,'');
  if(!/\.[mc]?[jt]sx?$/i.test(clean))return;
  if(!url.startsWith('/')&&!url.startsWith('~'))return ctx.has(normal(dirOf(from)+clean));
  return ctx.find('wwwroot/'+clean,from)||ctx.findLoose(clean,from);
}
const normal=p=>{const out=[];for(const s of p.split('/')){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s)}return out.join('/')};
function partialPath(ctx,name,from){
  const file=/\.cshtml$/i.test(name)?name:name+'.cshtml';
  if(/^~?\//.test(name))return ctx.findLoose(file,from);
  if(name.includes('/'))return ctx.has(normal(dirOf(from)+file))||ctx.find(file,from);
  const area=/(?:^|\/)Areas\/([^/]+)\//.exec(from)?.[1];
  return ctx.has(dirOf(from)+file)||(area&&ctx.find('Areas/'+area+'/Views/Shared/'+file,from))||
    ctx.find('Views/Shared/'+file,from)||ctx.find('Pages/Shared/'+file,from)||ctx.find('Pages/'+file,from);
}
// Layout path of a template: its own Layout = "..." or the nearest _ViewStart.
export function razorLayout(ctx,path){
  let set=/\bLayout\s*=\s*(null|"([^"]+)")/.exec(strip(ctx.text(path)));
  for(let dir=dirOf(path);!set&&dir;dir=dirOf(dir.slice(0,-1))){
    const start=ctx.has(dir+'_ViewStart.cshtml');
    if(start)set=/\bLayout\s*=\s*(null|"([^"]+)")/.exec(strip(ctx.text(start)));
  }
  if(!set||!set[2])return null;
  return partialPath(ctx,set[2],path)||null;
}
export function razorTitle(text){
  const body=strip(text);
  const set=/(?:ViewData\s*\[\s*"Title"\s*\]|ViewBag\.Title)\s*=\s*"([^"]+)"\s*;/.exec(body);
  if(set)return set[1];
  for(const re of [/<title>([^<@]+)<\/title>/i,/<h1\b[^>]*>([^<@]+)<\/h1>/i]){
    const m=re.exec(body);
    if(m&&m[1].trim())return m[1].replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  }
}

// Read every controller, action and route. Returns pages before files and tabs are worked out.
export function aspnet(ctx){
  const sources=ctx.paths.filter(p=>/\.cs$/i.test(p)&&ctx.layer.get(p)!=='tests');
  const all=[],table=new Map(),lexed=new Map(),routes=[],formats={area:[],plain:[]};
  for(const path of sources){
    const raw=ctx.text(path);
    if(!/Controller|ViewComponent|ViewLocationFormats|const\s+string|static\s+(readonly\s+)?string\s|\.\s*Map\w*\s*[<(]|\bEndpoint\w*\s*[<{]|\bEndpointWithoutRequest\b|\bvoid\s+Configure\s*\(\s*\)/.test(raw))continue;
    const lx=lex(raw);lexed.set(path,lx);
    const list=classes(path,lx);all.push(...list);
    constants(path,lx,list,table);
  }
  for(const [path,lx] of lexed){
    for(const m of lx.code.matchAll(/\b(Area)?ViewLocationFormats\s*\.\s*(?:Add|Insert)\s*\(([^;]*)\)\s*;/g)){
      const value=args(m[2]).map(a=>evaluate(a,lx,table,'')).find(v=>typeof v==='string'&&v.includes('{0}'));
      if(value)(m[1]?formats.area:formats.plain).push(value);
    }
    for(const m of lx.code.matchAll(/\.\s*Map(Area)?ControllerRoute\s*\(|\.\s*MapDefaultControllerRoute\s*\(/g)){
      const open=m.index+m[0].length-1,shut=close(lx.code,open);
      routes.push(conventional(m[0].includes('Default')?[]:args(lx.code.slice(open+1,shut)),!!m[1],m[0].includes('Default'),lx,table,path,m.index));
    }
  }
  const byName=new Map();
  for(const cls of all)(byName.get(cls.name)||byName.set(cls.name,[]).get(cls.name)).push(cls);
  const chain=cls=>{
    const out=[cls],seen=new Set([cls.name]);
    for(let i=0;i<out.length;i++)for(const base of out[i].bases){
      if(seen.has(base))continue;seen.add(base);
      const found=byName.get(base);
      if(found)out.push(...found.filter(c=>c.namespace===cls.namespace).concat(found.filter(c=>c.namespace!==cls.namespace)).slice(0,1).flatMap(c=>byName.get(c.name).filter(p=>p.namespace===c.namespace)));
    }
    return out;
  };
  const isController=cls=>{
    if(/\babstract\b/.test(cls.modifiers.split(/[;}\]]/).pop())||cls.attributes.some(a=>a.name==='NonController'))return false;
    return /Controller$/.test(cls.name)||chain(cls).some(c=>c.attributes.some(a=>a.name==='Controller')||c.bases.some(b=>/^(Controller|ControllerBase)$/.test(b)));
  };
  // Merge partial classes.
  const merged=new Map();
  for(const cls of all){
    if(!/class\b/.test(cls.header))continue;
    const key=cls.namespace+'.'+cls.name;
    const item=merged.get(key)||merged.set(key,{name:cls.name,namespace:cls.namespace,parts:[]}).get(key);
    item.parts.push(cls);
  }
  const components=new Map();
  for(const item of merged.values())if(item.parts.some(c=>/ViewComponent$/.test(c.name)||c.bases.includes('ViewComponent')))components.set(item.name.replace(/ViewComponent$/,''),item);
  const owners=parts=>[...new Set(parts.flatMap(p=>chain(p).map(c=>c.name)))];
  const say=(x,owner)=>x==null?undefined:evaluate(x,lexed.get(owner.path),table,owners([owner]));

  const views=(call,ctl,actionName)=>{
    const {args:list,owner,method}=call;
    let name;
    if(!list.length)name=actionName;
    else{
      name=say(list[0],owner);
      if(name===undefined){
        const first=list[0];
        const stringParam=new RegExp('\\bstring\\??\\s+'+first.replace(/\W/g,'')+'\\b').test(method.params);
        if(list.length>1||/^\u0001/.test(first)||stringParam)return {error:'view name is not a constant'};
        name=actionName;
      }
    }
    const path=resolveView(ctx,name,owner.path,ctl.area,ctl.name,formats);
    return path?{path}:{error:'view '+name+' was not found'};
  };
  ctx.aspnet={component(name){
    const item=components.get(name);if(!item)return [];
    const out=item.parts.map(p=>p.path);
    for(const part of item.parts)for(const m of part.methods)for(const call of viewCalls(m,part)){
      const n=call.args.length?say(call.args[0],part):'Default';
      const hit=n&&(/\//.test(n)?ctx.find(n.replace(/^~?\//,''),part.path):ctx.find('Components/'+name+'/'+n+'.cshtml',part.path));
      if(hit&&!out.includes(hit))out.push(hit);
    }
    if(out.length===item.parts.length){const d=ctx.find('Components/'+name+'/Default.cshtml',item.parts[0].path);if(d)out.push(d)}
    return out;
  }};

  const controllers=[],unresolved=[];
  for(const item of merged.values()){
    const head=item.parts.find(isController);
    if(!head||!item.parts.every(p=>!/\babstract\b/.test(p.modifiers.split(/[;}\]]/).pop())))continue;
    // Base controllers lend their attributes and public actions; the nearest declaration wins.
    const family=[...new Set(item.parts.flatMap(chain))];
    const attrs=family.flatMap(c=>c.attributes.map(a=>({...a,owner:c})));
    const routed=family.find(c=>c.attributes.some(a=>a.name==='Route'));
    const area=attrs.find(a=>a.name==='Area');
    const named=attrs.find(a=>a.name==='ControllerName');
    const ctl={name:(named&&say(named.args[0],named.owner))||item.name.replace(/Controller$/,''),area:area?say(area.args[0],area.owner)||'':'',
      family,prefixes:routed?routed.attributes.filter(a=>a.name==='Route').map(a=>say(a.args[0],routed)).filter(v=>v!==undefined):[],actions:[],item};
    const seen=new Set();
    for(const part of family)for(const m of part.methods){
      if(!m.public||m.static||/\boverride\b/.test(m.modifiers)||m.attributes.some(a=>a.name==='NonAction'))continue;
      if(!item.parts.includes(part)&&seen.has(m.name))continue;
      seen.add(m.name);
      const named=m.attributes.find(a=>a.name==='ActionName');
      const name=(named&&say(named.args[0],part))||m.name.replace(/Async$/,'');
      const verbList=[],templates=[];
      for(const a of m.attributes){
        if(verbs[a.name]){verbList.push(verbs[a.name]);const t=a.args.find(x=>!/^\w+\s*=/.test(x));if(t!==undefined){const v=say(t,part);if(v!==undefined)templates.push({verb:verbs[a.name],t:v});else templates.push({verb:verbs[a.name],error:true})}}
        if(a.name==='AcceptVerbs')verbList.push(...a.args.map(x=>(say(x,part)||'').toUpperCase()));
        if(a.name==='Route'){const v=say(a.args[0],part);templates.push(v===undefined?{error:true}:{t:v})}
      }
      const get=!verbList.length||verbList.includes('GET');
      ctl.actions.push({name,method:m,part,get,templates,calls:[...viewCalls(m,part),...helperCalls(m,family)]});
    }
    controllers.push(ctl);
  }
  const loaders=new Map(),rendered=new Map();
  const pages=[];
  for(const ctl of controllers)for(const action of ctl.actions){
    const found=action.calls.map(c=>({...c,...views(c,ctl,action.name)}));
    for(const c of found)if(c.path&&rendered.get(c.path)!=='get')rendered.set(c.path,action.get?'get':'post');
    if(!action.get)continue;
    const full=found.filter(c=>c.kind==='View'),parts=found.filter(c=>c.kind==='PartialView');
    const main=full.filter(c=>c.path&&!c.failure);
    const where={handler:action.part.path,action:ctl.name+'.'+action.name};
    if(!full.length){
      const ok=parts.filter(c=>c.path);
      const key=ctl.name.toLowerCase()+'/'+action.name.toLowerCase();
      if(ok.length)(loaders.get(key)||loaders.set(key,[]).get(key)).push({templates:ok.map(c=>c.path),handler:action.part.path,area:ctl.area,action,ctl});
      continue;
    }
    const ok=main.length?main:full.filter(c=>c.path);
    if(!ok.length){unresolved.push({...where,reason:full[0].error});continue}
    const template=(ok.find(c=>c.path.toLowerCase().endsWith('/'+action.name.toLowerCase()+'.cshtml'))||ok[ok.length-1]).path;
    const route=routeOf(ctl,action,routes,say);
    if(route.error){unresolved.push({...where,template,reason:route.error});continue}
    const handlers=[...new Set([action.part.path,...action.calls.map(c=>c.owner.path)])];
    // The helpers that render the chosen view are part of the action.
    const helpers=found.filter(c=>c.path===template&&c.method!==action.method).map(c=>({method:c.method,part:c.owner}));
    for(const path of route.paths)pages.push({route:path,aliases:route.aliases||[],template,action,ctl,handlers,helpers});
  }
  for(const name of components.keys())for(const p of ctx.aspnet.component(name))if(/\.cshtml$/i.test(p))rendered.set(p,'get');
  // Query names each page reads.
  for(const page of pages){
    const {action}=page,query=new Set();
    const routeParams=new Set([...page.route.matchAll(/:(\w+)/g)].map(m=>m[1].toLowerCase()));
    for(const p of args(action.method.params,true)){
      const attrs=/^\s*\[([^\]]*)\]/.exec(p)?.[1]||'';
      const m=/([\w.<>?\[\]]+)\s+(\w+)\s*(?:=.*)?$/.exec(p.replace(/^\s*(\[[^\]]*\]\s*)+/,''));
      if(!m)continue;
      const parsed=parseAttributes(attrs);
      const fq=parsed.find(a=>a.name==='FromQuery');
      const nameArg=fq?.args.find(a=>/^Name\s*=/.test(a));
      if(nameArg){const v=say(nameArg.replace(/^Name\s*=\s*/,''),action.part);if(v)query.add(v)}
      else if((fq||!parsed.length)&&simple.test(m[1])&&!routeParams.has(m[2].toLowerCase()))query.add(m[2]);
    }
    const lx=lexed.get(action.part.path);
    for(const m of action.method.body.matchAll(/\bQuery\s*(?:\[\s*|\.\s*(?:TryGetValue|ContainsKey)\s*\(\s*)\u0001(\d+)\u0002/g))query.add(lx.strings[+m[1]]);
    page.query=query;
  }
  // Server code of each page: line spans and the app types it uses. Types nearly every page uses say nothing.
  const types=typeIndex(ctx),services=new Map();
  const serviceMap=ctl=>{
    if(!services.has(ctl)){
      const family=ctl.family,map=injected(family);
      for(const part of family)for(const [k,v] of fieldTypes(lexed.get(part.path).code,family))if(!map.has(k))map.set(k,v);
      services.set(ctl,map);
    }
    return services.get(ctl);
  };
  const callsOf=(ctl,code)=>uses(code.join('\n'),serviceMap(ctl),types,ctl.item.namespace,new Set(ctl.family.map(p=>p.path)));
  const span=({method,part})=>methodSpan(ctx,lexed.get(part.path),part.path,method);
  // When several actions render one template, the action named after it owns the template's fragments and tabs.
  const named=new Set(pages.filter(p=>p.template.toLowerCase().endsWith('/'+p.action.name.toLowerCase()+'.cshtml')).map(p=>p.template));
  const built=pages.map(p=>{
    const own=!named.has(p.template)||p.template.toLowerCase().endsWith('/'+p.action.name.toLowerCase()+'.cshtml');
    const fragments=own?loaderFor(ctx,p,loaders):[];
    const pieces=[{method:p.action.method,part:p.action.part},...p.helpers,...fragments.map(l=>({method:l.action.method,part:l.action.part}))];
    const reach=[...pieces];
    for(const piece of pieces)for(const m of piece.method.body.matchAll(/(?<![\w.])(\w+)\s*\(/g))
      for(const part of p.ctl.family)for(const method of part.methods)if(method.name===m[1]&&!method.public&&!reach.some(r=>r.method===method))reach.push({method,part});
    return {route:p.route,aliases:p.aliases,template:p.template,handlers:p.handlers,query:p.query,loaders:fragments,
      own,controller:{name:p.ctl.name,area:p.ctl.area},
      title:razorTitle(ctx.text(p.template))||nameTitle(p.action.name,p.ctl.name),
      handler:merge(pieces.map(span)),calls:callsOf(p.ctl,pieces.map(x=>x.method.body)),
      branch:value=>{const b=branches(ctx,lexed,reach,p.ctl.family,value);return {handler:b.spans,calls:b.code.length?callsOf(p.ctl,b.code):[]}}};
  });
  const count=new Map();
  for(const p of built)for(const c of p.calls)count.set(c,(count.get(c)||0)+1);
  const common=new Set([...count].filter(([,n])=>n>Math.max(8,built.length*0.15)).map(([c])=>c));
  for(const p of built)p.calls=p.calls.filter(c=>!common.has(c));
  // A literal "/Controller/Action" in a tab's markup or script names the action that fills it.
  const byController=new Map();
  for(const ctl of controllers)(byController.get(ctl.name.toLowerCase())||byController.set(ctl.name.toLowerCase(),[]).get(ctl.name.toLowerCase())).push(ctl);
  ctx.aspnet.common=common;
  // Only addresses that load content count: data-*-url/src/remote/endpoint attributes and fetch or load calls.
  ctx.aspnet.endpoints=text=>{
    const handler=[],templates=[],calls=[];
    const sources=[...text.matchAll(/\bdata-[\w-]*(?:url|src|remote|endpoint|source)\s*=\s*"([^"]*)"|\b(?:fetch|load|get|getJSON)\s*\(\s*([`'"][^`'"]*[`'"])/gi)].map(m=>m[1]??m[2]).join('\n');
    for(const m of sources.matchAll(/\/(\w+)\/(\w+)(?=["'`?#/\s)]|$)/g)){
      const list=(byController.get(m[1].toLowerCase())||[]).flatMap(ctl=>ctl.actions.filter(a=>a.get&&a.name.toLowerCase()===m[2].toLowerCase()).map(a=>({ctl,a})));
      if(list.length!==1)continue;
      const {ctl,a}=list[0];
      handler.push(span({method:a.method,part:a.part}));
      for(const c of a.calls){const v=views(c,ctl,a.name);if(v.path)templates.push(v.path)}
      calls.push(...callsOf(ctl,[a.method.body]).filter(c=>!common.has(c)));
    }
    return {handler:merge(handler),templates:[...new Set(templates)],calls:[...new Set(calls)]};
  };
  const razor=razorPages(ctx);
  return {pages:built,unresolved,rendered,razorPages:razor,actions:serverActions({controllers,routes,say,lexed,table,merged,owners,razor,chain})};
}

// Every address a browser can call: controller actions of any verb, minimal API Map calls
// (with literal MapGroup prefixes), FastEndpoints endpoints and Razor Pages.
// Each action keeps its controller and action name so tag helpers can name it.
function serverActions({controllers,routes,say,lexed,table,merged,owners,razor,chain}){
  const out=[];
  for(const ctl of controllers)for(const action of ctl.actions)
    for(const r of actionRoutes(ctl,action,routes,say))out.push({...r,path:action.part.path,controller:ctl.name,action:action.name,area:ctl.area});
  const byPath=new Map();
  for(const item of merged.values())for(const part of item.parts)(byPath.get(part.path)||byPath.set(part.path,[]).get(part.path)).push(part);
  for(const [path,lx] of lexed)if(/\.\s*Map\w*\s*[<(]/.test(lx.code))out.push(...minimalApis(path,lx,table,byPath.get(path)||[],owners));
  for(const item of merged.values()){
    // FastEndpoints, also through an app's own base endpoint.
    const part=item.parts.find(p=>p.methods.some(m=>m.name==='Configure')&&!/\babstract\b/.test(p.modifiers.split(/[;}\]]/).pop())&&
      chain(p).some(c=>c.bases.some(b=>/^(Endpoint|EndpointWithoutRequest|EndpointWithMapping|Req|NoReq)$/.test(b))));
    if(part)out.push(...fastEndpoint(part,say));
  }
  for(const page of razor)out.push({route:page.route,methods:page.methods,path:page.handlers[0]||page.template});
  return out;
}
const anyVerb=['*'];
function actionRoutes(ctl,action,routes,say){
  const {method,part,templates}=action;
  if(templates.some(t=>t.error))return [];
  const listed=[...new Set(method.attributes.flatMap(a=>verbs[a.name]?[verbs[a.name]]:
    a.name==='AcceptVerbs'?a.args.map(x=>(say(x,part)||'').toUpperCase()).filter(v=>/^[A-Z]+$/.test(v)):[]))];
  const any=listed.length?listed.sort():anyVerb;
  if(!(ctl.prefixes.length||method.attributes.some(a=>(verbs[a.name]||a.name==='Route')&&a.args.length))){
    const found=routeOf(ctl,action,routes,say);
    return found.error?[]:found.paths.map(route=>({route,methods:any}));
  }
  const out=[];
  for(const prefix of ctl.prefixes.length?ctl.prefixes:[''])for(const t of templates.length?templates:[{t:''}]){
    const full=/^~?\//.test(t.t)?t.t.replace(/^~?\//,''):[prefix,t.t].filter(Boolean).join('/');
    const text=full.replace(/\[area\]/gi,ctl.area).replace(/\[controller\]/gi,ctl.name).replace(/\[action\]/gi,action.name);
    out.push({route:render(segments(text),{},()=>true,{},true),methods:t.verb?[t.verb]:any});
  }
  return out;
}
const mapVerbs={Get:'GET',Post:'POST',Put:'PUT',Delete:'DELETE',Patch:'PATCH'};
// Names whose first argument is a route even without a leading slash.
const mapNames=/^(Get|Post|Put|Delete|Patch|Methods|Hub|HealthChecks|Fallback|)$/;
function minimalApis(path,lx,table,parts,owners){
  const {code}=lx,out=[],groups=new Map();
  const owner=at=>{const c=parts.filter(p=>p.start<at&&p.end>at).sort((a,b)=>b.start-a.start)[0];return c?owners([c]):''};
  const value=(expr,at)=>expr==null?undefined:evaluate(expr,lx,table,owner(at));
  // The literal prefix a receiver adds, '' for none, undefined when a MapGroup prefix is not a constant.
  const prefixOf=dot=>{
    let i=dot;while(i>0&&/\s/.test(code[i-1]))i--;
    if(code[i-1]===')'){
      const open=opening(code,i-1);if(open<0)return '';
      const call=/\.\s*(\w+)\s*(?:<[^<>()]*>)?\s*$/.exec(code.slice(Math.max(0,open-200),open));
      if(!call)return '';
      const callDot=open-call[0].length;
      const before=prefixOf(callDot);
      if(call[1]!=='MapGroup')return before;
      const own=value(args(code.slice(open+1,i-1))[0],open);
      return before===undefined||own===undefined?undefined:join(before,own);
    }
    const name=/(\w+)$/.exec(code.slice(Math.max(0,i-80),i))?.[1];
    return name&&groups.has(name)?groups.get(name):'';
  };
  const calls=[...code.matchAll(/\.\s*Map(\w*)\s*(?:<[^<>()]*>)?\s*\(/g)];
  for(const m of calls){
    const open=m.index+m[0].length-1,shut=close(code,open);if(shut<0)continue;
    if(m[1]==='Group'){
      const assigned=/\b(\w+)\s*=\s*[\w.\s]*$/.exec(code.slice(Math.max(0,m.index-200),m.index));
      if(assigned&&!/[;{}]/.test(code.slice(m.index-assigned[0].length,m.index))){
        const own=value(args(code.slice(open+1,shut))[0],open),before=prefixOf(m.index);
        groups.set(assigned[1],own===undefined||before===undefined?undefined:join(before,own));
      }
      continue;
    }
    if(/^(ControllerRoute|AreaControllerRoute|DefaultControllerRoute|Controllers|RazorPages|StaticAssets|When|FallbackTo\w*)$/.test(m[1]))continue;
    const list=args(code.slice(open+1,shut)),pattern=value(list[0],open);
    if(typeof pattern!=='string'||!(pattern.startsWith('/')||mapNames.test(m[1])&&/^[\w{}\/:*?.=~-]*$/.test(pattern)))continue;
    const prefix=prefixOf(m.index);if(prefix===undefined)continue;
    let methods=mapVerbs[m[1]]?[mapVerbs[m[1]]]:anyVerb;
    if(m[1]==='Methods'){const named=[...(list[1]||'').matchAll(/\u0001(\d+)\u0002/g)].map(x=>lx.strings[+x[1]].toUpperCase()).filter(v=>/^[A-Z]+$/.test(v));if(named.length)methods=[...new Set(named)].sort()}
    out.push({route:render(segments(join(prefix,pattern)),{},()=>true,{},true),methods,path});
  }
  return out;
}
const join=(a,b)=>[a,b].map(s=>s.replace(/^~?\/+|\/+$/g,'')).filter(Boolean).join('/');
function opening(code,shut){
  const pair={')':'(','}':'{',']':'['}[code[shut]];let depth=0;
  for(let i=shut;i>=0;i--){const c=code[i];if(c===code[shut])depth++;else if(c===pair&&--depth===0)return i}
  return -1;
}
// FastEndpoints: Get("/route"), Post(...), Routes(...) and Verbs(...) inside Configure().
function fastEndpoint(part,say){
  const body=part.methods.find(m=>m.name==='Configure').body,routes=[],methods=new Set();
  const strings=expr=>{
    const v=say(expr,part);if(typeof v==='string')return [v];
    const call=/^[\w.]+\s*(?:<[^<>]*>)?\s*\(([\s\S]*)\)$/.exec(expr.trim());
    return call?args(call[1]).flatMap(strings):[];
  };
  for(const m of body.matchAll(/(?<![\w.])(Get|Post|Put|Delete|Patch|Routes|Verbs)\s*\(/g)){
    const open=m.index+m[0].length-1,shut=close(body,open);if(shut<0)continue;
    const list=args(body.slice(open+1,shut));
    if(m[1]==='Verbs'){for(const a of list){const v=(say(a,part)||/\.(\w+)$/.exec(a)?.[1]||'').toUpperCase();if(/^[A-Z]+$/.test(v))methods.add(v)}continue}
    if(m[1]!=='Routes')methods.add(m[1].toUpperCase());
    routes.push(...list.flatMap(strings).filter(r=>/^\/?[\w{}\/:*?.=~-]*$/.test(r)));
  }
  const list=methods.size?[...methods].sort():anyVerb;
  return [...new Set(routes)].map(r=>({route:render(segments(r),{},()=>true,{},true),methods:list,path:part.path}));
}

function viewCalls(method,owner){
  const out=[],catches=[];
  for(const m of method.body.matchAll(/\bcatch\b\s*(?:\([^)]*\))?\s*(?:when\s*\([^)]*\)\s*)?\{/g)){const open=m.index+m[0].length-1;catches.push([open,close(method.body,open)])}
  for(const m of method.body.matchAll(/(?<![\w.])(?:(?:this|base)\.)?(PartialView|View)\s*\(/g)){
    const open=m.index+m[0].length-1,shut=close(method.body,open);
    if(shut>0)out.push({kind:m[1],args:args(method.body.slice(open+1,shut)),owner,method,failure:catches.some(([s,e])=>m.index>s&&m.index<e)});
  }
  return out;
}
// One hop into the same controller: private helpers that render the view, and another
// action whose result this one returns, such as Overdue() => ControlCenter(overdueOnly: true).
const givesResult=/\b(?:I?ActionResult|ViewResult|PartialViewResult)\b/;
// An action with a view or another kind of result of its own is not a second name for that page.
const otherResult=/\breturn\s+(?:await\s+)?(?:this\.)?(?:File|PhysicalFile|Json|Content|Ok|StatusCode)\s*\(/;
function helperCalls(method,family,actions=true){
  const out=[];
  if(actions){
    out.push(...helperCalls(method,family,false));
    if(out.length||viewCalls(method).length||otherResult.test(method.body))return out;
  }
  for(const m of method.body.matchAll(/(?<![\w.])(\w+)\s*\(/g)){
    if(m[1]==='View'||m[1]==='PartialView')continue;
    const before=method.body.slice(Math.max(0,m.index-60),m.index);
    if(/\bnew\s+$/.test(before)||actions&&!/(?:\breturn|=>|^)\s*(?:await\s+)?$/.test(before))continue;
    for(const p of family)for(const h of p.methods){
      if(h.name!==m[1]||h===method||out.some(c=>c.method===h))continue;
      if(!h.public){if(!actions)out.push(...viewCalls(h,p))}
      // The other action can use a helper of its own.
      else if(actions&&h.name!==method.name&&givesResult.test(h.returns))out.push(...viewCalls(h,p),...helperCalls(h,family,false));
    }
  }
  return out;
}

export function resolveView(ctx,name,from,area,controller,formats){
  if(/\.cshtml$/i.test(name)&&/\//.test(name))return ctx.findLoose(name,from);
  const fill=f=>f.replace(/\{0\}/g,name).replace(/\{1\}/g,controller).replace(/\{2\}/g,area).replace(/^~?\//,'');
  const list=[...(area?['/Areas/{2}/Views/{1}/{0}.cshtml','/Areas/{2}/Views/Shared/{0}.cshtml',...formats.area]:[]),
    '/Views/{1}/{0}.cshtml','/Views/Shared/{0}.cshtml',...formats.plain,'/Pages/Shared/{0}.cshtml'];
  for(const f of list){const hit=ctx.find(fill(f),from);if(hit)return hit}
  return ctx.has(dirOf(from)+'Views/'+name+'.cshtml')||ctx.has(dirOf(from)+name+'.cshtml');
}

// A conventional route: pattern, defaults and the area it is limited to.
function conventional(list,isArea,isDefault,lx,table,path,at){
  if(isDefault)return {pattern:'{controller=Home}/{action=Index}/{id?}',defaults:{},order:[path,at]};
  const named={},positional=[];
  for(const a of list){const m=/^(\w+)\s*:\s*([\s\S]+)$/.exec(a);if(m)named[m[1]]=m[2];else positional.push(a)}
  const order=isArea?['name','areaName','pattern','defaults']:['name','pattern','defaults'];
  order.forEach((k,i)=>{if(named[k]===undefined&&positional[i]!==undefined)named[k]=positional[i]});
  const value=x=>x==null?undefined:evaluate(x,lx,table,'');
  const defaults={};
  const obj=named.defaults&&/^new\s*(?:\w+\s*)?\{([\s\S]*)\}$/.exec(named.defaults.trim());
  for(const kv of obj?args(obj[1]):[]){const [k,v]=kv.split(/=(.*)/s);const val=value(v?.trim());if(val!==undefined)defaults[k.trim().toLowerCase()]=val}
  if(isArea)defaults.area=value(named.areaName);
  return {pattern:value(named.pattern),defaults,order:[path,at]};
}
function segments(template){
  return template.split('/').filter(Boolean).map(s=>{
    const m=/^\{(\*{0,2})([\w]+)(?::[^=?}]*(?:\([^)]*\))?[^=?}]*)*(?:=([^?}]*))?(\?)?\}$/.exec(s);
    return m?{param:m[2],dflt:m[3],optional:!!m[4],rest:!!m[1]}:{literal:s};
  });
}
const lower=v=>(v||'').toLowerCase();
function routeOf(ctl,action,routes,say){
  const templates=action.templates;
  if(templates.some(t=>t.error))return {error:'route template is not a constant'};
  const attributeRouted=ctl.prefixes.length||action.method.attributes.some(a=>(verbs[a.name]||a.name==='Route')&&a.args.length);
  const takes=name=>new RegExp('\\b'+name+'\\s*(=|,|$)','i').test(action.method.params.split(',').map(p=>p.trim().split(/\s+/).pop()).join(','));
  if(attributeRouted){
    // Every GET template is its own address of the same page.
    const own=templates.filter(t=>!t.verb||t.verb==='GET').map(t=>t.t);
    const paths=new Set();
    for(const prefix of ctl.prefixes.length?ctl.prefixes:[''])for(const t of own.length?own:['']){
      const full=/^~?\//.test(t)?t.replace(/^~?\//,''):[prefix,t].filter(Boolean).join('/');
      const text=full.replace(/\[area\]/gi,ctl.area).replace(/\[controller\]/gi,ctl.name).replace(/\[action\]/gi,action.name);
      paths.add(render(segments(text),{},()=>true));
    }
    return {paths:[...paths]};
  }
  const values={area:ctl.area,controller:ctl.name,action:action.name};
  for(const r of routes.slice().sort((a,b)=>a.order[0]<b.order[0]?-1:a.order[0]>b.order[0]?1:a.order[1]-b.order[1])){
    if(!r.pattern)continue;
    const segs=segments(r.pattern),params=new Map(segs.filter(s=>s.param).map(s=>[s.param.toLowerCase(),s]));
    const fits=key=>params.has(key)?(key!=='area'||values.area):lower(r.defaults[key])===lower(values[key]);
    if(!['area','controller','action'].every(fits))continue;
    return {paths:[render(segs,values,takes,r.defaults)],aliases:spelled(segs,values,takes,r.defaults)};
  }
  return {error:'no route reaches this action'};
}
// Path in the contract's grammar. Trailing segments equal to their defaults are left out, as URL generation does.
// An action keeps a catch-all as `*`, the grammar's rest of the address.
function render(segs,values,takes=()=>false,defaults={},action=false){
  const out=segs.map(s=>{
    if(s.literal)return {text:s.literal};
    if(action&&s.rest)return {text:'*'};
    const key=s.param.toLowerCase();
    if(key in values&&['area','controller','action'].includes(key))return {text:values[key],dflt:lower(s.dflt??defaults[key])===lower(values[key])};
    return {text:':'+s.param+(s.optional||s.dflt!==undefined?'?':''),optional:s.optional||s.dflt!==undefined,param:s.param};
  });
  while(out.length){
    const last=out[out.length-1];
    if(last.optional&&!(out.length>1&&!out[out.length-2].dflt&&takes(last.param)))out.pop();
    else if(last.dflt)out.pop();
    else break;
  }
  for(let i=0;i<out.length-1;i++)if(out[i].optional)out[i].text=out[i].text.replace(/\?$/,'');
  return '/'+out.map(s=>s.text).join('/');
}
// The same page with its defaults written out. "/Orders" also answers at "/Orders/Index",
// which is what a link or a typed address often says.
function spelled(segs,values,takes,defaults){
  const full=segs.map(s=>s.param&&['area','controller','action'].includes(s.param.toLowerCase())?{...s,dflt:undefined}:s);
  const named=Object.fromEntries(Object.entries(defaults).filter(([k])=>!['area','controller','action'].includes(k)));
  const short=render(segs,values,takes,defaults),out=[];
  // Drop one written-out default at a time, from the end.
  for(let last=segs.length;last>0;last--){
    const s=segs[last-1];
    if(!s.param||!['controller','action'].includes(s.param.toLowerCase()))continue;
    const path=render(full.slice(0,last),values,takes,named);
    if(path!==short&&!out.includes(path)&&path.length>short.length)out.push(path);
  }
  return out;
}
function loaderFor(ctx,page,loaders){
  const text=strip(ctx.text(page.template)),out=[];
  for(const [key,list] of loaders){
    const [c,a]=key.split('/');
    const re=new RegExp('/'+c+'/'+a+'(?![\\w-])|Url\\.Action\\(\\s*(?:"'+a+'"|nameof\\(\\s*(?:\\w+\\.)?'+a+'\\s*\\))\\s*(?:,\\s*"'+c+'"\\s*)?[,)]','i');
    if(re.test(text))for(const l of list)if(!out.some(o=>o.templates[0]===l.templates[0]))out.push(l);
  }
  return out;
}
export function nameTitle(action,controller=''){
  const generic=/^(Index|Details|Edit|Create|View|Show|List|Manage)$/i.test(action);
  if(/^Index$/i.test(action)&&controller)return words(controller);
  if(generic&&controller)return words(controller.replace(/(?<!s)s$/,'')+' '+action);
  return words(action);
}

// Razor Pages: a template whose first directive is @page.
function razorPages(ctx){
  const out=[];
  for(const path of ctx.paths){
    if(!/\.cshtml$/i.test(path)||/\/_[^/]*$/.test(path))continue;
    const text=ctx.text(path);
    const m=/^(?:\s*@(?:using|model|inject|namespace|addTagHelper|attribute)\b[^\n]*\n)*\s*@page\b[ \t]*(?:"([^"]*)")?/.exec(text);
    if(!m)continue;
    const at=path.lastIndexOf('/Pages/');
    if(at<0&&!path.startsWith('Pages/'))continue;
    const rel=path.slice(at<0?6:at+7).replace(/\.cshtml$/i,'').replace(/(^|\/)Index$/i,'');
    const area=/(?:^|\/)Areas\/([^/]+)\/Pages\//.exec(path)?.[1];
    let route=(area?area+'/':'')+rel;
    if(m[1])route=m[1].startsWith('/')?m[1].slice(1):[route,m[1]].filter(Boolean).join('/');
    const handler=ctx.has(path+'.cs');
    const query=new Set(),methods=new Set(['GET']);
    if(handler){
      const code=lex(ctx.text(handler));
      for(const g of code.code.matchAll(/\bOn(Get|Post|Put|Delete|Patch)\w*\s*\(/g))methods.add(g[1].toUpperCase());
      for(const g of code.code.matchAll(/\bOnGet(?:Async)?\s*\(([^)]*)\)/g))for(const p of args(g[1],true)){const q=/^(\w+\??)\s+(\w+)/.exec(p.trim());if(q&&simple.test(q[1]))query.add(q[2])}
      for(const g of code.code.matchAll(/SupportsGet\s*=\s*true[^\]]*\]\s*public\s+[\w?<>]+\s+(\w+)/g))query.add(g[1][0].toLowerCase()+g[1].slice(1));
    }
    out.push({route:render(segments(route),{}),template:path,handlers:handler?[handler]:[],query,methods:[...methods].sort(),
      title:razorTitle(text)||nameTitle(rel.split('/').pop()||'Index',rel.split('/').slice(-2,-1)[0]||'Home'),loaders:[]});
  }
  return out;
}
