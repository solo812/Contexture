// Refresh the copied inspector assets of a host integration. Shared by
// inspector.mjs upgrade and the release script's --inspector-only. No dependencies.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,realpathSync,renameSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const inspector=join(here,'../inspector');
const json=path=>JSON.parse(readFileSync(path,'utf8'));
export const assets=['contexture.css','contexture-blade.js','contexture-inspect.svg','build.mjs'];
const shipped=[...assets,'ContextureEmbedding.cs'];
export const pluginVersion=()=>json(join(here,'../../../.codex-plugin/plugin.json')).version.split('-')[0];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const newer=(a,b)=>{
  const [x,y]=[a,b].map(v=>String(v).split('.').map(Number));
  for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];
  return false;
};

// Every shipped asset must be listed in releases.json under the version it ships in,
// so a later upgrade recognises an unedited copy. Returns what is missing.
export function missingReleases(plugin=join(here,'../../..')){
  const version=json(join(plugin,'.codex-plugin/plugin.json')).version.split('-')[0];
  const dir=join(plugin,'skills/setup/inspector');
  const {assets:released}=json(join(dir,'releases.json'));
  return shipped.flatMap(file=>{
    const digest=sha(readFileSync(join(dir,file)));
    return released[file]?.[digest]?.includes(version)?[]:[{file,digest,version}];
  });
}

// Name the lines a host changed, so a reviewer can decide without a diff tool.
function difference(host,release){
  const a=host.split('\n'),b=release.split('\n');
  let start=0,end=0;
  while(start<a.length&&start<b.length&&a[start]===b[start])start++;
  while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
  const show=list=>list.slice(0,5).map(line=>'    '+line.slice(0,160)).join('\n')+(list.length>5?'\n    … '+(list.length-5)+' more lines':'');
  const mine=a.length-end-start,theirs=b.length-end-start;
  return 'it differs from this release from line '+(start+1)+' ('+mine+(mine===1?' line':' lines')+' here, '+theirs+' in the release).\n  Here:\n'+show(a.slice(start,a.length-end))+
    '\n  Release:\n'+show(b.slice(start,b.length-end));
}

// inspector.json and the host's build hook stay as they are. A file the host edited
// is replaced only when named in accept, after review.
export function upgrade(dest,product,{accept=[],dry=false}={}){
  const version=pluginVersion();
  if(!lstatSync(dest,{throwIfNoEntry:false})?.isDirectory()||realpathSync(dest)!==dest)throw Error('No inspector integration in '+dest+'. Use install first.');
  const wrong=accept.filter(file=>!assets.includes(file));
  if(wrong.length)throw Error('--accept takes '+assets.join(', ')+', not '+wrong.join(', '));
  const released=json(join(inspector,'releases.json')).assets;
  const pkg=json(join(dest,'package.json'));
  if(newer(pkg.version,version))throw Error('The integration is '+pkg.version+', newer than this plugin ('+version+'). Update the plugin instead.');
  const plan=[],edited=[];
  for(const file of assets){
    const target=join(dest,file),next=readFileSync(join(inspector,file));
    const stat=lstatSync(target,{throwIfNoEntry:false});
    if(stat&&!stat.isFile())throw Error(file+' in '+dest+' is not a regular file. Review it first.');
    const now=stat&&readFileSync(target);
    if(now&&now.equals(next)){plan.push({file,state:'unchanged'});continue}
    if(!now||released[file]?.[sha(now)]||accept.includes(file)){plan.push({file,next,state:now?'replaced':'added',before:now&&sha(now)});continue}
    edited.push(file+' was edited here: '+difference(now.toString(),next.toString()));
  }
  if(edited.length)throw Error('Not upgraded. '+edited.join('\n')+
    '\nReview each edit. Rerun with --accept FILE to replace a reviewed file with this release, or keep the integration as it is.');
  if(!dry){
    for(const {file,next,before} of plan){
      if(!next)continue;
      const target=join(dest,file),temp=join(dest,'.'+file+'.upgrade');
      if(before&&sha(readFileSync(target))!==before)throw Error(file+' changed during the upgrade. Run it again.');
      writeFileSync(temp,next,{mode:existsSync(target)?statSync(target).mode&0o777:0o666&~process.umask()});
      renameSync(temp,target);
    }
    if(pkg.version!==version)writeFileSync(join(dest,'package.json'),JSON.stringify({...pkg,version},null,2)+'\n');
  }
  const list=state=>plan.filter(item=>item.state===state).map(item=>item.file);
  return {product,directory:dest,dry,from:pkg.version,to:version,replaced:list('replaced'),added:list('added'),unchanged:list('unchanged'),
    next:'Rebuild the development map: node contexture/inspector/'+product+'/build.mjs --development, or restart the development server.'};
}
