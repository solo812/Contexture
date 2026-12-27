// Materialize package-manager metadata from the root manifest in each CI checkout.
import {readFileSync,writeFileSync,existsSync,readdirSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {route,version,migrate} from '../migrations/engine.mjs';

export function profiles(entries,minimum,target){
  const result=[];
  let cursor=minimum;
  function fill(until){
    const [major,start]=version(cursor),[endMajor,end]=version(until);
    if(major!==endMajor||end<start)throw Error('Explicit migration required from '+cursor+' to '+until);
    if(end-start>10000)throw Error('Excessive minor version gap');
    for(let i=start+1;i<=end;i++){
      const to=major+'.'+i;
      const identity=()=>({products:{rename:{},analyze:[]},private:{rename:{}},inspector:'preserve'});
      result.push({from:cursor,to,up:identity(),down:identity()});
      cursor=to;
    }
  }
  for(const entry of entries){
    fill(entry.from);
    result.push(entry);
    cursor=entry.to;
  }
  fill(target);
  route(minimum,target,result);
  route(target,minimum,result);
  return result;
}

// Exclude running labs and dependencies. Only source-owned guides travel with a release.
export function guideRoots(root){
  const paths=[];
  function visit(folder){
    for(const entry of readdirSync(join(root,folder),{withFileTypes:true})){
      if(!entry.isDirectory()||entry.name.startsWith('.')||entry.name==='node_modules')continue;
      const sub=join(folder,entry.name);
      if(entry.name==='contexture'&&existsSync(join(root,sub,'manifest.json')))paths.push(sub);
      else visit(sub);
    }
  }
  if(existsSync(join(root,'contexture/manifest.json')))paths.push('contexture');
  if(existsSync(join(root,'examples')))visit('examples');
  return paths.sort();
}

function planGuide(root,folder,target,entries,plan){
  const dir=join(root,folder);
  const current=JSON.parse(readFileSync(join(dir,'manifest.json')));
  if(current.format!=='contexture/1'||!current.products?.length)throw Error('Invalid sample '+folder);
  if(current.schemaVersion===target)return;
  // Generator-only samples materialize current records at bootstrap.
  if(!existsSync(join(dir,'products'))){
    plan(join(folder,'manifest.json'),JSON.stringify({...current,schemaVersion:target},null,2)+'\n');
    return;
  }
  const scratch=mkdtempSync(join(tmpdir(),'ctx-guide-version-'));
  try{
    const data=join(scratch,'guide');
    cpSync(dir,data,{recursive:true});
    migrate({data,target,entries,worktree:'fixture',state:join(scratch,'state'),backup:join(scratch,'backup')});
    // A release cannot silently discard archives, tasks or owner data during migration.
    const state=join(scratch,'state');
    if(existsSync(state)&&readdirSync(state,{recursive:true}).some(file=>file.split(/[\\/]/).includes('archive')))
      throw Error('Review archived fields before releasing '+folder);
    for(const file of readdirSync(data,{recursive:true,withFileTypes:true})){
      if(!file.isFile())continue;
      const name=relative(data,join(file.parentPath,file.name));
      if(name==='config.json'&&!existsSync(join(dir,name)))continue;
      if(!existsSync(join(dir,name)))throw Error('Review generated migration output before release: '+join(folder,name));
      const updated=readFileSync(join(data,name));
      if(!updated.equals(readFileSync(join(dir,name))))plan(join(folder,name),updated);
    }
  }finally{rmSync(scratch,{recursive:true,force:true})}
}

export function synchronize(root=process.cwd(),write=false){
  const load=file=>readFileSync(join(root,file),'utf8');
  const json=file=>JSON.parse(load(file));
  const manifest=json('manifest.json'),v=manifest.version;
  version(v);
  const semver=v+'.0', changes=new Map();
  function plan(file,text){
    if(Buffer.isBuffer(text)||load(file)!==text)changes.set(file,text);
  }
  const plugin='plugins/contexture';
  for(const file of ['web/package.json','web/package-lock.json','distribution/cli/package.json',
    plugin+'/.codex-plugin/plugin.json',plugin+'/.claude-plugin/plugin.json',plugin+'/gemini-extension.json']){
    let text=load(file).replace(/^  "version": "[^"]+"/m,'  "version": "'+semver+'"');
    const lock=file.endsWith('-lock.json');
    if(lock)text=text.replace(/("": \{\s*"name": "contexture-portal",\s*"version": )"[^"]+"/,(_,prefix)=>prefix+'"'+semver+'"');
    const parsed=JSON.parse(text);
    if(parsed.version!==semver||(lock&&parsed.packages[''].version!==semver))throw Error('Unknown version field in '+file);
    plan(file,text);
  }
  for(const file of ['Cargo.toml','Cargo.lock']){
    const text=load(file), re=/^(name = "contexture"\nversion = )"[^"]+"/m;
    if(!re.test(text))throw Error('Missing Contexture package in '+file);
    plan(file,text.replace(re,(_,prefix)=>prefix+'"'+semver+'"'));
  }
  // A guide created by the plugin must open in the service of the same release.
  const creator=plugin+'/skills/contexture-maintain/scripts/apply.mjs',stamp=/(format:'contexture\/1',schemaVersion:)'[^']+'/;
  const source=load(creator);
  if(!stamp.test(source))throw Error('Missing new guide version in '+creator);
  plan(creator,source.replace(stamp,(_,prefix)=>prefix+"'"+v+"'"));
  const dir=plugin+'/skills/setup/inspector/',index=dir+'releases.json',history=json(index);
  for(const [file,hashes] of Object.entries(history.assets)){
    if(!/^[\w.-]+$/.test(file))throw Error('Unexpected inspector filename');
    const digest=createHash('sha256').update(readFileSync(join(root,dir,file))).digest('hex');
    for(const [previous,versions] of Object.entries(hashes)){
      if(previous===digest||!versions.includes(semver))continue;
      hashes[previous]=versions.filter(v=>v!==semver);
      if(!hashes[previous].length)delete hashes[previous];
    }
    const releases=hashes[digest]??=[];
    if(!releases.includes(semver))releases.push(semver);
  }
  plan(index,JSON.stringify(history,null,2)+'\n');
  const registry='migrations/registry.json';
  const mappings=profiles(json(registry),manifest.minimumSupportedVersion,v);
  plan(registry,JSON.stringify(mappings,null,2)+'\n');
  for(const folder of guideRoots(root))planGuide(root,folder,v,mappings,plan);
  if(changes.size&&!write)throw Error('Run node distribution/version.mjs --write to sync '+[...changes.keys()].join(', '));
  for(const [file,text] of changes)writeFileSync(join(root,file),text);
  return {v,semver,changed:[...changes.keys()]};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3||!['--check','--write'].includes(process.argv[2]))throw Error('Use --check or --write');
  console.log(synchronize(process.cwd(),process.argv[2]==='--write'));
}
