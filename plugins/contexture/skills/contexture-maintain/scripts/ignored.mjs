// Guide files a team commits must never become Git-ignored, however large they are.
// Git answers which files are ignored. Patterns are never parsed here, and nobody's
// ignore file is edited.
import {execFileSync} from 'node:child_process';
import {lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {commitFiles} from './commands.mjs';
import {localJson} from './directory.mjs';
import {attempt,blobs,diff,env as clean,git,names,run} from './upkeep.mjs';

// Only an ignore file above a guide file can hide it.
const ignoreFile=/^(?:contexture\/(?:.+\/)?)?\.gitignore$/,exclude='.git/info/exclude';
// The guide files a team commits, in two lists so that each can have its own policy. Both
// are protected today. Inspector builds, downloaded releases, temporary and hidden files are
// in neither list. A product file that is not known to be rebuilt counts as written. So does
// index.json, because it also keeps the history of rule locks.
const generated=/^contexture\/(?:products\/[^/.][^/]*\/(?:reference|frontend|backend|documentation|tests)\.json|reference\/[^/.][^/]*\/[^/.][^/]*\.json|diagrams\/(?:solution\.html|index\.json|parts\/[^/.][^/]*\.js|product-[^/]+\.json))$/;
const authored=/^contexture\/(?:(?:manifest|config|ontology)\.json|business_protections(?:_declined)?\.yaml|\d+\.\d+\/conversion_errors\/[^/.][^/]*\.json|products\/(?:[^/.][^/]*\/)+[^/.][^/]*\.(?:json|html)|inspector\/[^/.][^/]*\/inspector\.json)$/;
const kindOf=path=>generated.test(path)?'generated':authored.test(path)?'authored':null;
const protectedKinds=new Set(['authored','generated']);
// The files on disk, and those every guide gets even if they are missing right now.
function guideFiles(root){
  const manifest=attempt(()=>localJson(root,'contexture/manifest.json'),null);
  if(manifest?.format!=='contexture/1'||!Array.isArray(manifest.products))return [];
  const list=(dir,recursive=false)=>attempt(()=>readdirSync(join(root,dir),{recursive}),[]).map(name=>dir+'/'+name.split(sep).join('/'));
  return [...new Set(['contexture/manifest.json','contexture/business_protections.yaml','contexture/diagrams/solution.html','contexture/diagrams/index.json','contexture/diagrams/parts/guide-0.js',
    ...manifest.products.flatMap(p=>['contexture/reference/'+p+'/index-0.json',...['index','reference','frontend','backend','documentation','tests'].map(name=>'contexture/products/'+p+'/'+name+'.json')]),
    ...list('contexture'),...list('contexture').filter(dir=>/^contexture\/\d+\.\d+$/.test(dir)).flatMap(dir=>list(dir+'/conversion_errors')),...list('contexture/products',true),...list('contexture/reference',true),...list('contexture/diagrams',true),...list('contexture/inspector').map(dir=>dir+'/inspector.json').filter(path=>attempt(()=>lstatSync(join(root,path),{throwIfNoEntry:false}),null))])].filter(path=>protectedKinds.has(kindOf(path)));
}
// One Git call for every file. --no-index also counts a file that is already tracked.
function ask(root,files,before=[]){
  let out;
  // This command refuses the literal path setting that the shared Git helper uses.
  try{out=execFileSync('git',['-C',root,...before,'check-ignore','--no-index','--verbose','-z','--stdin'],{env:clean,input:files.join('\0')+'\0',encoding:'utf8',stdio:['pipe','pipe','ignore'],maxBuffer:64*1024*1024})}
  catch(error){if(error.status!==1)throw error;return []}
  const cells=out.split('\0'),rows=[];
  // A pattern that starts with ! keeps the file.
  for(let i=0;i+3<cells.length;i+=4)if(!cells[i+2].startsWith('!'))rows.push({source:cells[i],line:Number(cells[i+1]),pattern:cells[i+2],path:cells[i+3],kind:kindOf(cells[i+3])});
  return foldersOf(files,rows);
}
// The parts of a folder come and go with each refresh. A line that hides all of them is one
// finding, so that a new part is not reported as news. A part hidden on its own is named.
const partFolder=path=>/^contexture\/(?:diagrams\/parts|reference\/[^/]+)\/(?=[^/]+$)/.exec(path)?.[0];
function foldersOf(files,rows){
  const all=new Map(),hidden=new Map(),count=(map,key)=>map.set(key,(map.get(key)??0)+1),line=row=>partFolder(row.path)+'\0'+row.source+'\0'+row.line;
  for(const path of files)if(partFolder(path))count(all,partFolder(path));
  for(const row of rows)if(partFolder(row.path))count(hidden,line(row));
  const seen=new Set();
  return rows.flatMap(row=>{
    const folder=partFolder(row.path);
    if(!folder||hidden.get(line(row))<all.get(folder))return [row];
    return seen.has(folder)?[]:(seen.add(folder),[{...row,path:folder}]);
  });
}
export function ignored(root){
  const files=guideFiles(root);
  return files.length?ask(root,files):[];
}
// What Git would ignore if the ignore files held other text. The guide files are not
// needed for that, so only the ignore files go into a temporary folder.
function supposing(root,contentOf,excludes){
  const files=guideFiles(root),dirs=new Set(['']);
  if(!files.length)return [];
  for(const file of files)for(let dir=dirname(file);dir!=='.'&&!dirs.has(dir);dir=dirname(dir))dirs.add(dir);
  const scratch=mkdtempSync(join(tmpdir(),'contexture-ignore-'));
  try{
    for(const dir of dirs){
      const text=contentOf((dir&&dir+'/')+'.gitignore');
      if(text===undefined||text===null)continue;
      mkdirSync(join(scratch,'tree',dir),{recursive:true});
      writeFileSync(join(scratch,'tree',dir,'.gitignore'),text);
    }
    mkdirSync(join(scratch,'tree'),{recursive:true});
    const options=['--git-dir='+git(root,'rev-parse','--absolute-git-dir').trimEnd(),'--work-tree='+join(scratch,'tree')],other=join(scratch,'exclude');
    if(excludes!==undefined){writeFileSync(other,excludes??'');options.push('-c','core.excludesFile='+other)}
    return ask(join(scratch,'tree'),files,options).map(row=>row.source===other?{...row,source:exclude}:row);
  }finally{rmSync(scratch,{recursive:true,force:true})}
}
// Git does not follow a linked .gitignore.
const onDisk=root=>path=>attempt(()=>lstatSync(join(root,path)).isFile()?readFileSync(join(root,path)):null,null);

// The text an edit tool will leave behind, null for none and undefined when unsure.
function resulting(event,file,cwd){
  const input=event.tool_input??{},text=attempt(()=>readFileSync(file,'utf8'),null);
  if(event.tool_name==='apply_patch')return patched(String(typeof input==='string'?input:input.command??input.patch??input.input??''),file,cwd,text);
  if(typeof input.content==='string')return input.content;
  let now=text??'';
  for(const {old_string:old,new_string:next,replace_all,allow_multiple,expected_replacements} of Array.isArray(input.edits)?input.edits:[input]){
    if(typeof old!=='string'||typeof next!=='string')return;
    if(!old){if(now)return;now=next;continue}
    const parts=now.split(old);
    if(parts.length<2||parts.length>2&&!replace_all&&!allow_multiple&&!(expected_replacements>1))return;
    now=parts.join(next);
  }
  return now;
}
function patched(patch,file,cwd,text){
  const at=name=>resolve(cwd,name.trim())===file,parts=patch.replaceAll('\r\n','\n').split(/^(?=\*\*\* (?:(?:Add|Update|Delete) File: |End Patch))/m)
    .map(part=>({part,head:/^\*\*\* (Add|Update|Delete) File: (.+)\n?/.exec(part),to:/^\*\*\* Move to: (.+)\n?/m.exec(part)})).filter(({head,to})=>head&&(at(head[2])||to&&at(to[1])));
  if(parts.length!==1||!at(parts[0].head[2]))return;
  const [{part,head,to}]=parts;
  if(head[1]==='Delete'||to)return null;
  const body=part.slice(head[0].length).replace(/\n$/,'');
  if(head[1]==='Add')return body.split('\n').filter(l=>l.startsWith('+')).map(l=>l.slice(1)+'\n').join('');
  if(text===null)return;
  let lines=text.replace(/\n$/,'').split('\n');
  for(const hunk of body.split(/^@@.*(?:\n|$)/m).filter(Boolean)){
    const rows=hunk.replace(/\n$/,'').split('\n').filter(l=>!l.startsWith('*** ')),old=rows.filter(l=>!l.startsWith('+')).map(l=>l.slice(1)),next=rows.filter(l=>!l.startsWith('-')).map(l=>l.slice(1));
    const found=old.length?lines.flatMap((_,i)=>old.every((l,j)=>lines[i+j]===l)?[i]:[]):[lines.length];
    if(found.length!==1)return;
    lines=lines.toSpliced(found[0],old.length,...next);
  }
  return lines.join('\n')+'\n';
}
// The checkout folder whose .git/info/exclude this is.
export const excludeOf=file=>file.split(sep).join('/').endsWith('/'+exclude)?dirname(dirname(dirname(file))):null;
// Guide files that an edit would newly hide. An edit it cannot work out is left to the
// check at the end of the turn.
export function editHides(root,event,files,cwd){
  const texts=new Map();
  for(const {file,path} of files)if(ignoreFile.test(path)||path===exclude){
    const text=resulting(event,file,cwd);
    if(text!==undefined)texts.set(path,text);
  }
  if(!texts.size)return [];
  const already=new Set(ignored(root).map(row=>row.path)),disk=onDisk(root);
  return supposing(root,path=>texts.has(path)?texts.get(path):disk(path),texts.get(exclude)).filter(row=>!already.has(row.path)&&!already.has(partFolder(row.path)));
}
// Guide files hidden by the ignore files as a commit would save them. env lets Git's own
// hook name its temporary index. command is what an agent is about to run.
export function commitHides(root,files,{env,command}={}){
  if(![...files].some(path=>ignoreFile.test(path)))return [];
  const options=env?{env}:{},tracked=run(root,['ls-files','-z','--','.gitignore','contexture'],{encoding:'utf8',...options}).split('\0').filter(path=>ignoreFile.test(path));
  const staged=blobs(root,'',tracked,options),disk=onDisk(root);
  // The command itself can stage a newer version first.
  const dirty=command?diff(root).filter(path=>ignoreFile.test(path)):[],untracked=command?names(root,'ls-files','--others','--exclude-standard','-z','--','.gitignore','contexture').filter(path=>ignoreFile.test(path)):[];
  const newer=command?commitFiles(root,command,{staged:[],dirty,untracked}):new Set();
  // A personal exclude file is not part of the commit.
  return supposing(root,path=>newer.has(path)?disk(path):staged.get(path)).filter(row=>!isAbsolute(row.source)&&ignoreFile.test(row.source));
}

const said={authored:['written','Written guide files hold your team’s rules, records and settings. Nothing can rebuild them, so they must stay in Git.'],
  generated:['rebuilt','Rebuilt guide files are output that Contexture can make again, but the team still shares them in Git. Ask the user before changing how they are tracked.']};
function places(rows){
  const lines=new Map(),kinds=Object.keys(said).filter(kind=>rows.some(row=>row.kind===kind));
  for(const row of rows){const key=row.source+'\0'+row.line;(lines.get(key)??lines.set(key,[]).get(key)).push(row)}
  const text=[...lines.values()].slice(0,5).map(found=>'Line '+found[0].line+' of '+found[0].source+', '+JSON.stringify(found[0].pattern.slice(0,120))+', hides '+kinds.flatMap(kind=>{
    const [first,...more]=found.filter(row=>row.kind===kind);
    return first?[first.path+(more.length?' and '+more.length+' more '+said[kind][0]+' guide file'+(more.length===1?'':'s'):' ('+said[kind][0]+')')]:[];
  }).join(', and ')+'.');
  return [...text,...(lines.size>5?[(lines.size-5)+' more lines do the same.']:[]),...kinds.map(kind=>said[kind][1])].join('\n');
}
const size='A large file is not a reason to ignore it. If its size is the worry, ask the user and wait for their answer.';
export const editText=rows=>'This edit would make Git ignore guide files that the team commits.\n'+places(rows)+'\nLeave that line out. '+size;
export const commandText=rows=>'After this command Git ignores guide files that the team commits.\n'+places(rows)+'\nTake that line out now. '+size;
export const commitText=rows=>'This commit would save an ignore file that hides guide files the team commits.\n'+places(rows)+'\nTake that line out, stage the ignore file and commit again. '+size;
export const personText=rows=>'Contexture: this commit would make Git ignore guide files that your team shares.\n'+places(rows)+
  '\nTake that line out, stage the ignore file and commit again. A large file still has to be shared, or teammates and their agents work without it. This commit was stopped. Your files are unchanged.';
export const foundUser=rows=>'Contexture: Git is ignoring guide files that your team shares, so changes to them can be missed.\n'+places(rows)+'\nTake that line out to share them again.';
export const foundAgent=rows=>'Git is ignoring guide files that the team commits.\n'+places(rows)+'\nIf you added that line in this session, take it out now. Otherwise tell the user and ask before you change it. '+size;
