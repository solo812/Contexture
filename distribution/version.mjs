// Materialize package-manager metadata from the root manifest in each CI checkout.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {route,version} from '../migrations/engine.mjs';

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

export function synchronize(root=process.cwd(),write=false){
  const load=file=>readFileSync(join(root,file),'utf8');
  const json=file=>JSON.parse(load(file));
  const manifest=json('manifest.json'),v=manifest.version;
  version(v);
  const semver=v+'.0', changes=new Map();
  function plan(file,text){
    if(load(file)!==text)changes.set(file,text);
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
  const dir=plugin+'/skills/setup/inspector/',index=dir+'releases.json',history=json(index);
  for(const [file,hashes] of Object.entries(history.assets)){
    if(!/^[\w.-]+$/.test(file))throw Error('Unexpected inspector filename');
    const digest=createHash('sha256').update(readFileSync(join(root,dir,file))).digest('hex');
    const releases=hashes[digest]??=[];
    if(!releases.includes(semver))releases.push(semver);
  }
  plan(index,JSON.stringify(history,null,2)+'\n');
  const registry='migrations/registry.json';
  const mappings=profiles(json(registry),manifest.minimumSupportedVersion,v);
  plan(registry,JSON.stringify(mappings,null,2)+'\n');
  if(changes.size&&!write)throw Error('Run node distribution/version.mjs --write to sync '+[...changes.keys()].join(', '));
  for(const [file,text] of changes)writeFileSync(join(root,file),text);
  return {v,semver,changed:[...changes.keys()]};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3||!['--check','--write'].includes(process.argv[2]))throw Error('Use --check or --write');
  console.log(synchronize(process.cwd(),process.argv[2]==='--write'));
}
