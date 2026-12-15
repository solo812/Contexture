// Host-owned development integration. No Contexture installation or packages required.
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import blade from './contexture-blade.js';

const here=dirname(fileURLToPath(import.meta.url));
const read=file=>readFileSync(join(here,file),'utf8');
function release(base){
  const {version}=JSON.parse(readFileSync(join(base,'package.json')));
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
    if(!/^\/[\w/.:*-]*\??$/.test(route)||!Array.isArray(entries))throw Error('Use a route template and a list of entries');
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
    return blade.normalizeEntry({...entry,usages,todos:undefined});
  })]))};
}

// Only explicitly labelled, active tasks linked to this product can leave the
// handbook. Resolve operation-only mappings without loading unrelated guides.
export function activeRecord(root,id){
  if(typeof id!=='string'||!/^(feature|operation|screen|todo):[\w-]{1,150}$/.test(id))return null;
  const [kind,key]=id.split(':');
  const path=join(root,kind+'s',key+'.json');
  if(!lstatSync(path,{throwIfNoEntry:false})?.isFile()||realpathSync(path)!==path)return null;
  const record=JSON.parse(readFileSync(path));
  const fields=record.fields||{};
  if(record.id!==id||record.kind!==kind||!Array.isArray(record.links)||
     (fields.Lifecycle&&fields.Lifecycle!=='Active')||
     [fields.Access,fields['Source access']].some(v=>/^(owner|private)$/i.test(String(v).trim())))return null;
  return record;
}
export function belongsTo(feature,record,get){
  if(!record)return false;
  if(record.links.includes(feature.id)||feature.links.includes(record.id)||record.fields?.Scope===feature.id)return true;
  // Some screens link their operations, which in turn own the feature links.
  return record.kind==='screen'&&record.links.some(id=>/^operation:/.test(id)&&belongsTo(feature,get(id),get));
}
function projectTodos(base,scope,routes){
  const root=join(base,'../../products',scope.product);
  const dir=join(root,'todos');
  if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()||realpathSync(dir)!==dir)return;
  const manifest=join(base,'../../manifest.json');
  if(realpathSync(manifest)!==manifest)return;
  const {repo,products}=JSON.parse(readFileSync(manifest));
  if(repo!==scope.repo||!products?.includes(scope.product))return;
  const cached=new Map();
  const get=id=>{
    if(!cached.has(id))cached.set(id,activeRecord(root,id));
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

export function development(base=here){
  const config=JSON.parse(readFileSync(join(base,'inspector.json')));
  if(config.enabled!==true||process.env.CONTEXTURE_INSPECTOR==='0'||process.env.NODE_ENV==='production')return null;
  const {version,prefix}=release(base);
  const worktree=process.env.CONTEXTURE_WORKTREE||'local-'+createHash('sha256')
    .update(realpathSync(join(base,'../../..'))).digest('hex').slice(0,24);
  const {routes}=publicMap(config.routes);
  const {origins,portal,scope,routeSource,routeCase}=blade.normalizeConfig({...config,worktree,routes});
  if(!origins.length||!Object.values(routes).some(list=>list.length))throw Error('Provide approved origins and mapped records');
  projectTodos(base,scope,routes);
  const map=JSON.stringify({routes});
  const options={ctxMapDigest:createHash('sha256').update(map).digest('hex'),ctxPortal:portal,ctxOrigins:origins.join(' '),ctxProduct:scope.product,ctxRepo:scope.repo,
    ctxWorktree:scope.worktree,ctxStyle:'host',ctxVersion:version,ctxRouteSource:routeSource,ctxRouteCase:routeCase,ctxMap:prefix+'contexture-map.json'};
  const files={'contexture-map.json':map,'contexture.css':read('contexture.css'),
    'contexture-inspect.svg':read('contexture-inspect.svg'),
    'contexture-blade.js':'Object.assign(document.currentScript.dataset,'+JSON.stringify(options)+');\n'+read('contexture-blade.js')};
  return {files,src:prefix+'contexture-blade.js',origins};
}

// Node/Express development servers and Vite serve from memory, outside public/.
export function middleware(req,res,next){
  const path=req.url?.split('?')[0];
  if(!path?.startsWith('/__contexture/'))return next();
  const {prefix}=release(here);
  if(!path?.startsWith(prefix))return next();
  const file=path.slice(prefix.length);
  if(!Object.hasOwn(types,file))return next();
  const dev=development();
  if(!dev||!dev.origins.some(origin=>new URL(origin).host===req.headers.host))return next();
  res.writeHead(200,{'Content-Type':types[file],'Cache-Control':'no-store'});
  res.end(dev.files[file]);
}
export default function contexture(){
  return {name:'contexture-inspector',apply:'serve',
    configureServer(server){server.middlewares.use(middleware)},
    transformIndexHtml(){
      const dev=development();
      return dev?[{tag:'script',attrs:{src:dev.src,defer:true},injectTo:'body'}]:[];
    }};
}

// Other frameworks mount only dev/ at /__contexture in development.
export function emit(base=here,dev=development(base)){
  const {version}=release(base);
  const out=join(base,'dev',version);
  for(const dir of [dirname(out),out]){
    if(!lstatSync(dir,{throwIfNoEntry:false})&&dev)mkdirSync(dir);
    const stat=lstatSync(dir,{throwIfNoEntry:false});
    if(stat&&!stat.isDirectory())throw Error('Invalid inspector output directory');
  }
  const refresh=base!==here;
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
  return dev?{mount:dirname(out),src:dev.src}:{disabled:true};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    if(process.argv.length!==3||process.argv[2]!=='--development')throw Error('Use build.mjs --development in a local development build only');
    console.log(JSON.stringify(emit()));
  }catch(error){console.error(error.message);process.exitCode=1}
}
