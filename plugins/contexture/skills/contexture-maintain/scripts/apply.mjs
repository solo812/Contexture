// Build a Git-portable index without loading or executing the host's application.
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,readdirSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,writeFileSync,unlinkSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {parseArgs,isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const requireThat=(ok,why)=>{if(!ok)throw Error(why)};
const slug=/^[a-z0-9][a-z0-9-]{0,63}$/;
const skip=/(^|\/)(\.|vendor\/|third-party\/|contexture\/|node_modules\/|env\/|bin\/|obj\/|dist\/|target\/|coverage\/|generated\/|build\/|wwwroot\/lib\/|migrations\/)|secret|credential|keyvault|\.min\.|\.generated\.|\.g\.cs$|[\\:\x00-\x1f]/i;
const extensions=/\.(cshtml|razor|cs|[mc]?jsx?|tsx?|css|scss|html?|vue|svelte|py|java|go|rb|rs|php|kt|sql|mdx?|adoc|rst)$/i;
const classify=path=> /(^|\/)(tests?|specs?|e2e|__tests__)(\/|\.)|\.(spec|test)\.|tests\.cs$/i.test(path)?'tests':
  /(^|\/)docs\/|\.(mdx?|adoc|rst)$/i.test(path)?'documentation':
  /\.(cshtml|razor|css|scss|html?|vue|svelte|jsx|tsx)$/i.test(path)||/(^|\/)(client|frontend|wwwroot|views|js|ui|components)\//i.test(path)?'frontend':
  /\.[mc]?[jt]s$/i.test(path)&&!/(^|\/)(api|server|backend)\//i.test(path)?'frontend':'backend';

export function inventory(root,revision,roots,staged,workingTree=false){
  root=realpathSync(root);
  const git=(args,input)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{input,maxBuffer:64*1024*1024});
  const rows=git(workingTree?['ls-files','-z','--cached','--others','--exclude-standard','--',...roots]:staged?['ls-files','--stage','-z','--',...roots]:
    ['ls-tree','-rz',revision,'--',...roots]).toString().split('\0').filter(Boolean);
  const files=[];
  for(const row of rows){
    const tab=row.indexOf('\t'),path=workingTree?row:row.slice(tab+1);
    const [mode,type,ref]=row.slice(0,tab).split(' ');
    requireThat(!staged||ref==='0','Resolve index conflicts before assessment');
    if((!workingTree&&!/^100(644|755)$/.test(mode))||path==='contexture-developer-guide.md'||path.length>400||skip.test(path)||!extensions.test(path))continue;
    files.push({path,oid:staged?type:ref});
  }
  requireThat(files.length>0&&files.length<=20000,'Select source roots with 1 to 20,000 eligible files');
  const layers={frontend:[],backend:[],tests:[],documentation:[]};
  if(workingTree){
    for(const path of [...new Set(files.map(f=>f.path))].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))){
      const bytes=diskBytes(root,path);
      if(bytes&&!bytes.includes(0))layers[classify(path)].push({path,digest:sha(bytes)});
    }
    requireThat(Object.values(layers).some(list=>list.length),'No eligible working tree files');
    return layers;
  }
  for(let i=0;i<files.length;i+=100){
    const batch=files.slice(i,i+100);
    const sizes=git(['cat-file','--batch-check=%(objectsize)'],batch.map(f=>f.oid+'\n').join('')).toString().trim().split('\n');
    const selected=batch.filter((_,j)=>Number(sizes[j])<=512*1024);
    if(!selected.length)continue;
    const bytes=git(['cat-file','--batch'],selected.map(f=>f.oid+'\n').join(''));
    let cursor=0;
    for(const {path,oid} of selected){
      const end=bytes.indexOf(10,cursor);
      const [id,kind,length]=bytes.subarray(cursor,end).toString().split(' ');
      requireThat(id===oid&&kind==='blob','Unable to read Git source');
      const content=bytes.subarray(end+1,end+1+Number(length));
      cursor=end+Number(length)+2;
      if(!content.includes(0))layers[classify(path)].push({path,digest:sha(content)});
    }
  }
  return layers;
}
export function directory(dir){
  if(!existsSync(dir))mkdirSync(dir);
  requireThat(lstatSync(dir).isDirectory(),'Expected a directory without symbolic links');
}
export function read(path){
  if(!existsSync(path))return null;
  requireThat(lstatSync(path).isFile(),'Refusing a non-regular JSON target');
  return JSON.parse(readFileSync(path));
}
export function save(path,value,prior){
  if(isDeepStrictEqual(value,prior))return 0;
  const scratch=path+'.'+randomUUID()+'.tmp';
  try {
    writeFileSync(scratch,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    requireThat(isDeepStrictEqual(read(path),prior),'A concurrent edit needs review');
    renameSync(scratch,path);
  }finally{if(existsSync(scratch))unlinkSync(scratch)}
  return 1;
}
export function entry(kind,key,title,summary,links=[],fields={}){
  const body=kind==='business-rule'?'Canonical text':'Description';
  return {id:kind+':'+key,kind,key,title,summary,source:'Repository',row:0,links,
    fields:{Title:title,[body]:summary,'Related records':links.join('\n'),...fields},
    editable:['Title',body,'Related records'],title_field:'Title',summary_field:body,version:1,history:[]};
}
export function groups(layers){
  const inbox=new Map();
  for(const [layer,files] of Object.entries(layers))for(const file of files){
    const module=file.path.match(/(?:^|\/)Features\/([^/]+)\//i)?.[1]||file.path.split('/').slice(0,-1).at(0)||'Application';
    const key=module.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'source-'+sha(module).slice(0,12);
    if(!inbox.has(key))inbox.set(key,{name:module.replace(/([a-z])([A-Z])/g,'$1 $2'),files:[]});
    inbox.get(key).files.push({...file,layer});
  }
  return inbox;
}

// Keep provider discovery separate from application inventory. Never follow links,
// read provider configuration or copy raw instructions into a dispatch prompt.
const instruction=/^(?:AGENTS\.md|CLAUDE\.md|GEMINI\.md|README(?:\.md)?|CONTRIBUTING\.md|\.cursorrules|\.github\/(?:copilot-instructions\.md|instructions\/.+\.instructions\.md)|\.(?:agents|claude)\/skills\/[^/]+\/SKILL\.md|\.cursor\/rules\/[^/]+\.mdc)$/i;
export const providerFile=path=>instruction.test(path)||/^docs\/[^/]+\.(md|html?|adoc|rst)$/i.test(path);
export function diskBytes(root,path){
  requireThat(typeof path==='string'&&path.split('/').every(s=>s&&s!=='.'&&s!=='..')&&
    (providerFile(path)&&!/(secret|credential|keyvault|\/\.)/i.test(path)||!skip.test(path)&&extensions.test(path)),'Unsafe source path');
  const absolute=join(root,path);
  const stat=lstatSync(absolute,{throwIfNoEntry:false});
  if(!stat?.isFile()||stat.size>512*1024||realpathSync(absolute)!==absolute)return;
  return readFileSync(absolute);
}
export function discover(root,revision,staged,workingTree,layers){
  const git=(...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{maxBuffer:32*1024*1024});
  const rows=git(...(workingTree?['ls-files','--cached','--others','--exclude-standard','-z']:
    staged?['ls-files','--stage','-z']:['ls-tree','-rz',revision])).toString().split('\0');
  const providers=[];
  for(const row of rows){
    const path=workingTree?row:row.slice(row.indexOf('\t')+1);
    if(!providerFile(path)||/secret|credential|keyvault|[\\:\x00-\x1f]|\/\./i.test(path))continue;
    if(!workingTree&&!/^100(644|755) /.test(row))continue;
    const ref=(staged?'':revision)+':'+path;
    if(!workingTree&&Number(git('cat-file','-s',ref))>512*1024)continue;
    const bytes=workingTree?diskBytes(root,path):git('cat-file','blob',ref);
    if(!bytes||bytes.includes(0))continue;
    const hints=[];
    if(instruction.test(path)){
      const body=bytes.toString();
      for(const [name,pattern] of Object.entries({
        spreadsheet:/google sheets?|docs\.google\.com\/spreadsheets|workbook/i,
        wiki:/\b(?:notion|confluence|wiki)\b/i,
        tracker:/\b(?:jira|linear|issue tracker)\b/i,
        mcp:/\bmcp\b/i
      }))if(pattern.test(body))hints.push(name);
    }
    providers.push({path,digest:sha(bytes),hints});
  }
  for(const file of layers.documentation){
    if(!providerFile(file.path))providers.push({...file,hints:[]});
  }
  return providers.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}

export function withLock(root,action){
  const lock=join(execFileSync('git',['-C',root,'rev-parse','--absolute-git-dir'],{encoding:'utf8'}).trim(),'contexture-trace.lock');
  try{writeFileSync(lock,String(process.pid),{flag:'wx'})}
  catch(error){if(error.code==='EEXIST')throw Error('Another Contexture writer holds '+lock);throw error}
  try{return action()}finally{unlinkSync(lock)}
}
export const digestOf=value=>sha(JSON.stringify(value));
export function summary(items){
  const counts={};
  for(const item of items)counts[item.state]=(counts[item.state]||0)+1;
  return counts;
}
export function buildWork(repo,product,layers,providers,groups,old,operation){

  requireThat(!old||old.format==='contexture-traces/1'&&old.repo===repo&&old.product===product,'Unknown trace index');
  const prior=new Map(old?.items.map(i=>[i.id,i]));
  const items=[];
  const inputs=new Map([...Object.values(layers).flat(),...providers].map(f=>[f.path,f.digest]));
  const guidance=digestOf(providers.filter(p=>instruction.test(p.path)));
  function add(id,layer,key,files){
    const paths=files.map(f=>f.path);
    const fingerprint=digestOf([guidance,files]);
    const item={id,layer,feature:key,paths,fingerprint,state:'pending'};
    const previous=prior.get(id);
    prior.delete(id);
    if(previous){
      const drift=previous.fingerprint!==fingerprint||previous.state==='removed'||
        previous.results?.some(r=>{
          if(r.refs.some(ref=>inputs.get(ref.path)!==ref.digest))return true;
          if(!r.key)return false;
          if(!slug.test(r.key))throw Error('Invalid trace result');
          const record=operation(r.key);
          return !record||digestOf(record)!==r.digest||record.evidence?.some(e=>inputs.get(e.path)!==e.sha256);
        });
      if(!drift)items.push(previous);
      else items.push({...item,state:'review',history:[...(previous.history||[]),...(previous.results||[])]});
    }else items.push(item);
  }
  for(const layer of ['backend','frontend','tests','documentation']){
    for(const [key,group] of groups){
      const slices=new Map();
      for(const f of group.files.filter(f=>f.layer===layer)){
        const useCase=f.path.match(/\/UseCases\/([^/]+)\//i)?.[1]||'';
        const suffix=useCase?'-'+useCase.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase().replace(/[^a-z0-9-]/g,'-'):'';
        const id=layer+':'+key+(suffix?'/'+suffix.slice(1):'');
        if(!slices.has(id))slices.set(id,[]);
        slices.get(id).push(f);
      }
      for(const [id,files] of slices){
        // Bound every brief even when a host has no feature or use case folders.
        for(let start=0;start<files.length;start+=24){
          add(start?id+'#'+(1+start/24):id,layer,key,files.slice(start,start+24));
        }
      }
    }
  }
  const scoped=new Set(layers.documentation.map(f=>f.path));
  for(const p of providers)if(!scoped.has(p.path))add('provider:'+p.path,'provider',null,[p]);
  for(const p of prior.values()){
    const {claim,...item}=p;
    items.push({...item,state:'removed'});
  }
  return {format:'contexture-traces/1',repo,product,providers,items};
}
function workIndex(dir,repo,product,layers,providers,sourceGroups,inspect=false){
  const file=join(dir,'trace-work.json'),old=read(file);
  const result=buildWork(repo,product,layers,providers,sourceGroups,old,key=>{
    const operations=join(dir,'operations');
    if(!existsSync(operations))return null;
    directory(operations);
    return read(join(operations,key+'.json'));
  });
  if(inspect)return result;
  return {changed:save(file,result,old),work:summary(result.items)};
}

export function apply(options){
  return withLock(options.root,()=>refresh(options));
}
export function inspectProduct(root,product){
  return refresh({root,product,workingTree:true,inspect:true});
}
function refresh({root,repo,product,include=[],staged=false,workingTree=false,inspect=false}){
  requireThat(!staged||!workingTree,'Choose one source snapshot');
  root=realpathSync(root);
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  requireThat(!git('rev-parse','--show-prefix'),'Select the checkout root');
  // A working-tree assessment also works in a new, uncommitted application.
  const revision=workingTree?null:git('rev-parse','--verify','HEAD');
  const data=join(root,'contexture');
  if(existsSync(data))directory(data);
  const path=join(data,'manifest.json'),old=read(path);
  requireThat(!old||old.format==='contexture/1'&&old.repo&&old.roots,'Unknown existing product guide');
  repo??=old?.repo;
  if(product==null&&old?.products.length===1)product=old.products[0];
  requireThat(product!=null||!old,'Select a registered --product');
  requireThat(typeof repo==='string'&&slug.test(repo)&&typeof product==='string'&&slug.test(product)&&
    (!old||old.repo===repo),'Supply matching --repo and --product keys');
  const roots=include.length?include:old?.roots[product]||['.'];
  requireThat(roots.length<=16&&roots.every(r=>r==='.'||(!skip.test(r+'/')&&r.split('/').every(s=>/^[a-zA-Z0-9_-]+$/.test(s)))),'Use ordinary relative source roots');
  requireThat(!old?.roots[product]||isDeepStrictEqual(old.roots[product],roots),'Review changed source roots in the manifest first');
  const layers=inventory(root,revision,roots,staged,workingTree);
  const providers=discover(root,revision,staged,workingTree,layers);
  const fingerprint=sha(JSON.stringify(layers));
  const manifest=structuredClone(old||{format:'contexture/1',repo,products:[],roots:{}});
  if(!manifest.products.includes(product))manifest.products.push(product);
  manifest.roots[product]=roots;
  const dir=join(data,'products',product);
  if(inspect){
    for(const folder of [join(data,'products'),dir])if(existsSync(folder))directory(folder);
    return workIndex(dir,repo,product,layers,providers,groups(layers),true);
  }
  directory(data);directory(join(data,'products'));
  directory(dir);
  const index=join(dir,'index.json'),prior=read(index);
  let changed=0;
  const counts={};
  for(const [layer,files] of Object.entries(layers)){
    const file=join(dir,layer+'.json');
    changed+=save(file,files,read(file));
    counts[layer]=files.length;
  }
  directory(join(dir,'features'));
  const sourceGroups=groups(layers);
  const current=new Map(Object.values(layers).flat().map(f=>[f.path,f.digest]));
  const review=[];
  for (const collection of readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory())){
    const folder=join(dir,collection.name);
    for(const filename of readdirSync(folder).filter(n=>n.endsWith('.json'))){
      const file=join(folder,filename),record=read(file);
      if(record.managed&&sourceGroups.has(record.key))continue;
      const drift=record.evidence?.some(e=>current.get(e.path)!==e.sha256);
      if(!drift)continue;
      review.push(record.id);
      // Never rewrite a human decision or advance evidence on the strength of a hash.
      if(record.managed&&record.fields['Verification status']!=='Source group missing. Review before retiring.'){
        const next=structuredClone(record);
        next.fields['Verification status']='Source group missing. Review before retiring.';
        next.version++;
        changed+=save(file,next,record);
      }
    }
  }
  for(const [key,group] of sourceGroups){
    const file=join(dir,'features',key+'.json');
    const before=read(file);
    if(before&&!before.managed)continue;
    const fields={'Verification status':'Source inventory only. Confirm behavior and test assertions before relying on it.'};
    for(const layer of Object.keys(layers)){
      fields[layer]=group.files.filter(f=>f.layer===layer).map(f=>f.path).join('\n');
    }
    const next=before?structuredClone(before):entry('feature',key,group.name,'Source map for '+group.name+'. The feature behavior needs review.');
    next.managed=true;
    if(before&&before.fields['Verification status']!=='Source group missing. Review before retiring.')
      delete fields['Verification status'];
    Object.assign(next.fields,fields);
    next.evidence=group.files.map(f=>({role:f.layer,path:f.path,sha256:f.digest}));
    if(before&&!isDeepStrictEqual(next,before)){
      review.push(next.id);
      next.fields['Verification status']='Source inputs changed. Recheck claims and assertions.';
      next.version++;
      next.history.unshift({field:'Source map',previous:before.evidence.length+' files',value:next.evidence.length+' files',actor:'Contexture',reason:'Source inputs changed. Review the feature description.',at:new Date().toISOString()});
    }
    changed+=save(file,next,before);
  }
  if(prior?.fingerprint!==fingerprint){
    changed+=save(index,{...prior,source:'Git · '+product,revision:workingTree?'Working tree '+fingerprint:staged?'Index '+fingerprint:revision,
      fingerprint,indexed_at:new Date().toISOString()},prior);
  }
  changed+=save(path,manifest,old);
  const queue=workIndex(dir,repo,product,layers,providers,sourceGroups);
  changed+=queue.changed;
  return {repo,product,counts,changed,review,work:queue.work,...workspacePortal(root,repo,product,{section:'features'})};
}
export function workspacePortal(root,repo,product,target){
  const key=sha(root).slice(0,24);
  const worktree='local-'+key;
  const registration=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture/ports',key);
  const port=Number(process.env.CONTEXTURE_PORT||(existsSync(registration)&&readFileSync(registration,'utf8'))||4780);
  requireThat(Number.isInteger(port)&&port>=1024&&port<=65535,'Invalid portal port');
  return {worktree,portal:'http://127.0.0.1:'+port+'/#guide?'+new URLSearchParams({repo,worktree,product,...target})};
}
if(process.argv[1]&&(process.argv[1]==='apply.mjs'||existsSync(process.argv[1])&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url)){
  try{
    const {values}=parseArgs({args:process.argv.slice(2),options:{root:{type:'string',default:'.'},repo:{type:'string'},product:{type:'string'},
      include:{type:'string',multiple:true},staged:{type:'boolean'},'working-tree':{type:'boolean'}}});
    values.workingTree=values['working-tree'];
    console.log(JSON.stringify(apply(values),null,2));
  }catch(e){console.error(e.message);process.exitCode=1}
}
