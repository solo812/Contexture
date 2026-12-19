// Store editable public text for each retired version. Never run an old checkout's code.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
export const archive='web/docs/versions';
export const languages=['en','es','pt-BR','fr','de','ja','zh-CN'];
export const setup=id=>'docs/get-started/'+(id==='en'?'README':id)+'.md';
export const topics=new Map(languages.map(id=>[setup(id),id==='en'?'get-started':id+'/get-started']));
for(const name of ['showcases','community','releases','manual-install','operations'])topics.set('docs/'+name+'.md',name);
topics.set('docs/README.md','guides');
topics.set('examples/monorepo/README.md','fieldwork');
export const interactive=new Map([
  ['docs/file-fingerprints.html','Check manual edits between sessions'],
  ['docs/merge-review.html','Reconcile a guide changed on both branches']
]);
const sources=[...topics.keys()];
const manual='contexture-developer-guide.md';
const versionPattern=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))?$/;
const git=(dir,...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',maxBuffer:8*1024*1024});
const current=dir=>JSON.parse(readFileSync(join(dir,'manifest.json'))).version;
const newer=(a,b)=>a.localeCompare(b,'en',{numeric:true});
const at=(dir,ref)=>git(dir,'rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
function versionAt(dir,sha){
  if(!git(dir,'ls-tree','--name-only',sha,'--','manifest.json').trim()){
    // Releases before the software manifest used release-X.Y.Z-<revision>.
    const versions=git(dir,'tag','--points-at',sha,'--list','release-*').split('\n')
      .map(tag=>/^release-(\d+\.\d+\.\d+)-[a-f0-9]+$/.exec(tag)?.[1]).filter(Boolean);
    if(versions.length===1)return versions[0];
    throw Error('Missing software manifest at '+sha);
  }
  return JSON.parse(git(dir,'show',sha+':manifest.json')).version;
}
export function saveVersion(ref,dir=root){
  const sha=at(dir,ref),version=versionAt(dir,sha);
  if(!versionPattern.test(version)||newer(version,current(dir))>=0)throw Error('Only archive an earlier software version.');
  const folder=join(dir,archive,version);
  if(existsSync(folder))throw Error('Existing archive preserved for '+version);
  const names=new Set(git(dir,'ls-tree','-r','--name-only',sha,'--',...sources,...interactive.keys()).trim().split('\n'));
  if(!names.has(setup('en'))||!names.has('docs/README.md'))throw Error('Missing public guides at '+sha);
  const files=new Map([['revision.txt',sha+'\n']]);
  for(const file of sources)if(names.has(file))files.set(file,git(dir,'show',sha+':'+file));
  for(const [file,heading] of interactive)if(names.has(file)){
    const section=git(dir,'show',sha+':'+manual).split('### '+heading+'\n')[1]?.split(/\n#{2,3} /,1)[0];
    if(!section)throw Error('Missing interactive guide section for '+file);
    files.set(file.replace(/\.html$/,'.md'),'### '+heading+'\n\n'+section.trim()+'\n');
  }
  for(const [file,body] of files){
    mkdirSync(dirname(join(folder,file)),{recursive:true});
    writeFileSync(join(folder,file),body,{flag:'wx'});
  }
  return version;
}

// A PR that increments the manifest must include the last main copy. A
// correction to an older manual must never be overwritten by regeneration.
export function checkArchives(base,dir=root){
  const sha=at(dir,base),prior=versionAt(dir,sha);
  if(prior!==current(dir)){
    const file=join(dir,archive,prior,'revision.txt');
    const recorded=existsSync(file)&&readFileSync(file,'utf8').trim();
    if(!recorded||!/^[a-f0-9]{40}$/.test(recorded)||versionAt(dir,recorded)!==prior||
       git(dir,'diff','--name-only',recorded,sha,'--',...sources,...interactive.keys()).trim())
      throw Error('Archive the previous documentation with node web/docs/versions.mjs --archive '+sha+' before publishing.');
    const previous=git(dir,'ls-tree','-r','--name-only',sha,'--',...sources,...interactive.keys()).trim().split('\n').filter(Boolean);
    for(const path of previous){
      const saved=join(dir,archive,prior,path.replace(/\.html$/,'.md'));
      if(!existsSync(saved))throw Error('Missing archived page '+saved);
    }
  }
  const paths=git(dir,'ls-tree','-r','--name-only',sha,'--',archive).trim().split('\n').filter(Boolean);
  for(const path of paths){
    if(!existsSync(join(dir,path)))throw Error('Missing archived page '+path);
    if(path.endsWith('/revision.txt')&&readFileSync(join(dir,path),'utf8')!==git(dir,'show',sha+':'+path))
      throw Error('Preserve the source revision of '+path);
  }
}

export function archiveOnBump(dir=root){
  if(!existsSync(join(dir,'.git')))return;
  const sha=at(dir,'HEAD'),prior=versionAt(dir,sha);
  if(prior===current(dir)||existsSync(join(dir,archive,prior)))return;
  return saveVersion(sha,dir);
}

export function editions(dir=root){
  const latest=current(dir);
  const older=existsSync(join(dir,archive))?readdirSync(join(dir,archive)).filter(v=>!v.startsWith('.')):[];
  if(!versionPattern.test(latest)||older.some(v=>!versionPattern.test(v)||newer(v,latest)>=0))throw Error('Invalid documentation version.');
  const result=[latest,...older.sort((a,b)=>newer(b,a))].map(version=>{
    const live=version===latest;
    const prefix=live?'':archive+'/'+version+'/';
    const revision=live?'main':readFileSync(join(dir,prefix,'revision.txt'),'utf8').trim();
    if(!live&&!/^[a-f0-9]{40}$/.test(revision))throw Error('Invalid archive revision for '+version);
    const files=new Map();
    for(const [file,route] of topics)if(existsSync(join(dir,prefix,file)))files.set(file,route+'/index.html');
    for(const file of interactive.keys())if(existsSync(join(dir,prefix,live?file:file.replace(/\.html$/,'.md'))))files.set(file,file);
    if(!files.has(setup('en'))||!files.has('docs/README.md'))throw Error('Incomplete documentation for '+version);
    return {version,live,prefix,revision,files};
  });
  // Keep preview URLs available without changing the stable landing page.
  // Only pages with their own draft source override the stable instructions.
  const preview=join(dir,'web/docs/preview');
  if(existsSync(preview))for(const version of readdirSync(preview).sort((a,b)=>newer(b,a))){
    if(!versionPattern.test(version)||newer(version,latest)<=0)continue;
    const prefix='web/docs/preview/'+version+'/';
    const files=new Map(result[0].files);
    for(const file of interactive.keys()){
      if(existsSync(join(dir,prefix,file.replace(/\.html$/,'.md'))))files.set(file,file);
    }
    result.push({version,live:false,preview:true,prefix,revision:'main',files});
  }
  return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [, ,command,ref]=process.argv;
  if(command==='--archive'&&ref)console.log('Archived '+saveVersion(ref));
  else if(command==='--check'&&ref)checkArchives(ref);
  else throw Error('Use --archive REVISION or --check BASE.');
}
