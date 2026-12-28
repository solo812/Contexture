// Files the software stamps with a version inside a host. An upgrade leaves only its own.
// Anything it does not recognise as software is kept and named, never deleted.
import {lstatSync,readdirSync,readFileSync,rmdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {errorFolder,releaseName} from '../plugins/contexture/skills/contexture-maintain/scripts/conversion.mjs';

const generated=['contexture-blade.js','contexture-map.json','contexture.css','contexture-inspect.svg'];
const bundle=new Set(['.agents','.claude-plugin','LICENSE','LICENSE-MIT-legacy','compose.yaml','contexture-developer-guide.md',
  'distribution','gemini','manifest.json','migrations','plugins','tools']);
const folders=dir=>lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()?readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name):[];
const older=(a,b)=>{
  const [x,y]=[a,b].map(v=>v.split('.').map(Number));
  for(let i=0;i<3;i++)if((x[i]??0)!==(y[i]??0))return (x[i]??0)<(y[i]??0);
  return false;
};
function isRelease(data,version){
  try{
    const manifest=JSON.parse(readFileSync(join(data,version,'manifest.json')));
    return manifest.version===version&&!!manifest.images?.api;
  }catch{return false}
}
// Older releases and inspector builds that an upgrade to target will clear.
export function olderVersions(data,target){
  return [...folders(data).filter(v=>releaseName.test(v)&&older(v,target)&&(isRelease(data,v)||!readdirSync(join(data,v)).length||folders(join(data,v)).includes(errorFolder))),
    ...folders(join(data,'inspector')).flatMap(product=>folders(join(data,'inspector',product,'dev'))
      .filter(v=>/^\d+\.\d+\.\d+$/.test(v)&&older(v,target+'.0')).map(v=>'inspector/'+product+'/dev/'+v))];
}
export function removeOlderBuilds(data,target){
  const removed=[],kept=[];
  for(const path of olderVersions(data,target).filter(p=>p.startsWith('inspector/'))){
    const dir=join(data,path);
    for(const name of generated)if(lstatSync(join(dir,name),{throwIfNoEntry:false})?.isFile())rmSync(join(dir,name));
    if(readdirSync(dir).length)kept.push(path);
    else{rmdirSync(dir);removed.push(path)}
  }
  return {removed,kept};
}
// Call this once the new release works. Until then the old one is the way back.
export function removeOlderReleases(data,target){
  const removed=[],kept=[];
  for(const version of olderVersions(data,target).filter(p=>!p.startsWith('inspector/'))){
    const dir=join(data,version);
    if(!isRelease(data,version)&&readdirSync(dir).length)continue;
    for(const name of readdirSync(dir))if(bundle.has(name))rmSync(join(dir,name),{recursive:true,force:true});
    if(readdirSync(dir).length)kept.push(version);
    else{rmdirSync(dir);removed.push(version)}
  }
  return {removed,kept};
}
