// Host-owned development integration. No Contexture installation or packages required.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import blade from './contexture-blade.js';

const here=dirname(fileURLToPath(import.meta.url));
const read=file=>readFileSync(join(here,file),'utf8');
const sha=value=>createHash('sha256').update(value).digest('hex');
function release(base,version=JSON.parse(readFileSync(join(base,'package.json'))).version){
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid Contexture release');
  return {version,prefix:'/__contexture/'+version+'/'};
}
const types={'contexture-blade.js':'text/javascript','contexture.css':'text/css',
  'contexture-inspect.svg':'image/svg+xml','contexture-map.json':'application/json'};

// Only explicitly authored display text belongs in this file. Never project
// source reports or entire handbook records into a web-accessible directory.
export function publicMap(routes){
  const groups=new Map();
  for(const [route,entries] of Object.entries(routes)){
    try{blade.parseRoute(route)}catch(error){throw Error('Use a route template and a list of entries. '+error.message)}
    if(!Array.isArray(entries))throw Error('Use a route template and a list of entries');
    for(const entry of entries){
      if(!entry.component)continue;
      if(!/^[a-z0-9-]+$/.test(entry.component)||!entry.placement)throw Error('Provide a component key and placement');
      if(!groups.has(entry.component))groups.set(entry.component,new Map());
      const key=route+'#'+entry.placement;
      groups.get(entry.component).set(key,entry.location?entry.location+' · '+key:key);
    }
  }
  return {routes:Object.fromEntries(Object.entries(routes).map(([route,entries])=>[route,entries.map(entry=>{
    const siblings=groups.get(entry.component);
    const usages=siblings?[...siblings].filter(([key])=>key!==route+'#'+entry.placement).map(([,label])=>label):[];
    return compact(blade.normalizeEntry({...entry,usages,todos:undefined}));
  })]))};
}
// The blade fills defaults again. Leave empty values out of the download.
function compact(entry){
  return Object.fromEntries(Object.entries(entry).filter(([,value])=>
    value!==''&&value!==false&&value!==null&&!(Array.isArray(value)&&!value.length)));
}

// Records an owner marked private, or that are no longer active, never leave the guide.
function shareable(record){
  const fields=record?.fields||{};
  return !!record&&typeof record.id==='string'&&(!fields.Lifecycle||fields.Lifecycle==='Active')&&
    ![fields.Access,fields['Source access']].some(v=>/^(owner|private)$/i.test(String(v??'').trim()));
}
// Only explicitly labelled, active tasks linked to this product can leave the
// handbook. Resolve operation-only mappings without loading unrelated guides.
export function activeRecord(root,id){
  if(typeof id!=='string'||!/^(feature|operation|screen|todo|business-rule):[\w-]{1,150}$/.test(id))return null;
  const [kind,key]=id.split(':');
  const path=join(root,kind+'s',key+'.json');
  if(!lstatSync(path,{throwIfNoEntry:false})?.isFile()||realpathSync(path)!==path)return null;
  const record=JSON.parse(readFileSync(path));
  if(record.id!==id||record.kind!==kind||!Array.isArray(record.links)||!shareable(record))return null;
  return record;
}
export function belongsTo(feature,record,get){
  if(!record)return false;
  if(record.links.includes(feature.id)||feature.links.includes(record.id)||record.fields?.Scope===feature.id)return true;
  // Some screens link their operations, which in turn own the feature links.
  return record.kind==='screen'&&record.links.some(id=>/^operation:/.test(id)&&belongsTo(feature,get(id),get));
}

// The refresh saves its records and evidence in many small files.
// This file is copied into the host, so it reads them without help from the plugin.
function savedReference(root,file){
  const head=JSON.parse(readFileSync(file));
  if(head?.format!=='contexture-reference/2')return head;
  const {surface,...rest}=head,out={...rest,format:'contexture-reference/1',records:[],links:{},ruleEvidence:{},templates:{}};
  const maps={link:out.links,rule:out.ruleEvidence,template:out.templates},actions=[],pages={};
  const folder=join(root,'../../reference',basename(root));
  if(realpathSync(folder)!==folder)throw Error('Unexpected link');
  for(const name of readdirSync(folder).filter(n=>/^[a-z0-9-]+\.json$/.test(n)).sort()){
    const part=join(folder,name);
    if(!lstatSync(part).isFile())throw Error('Unexpected link');
    const [header,...rows]=JSON.parse(readFileSync(part));
    if(header?.product!==head.product)throw Error('Unexpected product');
    for(const row of rows){
      if(!Array.isArray(row))out.records.push(row);
      else if(row[0]==='action')actions.push(row[2]);
      else (row[0]==='page'?pages:maps[row[0]])[row[1]]=row[2];
    }
  }
  const order=(a,b)=>a<b?-1:a>b?1:0;
  out.records.sort((a,b)=>order(a.id,b.id));
  out.templates=Object.fromEntries(Object.entries(out.templates).sort(([a],[b])=>order(a,b)));
  if(surface)out.surface={...surface,actions:actions.sort((a,b)=>order(a.route,b.route)||order(a.path,b.path)),
    pages:Object.fromEntries(Object.entries(pages).sort(([a],[b])=>order(a,b)))};
  return out;
}

// Records a person wrote win over the refresh's generated reference.json.
// reference.json may be missing on an older host.
const folders={features:'feature',operations:'operation',screens:'screen','business-rules':'business-rule'};
export function productRecords(root,warnings=[]){
  const all=new Map(),extra=new Map(),drift=new Set(),templates=new Map();let surface=null;
  if(!lstatSync(root,{throwIfNoEntry:false})?.isDirectory())return {all,extra,drift,surface};
  if(realpathSync(root)!==root){warnings.push('Skipped the product records: '+root+' is reached through a symbolic link.');return {all,extra,drift,surface}}
  for(const [folder,kind] of Object.entries(folders)){
    const dir=join(root,folder);
    if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())continue;
    for(const file of readdirSync(dir).sort()){
      if(!/^[\w-]{1,150}\.json$/.test(file))continue;
      try{
        const record=activeRecord(root,kind+':'+file.slice(0,-5));
        if(record)all.set(record.id,record);
      }catch{warnings.push('Skipped '+folder+'/'+file+': it is not valid JSON.')}
    }
  }
  const file=join(root,'reference.json');
  if(lstatSync(file,{throwIfNoEntry:false})?.isFile()&&realpathSync(file)===file){
    const reference=savedReference(root,file);
    if(reference?.format!=='contexture-reference/1')warnings.push('Ignored reference.json: unknown format.');
    else{
      // Only augment visible authored rules. Never create a rule from a citation.
      for(const [id,row] of Object.entries(reference.ruleEvidence||{})){
        const rule=all.get(id);
        if(rule?.kind!=='business-rule'||!row?.ruleId||rule.fields?.['Rule ID']?.trim().toUpperCase()!==row.ruleId)continue;
        if(typeof row['Implemented in']==='string'&&!rule.fields['Protected paths']?.trim())
          rule.fields['Implemented in']=row['Implemented in'];
        if(typeof row.Tests==='string')rule.fields.Tests=row.Tests;
      }
      for(const record of reference.records||[])
        if(Object.values(folders).includes(record?.kind)&&!all.has(record.id)&&shareable(record))
          all.set(record.id,{...record,links:Array.isArray(record.links)?record.links:[]});
      for(const [id,links] of Object.entries(reference.links||{}))if(Array.isArray(links))extra.set(id,links);
      for(const row of reference.drift||[])if(typeof row?.id==='string')drift.add(row.id);
      if(reference.surface&&typeof reference.surface==='object')surface=reference.surface;
      for(const [path,item] of Object.entries(reference.templates||{}))
        if(Array.isArray(item?.keys)&&Array.isArray(item.rules))templates.set(path,item);
    }
  }
  return {all,extra,drift,surface,templates};
}

const lines=value=>typeof value==='string'?value.split('\n').map(s=>s.trim()).filter(Boolean):[];
const clip=(value,max)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
const unique=list=>[...new Set(list.filter(Boolean))];
// Source excerpts never leave the guide. Their paths only tie a page to the rules its files cite.
function excerptPaths(value){
  try{return JSON.parse(value).map(item=>item?.path).filter(path=>typeof path==='string')}catch{return []}
}
// A feature file the refresh wrote and nobody edited is a placeholder, not a description.
const undescribed=record=>/^(not described|undocumented)\b/i.test(record.fields?.['Documentation status']||'');
const placeholder=record=>undescribed(record)||
  (record.managed===true&&(record.history||[]).every(item=>item?.actor==='Contexture'));
function testName(line){
  const [path,...name]=line.split(' · ');
  return name.length?name.join(' · '):basename(path);
}

// One record per ID, published once. Routes reference records by ID.
function project(record,{drift,featureRules,screens}){
  const fields=record.fields||{};
  const out={kind:record.kind,title:clip(record.title||fields.Title,200)};
  // A rule page with no introduction supplies a path as its internal
  // description. A generated screen can inherit that same fallback.
  const description=fields.Description||record.summary;
  const pathFallback=record.generated&&['feature','screen'].includes(record.kind)&&
    /^(?:Part of .+?\. )?Documented on /.test(description);
  const note=pathFallback?'':clip(description,500);
  if(record.kind==='business-rule'){
    const tests=lines(fields.Tests);
    const differs=clip(fields['Where the product differs'],800);
    Object.assign(out,{note:clip(record.summary||fields['Canonical text'],500),rule:clip(fields['Rule ID'],100)});
    if(tests.length)Object.assign(out,{tests:unique(tests.map(testName)).slice(0,6),testCount:tests.length});
    if(differs||/^The product differs/i.test(fields['Verification status']||''))Object.assign(out,{flag:'differs',detail:differs});
    else if(drift.has(record.id))out.flag='drift';
  }else if(record.kind==='feature'){
    if(placeholder(record)||pathFallback)out.undocumented=true;
    else out.note=note;
    const rules=featureRules.get(record.id);
    if(rules?.length)out.rules=rules;
  }else{
    if(note)out.note=note;
    if(record.kind==='screen'){
      const page=screens.get(record.id);
      // An undescribed page keeps its fallback summary as its purpose, and counts as undescribed.
      if(!note||undescribed(record))out.undocumented=true;
      for(const key of ['features','rules','operations'])if(page?.[key].length)out[key]=page[key];
      if(page?.hints)out.hints=page.hints;
    }
  }
  return out;
}

// Every screen with a Route becomes a page: its purpose, features, own rules and operations.
export function generate({all,extra,drift,templates=new Map()},warnings=[]){
  const linksOf=record=>[...(record.links||[]),...(extra.get(record.id)||[])];
  const linkedTo=new Map();
  for(const record of all.values())for(const id of linksOf(record)){
    if(!linkedTo.has(id))linkedTo.set(id,[]);
    linkedTo.get(id).push(record.id);
  }
  const related=(record,kind)=>record?unique([...linksOf(record),...(linkedTo.get(record.id)||[])]
    .filter(id=>all.get(id)?.kind===kind)):[];
  const kindOf=kind=>[...all.values()].filter(record=>record.kind===kind);
  const rules=kindOf('business-rule');
  const byFile=new Map(),featureRules=new Map();
  for(const rule of rules){
    for(const path of lines(rule.fields?.['Implemented in'])){
      if(!byFile.has(path))byFile.set(path,[]);
      byFile.get(path).push(rule.id);
    }
    for(const feature of unique([...related(rule,'feature'),all.get(rule.fields?.Scope)?.kind==='feature'&&rule.fields.Scope])){
      if(!featureRules.has(feature))featureRules.set(feature,[]);
      featureRules.get(feature).push(rule.id);
    }
  }
  const screens=new Map(),routes={};
  for(const screen of kindOf('screen')){
    const route=clip(screen.fields?.Route,500);
    if(!route)continue;
    try{blade.parseRoute(route)}catch(error){warnings.push('Skipped '+screen.id+': '+error.message.replace(/^Contexture blade: /,''));continue}
    const fields=screen.fields;
    const operations=related(screen,'operation');
    const files=unique([...lines(fields.Files),fields.Template,...excerptPaths(fields['Source excerpts'])]);
    const own=unique([...related(screen,'business-rule'),...operations.flatMap(id=>related(all.get(id),'business-rule')),
      ...files.flatMap(path=>byFile.get(path)||[])]);
    const direct=unique([all.get(fields.Feature)?.kind==='feature'&&fields.Feature,...related(screen,'feature')]);
    const features=direct.length?direct:unique(operations.flatMap(id=>related(all.get(id),'feature')));
    // A key shared by two files (including a hash collision) cannot identify
    // either one. Never extend the screen's published rule set through a hint.
    const keys=new Map();
    for(const path of files){
      const item=templates.get(path);
      if(!item)continue;
      const cited=unique(item.rules.filter(id=>own.includes(id)));
      for(const key of item.keys){
        const hash=fnv(key);
        keys.set(hash,keys.has(hash)?null:cited);
      }
    }
    const hints=[...keys].filter(([,ids])=>ids?.length);
    screens.set(screen.id,{route,features,rules:own,operations,...(hints.length?{hints:Object.fromEntries(hints)}:{})});
  }
  // The screen named after the route's last literal segment leads a shared route.
  const lead=(id,route)=>{
    const last=blade.parseRoute(route).want.filter(s=>s[0]!==':').at(-1)?.toLowerCase().replace(/[^a-z0-9]/g,'')||'';
    return last&&id.split(':')[1].replace(/-/g,'').endsWith(last)?0:1;
  };
  for(const [id,page] of [...screens].sort(([a,x],[b,y])=>lead(a,x.route)-lead(b,y.route)||(a<b?-1:1))){
    const list=routes[page.route]??=[];
    for(const entry of [{id,kind:'screen'},...page.features.map(f=>({id:f,kind:'feature'})),
      ...page.operations.map(op=>({id:op,kind:'operation'}))])if(!list.some(e=>e.id===entry.id))list.push(entry);
  }
  return {routes,screens,featureRules,project:record=>project(record,{drift,featureRules,screens})};
}

// Equivalent routes share one key: param names and case do not matter, and a
// route without its optional last parameter is the same page.
function routeKey(pattern,ignoreCase){
  const route=blade.parseRoute(pattern);
  const fold=text=>ignoreCase?text.toLowerCase():text;
  const want=route.want.map(s=>s[0]===':'?':':fold(s));
  if(route.optional)want.pop();
  const base=(route.rest?[...want,'*']:want).join('/');
  const query=route.conditions.map(([name,value])=>fold(name)+'='+(value===null?':':fold(value))).sort().join('&');
  return {base,query,optional:route.optional,path:route.path,pattern};
}
function mergeRoutes(hand,generated,ignoreCase){
  const all=[...Object.keys(hand).map(p=>({...routeKey(p,ignoreCase),hand:true})),
    ...Object.keys(generated).map(p=>({...routeKey(p,ignoreCase),hand:false}))];
  // A page that opens with or without its last parameter absorbs the form that requires it.
  const optional=new Map(all.filter(r=>r.optional).map(r=>[r.base,r]));
  for(const r of all)if(!r.optional&&r.base.endsWith('/:')&&optional.has(r.base.slice(0,-2)))r.base=r.base.slice(0,-2);
  const paths=new Map();
  for(const r of all){
    const prior=paths.get(r.base);
    if(!prior||(r.optional&&!prior.optional)||(r.optional===prior.optional&&r.hand&&!prior.hand))paths.set(r.base,r);
  }
  const routes={},keys=new Map(),sources=new Map();
  for(const r of all){
    const id=r.base+'?'+r.query;
    if(!keys.has(id))keys.set(id,paths.get(r.base).path+r.pattern.slice(r.path.length));
    const key=keys.get(id);
    (routes[key]??=[]).push(...(r.hand?hand:generated)[r.pattern].map(entry=>({entry,hand:r.hand})));
    if(!sources.has(key))sources.set(key,{hand:[],generated:false});
    if(r.hand)sources.get(key).hand.push(r.pattern);else sources.get(key).generated=true;
  }
  // A hand-written entry wins over a generated one with the same record and placement.
  for(const [key,list] of Object.entries(routes)){
    const handIds=new Set(list.filter(x=>x.hand).map(x=>x.entry.id+'#'+(x.entry.placement||'')));
    routes[key]=[...list.filter(x=>x.hand),...list.filter(x=>!x.hand&&!handIds.has(x.entry.id+'#'))].map(x=>x.entry);
  }
  return {routes,unmatched:[...sources.values()].filter(s=>!s.generated).flatMap(s=>s.hand)};
}

// A page also opens with its defaults written out: "/Orders/Index" for "/Orders". Give those
// addresses the same records and tabs. An address that is a page of its own keeps its own.
function addAliases(routes,aliases,ignoreCase){
  const pages=new Map(),added=new Map();
  if(!aliases||typeof aliases!=='object')return added;
  const key=pattern=>routeKey(pattern,ignoreCase);
  for(const pattern of Object.keys(routes)){
    const {base,path}=key(pattern);
    (pages.get(base)||pages.set(base,[]).get(base)).push([pattern,pattern.slice(path.length)]);
  }
  for(const [alias,route] of Object.entries(aliases)){
    try{
      if(pages.has(key(alias).base))continue;
      for(const [pattern,query] of pages.get(key(route).base)||[]){
        routes[alias+query]=structuredClone(routes[pattern]);
        added.set(alias+query,pattern);
      }
    }catch{} // A malformed address adds nothing.
  }
  // Never let a second spelling make two real pages ambiguous.
  for(const tie of blade.conflicts(routes,ignoreCase))for(const pattern of tie)if(added.delete(pattern))delete routes[pattern];
  return added;
}

// The page check's index: what the source has, so the page reports only what it does not.
// Names and scripts travel as 32-bit FNV-1a hashes in base 36; entries holding * stay readable.
export const USAGE_LIMIT=250*1024;
export function fnv(text){
  let h=0x811c9dc5;
  for(const byte of Buffer.from(String(text),'utf8')){h^=byte;h=Math.imul(h,0x01000193)>>>0}
  return h.toString(36);
}
const order=(a,b)=>a<b?-1:a>b?1:0;
// Paths the owner excludes: an address (with * for the rest), a control key or a script key, each with a reason.
export function notOurs(value){
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>200)throw Error('notOurs must be a list of at most 200 {"path","reason"} entries');
  return value.map(item=>{
    if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).sort().join()!=='path,reason')throw Error('Each notOurs entry needs exactly a path and a reason');
    const {path,reason}=item;
    if(typeof path!=='string'||path.length>300||/[\u0000-\u001f\u007f\s]/.test(path)||
      !(/^\/[^?#]*$/.test(path)||/^(#|@|ctx:)[^\s]+$/.test(path)||/^[\w.-]+\/[\w.-]+\.[mc]?[jt]sx?$/i.test(path)))
      throw Error('notOurs path "'+String(path).slice(0,80)+'" must be an address starting with /, a control key (#id, @name, ctx:placement) or a script key (folder/file.js)');
    if(typeof reason!=='string'||!reason.trim()||reason.length>300||/[\u0000-\u001f\u007f]/.test(reason))throw Error('Give each notOurs path a one-line reason');
    return path;
  });
}
// Four things keep a large product under the limit without losing a match: an address that is a
// page in routes is known as a page and is not repeated in actions; parameter names read :v (a
// masked address only meets parameters as parameters); a tab that adds nothing to its page is left
// out (look up the page without its query); and links["*"] holds the actions at least half the
// pages link (every page has them as well as its own).
export function usageIndex(surface,{routes,screens,published,ignoreCase=false,excluded=[],limit=USAGE_LIMIT,added=new Map()}){
  // A page's links use the same key as the published page it matches.
  const keyOf=pattern=>{try{const k=routeKey(pattern,ignoreCase);return k.base+'?'+k.query}catch{return null}};
  const published_=new Map();
  for(const route of Object.keys(routes)){const k=keyOf(route);if(k&&!published_.has(k))published_.set(k,route)}
  // As in mergeRoutes, a page that needs its last parameter is the one where it is optional.
  const pageOf=route=>{const k=keyOf(route);return k?published_.get(k)||published_.get(k.replace(/\/:\?/,'?'))||route:null};
  const short=route=>route.replace(/:[A-Za-z_]\w*/g,':v');
  const action=route=>{const k=typeof route==='string'&&keyOf(route);return !!k&&!published_.has(k)};
  const everywhere=(surface.pages?.['*']?.actions||[]).filter(action).map(short);
  const pages=Object.entries(surface.pages||{}).filter(([route,v])=>route!=='*'&&pageOf(route)&&Array.isArray(v?.actions))
    .map(([route,v])=>[pageOf(route),new Set([...everywhere,...v.actions.filter(action).map(short)])]).sort((a,b)=>order(a[0],b[0]));
  // The most linked actions come first, so the links stay short.
  const count=new Map();
  for(const [,set] of pages)for(const a of set)count.set(a,(count.get(a)||0)+1);
  const actions=[...new Set((surface.actions||[]).map(a=>a?.route).filter(action).map(short))]
    .sort((a,b)=>(count.get(b)||0)-(count.get(a)||0)||order(a,b));
  const index=new Map(actions.map((route,i)=>[route,i]));
  const shared=new Set([...everywhere.filter(a=>index.has(a)),...pages.length>=4?actions.filter(a=>(count.get(a)||0)*2>=pages.length):[]]);
  const links=shared.size?{'*':[...shared].map(a=>index.get(a)).sort((a,b)=>a-b)}:{};
  const base=route=>route.replace(/\?(?=[A-Za-z_][\w.-]*=).*$/,'');
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  const listed=new Map();
  for(const [route,set] of pages){
    const list=[...set].filter(a=>index.has(a)&&!shared.has(a)).map(a=>index.get(a)).sort((a,b)=>a-b);
    if(list.length)listed.set(route,list);
  }
  for(const [route,list] of listed)if(base(route)===route||!same(list,listed.get(base(route))))links[route]=list;
  const split=list=>{
    const keys=[...new Set((list||[]).filter(v=>typeof v==='string'&&v))];
    return {hashed:[...new Set(keys.filter(k=>!k.includes('*')).map(fnv))].sort(order),patterns:keys.filter(k=>k.includes('*')).sort(order)};
  };
  const controls=split(surface.controls),scripts=split(surface.scripts);
  const marks=new Map();
  for(const [id,page] of [...screens].sort((a,b)=>order(a[0],b[0]))){
    const record=published[id],route=record&&pageOf(page.route);
    if(!route||marks.has(route))continue;
    marks.set(route,[record.undocumented&&'description',!page.rules.length&&'rules',!page.features.length&&'feature'].filter(Boolean));
  }
  const thin={};
  for(const [route,list] of [...marks].sort((a,b)=>order(a[0],b[0])))
    if(list.length&&(base(route)===route||!same(list,marks.get(base(route)))))thin[route]=list;
  // Another spelling of a page has the page's links and marks.
  for(const [alias,route] of added)for(const list of [links,thin])if(list[route])list[alias]=list[route];
  const rest={actions,links,controls:controls.hashed,patterns:[...controls.patterns,...scripts.patterns],scripts:scripts.hashed,
    outputs:[...new Set((surface.outputs||[]).filter(o=>typeof o==='string'))].sort(order),thin,notOurs:[...new Set(excluded)].sort(order)};
  // A very large application keeps the check of pages, actions and controls and gives up the links between them.
  if(Buffer.byteLength(JSON.stringify(rest))>limit)rest.links=null;
  return {digest:sha(JSON.stringify(rest)).slice(0,16),...rest};
}

const config=()=>process.env.XDG_CONFIG_HOME||join(homedir(),'.config');
// A linked worktree names its main checkout through .git and commondir.
function mainCheckout(root){
  try{
    if(!lstatSync(join(root,'.git'),{throwIfNoEntry:false})?.isFile())return null;
    const gitdir=resolve(root,readFileSync(join(root,'.git'),'utf8').match(/^gitdir:\s*(.+)$/m)[1].trim());
    const common=resolve(gitdir,readFileSync(join(gitdir,'commondir'),'utf8').trim());
    return basename(common)==='.git'?realpathSync(dirname(common)):null;
  }catch{return null}
}
// The product guide registers each checkout it serves under the hash of its path.
function workspace(root,warnings){
  if(process.env.CONTEXTURE_WORKTREE)return {worktree:process.env.CONTEXTURE_WORKTREE,key:null,known:''};
  const key=sha(root).slice(0,24),ports=join(config(),'contexture/ports');
  if(!existsSync(ports))return {worktree:'local-'+key,key,known:''};
  if(existsSync(join(ports,key)))return {worktree:'local-'+key,key,known:'yes'};
  const main=mainCheckout(root),mainKey=main&&sha(main).slice(0,24);
  if(mainKey&&existsSync(join(ports,mainKey))){
    warnings.push('Built in a linked Git worktree. Blade links open the main checkout ('+main+') in the product guide.');
    return {worktree:'local-'+mainKey,key:mainKey,known:'yes'};
  }
  warnings.push('The product guide does not know this checkout ('+root+'). Blade links open an empty workspace until Contexture opens it.');
  return {worktree:'local-'+key,key,known:'unknown'};
}
const newer=(a,b)=>{
  const [x,y]=[a,b].map(v=>v.split('.').map(Number));
  for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];
  return false;
};
function installedPlugin(key){
  if(!key)return null;
  try{return JSON.parse(readFileSync(join(config(),'contexture/marketplaces',key,'marketplace/receipt.json'))).version.split('-')[0]}
  catch{return null}
}

function projectTodos(base,scope,routes,lookup,warnings){
  const root=join(base,'../../products',scope.product);
  const dir=join(root,'todos');
  if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())return;
  if(realpathSync(dir)!==dir)return warnings.push('To-dos are not shown: '+dir+' is a symbolic link. Keep it a folder inside the checkout.');
  const manifest=join(base,'../../manifest.json');
  if(realpathSync(manifest)!==manifest)return warnings.push('To-dos are not shown: '+manifest+' is a symbolic link.');
  const {repo,products}=JSON.parse(readFileSync(manifest));
  if(repo!==scope.repo||!products?.includes(scope.product))
    return warnings.push('To-dos are not shown: inspector.json names '+scope.repo+'/'+scope.product+' but contexture/manifest.json does not.');
  const cached=new Map();
  const get=id=>{
    if(!cached.has(id))cached.set(id,activeRecord(root,id)||lookup(id));
    return cached.get(id);
  };
  const entries=Object.values(routes).flat().filter(e=>['feature','operation','screen'].includes(e.kind));
  for(const file of readdirSync(dir).sort()){
    if(!/^[\w-]{1,150}\.json$/.test(file))continue;
    const todo=get('todo:'+file.slice(0,-5));
    const fields=todo?.fields;
    if(!fields||!blade.todoLabel(fields['Blade title'])||fields['Blade title']!==todo.title||
       !['Requested','Scoping','Ready','In progress','Needs input','Review'].includes(fields.Status)||
       !/^feature:/.test(fields.Scope)||!todo.links.includes(fields.Scope))continue;
    const feature=get(fields.Scope);
    if(!feature||!todo.links.every(id=>id===feature.id||(/^(operation|screen):/.test(id)&&belongsTo(feature,get(id),get))))continue;
    const targets=todo.links.filter(id=>id!==feature.id);
    for(const entry of entries){
      if(entry.id!==feature.id && !(targets.length ? targets.includes(entry.id) : belongsTo(feature,get(entry.id),get)))continue;
      (entry.todos??=[]).push({id:todo.id,title:fields['Blade title']});
    }
  }
}

export function development(input=here,target){
  // Resolve links first, so a checkout reached through a symbolic link keeps its to-dos.
  const base=realpathSync(input);
  const settings=JSON.parse(readFileSync(join(base,'inspector.json')));
  if(settings.enabled!==true||process.env.CONTEXTURE_INSPECTOR==='0'||process.env.NODE_ENV==='production')return null;
  const {version,prefix}=release(base,target);
  const warnings=[];
  const checkout=realpathSync(join(base,'../../..'));
  const place=workspace(checkout,warnings);
  const installed=installedPlugin(place.key);
  if(installed&&newer(installed,version))
    warnings.push('This inspector is '+version+' but the installed Contexture plugin is '+installed+'. Run the plugin\'s inspector.mjs upgrade --product '+settings.product+' to refresh it.');
  const ignoreCase=settings.routeCase==='insensitive';
  const hand=publicMap(settings.routes||{}).routes;
  const records=productRecords(join(base,'../../products',String(settings.product)),warnings);
  const pages=generate(records,warnings);
  const {routes,unmatched}=mergeRoutes(hand,pages.routes,ignoreCase);
  const added=addAliases(routes,records.surface?.aliases,ignoreCase);
  const ties=blade.conflicts(routes,ignoreCase);
  if(ties.length)throw Error('Two routes match the same addresses equally well: '+ties[0].join(' and ')+'. Make one more specific in the page records or inspector.json.');
  const {origins,portal,scope,routeSource,routeCase}=blade.normalizeConfig({...settings,worktree:place.worktree,routes});
  if(!origins.length||!Object.values(routes).some(list=>list.length))throw Error('Provide approved origins and mapped records');
  projectTodos(base,scope,routes,id=>records.all.get(id)||null,warnings);
  // Publish each record once: the pages' screens, features, rules and operations,
  // and the records hand-written entries name.
  const wanted=new Set(Object.values(routes).flat().map(entry=>entry.id));
  for(const id of [...wanted]){
    const page=pages.screens.get(id);
    for(const item of [...(page?.rules||[]),...(page?.operations||[])])wanted.add(item);
    for(const feature of page?.features||[])for(const rule of pages.featureRules.get(feature)||[])wanted.add(rule);
    if(records.all.get(id)?.kind==='feature')for(const rule of pages.featureRules.get(id)||[])wanted.add(rule);
  }
  const published={};
  for(const id of [...wanted].sort())if(records.all.has(id))published[id]=pages.project(records.all.get(id));
  const excluded=notOurs(settings.notOurs);
  const usage=records.surface?usageIndex(records.surface,{routes,screens:pages.screens,published,ignoreCase,excluded,added}):null;
  if(usage&&!usage.links)warnings.push('This product is large, so the inspector does not check which page uses which server action.');
  const map=JSON.stringify({records:published,routes,...(usage?{usage}:{})});
  const options={ctxMapDigest:sha(map),ctxPortal:portal,ctxOrigins:origins.join(' '),ctxProduct:scope.product,ctxRepo:scope.repo,
    ctxWorktree:scope.worktree,ctxStyle:'host',ctxVersion:version,ctxRouteSource:routeSource,ctxRouteCase:routeCase,ctxMap:prefix+'contexture-map.json',
    ...(place.known==='unknown'?{ctxWorkspace:'unknown'}:{})};
  const files={'contexture-map.json':map,'contexture.css':read('contexture.css'),
    'contexture-inspect.svg':read('contexture-inspect.svg'),
    'contexture-blade.js':'Object.assign(document.currentScript.dataset,'+JSON.stringify(options)+');\n'+read('contexture-blade.js')};
  const screens=[...pages.screens.keys()].map(id=>published[id]).filter(Boolean);
  const coverage={pages:screens.length,withoutDescription:screens.filter(s=>s.undocumented).length,
    withoutRules:screens.filter(s=>!s.rules?.length).length,records:Object.keys(published).length,
    mapBytes:Buffer.byteLength(map),unmatchedRoutes:unmatched,...(usage?{usageBytes:Buffer.byteLength(JSON.stringify(usage))}:{})};
  return {files,src:prefix+'contexture-blade.js',origins,coverage,warnings};
}

// Rebuild at most every two seconds, so a page load reads one consistent map. A changed
// setting applies at once.
let latest;
function current(){
  const key=[release(here).version,lstatSync(join(here,'inspector.json')).mtimeMs,process.env.NODE_ENV,process.env.CONTEXTURE_INSPECTOR].join();
  if(latest?.key!==key||Date.now()-latest.at>2000)latest={key,at:Date.now(),dev:development()};
  return latest.dev;
}
// Add the script to every full page a Node server sends, so no template names it. Bytes pass
// through as they are written. Fragments, downloads and compressed or sandboxed files stay as they are.
const opening=/^\uFEFF?(?:\s|<!--[\s\S]*?-->)*<(?:!doctype\s+html|html)\b/i;
function embedInto(req,res,src){
  delete req.headers['accept-encoding'];
  const {writeHead,write,end}=res;
  let state=null;
  const header=name=>String(res.getHeader(name)||'');
  const html=()=>/^text\/html\b/i.test(header('content-type'))&&!header('content-encoding')&&
    !/^attachment/i.test(header('content-disposition'))&&!/sandbox/i.test(header('content-security-policy'));
  const inspect=chunk=>{
    if(state!==null||chunk===undefined||chunk===null||typeof chunk==='function')return;
    const text=typeof chunk==='string'?chunk:Buffer.from(chunk).toString('utf8'),start=text.slice(0,4096);
    if(!start.trim())return;
    // Vite adds the script to its own pages.
    state=html()&&opening.test(start)&&!text.includes(src);
    if(state&&!res.headersSent)res.removeHeader('content-length');
  };
  // Headers given to writeHead are applied first, because a length set there would cut the page short.
  res.writeHead=(status,...rest)=>{
    const given=rest.find(value=>value&&typeof value==='object');
    const pairs=Array.isArray(given)?(Array.isArray(given[0])?given:given.flatMap((v,i)=>i%2?[]:[[v,given[i+1]]])):Object.entries(given||{});
    const seen=new Set();
    for(const [name,value] of pairs)if(value!==undefined){
      const key=String(name).toLowerCase();
      // A list may repeat a header, such as two cookies.
      if(seen.has(key))res.appendHeader(name,value);else res.setHeader(name,value);
      seen.add(key);
    }
    if(html()&&req.method!=='HEAD')res.removeHeader('content-length');
    return typeof rest[0]==='string'?writeHead.call(res,status,rest[0]):writeHead.call(res,status);
  };
  res.write=(chunk,...rest)=>{inspect(chunk);return write.call(res,chunk,...rest)};
  res.end=(chunk,...rest)=>{
    inspect(chunk);
    if(!state)return end.call(res,chunk,...rest);
    const done=[chunk,...rest].find(value=>typeof value==='function');
    if(chunk!==undefined&&chunk!==null&&typeof chunk!=='function')write.call(res,chunk,typeof rest[0]==='string'?rest[0]:undefined);
    state=false;
    return end.call(res,'<script src="'+src+'" defer></script>',done);
  };
}
// Node/Express development servers and Vite serve from memory, outside public/. Mount this before
// every other middleware: it serves the files and connects each page the application sends.
let reported;
export function middleware(req,res,next){
  const path=req.url?.split('?')[0];
  if(!path?.startsWith('/__contexture/')){
    if((req.method==='GET'||req.method==='POST')&&/text\/html/i.test(req.headers.accept||'')){
      // A page must load even when the map cannot be built.
      let dev;
      try{dev=current()}catch(error){if(reported!==error.message)console.warn('Contexture: '+(reported=error.message))}
      if(dev?.origins.some(origin=>new URL(origin).host===req.headers.host))embedInto(req,res,dev.src);
    }
    return next();
  }
  const {prefix}=release(here);
  if(!path?.startsWith(prefix))return next();
  const file=path.slice(prefix.length);
  if(!Object.hasOwn(types,file))return next();
  const dev=current();
  if(!dev||!dev.origins.some(origin=>new URL(origin).host===req.headers.host))return next();
  res.writeHead(200,{'Content-Type':types[file],'Cache-Control':'no-store'});
  res.end(dev.files[file]);
}
export default function contexture(){
  return {name:'contexture-inspector',apply:'serve',
    configureServer(server){
      server.middlewares.use(middleware);
      try{for(const warning of current()?.warnings||[])server.config?.logger?.warn('Contexture: '+warning)}
      catch(error){server.config?.logger?.warn('Contexture: '+error.message)}
    },
    transformIndexHtml(){
      const dev=current();
      return dev?[{tag:'script',attrs:{src:dev.src,defer:true},injectTo:'body'}]:[];
    }};
}

// Other frameworks mount only dev/ at /__contexture in development.
export function emit(base=here,dev=development(base),{full=base===here}={}){
  const {version}=release(base);
  const out=join(base,'dev',version);
  for(const dir of [dirname(out),out]){
    if(!lstatSync(dir,{throwIfNoEntry:false})&&dev)mkdirSync(dir);
    const stat=lstatSync(dir,{throwIfNoEntry:false});
    if(stat&&!stat.isDirectory())throw Error('Invalid inspector output directory');
  }
  const refresh=!full;
  for(const name of refresh?['contexture-map.json','contexture-blade.js']:Object.keys(types)){
    const path=join(out,name);
    if(lstatSync(path,{throwIfNoEntry:false}))unlinkSync(path);
    if(dev)writeFileSync(path,dev.files[name],{flag:'wx'});
  }
  // The whole dev/ directory is mounted, so another release left here would
  // still be served after an upgrade or opt-out. Remove only generated files.
  if(!refresh&&lstatSync(dirname(out),{throwIfNoEntry:false}))for(const entry of readdirSync(dirname(out),{withFileTypes:true})){
    if(entry.name===version||!entry.isDirectory()||!/^\d+\.\d+\.\d+$/.test(entry.name))continue;
    const old=join(dirname(out),entry.name);
    for(const name of Object.keys(types))if(lstatSync(join(old,name),{throwIfNoEntry:false}))unlinkSync(join(old,name));
    if(!readdirSync(old).length)rmdirSync(old);
  }
  return dev?{mount:dirname(out),src:dev.src,coverage:dev.coverage,warnings:dev.warnings}:{disabled:true};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.argv.length!==3||process.argv[2]!=='--development')throw Error('Use build.mjs --development in a local development build only');
    const result=emit();
    const c=result.coverage;
    if(c){
      console.error('Contexture pages: '+c.pages+' mapped, '+c.withoutDescription+' without a description, '+c.withoutRules+' without rules. '+
        c.records+' records in a '+Math.round(c.mapBytes/1024)+' KB map.');
      if(c.unmatchedRoutes.length)console.error('Hand-written routes that match no page record: '+c.unmatchedRoutes.join(', '));
      for(const warning of result.warnings)console.error('Warning: '+warning);
    }
    console.log(JSON.stringify(result));
  }catch(error){console.error(error.message);process.exitCode=1}
}
