// Connect the development inspector to a whole application at one point, and report what is
// still connected page by page. Reads tracked source only. No dependencies.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,extname,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const source=join(dirname(fileURLToPath(import.meta.url)),'../inspector');
export const adapter='ContextureEmbedding.cs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const inside=(file,roots)=>roots.some(root=>root==='.'||file===root||file.startsWith(root.replace(/\/$/,'')+'/'));
// Comments and strings can mention the call without making it.
const code=text=>text.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g,'$1');
const skipped=/(^|\/)(node_modules|bin|obj|dist|build|vendor|third-party|tests?|__tests__|e2e|fixtures|examples|docs|contexture)\/|\.(test|spec)\.[^/]+$|Tests?\.cs$/i;

function files(root,roots){
  return execFileSync('git',['-C',root,'ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8',maxBuffer:1<<28})
    .split('\0').filter(file=>file&&inside(file,roots)&&!skipped.test(file)&&
      /\.(cs|csproj|cshtml|razor|html?|[cm]?[jt]sx?|json|py|rb|php|java|kt|go|rs|ejs|hbs|erb|jinja2?|twig|vue|svelte|astro)$/i.test(file));
}

const under=(file,dir)=>dir==='.'||file.startsWith(dir+'/');
export function survey(root,roots){
  const list=files(root,roots),present=new Set(list);
  const text=file=>{
    const stat=lstatSync(join(root,file),{throwIfNoEntry:false});
    return stat?.isFile()&&stat.size<2_000_000?readFileSync(join(root,file),'utf8'):'';
  };
  const projects=new Map();
  const apps=[],pages=[],perPage=[],imports=[],sources=[],switches=[],always=[];
  let adapterFile=null;
  for(const file of list){
    const ext=extname(file).toLowerCase(),body=text(file),dir=dirname(file);
    if(ext==='.csproj'){
      if(/CONTEXTURE_INSPECTOR/.test(body)&&/Condition=/.test(body))switches.push(file);
      projects.set(file,[...body.matchAll(/<ProjectReference\s+Include="([^"$]+)"/g)].map(([,path])=>join(dir,path.replace(/\\/g,'/')).split(sep).join('/')));
      if(/Sdk="Microsoft\.NET\.Sdk\.Web"/.test(body))apps.push({kind:'aspnet',file,dir});
      continue;
    }
    if(basename(file)==='package.json'){
      let pkg;try{pkg=JSON.parse(body)}catch{continue}
      const deps={...pkg.dependencies,...pkg.devDependencies};
      // Vite without its own page only bundles scripts for another application.
      if(deps.vite?present.has(dir==='.'?'index.html':dir+'/index.html'):false)apps.push({kind:'vite',file,dir});
      else if(deps.express||deps.fastify||deps.koa||deps.next||deps['@hapi/hapi'])apps.push({kind:'node',file,dir});
      continue;
    }
    if(ext==='.json')continue;
    if(ext==='.cs'){
      if(basename(file)===adapter)adapterFile=file;
      else{
        const text=code(body);
        sources.push({file,body:text});
        // The call must sit inside the same build switch as the file it calls.
        if(/\.\s*UseContexture\s*\(/.test(text.replace(/#if\s+CONTEXTURE_INSPECTOR\b[\s\S]*?#endif/g,'')))always.push(file);
      }
      continue;
    }
    if(/contexture\/inspector\/[^'"`]+\/build\.mjs/.test(body)){
      imports.push(file);
      // A static import in a server file is part of every build. Vite configuration never ships.
      if(!/vite\.config\./.test(file)&&/(^|\n)\s*(import\s[^(]|const\s[^\n]*\brequire\()[^\n]*contexture\/inspector\//.test(body))always.push(file);
    }
    if(/<(!doctype\s+html|html)\b/i.test(body)&&!/^\.[cm]?[jt]s$/.test(ext))pages.push(file);
    if(/<script[^>]*(__contexture|contexture-blade|contexture)/i.test(body)||/(Partial|Component|include|render)[^\n]*(Contexture|DevelopmentInspector)/.test(body))perPage.push(file);
  }
  // A host usually wraps the call in its own extension method, often in a shared project.
  // Follow those names until no new one appears.
  const names=new Set(['UseContexture']),callers=new Set();
  for(let size=0;size!==names.size;){
    size=names.size;
    const call=new RegExp('\\.\\s*(?:'+[...names].join('|')+')\\s*\\(');
    for(const {file,body} of sources)if(call.test(body)){
      callers.add(file);
      for(const [,name] of body.matchAll(/\bstatic\s+(?:async\s+)?[\w<>?.]+\s+(Use\w+)\s*\(\s*this\b/g))names.add(name);
    }
  }
  const web=new Set(apps.map(app=>app.file));
  for(const app of apps){
    // Razor pages often live in a referenced library. Another application it refers to shows its own.
    const dirs=new Set([app.dir]),open=[app.file],seen=new Set(open);
    while(open.length)for(const next of projects.get(open.pop())||[])if(projects.has(next)&&!web.has(next)&&!seen.has(next)){seen.add(next);open.push(next);dirs.add(dirname(next))}
    app.connected=(app.kind==='aspnet'?[...callers]:imports).some(file=>under(file,app.dir));
    app.pages=pages.filter(file=>[...dirs].some(dir=>under(file,dir))).length;
  }
  return {apps,pages,perPage,connectedIn:[...callers,...imports],adapterFile,switches,always};
}

const wiring={
  aspnet:'Define CONTEXTURE_INSPECTOR in the project that compiles the file, only under a build property that is off for release. Inside #if CONTEXTURE_INSPECTOR call app.UseContexture(directory) as the first middleware, only in the environment that runs on a developer\'s machine. Pass skip for requests saved for offline use.',
  vite:'Import the default export of contexture/inspector/PRODUCT/build.mjs and append contexture() to plugins.',
  node:'In development only, load contexture/inspector/PRODUCT/build.mjs with a dynamic import and mount its named middleware before every other middleware.'
};
export function embed(root,product,roots,{into,accept=[],dry=false}={}){
  if(into&&(into.startsWith('/')||into.split(/[\\/]/).includes('..')))throw Error('--into takes a folder of this repository.');
  if(accept.some(file=>file!==adapter))throw Error('--accept takes '+adapter+' only.');
  let state=survey(root,roots);
  const kinds=[...new Set(state.apps.map(app=>app.kind))];
  let file=null;
  if(kinds.includes('aspnet')){
    const next=readFileSync(join(source,adapter));
    const target=state.adapterFile||(into&&join(into,adapter));
    if(target){
      const path=join(root,target),dir=dirname(path);
      // Resolve links in the part that exists before creating anything.
      let known=dir;
      while(!existsSync(known))known=dirname(known);
      if(!(realpathSync(known)+sep).startsWith(realpathSync(root)+sep))throw Error('--into leaves this repository.');
      if(!dry)mkdirSync(dir,{recursive:true});
      const stat=lstatSync(path,{throwIfNoEntry:false});
      if(stat&&!stat.isFile())throw Error(target+' is not a regular file. Review it first.');
      const now=stat&&readFileSync(path);
      const shipped=JSON.parse(readFileSync(join(source,'releases.json'))).assets[adapter]||{};
      const same=now?.equals(next);
      if(now&&!same&&!shipped[sha(now)]&&!accept.includes(adapter))
        throw Error(target+' was edited here. Review the edit, then rerun with --accept '+adapter+' to replace it.');
      if(!same&&!dry)writeFileSync(path,next);
      file={path:relative(root,path),state:same?'unchanged':now?'replaced':'added'};
      if(!dry)state=survey(root,roots);
    }
  }
  // Workers and tools have no pages.
  const visible=state.apps.filter(app=>app.connected||app.pages);
  const missing=visible.filter(app=>!app.connected),none=kinds.length>0&&!visible.length;
  const steps=[...new Set((none?state.apps:missing).map(app=>app.kind))].map(kind=>
    (kind==='aspnet'&&!file?'Rerun with --into FOLDER, a source folder the application compiles. ':'')+wiring[kind].replace('PRODUCT',product));
  if(!kinds.length&&state.pages.length)steps.push('No ready-made connection for this stack. Find the one place every HTML page passes through, and add the script there under a condition the production build removes.');
  if(state.adapterFile&&!state.switches.length)steps.push('No project defines CONTEXTURE_INSPECTOR under a condition. Until one does, the inspector is never compiled in.');
  if(state.always.length)steps.push('These files would ship the connection to production. Put it under the development build switch: '+state.always.join(', '));
  if(visible.length)steps.push('Build for production, then run verify --release FOLDER on the output. It must be clean.');
  if(visible.some(app=>app.connected)&&state.perPage.length)steps.push('Remove the script from the files in perPage. The application connection already covers them.');
  const show=({kind,file,pages})=>({kind,file,pages});
  return {product,connected:visible.length>0&&!missing.length&&!state.always.length&&(!state.adapterFile||state.switches.length>0),adapter:file,connectedIn:state.connectedIn,
    applications:visible.filter(app=>app.connected).map(show),notConnected:(none?state.apps:missing).map(show),
    withoutPages:none?[]:state.apps.filter(app=>!visible.includes(app)).map(app=>app.file),perPage:state.perPage,shipsToProduction:state.always,steps};
}
