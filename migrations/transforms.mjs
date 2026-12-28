// Upgrade steps that rewrite guide files. The registry names them, one file each in
// transforms/. The developer guide explains the shape under "Write an upgrade step".
import {lstatSync,mkdirSync,readdirSync,readFileSync,renameSync,rmdirSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';

const folder=join(dirname(fileURLToPath(import.meta.url)),'transforms');
export const transforms=new Map();
for(const name of readdirSync(folder).filter(f=>f.endsWith('.mjs')).sort())
  transforms.set(name.slice(0,-4),(await import(pathToFileURL(join(folder,name)))).default);

const key=/^[a-z0-9][a-z0-9-]*$/,name=/^\.?[A-Za-z0-9][A-Za-z0-9_-]*(\.[a-z0-9]+)?$/;
// These hold the version itself or have their own writer.
const reserved=['manifest.json','config.json','products','inspector','tasks'];
export function checkTransform(id,step){
  const fail=why=>{throw Error('Upgrade step '+id+' '+why)};
  if(!key.test(id)||!step)fail('has no file in migrations/transforms');
  if(typeof step.changes!=='string'||!step.changes.trim())fail('must say in "changes" what it changes');
  if(!Array.isArray(step.writes??[])||(step.writes??[]).some(p=>typeof p!=='string'||!name.test(p)||/^\d/.test(p)||reserved.includes(p)))
    fail('may only list new top-level names under contexture/ in "writes"');
  const parts=['record','guide','private'].filter(part=>step.up?.[part]||step.down?.[part]);
  if(!parts.length)fail('changes nothing');
  for(const part of parts)for(const [what,action] of [['an up',step.up],['a down',step.down],['an outdated',step.outdated]])
    if(typeof action?.[part]!=='function')fail('needs '+what+' function for '+part);
  return step;
}
// Every release since 1.10 names its steps, or says in "changes" that nothing changes format,
// so nobody can ship a version whose upgrade was forgotten. version.mjs fills a new version with an empty step, which stops here.
export function checkRelease(entries,{since='1.10',compare,available=transforms}){
  const used=new Set();
  for(const entry of entries){
    const [up,down]=[entry.up,entry.down].map(profile=>profile?.products?.transforms??[]);
    for(const id of [...up,...down]){checkTransform(id,available.get(id));used.add(id)}
    if(!isDeepStrictEqual([...up].sort(),[...down].sort()))throw Error('Release '+entry.to+' must undo the same upgrade steps in "down"');
    if(compare(entry.to,since)>=0&&!up.length&&(typeof entry.changes!=='string'||!entry.changes.trim()))
      throw Error('Release '+entry.to+' has no upgrade step yet. In migrations/registry.json name the step of every changed file format in "transforms", up and down. '+
        'If no format changed, say so in one sentence in "changes".');
  }
  for(const id of available.keys())if(!used.has(id))throw Error('Upgrade step '+id+' belongs to no release. Name it in migrations/registry.json.');
}

const put=(file,bytes)=>{
  mkdirSync(dirname(file),{recursive:true});
  const scratch=file+'.'+randomUUID();
  writeFileSync(scratch,bytes,{flag:'wx'});
  renameSync(scratch,file);
};
// What a step may do to the guide as a whole. Nothing reaches the disk until commit, so a
// step that fails halfway leaves every file as it was.
export function workspace(data,{manifest,from,to,writes=[]}){
  const pending=new Map(),problems=[];
  const allowed=new Set(['products','inspector',...writes]);
  const at=path=>{
    if(typeof path!=='string'||!path||path.split('/').some(p=>!p||p==='.'||p==='..'||p.includes('\\')))throw Error('Expected a path inside contexture/, got '+path);
    return join(data,path);
  };
  const change=(path,bytes)=>{
    at(path);
    if(!allowed.has(path.split('/')[0]))throw Error('This step does not list '+path.split('/')[0]+' in "writes"');
    pending.set(path,bytes);
  };
  const exists=path=>pending.has(path)?pending.get(path)!==null:!!lstatSync(at(path),{throwIfNoEntry:false})||[...pending].some(([p,b])=>b!==null&&p.startsWith(path+'/'));
  const text=path=>{
    if(!exists(path))throw Error('Missing contexture/'+path);
    return pending.has(path)?String(pending.get(path)):readFileSync(at(path),'utf8');
  };
  const guide={manifest:structuredClone(manifest),products:[...manifest.products],from,to,exists,text,
    read(path){try{return JSON.parse(text(path))}catch(error){throw Error('contexture/'+path+' cannot be read. '+error.message)}},
    list(path){
      const names=new Set(lstatSync(at(path),{throwIfNoEntry:false})?.isDirectory()?readdirSync(at(path)):[]);
      for(const [file,bytes] of pending)if(file.startsWith(path+'/')){
        const [first,...rest]=file.slice(path.length+1).split('/');
        if(bytes!==null)names.add(first);else if(!rest.length)names.delete(first);
      }
      return [...names].sort();
    },
    write(path,value){change(path,typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2)+'\n')},
    remove(path){change(path,null)},
    problem(row){problems.push(row)}};
  return {guide,problems,commit(){
    for(const [path,bytes] of pending){
      const file=at(path);
      if(bytes!==null){put(file,bytes);continue}
      rmSync(file,{recursive:true,force:true});
      for(let dir=dirname(file);dir!==data&&lstatSync(dir,{throwIfNoEntry:false})&&!readdirSync(dir).length;dir=dirname(dir))rmdirSync(dir);
    }
  }};
}
