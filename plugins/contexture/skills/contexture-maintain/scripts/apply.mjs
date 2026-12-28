// Build a Git-portable index without loading or executing the host's application.
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,readdirSync,lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync,unlinkSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {parseArgs,isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import * as reference from './reference.mjs';
import {store} from './reference-parts.mjs';
import {pluginVersion} from './release.mjs';
import {organize} from './organization.mjs';
import {digest,honest,pathsOf} from './signatures.mjs';

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const requireThat=(ok,why)=>{if(!ok)throw Error(why)};
const slug=/^[a-z0-9][a-z0-9-]{0,63}$/;
const skip=/(^|\/)(\.|vendor\/|third-party\/|(?<!^plugins\/)contexture\/|node_modules\/|env\/|bin\/|obj\/|dist\/|target\/|coverage\/|generated\/|build\/|wwwroot\/lib\/|migrations\/)|secret|credential|keyvault|\.min\.|\.generated\.|\.g\.cs$|[\\:\x00-\x1f]/i;
const extensions=/\.(cshtml|razor|cs|[mc]?jsx?|tsx?|css|scss|html?|vue|svelte|py|java|go|rb|rs|php|kt|sql|mdx?|adoc|rst)$/i;
const classify=path=> /(^|\/)(tests?|specs?|e2e|__tests__)(\/|\.)|\.(spec|test)\.|tests?\.(cs|java|kt)$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$/i.test(path)?'tests':
  /(^|\/)docs\/|\.(mdx?|adoc|rst)$/i.test(path)?'documentation':
  /\.(cshtml|razor|css|scss|html?|vue|svelte|jsx|tsx)$/i.test(path)||/(^|\/)(client|frontend|wwwroot|views|js|ui|components)\//i.test(path)?'frontend':
  /\.[mc]?[jt]s$/i.test(path)&&!/(^|\/)(api|server|backend)\//i.test(path)?'frontend':'backend';

export const sourceCandidate=path=>path!=='contexture-developer-guide.md'&&path.length<=400&&!skip.test(path)&&extensions.test(path);
export const validRoots=roots=>Array.isArray(roots)&&roots.length>0&&roots.length<=16&&
  roots.every(r=>typeof r==='string'&&(r==='.'||(!skip.test(r+'/')&&r.split('/').every(s=>/^[a-zA-Z0-9_-]+$/.test(s)))));

// visit(path,layer,bytes) sees each included file once, so callers never read twice.
export function inventory(root,revision,roots,staged,workingTree=false,visit,workingDigest,skipped){
  root=realpathSync(root);
  const git=(args,input)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{input,env:{...process.env,...honest},maxBuffer:64*1024*1024});
  const rows=git(workingTree?['ls-files','-z','--cached','--others','--exclude-standard','--',...roots]:staged?['ls-files','--stage','-z','--',...roots]:
    ['ls-tree','-rz',revision,'--',...roots]).toString().split('\0').filter(Boolean);
  const files=[];
  for(const row of rows){
    const tab=row.indexOf('\t'),path=workingTree?row:row.slice(tab+1);
    const [mode,type,ref]=row.slice(0,tab).split(' ');
    requireThat(!staged||ref==='0','Resolve index conflicts before assessment');
    if((!workingTree&&!/^100(644|755)$/.test(mode))||!sourceCandidate(path)){
      skipped?.('filtered',path);
      continue;
    }
    files.push({path,oid:staged?type:ref});
  }
  requireThat((files.length>0||workingDigest)&&files.length<=20000,'Select source roots with 1 to 20,000 eligible files');
  const layers={frontend:[],backend:[],tests:[],documentation:[]};
  if(workingTree){
    for(const path of [...new Set(files.map(f=>f.path))].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))){
      if(workingDigest){
        const digest=workingDigest(path);
        if(digest)layers[classify(path)].push({path,digest});
        continue;
      }
      const bytes=diskBytes(root,path);
      if(!bytes||bytes.includes(0)){
        skipped?.(bytes?'binary':'unavailable',path);
        continue;
      }
      const layer=classify(path);
      layers[layer].push({path,digest:sha(bytes)});
      visit?.(path,layer,bytes);
    }
    requireThat(workingDigest||Object.values(layers).some(list=>list.length),'No eligible working tree files');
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
      if(content.includes(0))continue;
      const layer=classify(path);
      layers[layer].push({path,digest:sha(content)});
      visit?.(path,layer,content);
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
  const body=kind==='business-rule'?'Canonical text':kind==='term'?'Definition':'Description';
  // Typed relations are also plain links, so untyped readers keep working.
  const all=[...links];
  for(const line of String(fields.Relations??'').split('\n')){
    const target=line.trim().split(/\s+/)[1];
    if(target&&!all.includes(target))all.push(target);
  }
  return {id:kind+':'+key,kind,key,title,summary,source:'Repository',row:0,links:all,
    fields:{Title:title,[body]:summary,'Related records':all.join('\n'),...fields},
    editable:['Title',body,'Related records',...(fields.Relations!=null||kind==='term'?['Relations']:[])],
    title_field:'Title',summary_field:body,version:1,history:[]};
}
// Keep provider discovery separate from application inventory. Never follow links,
// read provider configuration or copy raw instructions into a dispatch prompt.
const instruction=/^(?:AGENTS\.md|CLAUDE\.md|GEMINI\.md|README(?:\.md)?|CONTRIBUTING\.md|\.cursorrules|\.github\/(?:copilot-instructions\.md|instructions\/.+\.instructions\.md)|\.(?:agents|claude)\/skills\/[^/]+\/SKILL\.md|\.cursor\/rules\/[^/]+\.mdc)$/i;
export const providerFile=path=>instruction.test(path)||/^docs\/[^/]+\.(md|html?|adoc|rst)$/i.test(path);
// Why a path is not read: '' for an eligible source, 'path' for one that is not
// inside the checkout, 'excluded' for hidden, vendored, generated or credential-like
// files, and 'type' for an ordinary file of a kind the inventory leaves out.
export function ineligible(path){
  if(typeof path!=='string'||!path.split('/').every(s=>s&&s!=='.'&&s!=='..'))return 'path';
  if(providerFile(path)&&!/(secret|credential|keyvault|\/\.)/i.test(path))return '';
  return skip.test(path)?'excluded':extensions.test(path)?'':'type';
}
export function diskBytes(root,path){
  requireThat(!ineligible(path),'Unsafe source path');
  const absolute=join(root,path);
  const stat=lstatSync(absolute,{throwIfNoEntry:false});
  if(!stat?.isFile()||stat.size>512*1024||realpathSync(absolute)!==absolute)return;
  return readFileSync(absolute);
}
export function discover(root,revision,staged,workingTree,layers){
  const git=(...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{env:{...process.env,...honest},maxBuffer:32*1024*1024});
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

// One writer at a time per checkout. A lock left by a process that no longer runs is cleared.
export function withLock(root,action,label='refresh',folder){
  const lock=join(folder||execFileSync('git',['-C',root,'rev-parse','--absolute-git-dir'],{encoding:'utf8'}).trim(),'contexture-trace.lock');
  const take=()=>{
    try{writeFileSync(lock,JSON.stringify({pid:process.pid,label}),{flag:'wx'});return true}
    catch(error){if(error.code==='EEXIST')return false;throw error}
  };
  if(!take()){
    let holder={};
    try{const text=readFileSync(lock,'utf8').trim();holder=/^\d+$/.test(text)?{pid:Number(text)}:JSON.parse(text)}catch{}
    const alive=pid=>{try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}};
    const stale=Number.isInteger(holder.pid)&&holder.pid>0&&!alive(holder.pid);
    if(!stale||(rmSync(lock,{force:true}),!take()))throw Error('Another Contexture writer'+
      (holder.pid?' ('+(holder.label||'refresh')+', process '+holder.pid+')':'')+' holds '+lock+
      '. Wait for it to finish, then run this again. If no Contexture command is running, delete that file.');
  }
  try{return action()}finally{rmSync(lock,{force:true})}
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
        const suffix=useCase?useCase.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase().replace(/[^a-z0-9-]/g,'-'):'';
        // A use-case feature (customers-merge-customers) already names its use case.
        const id=layer+':'+key+(suffix&&!key.endsWith('-'+suffix)?'/'+suffix:'');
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
  // A removed item is kept only while it still carries work: results, a claim or history.
  for(const p of prior.values()){
    if(!p.results?.length&&!p.claim&&!p.history?.length)continue;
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

// options.data places the product guide somewhere other than <root>/contexture, for
// example a scratch copy that is checked without writing to the checkout.
export function apply(options){
  return withLock(options.root,()=>refresh(options),'refresh',options.data&&realpathSync(options.data));
}
export function inspectProduct(root,product){
  return refresh({root,product,workingTree:true,inspect:true});
}

// Generated knowledge for one snapshot, shared by the refresh and the staged check.
// The checker supplies the staged records. A refresh uses the edited copies on disk.
export function generate(root,{repo,product,roots,manifest,layers,scan,data=join(root,'contexture'),stagedRecords}){
  const dir=join(data,'products',product);
  const {records,managed}=stagedRecords?{
    records:stagedRecords.filter(r=>!r.managed).map(record=>({record})),
    managed:stagedRecords.filter(r=>r.managed).map(record=>({record}))
  }:reference.authoredRecords(dir);
  const authored=[...records,...managed.filter(m=>!reference.isPlaceholder(m.record))].map(m=>m.record);
  const screens=reference.screensFor(root,layers,roots,scan);
  const run=list=>reference.build({repo,product,roots,layers,scan,rules:manifest?.agent?.rules?.[product],authored:list,screens});
  let built=run(authored);
  const generated=new Set(built.reference.records.map(r=>r.id));
  const linked=new Set(authored.flatMap(r=>r.links||[]));
  const keep=managed.filter(m=>reference.isPlaceholder(m.record)&&!generated.has(m.record.id)&&linked.has(m.record.id));
  if(keep.length)built=run([...authored,...keep.map(m=>strip(m.record))]);
  return {...built,managed,keep:new Set(keep.map(m=>m.record.id)),groups:reference.traceGroups(built,layers)};
}
export function snapshot(root,{revision,roots,staged=false,workingTree=false,skipped}){
  const scan=reference.scanner();
  const layers=inventory(root,revision,roots,staged,workingTree,scan.visit,undefined,skipped);
  return {layers,scan,providers:discover(root,revision,staged,workingTree,layers)};
}
// The source map now lives in reference.json. A placeholder the refresh wrote is removed;
// one a person edited, or one another record still links to, keeps only its own words.
function strip(record){
  const next=structuredClone(record);
  delete next.managed;delete next.evidence;
  for(const layer of ['frontend','backend','tests','documentation'])delete next.fields?.[layer];
  if(/^Source (inventory only|inputs changed|group missing)/.test(next.fields?.['Verification status']||''))delete next.fields['Verification status'];
  next.history=(next.history||[]).filter(h=>!(h.field==='Source map'&&/^\d+ files$/.test(h.previous)&&/^\d+ files$/.test(h.value)));
  return next;
}
function migrate(built){
  let changed=0;
  for(const {record,file} of built.managed){
    if(reference.isPlaceholder(record)&&!built.keep.has(record.id)){unlinkSync(file);changed++;continue}
    changed+=save(file,strip(record),record);
  }
  return changed;
}

// A container only sees its mounted guide. Keep the local review starting point
// outside Git and separate from private decisions. Never contact a remote.
function reviewBase(root,repo,product,fingerprint,rules){
  const config=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const key=sha(root).slice(0,24);
  const state=process.env.CONTEXTURE_STATE_DIR||read(join(config,'hosting',key+'.json'))?.state||join(config,'state');
  const folder=join(state,sha('/api/v1/workspaces/'+repo+'/local-'+key+'/'+product));
  if(!lstatSync(folder,{throwIfNoEntry:false})?.isDirectory())return;
  const file=join(folder,'review-base.json'),prior=read(file);
  const git=(...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{
    env:{...process.env,...honest},stdio:['ignore','pipe','pipe'],maxBuffer:64*1024*1024});
  const optional=(...args)=>{try{return git(...args).toString().trim()}catch{return ''}};
  const head=optional('rev-parse','--verify','HEAD');
  const remote=optional('remote','get-url','origin').match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  const upstream=optional('rev-parse','--symbolic-full-name','@{u}');
  const ref=upstream.startsWith('refs/remotes/origin/')?upstream:'refs/remotes/origin/HEAD';
  const published=head&&remote&&optional('merge-base',head,ref);
  const base={fingerprint,head,repository:remote?.[1]??'',published:published||'',
    mapping:digest(rules.map(r=>[r.id,pathsOf(r)]).sort())};
  if(prior && Object.keys(base).every(k=>prior[k]===base[k]))return;
  const sources={},links={};
  if(head)for(const path of new Set(rules.flatMap(pathsOf))){
    try{sources[path]=sha(git('cat-file','blob',head+':'+path))}catch{/* Newly added or missing files have no starting hash. */}
  }
  if(published)for(const rule of rules){
    if(!/^business-rule:[A-Za-z0-9_-]+$/.test(rule.id))continue;
    const path='contexture/products/'+product+'/business-rules/'+rule.id.slice(14)+'.json';
    const commit=optional('log','-1','--format=%H',published,'--',path);
    if(!/^[0-9a-f]{40}$/.test(commit))continue;
    const bytes=optional('cat-file','blob',published+':'+path);
    if(!bytes)continue;
    try{
      const old=JSON.parse(bytes);
      if(old.id===rule.id && old.fields)
        links[rule.id]={fields:digest(old.fields),url:'https://github.com/'+base.repository+'/commit/'+commit};
    }catch{/* No matching authored rule in published history. */}
  }
  save(file,{...base,sources,links},prior);
}

// Files are replaced one at a time. The service waits while this mark is there, so that it
// never answers from half of a refresh. It ignores a mark that a stopped process left.
function replacing(dir,action){
  const mark=join(dir,'.refreshing');
  rmSync(mark,{force:true});
  writeFileSync(mark,'');
  try{return action()}finally{rmSync(mark,{force:true})}
}
function refresh({root,repo,product,include=[],staged=false,workingTree=false,inspect=false,data}){
  requireThat(!staged||!workingTree,'Choose one source snapshot');
  root=realpathSync(root);
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  requireThat(!git('rev-parse','--show-prefix'),'Select the checkout root');
  // A working-tree assessment also works in a new, uncommitted application.
  const revision=workingTree?null:git('rev-parse','--verify','HEAD');
  data=data?realpathSync(data):join(root,'contexture');
  if(existsSync(data))directory(data);
  const path=join(data,'manifest.json'),old=read(path);
  requireThat(!old||old.format==='contexture/1'&&old.repo&&old.roots,'Unknown existing product guide');
  repo??=old?.repo;
  if(product==null&&old?.products.length===1)product=old.products[0];
  requireThat(product!=null||!old,'Select a registered --product');
  requireThat(typeof repo==='string'&&slug.test(repo)&&typeof product==='string'&&slug.test(product)&&
    (!old||old.repo===repo),'Supply matching --repo and --product keys');
  const roots=include.length?include:old?.roots[product]||['.'];
  requireThat(validRoots(roots),'Use ordinary relative source roots');
  requireThat(!old?.roots[product]||isDeepStrictEqual(old.roots[product],roots),'Review changed source roots in the manifest first');
  const {layers,scan,providers}=snapshot(root,{revision,roots,staged,workingTree});
  const fingerprint=sha(JSON.stringify(layers));
  const manifest=structuredClone(old||{format:'contexture/1',schemaVersion:pluginVersion().split('.').slice(0,2).join('.'),repo,products:[],roots:{}});
  if(!manifest.products.includes(product))manifest.products.push(product);
  manifest.roots[product]=roots;
  const dir=join(data,'products',product);
  const built=generate(root,{repo,product,roots,manifest,layers,scan,data});
  if(inspect){
    for(const folder of [join(data,'products'),dir])if(existsSync(folder))directory(folder);
    return workIndex(dir,repo,product,layers,providers,built.groups,true);
  }
  directory(data);directory(join(data,'products'));
  directory(dir);
  const index=join(dir,'index.json'),prior=read(index);
  return replacing(dir,()=>{
    let changed=0;
    const counts={};
    for(const [layer,files] of Object.entries(layers)){
      const file=join(dir,layer+'.json');
      changed+=save(file,files,read(file));
      counts[layer]=files.length;
    }
    // Report written records whose evidence no longer matches. Never rewrite a human
    // decision or advance evidence on the strength of a hash.
    const current=new Map(Object.values(layers).flat().map(f=>[f.path,f.digest]));
    const review=[],rules=[];
    for (const collection of readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory())){
      const folder=join(dir,collection.name);
      for(const filename of readdirSync(folder).filter(n=>n.endsWith('.json'))){
        const record=read(join(folder,filename));
        if(record?.kind==='business-rule')rules.push(record);
        if(!record?.managed&&record?.evidence?.some(e=>current.get(e.path)!==e.sha256))review.push(record.id);
      }
    }
    if(data===join(root,'contexture'))reviewBase(root,repo,product,fingerprint,rules);
    if(workingTree){
      // A digest of every file or a time would differ on every branch and conflict in every
      // merge. Readers work it out from the four source lists instead.
      const {fingerprint:saved,revision:from,indexed_at,...kept}=prior??{};
      if(!prior||saved!==undefined&&(saved!==fingerprint||String(from).startsWith('Working tree ')))
        changed+=save(index,{...kept,source:'Git · '+product},prior);
    }else if(prior?.fingerprint!==fingerprint){
      changed+=save(index,{...prior,source:'Git · '+product,revision:staged?'Index '+fingerprint:revision,
        fingerprint,indexed_at:new Date().toISOString()},prior);
    }
    changed+=save(path,manifest,old);
    changed+=store(dir,built.reference,(file,head)=>save(file,head,read(file)));
    changed+=migrate(built);
    if(manifest.schemaVersion?.localeCompare('1.7','en',{numeric:true})>=0)changed+=organize(dir,product,save);
    const queue=workIndex(dir,repo,product,layers,providers,built.groups);
    changed+=queue.changed;
    return {repo,product,counts,work:queue.work,coverage:{...built.reference.coverage,undocumented:built.reference.coverage.undocumented.length,
      files:built.files,drift:built.reference.drift.length},...(built.warnings.length?{warnings:built.warnings}:{}),
      changed,review,...workspacePortal(root,repo,product,{section:'features'})};
  });
}
export function workspacePortal(root,repo,product,target){
  const key=sha(root).slice(0,24);
  const worktree='local-'+key;
  const registration=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture/ports',key);
  const port=Number(process.env.CONTEXTURE_PORT||(existsSync(registration)&&readFileSync(registration,'utf8'))||4780);
  requireThat(Number.isInteger(port)&&port>=1024&&port<=65535,'Invalid portal port');
  return {worktree,portal:'http://127.0.0.1:'+port+'/#guide?'+new URLSearchParams({repo,worktree,product,...target})};
}
// Plain-words coverage from reference.json. Exits non-zero only on malformed data.
export function coverageReport(root,products){
  root=realpathSync(root);
  return products.map(product=>{
    const dir=join(root,'contexture','products',product);
    if(existsSync(dir))directory(dir);
    const value=reference.readReference(dir,product);
    if(value)reference.checkReference(value,reference.authoredRecords(dir).records.map(r=>r.record));
    return reference.describeCoverage(value,product);
  }).join('\n\n');
}
if(process.argv[1]&&existsSync(process.argv[1])&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  try{
    const {values}=parseArgs({args:process.argv.slice(2),options:{root:{type:'string',default:'.'},repo:{type:'string'},product:{type:'string'},
      include:{type:'string',multiple:true},staged:{type:'boolean'},'working-tree':{type:'boolean'},coverage:{type:'boolean'},quiet:{type:'boolean'}}});
    values.workingTree=values['working-tree'];
    const registered=read(join(realpathSync(values.root),'contexture','manifest.json'))?.products||[];
    // With no --product, refresh every registered product. Each has its own scope.
    const products=values.product?[values.product]:registered.length?registered:[undefined];
    if(values.coverage){
      requireThat(products.every(p=>p&&registered.includes(p)),'Select a registered --product');
      console.log(coverageReport(values.root,products));
    }else{
      requireThat(products.length===1||!values.include?.length,'Choose one --product for --include');
      const reports=products.map(product=>apply({...values,product}));
      if(!values.quiet)console.log(JSON.stringify(reports.length===1?reports[0]:{products:reports},null,2));
    }
  }catch(e){console.error(e.message);process.exitCode=1}
}
