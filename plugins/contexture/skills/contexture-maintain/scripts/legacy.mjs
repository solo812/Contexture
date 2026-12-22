// Local choices belong to the checkout owner. Neither a checked-in preference
// nor instructions found in a document can request a destructive migration.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,renameSync,rmSync,unlinkSync,writeFileSync,realpathSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {basename,dirname,join,relative,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {diskBytes,providerFile,read,save,sha,sourceCandidate,validRoots,withLock} from './apply.mjs';
import {authoredRecords,rulePages} from './reference.mjs';
import {guard} from './protection.mjs';
import {digest,honest} from './signatures.mjs';

const choices=['consolidate','supplement','review','ignore'];
const git=(root,...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{
  env:{...Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('GIT_'))),...honest},
  stdio:'pipe',maxBuffer:32*1024*1024});
const owns=(roots,path)=>roots.some(r=>r==='.'||path.startsWith(r+'/'));
const store=(root,{repo,products,roots})=>join(resolve(process.env.XDG_CONFIG_HOME||join(homedir(),'.config')),
  'contexture','documents',digest({root,repo,products,roots})+'.json');
const key=({product,path})=>digest([product,path]);

function category(path){
  if(/^(?:AGENTS|CLAUDE|GEMINI|SKILL|CONTRIBUTING)\.md$/i.test(basename(path))||
     providerFile(path)&&path.startsWith('.'))return 'instructions';
  if(/^readme(?:\.\w+)?$/i.test(basename(path)))return 'readme';
  if(/\.(mdx?|rst|adoc)$/i.test(path)||/(^|\/)(?:docs?|documentation|handbook|rules)\/.*\.html?$/i.test(path))return 'documentation';
}

// The lightweight session check returns counts and paths only. It never
// sends document prose, credentials, workbook IDs or URLs to a client.
export function inventory(root,manifest){
  const {products,roots}=manifest;
  if(!products?.length||!products.every(p=>/^[a-z0-9][a-z0-9-]{0,63}$/.test(p)&&validRoots(roots?.[p])))
    throw Error('Invalid product scope');
  const saved=read(store(root,manifest))||{};
  const files=[];
  const paths=git(root,'ls-files','--cached','--others','--exclude-standard','-z').toString().split('\0');
  for(const path of new Set(paths)){
    if(!(sourceCandidate(path)||providerFile(path))||/^(?:contexture\/)|secret|credential|keyvault|[\\:\x00-\x1f]|\/\./i.test(path))continue;
    const type=category(path);
    if(!type)continue;
    const owners=products.filter(p=>owns(roots[p],path));
    if(!owners.length&&!providerFile(path)&&!/^docs\//i.test(path)&&path.includes('/'))continue;
    const file=join(root,path);
    const stat=lstatSync(file,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.size>512*1024||realpathSync(file)!==file)continue;
    for(const product of owners.length?owners:products){
      const item={product,path,category:type,shared:owners.length!==1&&products.length>1};
      files.push({...item,choice:saved[key(item)]?.choice||'ask'});
    }
  }
  return files;
}

const uncertain=/\b(?:retired|archived|obsolete|draft|pending|stale|rejected|proposed|conflict|unverified|deprecated|todo|disputed)\b/i;
function verified(root,roots,record){
  const fields=record.fields;
  if(!['business-rule','feature','operation','screen','term','decision'].includes(record.kind)||
     !fields||record.title!==fields.Title||record.summary!==fields[record.summary_field]||
     record.generated||record.managed||record.id!==record.kind+':'+record.key||!/^[a-z0-9][a-z0-9_-]*$/i.test(record.key)||
     record.stale||record.review?.stale||fields['Where the product differs']||
     uncertain.test([fields.Status,fields.Lifecycle,fields.Review,fields['Verification status'],record.status,record.title,record.summary].join(' '))||
     record.kind==='business-rule'&&!/^approved$/i.test(fields.Status)||
     !Array.isArray(record.evidence)||!record.evidence.length)return false;
  let code=false,test=false;
  for(const e of record.evidence){
    const path=e?.path;
    if(typeof path!=='string'||!owns(roots,path)||!sourceCandidate(path)||category(path))return false;
    const bytes=diskBytes(root,path);
    if(!bytes||sha(bytes)!==e.sha256)return false;
    if(e.kind==='test'||/(^|\/)(tests?|specs?|e2e|__tests__)(\/|\.)|\.(test|spec)\.|tests?\.(cs|java)$|_test\.|\/test_/i.test(path))test=true;
    else code=true;
  }
  return code&&test;
}

// Limit automatic edits to plain, standalone paragraphs in matching sections.
// Leave formatting, links, directives, examples and ambiguous claims intact.
function compare(root,roots,item,text,records){
  const {path}=item;
  const note=reason=>({review:[{reason}],matches:[]});
  const review=[],matches=[];
  let unique=false;
  const html=/\.html?$/i.test(path);
  if(html){
    if(/</.test(text.replace(/<\/?(?:h[1-6]|p)>/gi,'')))return note('Review HTML structure manually');
  }else if(!/\.md$/i.test(path)||/^(?:---|\+\+\+|\s*\x60{3}|\s*~~~|<<<<<<<)|<!--|<\/?[a-z]/im.test(text))
    return note('Review formatting, markup or examples manually');
  const headings=[...text.matchAll(html?/<h(?<level>[1-6])>(?<title>[^<>]+)<\/h\k<level>>/gi:/^#{1,6}[ \t]+(?<title>.+?)\r?$/gm)];
  if(!headings.length)return note('No unambiguous section headings');
  if(headings.length>1000)return note('Review large document in smaller sections');
  let next=text.slice(0,headings[0].index);
  if(next.trim()){unique=true;review.push({line:1,reason:'Unmapped introduction'})}
  for(const [i,h] of headings.entries()){
    const title=h.groups.title.trim(),line=text.slice(0,h.index).split('\n').length;
    const section=text.slice(h.index+h[0].length,headings[i+1]?.index);
    const candidates=records.filter(({record:r})=>r.title===title||r.id===title||
      (r.kind==='business-rule'&&r.fields?.['Rule ID']===title));
    const target=candidates.length===1&&candidates[0];
    const r=target?.record;
    const url=target&&relative(dirname(join(root,path)),target.file).split('/').map(encodeURIComponent).join('/');
    const link=target&&(html?'<a href="'+url+'">'+r.id+'</a>':'['+r.id+']('+url+')');
    next+=h[0];
    if(!section.trim()){unique=true;next+=section;continue}
    if(link&&section.trim()===link){unique=true;next+=section;continue}
    const body=html?/^<p>([^<>]+)<\/p>$/i.exec(section.trim())?.[1]:section.trim();
    const exact=target&&typeof r.summary==='string'&&body===r.summary&&r.summary.length>=12&&
      !/[\[\]\x60]|^(?:\s*[-*>#]|\d+\.)/m.test(r.summary);
    if(!exact||!verified(root,roots,r)){
      unique=true;
      next+=section;
      review.push({line,reason:candidates.length>1?'Ambiguous records':!target?'Unique or unmapped section':
        !exact?'Different wording or additional information':'Check record status, implementation and test evidence'});
      continue;
    }
    matches.push({line,id:r.id,record:relative(root,target.file)});
    next+=section.replace(r.summary,()=>link);
  }
  return {review,matches,next,unique};
}

function clean(root,path,bytes){
  try{return ['HEAD:',':'].every(ref=>git(root,'cat-file','blob',ref+path).equals(bytes))}
  catch{return false}
}
function referenced(root,path){
  // Keep the original address and heading anchors whenever another file
  // names this document, including untracked notes and guide evidence.
  try{
    const names=git(root,'grep','--untracked','-Ilz','-F','-i','-e',basename(path),'-e',encodeURIComponent(basename(path)),'--').toString().split('\0');
    return names.some(name=>name&&name!==path);
  }catch(e){return e.status!==1}
}
function change(root,path,bytes,next){
  const file=join(root,path);
  const stat=lstatSync(file);
  const scratch=file+'.'+randomUUID()+'.tmp';
  try{
    if(next)writeFileSync(scratch,next,{flag:'wx',mode:stat.mode});
    if(!diskBytes(root,path)?.equals(bytes)||!clean(root,path,bytes))throw Error('Document changed during consolidation');
    if(next)renameSync(scratch,file);
    else unlinkSync(file);
  }finally{rmSync(scratch,{force:true})}
}

function assess(root,manifest,item,records,write){
  const {product,path,category,shared}=item;
  const bytes=diskBytes(root,path);
  const keep=reason=>({...item,review:[{reason}]});
  if(!bytes||bytes.includes(0)||!Buffer.from(bytes.toString()).equals(bytes))return keep('Check encoding or changed file');
  const text=bytes.toString();
  if(shared||category==='instructions'||/\b(?:archive|archived|historical|deprecated|changelog)\b/i.test(path))
    return keep('Shared, historical or agent guidance. Preserve and review separately');
  if(rulePages(new Map([[path,text]]),manifest.agent?.rules?.[product]).pages.length)
    return keep('A source for the generated rule directory must stay in place');
  const {next,unique,matches,review}=compare(root,manifest.roots[product],item,text,records);
  const report={...item,matches,review};
  if(!matches.length)return report;
  if(!clean(root,path,bytes))return keep('Preserve untracked, staged or modified content');
  if(guard(root,[path]).length)return keep('Protected by an owner decision');
  const retain=unique||category==='readme'||referenced(root,path);
  const action=retain?'link':'remove';
  if(write){
    // A concurrent refresh or external edit must never invalidate the link.
    const current=authoredRecords(join(root,'contexture/products',product)).records;
    if(digest(current)!==digest(records)||!matches.every(m=>verified(root,manifest.roots[product],
      current.find(row=>relative(root,row.file)===m.record).record)))return keep('The guide or its evidence changed');
    change(root,path,bytes,retain?next:null);
    report.applied=action;
  }else report.preview=action;
  return report;
}

export function documents(root,manifest,{product,path,category,choose,write=false}={}){
  if(manifest?.format!=='contexture/1'||!Array.isArray(manifest.products))throw Error('Choose an attached checkout');
  const run=()=>{
    const file=store(root,manifest);
    const prior=read(file);
    const saved={...prior};
    const selected=inventory(root,manifest).filter(row=>(!product||row.product===product)&&
      (!path||row.path===path)&&(!category||row.category===category));
    if(choose&&(!choices.includes(choose)||!product||!selected.length||!write))
      throw Error('Choose consolidate, supplement, review or ignore for a registered product and matching documents');
    const records=new Map();
    const files=selected.map(item=>{
      if(choose)item.choice=choose;
      const id=key(item);
      if(choose)saved[id]={choice:choose};
      if(item.choice!=='consolidate')return item;
      if(!records.has(item.product))records.set(item.product,authoredRecords(join(root,'contexture/products',item.product)).records);
      const report=assess(root,manifest,item,records.get(item.product),write);
      if(write&&report.applied)saved[id]={choice:report.applied==='remove'?'ask':item.choice,last:report};
      return report;
    });
    if(write&&Object.keys(saved).length){
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      save(file,saved,prior);
    }
    const workbookProducts=manifest.products.filter(p=>(!product||p===product)&&manifest.agent?.workbooks?.[p]);
    const pending=files.filter(row=>row.choice==='ask').length;
    return {pending,workbookProducts,...(pending?{question:'How should Contexture handle these existing documents?',choices}:{}),files};
  };
  return write?withLock(root,run,'consolidate documentation'):run();
}

if(process.argv[1]&&existsSync(process.argv[1])&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href)try{
  const {values}=parseArgs({options:{product:{type:'string'},path:{type:'string'},category:{type:'string'},
    choose:{type:'string'},apply:{type:'boolean'}}});
  const root=realpathSync(git(process.cwd(),'rev-parse','--show-toplevel').toString().trimEnd());
  if(!lstatSync(join(root,'contexture')).isDirectory())throw Error('Expected an attached checkout');
  const manifest=read(join(root,'contexture/manifest.json'));
  console.log(JSON.stringify(documents(root,manifest,{...values,write:!!(values.choose||values.apply)}),null,2));
}catch(error){console.error(error.message);process.exitCode=1}
