// Judge a change as a whole. List what governs the files before work starts,
// settle many records in one step, and have the finished change checked once
// against everything that describes it. The files decide what is affected, so
// nothing here depends on what a person or an agent says it changed.
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {join,relative,resolve,sep} from 'node:path';
import {digestOf,ineligible,read,save,sha,withLock,workspacePortal} from './apply.mjs';
import {guideRecords,localJson,mappedPaths} from './directory.mjs';
import {readReference,ruleIdOf} from './reference.mjs';
import {codeMap,dependents} from './codemap.mjs';
import {later} from './outside.mjs';
import {guard} from './protection.mjs';
import {pathsOf} from './signatures.mjs';
import {accounted as setAside} from './gaps.mjs';
import {rewritten,unwritten} from './merged.mjs';
import {attempt,blobs,checkReason,diff,diskBytes,headOf,label,lost,names,ownerHeld,quoteStates,resolveRecord,seal} from './upkeep.mjs';

export const isRule=record=>['business-rule','architecture-rule'].includes(record.kind);
const words=record=>String(record.fields?.[record.summary_field]||record.summary||'').trim();
const cut=(text,room=400)=>text.length>room?text.slice(0,room)+'…':text;
const inRoots=(manifest,product,path)=>manifest.roots[product].some(r=>r==='.'||path===r||path.startsWith(r+'/'));
// Tests and documents support a record. Only application files need one of their own.
const application=path=>!/(?:^|\/)(?:tests?|__tests__|specs?|docs?)\//i.test(path)&&!/\.(?:test|spec)\.\w+$|\.(?:mdx?|txt|json|ya?ml|css|svg)$/i.test(path);

// Every record and the files it stands for: its evidence, the files it names and
// each file whose code carries the rule's ID, such as a "Rule: BILL-001" comment.
function* described(root,product){
  const reference=attempt(()=>readReference(join(root,'contexture/products',product),product),null);
  for(const {guidePath,record} of guideRecords(root,product,[]))yield {product,guidePath,record,paths:mappedPaths(record,reference)};
}
const pointer=id=>new RegExp('(?<![A-Za-z0-9_-])'+id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![A-Za-z0-9_-])','i');
function carries(record,text){
  const id=ruleIdOf(record);
  if(!id||!text)return false;
  // A short ID needs its label, as in "Rule: D1".
  return id.includes('-')?pointer(id).test(text):new RegExp('\\bRules?:[ \\t]+'+id+'\\b','i').test(text);
}
// Who uses the changed code, from the code map. Without a map the files themselves still count.
export function usedBy(root,manifest,files,options){
  const none={callers:[],tests:[],endpoints:[],screens:[],unread:[]};
  if(!files.length)return none;
  try{return dependents(codeMap(root,manifest),files,options)}
  catch(error){return {...none,problem:'The code map could not be read ('+String(error.message).split('\n')[0].slice(0,160)+'). Check callers by hand.'}}
}
const summary=used=>({callers:used.callers.slice(0,40).map(({name,path,line,steps,sure})=>({at:path+':'+line,name,steps,...(sure?{}:{certain:false})})),
  ...(used.callers.length>40?{more_callers:used.callers.length-40}:{}),...(used.endpoints.length?{endpoints:used.endpoints.slice(0,20)}:{}),
  ...(used.screens.length?{screens:used.screens.slice(0,20)}:{}),...(used.tests.length?{tests:used.tests.slice(0,20)}:{}),
  ...(used.unread.length?{not_readable:used.unread}:{}),...(used.problem?{problem:used.problem}:{})});
export function affected(root,manifest,files,used){
  const text=new Map(files.map(path=>[path,attempt(()=>diskBytes(root,path)?.toString('utf8'),'')??'']));
  const found=[],covered=new Set();
  for(const product of manifest.products)for(const row of described(root,product)){
    const hit=files.filter(path=>path!==row.guidePath&&(row.paths.has(path)||isRule(row.record)&&carries(row.record,text.get(path))));
    if(hit.length){hit.forEach(path=>covered.add(path));found.push({...row,files:hit});continue}
    // A rule also applies when the code it describes calls what changed.
    if(!used||!isRule(row.record))continue;
    const through=used.callers.filter(c=>c.sure&&(row.paths.has(c.path)||carries(row.record,spoken(root,c))));
    if(through.length)found.push({...row,files:[...new Set(through.map(c=>c.from))].sort(),through:[...new Set(through.map(c=>c.name))].slice(0,6),proof:[...new Set(through.map(c=>c.path))]});
  }
  const unmapped=files.filter(path=>!covered.has(path)&&!ineligible(path)&&application(path)&&manifest.products.some(p=>inRoots(manifest,p,path)));
  return {found,unmapped:setAside(root,manifest,unmapped)};
}

const spoken=(root,{path,line,last})=>attempt(()=>diskBytes(root,path).toString('utf8').split('\n').slice(Math.max(0,line-4),last??line).join('\n'),'');
// Files the working tree changed since the last commit, guide files aside.
export const source=files=>[...new Set(files)].filter(path=>!path.startsWith('contexture/')&&ineligible(path)!=='path').sort();
export function pending(root){
  if(!headOf(root))return [];
  return source([...diff(root,'HEAD'),...names(root,'ls-files','--others','--exclude-standard','-z')]);
}

// What governs these files, before the first edit.
export function plan(root,manifest,wanted){
  if(!wanted.length)throw Error('Name the files or folders you plan to change.');
  const files=new Set();
  for(const name of wanted){
    const path=relative(root,resolve(name)).split(sep).join('/');
    if(path.startsWith('..'))throw Error('Choose files inside this checkout.');
    if(attempt(()=>lstatSync(join(root,path)).isDirectory(),false))
      for(const file of names(root,'ls-files','--cached','--others','--exclude-standard','-z','--',path||'.'))files.add(file);
    else files.add(path);
  }
  const list=[...files].filter(path=>!path.startsWith('contexture/')).sort(),used=usedBy(root,manifest,list,{whole:true}),{found,unmapped}=affected(root,manifest,list,used);
  const blocked=list.length?guard(root,list):[],locked=new Map(blocked.map(row=>[row.product+' '+row.id,row]));
  const say=({product,record,files,through})=>({product,id:record.id,title:record.title,says:cut(words(record)),files,...(through?{through}:{})});
  const about=(product,id)=>attempt(()=>[...guideRecords(root,product,[])].find(r=>r.record.id===id)?.record,null);
  return {files:list.length,
    protected:blocked.map(({product,id,paths,state})=>{
      const record=about(product,id);
      return {product,id,...(record?{title:record.title,says:cut(words(record))}:{}),files:paths,state,
        review:workspacePortal(root,manifest.repo,product,{section:'business-rules',id,review:'1'}).portal};
    }),
    rules:found.filter(row=>isRule(row.record)&&!locked.has(row.product+' '+row.record.id)).map(say),
    records:found.filter(row=>!isRule(row.record)).map(({product,record,files})=>({product,id:record.id,files:files.length})),
    unmapped,used_by:summary(used),
    next:(blocked.length?'Protected rules cover some of these files. Propose the whole change to their owner once, now, before editing anything: '+
      'what changes, why and who is affected. Run ask --input FILE with all of them. It opens one review and waits. You can work on the other files meanwhile. ':'')+
      'Keep the listed rules true while you code. Update the records together when the change is finished.'};
}

// Ordinary rules are worth knowing at the first edit. Each is said once a session.
export function rulesFor(root,manifest,files,said){
  const rows=affected(root,manifest,files).found.filter(row=>isRule(row.record)&&!said.has(row.product+' '+row.record.id));
  return rows.slice(0,6).map(({product,record})=>({key:product+' '+record.id,text:label(record.id)+' · '+JSON.stringify(cut(words(record),240))}));
}

// The bytes a record was last reviewed against, or the last commit's.
function reviewedText(root,path,sha256){
  const head=headOf(root),at=commit=>commit?blobs(root,commit,[path]).get(path):undefined,last=at(head);
  if(last&&sha(last)===sha256)return last.toString('utf8');
  for(const commit of attempt(()=>names(root,'log','-n','20','-z','--format=%H','--',path),[])){
    const bytes=at(commit);
    if(bytes&&sha(bytes)===sha256)return bytes.toString('utf8');
  }
  return last?.toString('utf8')??'';
}
// Numbers and code names that the text still uses and the code has dropped.
const token=/(?<![\w.$])(?:\d+(?:[.,]\d+)*|[A-Za-z_$][\w$]*)(?![\w$])/g;
// "$1,000" in a rule and 1_000 in code are the same number.
const plain=text=>text.replace(/[$€£¥](?=\d)/g,' ').replace(/(?<=\d)[,_](?=\d{3}(?!\d))/g,'');
const tokens=text=>plain(text).match(token)??[];
const telling=word=>/^\d/.test(word)||word.length>4&&/[a-z][A-Z]|_/.test(word);
export function leftovers(root,record,text=words(record)){
  const was=[],now=[];
  for(const {path,sha256} of record.evidence??[]){
    const current=attempt(()=>diskBytes(root,path)?.toString('utf8'),'')??'';
    now.push(current);
    was.push(sha(Buffer.from(current))===sha256?current:reviewedText(root,path,sha256));
  }
  const old=new Set(tokens(was.join('\n'))),kept=new Set(tokens(now.join('\n')));
  return [...new Set(tokens(text))].filter(word=>telling(word)&&old.has(word)&&!kept.has(word));
}
// A dropped word can mean something else. Say so, and for a rule quote the user's answer.
const accounted=(record,word,why)=>plain(String(why??'')).includes(word)&&(!isRule(record)||/\buser confirmed\b/i.test(why));
const same=reason=>String(reason??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
// One sentence cannot explain two records. Look at what was settled lately.
function copied(root,product,id,reason,guide){
  const said=same(reason),since=Date.now()-86400000;
  for(const {record} of guide??guideRecords(root,product,[]))if(record.id!==id){
    const last=record.history?.[0];
    if(last?.actor==='Agent'&&Date.parse(last.at)>since&&same(last.reason)===said)return record.id;
  }
}
function check(root,product,record,{reason,text},guide){
  checkReason(reason);
  const twin=copied(root,product,record.id,reason,guide);
  if(twin)throw Error('This reason was already given for '+twin+'. Compare this record itself and say what you found in its own code.');
  const stale=leftovers(root,record,text??words(record)).filter(word=>!accounted(record,word,reason));
  if(!stale.length)return;
  const said=stale.slice(0,5).map(w=>JSON.stringify(w)).join(', ');
  throw Error(isRule(record)?'The rule still says '+said+' and its code no longer does. Do not settle this alone. Tell the user in plain words what the rule says and what the code does now, and ask which is right. ask --input FILE shows it to them with the code. Only if they say the rule still holds, give their answer as the reason: "The user confirmed ..." with '+said+'.':
    'The text still says '+said+' and its code no longer does. Correct the text, or explain '+said+' in the reason if it means something else.');
}
const find=(root,product,id)=>[...guideRecords(root,product,[])].find(({record})=>record.id===id);

// The owner approved this change and an agent made it. Point the rule at the new
// code. Its wording and its recorded decisions stay exactly as they were decided.
function carryApproval(root,dir,{product,guidePath,record}){
  const paths=attempt(()=>pathsOf(record),[]),stale=(record.evidence??[]).filter(e=>{const bytes=attempt(()=>diskBytes(root,e.path),undefined);return bytes&&sha(bytes)!==e.sha256});
  if(record.history?.[0]?.action!=='approved'||!stale.length||!stale.every(e=>paths.includes(e.path)))return false;
  const files=stale.map(e=>e.path);
  if(guard(root,files).some(row=>row.product===product&&row.id===record.id)||later(root,dir,{only:new Set(files)}).some(row=>row.product===product&&row.id===record.id))return false;
  save(join(root,guidePath),{...record,evidence:record.evidence.map(e=>stale.includes(e)?{...e,sha256:sha(diskBytes(root,e.path))}:e)},record);
  return true;
}

// Settle one record. With text, replace its wording. Without, confirm it.
// Many records in one step share one reading of the guide.
export function settleOne(root,manifest,dir,{product,id,path,reason,text},covered,once){
  const found=once?once.guide(product).find(({record})=>record.id===id):find(root,product,id);
  if(!found)throw Error('Choose an authored record with --id.');
  const {guidePath,record}=found,merged=(once?.merges??unwritten(root,manifest,dir)).some(r=>r.product===product&&r.id===id);
  const held=once?once.held(product).has(guidePath):ownerHeld(root,[{product,id,guidePath}]).size>0;
  if(held&&text===undefined&&!merged){
    if(checkReason(reason)&&withLock(root,()=>carryApproval(root,dir,found),'settle'))return {product,id,guidePath,approved:true};
  }
  if(held)throw Error('A protected or locked rule needs its owner. Propose the change and wait for the decision.');
  if(text!==undefined){
    if(typeof text!=='string'||!text.trim()||text.length>20000)throw Error('Give the new text as words.');
    if(isRule(record))throw Error('An agent does not reword a rule. Tell the user what the rule says and what the code does now, and ask which is right.');
  }
  if(!merged||text!==undefined)check(root,product,record,{reason,text},once?.guide(product));
  if(text!==undefined)withLock(root,()=>{
    const now=read(join(root,guidePath)),field=now.summary_field,version=(Number.isInteger(now.version)?now.version:0)+1;
    const evidence=now.evidence?.map(e=>{const bytes=attempt(()=>diskBytes(root,e.path),undefined);return bytes?{...e,sha256:sha(bytes)}:e});
    for(const e of evidence??[])if(!existsSync(join(root,e.path)))throw Error(e.path+' no longer exists. Update the record to cite the current source.');
    const next={...now,summary:text.trim(),...(field?{fields:{...now.fields,[field]:text.trim()}}:{}),...(evidence?{evidence}:{})};
    const gone=quoteStates(root,next).filter(lost);
    if(gone.length)throw Error('This record quotes text that is no longer in '+gone[0].path+'. Replace or remove the quote first.');
    save(join(root,guidePath),{...next,...(merged?{}:{version,history:[{field:field??'Summary',previous:words(now),value:text.trim(),version,at:new Date().toISOString(),
      actor:'Agent',action:'edit',reason:checkReason(reason)},...(now.history??[])]})},now);
  },'settle');
  if(merged)return rewritten(root,manifest,dir,{product,id,reason},covered);
  return text===undefined?resolveRecord(root,{product,id,path,reason},once&&{found,held}):{product,id,guidePath,version:read(join(root,guidePath)).version};
}

// Records out of date because of code that is not committed yet, whoever wrote it.
export function current(root,manifest,rows){
  const changed=new Set(pending(root)),open=new Set(rows.map(r=>r.product+' '+r.id)),found=new Set();
  if(changed.size)for(const product of manifest.products)for(const {record} of guideRecords(root,product,[])){
    const key=product+' '+record.id;
    if(open.has(key)&&(record.evidence??[]).some(e=>changed.has(e.path)&&attempt(()=>sha(diskBytes(root,e.path)),null)!==e.sha256))found.add(key);
  }
  return found;
}
// Everything still owed, by feature, with enough to answer in one file.
export function owedList(root,manifest,dir,rows,{offset=0,all=false}={}){
  const changed=new Set(pending(root)),groups=new Map();
  const merges=new Set(unwritten(root,manifest,dir).map(r=>r.product+' '+r.id));
  const open=new Set([...rows.map(r=>r.product+' '+r.id),...merges]);
  for(const product of manifest.products)for(const {guidePath,record} of guideRecords(root,product,[])){
    if(!open.has(product+' '+record.id))continue;
    const files=(record.evidence??[]).filter(e=>{const bytes=attempt(()=>diskBytes(root,e.path),undefined);return !bytes||sha(bytes)!==e.sha256}).map(e=>e.path);
    const group=record.kind==='feature'?record.id:record.links?.find(l=>l.startsWith('feature:'))??'other';
    const held=ownerHeld(root,[{product,id:record.id,guidePath}]).size>0,stale=leftovers(root,record);
    (groups.get(group)??groups.set(group,[]).get(group)).push({product,id:record.id,guidePath,says:cut(words(record),600),files,
      ...(files.some(f=>changed.has(f))?{}:{from_earlier:true}),...(merges.has(product+' '+record.id)?{merged:true}:{}),...(held?{owner_decides:true}:{}),
      ...(stale.length?{code_no_longer_says:stale.slice(0,8)}:{})});
  }
  // This change first. Clients cut long output, so continue on another page.
  const every=[...groups].flatMap(([feature,records])=>records.map(record=>({feature,record}))),now=every.filter(r=>!r.record.from_earlier||r.record.merged);
  const list=all||!now.length?[...now,...every.filter(r=>!now.includes(r))]:now,shown=[];
  let next=offset,used=0;
  for(;next<list.length;next++){
    const {feature,record}=list[next],size=JSON.stringify(record).length;
    if(used+size>18000&&used)break;
    used+=size;
    if(shown.at(-1)?.feature!==feature)shown.push({feature,records:[]});
    shown.at(-1).records.push(record);
  }
  const earlier=every.length-now.length;
  return {total:list.length,...(earlier&&list.length<every.length?{earlier,earlier_note:'These were out of date before this change. Add --all to list them too.'}:{}),
    groups:shown,...(next<list.length?{next_offset:next}:{}),
    next:open.size?'Read the diff and each record. Write a JSON file with one entry per record, {"records":[{"product","id","reason","text"}]}, and run settle --input FILE. '+
      'Give text to replace the wording, or leave it out if every word is still true. Correct any other field in its guidePath first. Each reason says what you found for that record. A copied reason is refused.':'Nothing is waiting to be settled.'};
}
export function settleAll(root,manifest,dir,entries,covered){
  if(!Array.isArray(entries)||!entries.length||entries.length>1000)throw Error('Give a list of 1 to 1000 records.');
  const settled=[],failed=[],reasons=new Map(),guides=new Map(),holds=new Map();
  const guide=product=>guides.get(product)??guides.set(product,[...guideRecords(root,product,[])]).get(product);
  const held=product=>holds.get(product)??holds.set(product,ownerHeld(root,guide(product).filter(r=>isRule(r.record)).map(({record,guidePath})=>({product,id:record.id,guidePath})))).get(product);
  const once={guide,held,merges:unwritten(root,manifest,dir)};
  for(const entry of entries){
    const product=entry?.product??(manifest.products.length===1?manifest.products[0]:undefined),id=entry?.id,key=same(entry?.reason);
    try{
      if(!manifest.products.includes(product)||typeof id!=='string')throw Error('Name a registered product and a record ID.');
      if(reasons.has(key))throw Error('This reason was already given for '+reasons.get(key)+'. Compare this record itself and say what you found in its own code.');
      settleOne(root,manifest,dir,{product,id,reason:entry.reason,text:entry.text},covered,once);
      reasons.set(key,id);settled.push(id);
    }catch(error){failed.push({id,problem:error.message})}
  }
  return {settled:settled.length,failed,next:failed.length?'Fix the listed records and run settle again with only those.':'Stage the contexture folder with the code.'};
}

// One review of the finished change. It is needed when a rule is involved or the
// change is wide. A receipt covers the exact text and files that were compared.
const wide=5,store=dir=>join(dir,'reviews.json');
const stamp=(root,record,files)=>digestOf([seal(record).said,files.map(path=>[path,attempt(()=>sha(diskBytes(root,path)),null)])]);
const receipts=dir=>{const saved=attempt(()=>read(store(dir)),null);return saved?.format===1?saved:{format:1,records:{},unmapped:{}}};
// A finished review already compared this rule with these files.
export function receipted(root,dir,product,record,files){
  const known=receipts(dir).records[product+' '+record.id];
  return !!files.length&&files.every(path=>known?.[path]===stamp(root,record,[path]));
}
export function unreviewed(root,manifest,dir,files){
  const {found,unmapped}=affected(root,manifest,files,usedBy(root,manifest,files));
  if(!found.some(row=>isRule(row.record))&&found.length+unmapped.length<wide)return null;
  const known=receipts(dir);
  const records=found.filter(({product,record,files})=>!files.every(path=>known.records[product+' '+record.id]?.[path]===stamp(root,record,[path])));
  const loose=unmapped.filter(path=>known.unmapped[path]!==attempt(()=>sha(diskBytes(root,path)),null));
  return records.length||loose.length?{records,unmapped:loose,total:found.length+unmapped.length,rules:records.filter(r=>isRule(r.record)).length}:null;
}
export function packet(root,manifest,dir){
  const files=pending(root),used=usedBy(root,manifest,files),{found,unmapped}=affected(root,manifest,files,used),open=unreviewed(root,manifest,dir,files);
  return {files,needed:!!open,
    records:found.map(({product,record,files,through})=>({product,id:record.id,says:cut(words(record),1200),files,...(through?{through}:{})})),unmapped,used_by:summary(used),
    next:'You are checking this change as a whole. Do not trust earlier claims about it. Read "git diff HEAD" and the listed files as they are now. '+
      'used_by lists what depends on the changed lines. Read those callers too, and settle by hand any marked certain: false. '+
      'Check every record and rule against the code, then check them against each other: the same limit, name or step must read the same everywhere. '+
      'Write a JSON file {"records":[{"product","id","verdict","quote"}],"unmapped":[{"files":[],"reason"}],"conflicts":[]} and run review --input FILE. '+
      'verdict is "match" or "mismatch". quote is a line copied from one of that record\'s files that proves it. '+
      'For an unmapped file, say why no record needs to describe it, or have one added. List in conflicts anything that disagrees across records, in plain words. Do not edit anything yourself.'};
}
export function review(root,manifest,dir,result){
  const files=pending(root),{found,unmapped}=affected(root,manifest,files,usedBy(root,manifest,files));
  const given=new Map((result?.records??[]).map(r=>[(r?.product??(manifest.products.length===1?manifest.products[0]:''))+' '+r?.id,r]));
  if(!Array.isArray(result?.conflicts))throw Error('Include conflicts, as an empty list if the records agree with each other.');
  const problems=[],mismatched=[],passed=[];
  for(const row of found){
    const {product,record}=row,answer=given.get(product+' '+record.id);
    if(!answer){problems.push(record.id+' has no answer.');continue}
    if(!['match','mismatch'].includes(answer.verdict)){problems.push(record.id+' needs the verdict match or mismatch.');continue}
    if(answer.verdict==='mismatch'){mismatched.push(record.id+(answer.note?': '+cut(String(answer.note),300):''));continue}
    const texts=[...row.files,...row.proof??[]].map(path=>attempt(()=>diskBytes(root,path)?.toString('utf8'),'')??'').filter(Boolean),quote=String(answer.quote??'').trim();
    if(texts.length&&(quote.length<8||!texts.some(text=>text.includes(quote)))){problems.push(record.id+' needs a quote copied exactly from '+[...row.proof??[],...row.files].slice(0,3).join(', ')+'.');continue}
    const stale=leftovers(root,record).concat(dropped(root,record,row.files)).filter(word=>!accounted(record,word,answer.note));
    if(stale.length){mismatched.push(record.id+': it still says '+[...new Set(stale)].slice(0,5).join(', ')+' and the code no longer does. If that means something else, explain the word in note.');continue}
    passed.push(row);
  }
  const explained=new Map((result.unmapped??[]).flatMap(r=>String(r?.reason??'').trim().length>=12?(r.files??[]).map(f=>[f,r.reason]):[]));
  for(const path of unmapped)if(!explained.has(path))problems.push(path+' is described nowhere. Add a record or say why it needs none.');
  if(problems.length)return {accepted:false,problems:problems.slice(0,40),more:Math.max(0,problems.length-40),next:'Answer these and run review --input again.'};
  const disagree=result.conflicts.map(c=>cut(String(c),400)).filter(c=>c.trim());
  if(mismatched.length||disagree.length)return {accepted:false,mismatched,conflicts:disagree,
    next:'Correct the code or the records, then review again. If a business rule and the code disagree, tell the user in plain words and ask which is right.'};
  withLock(root,()=>{
    for(const row of passed)if(ownerHeld(root,[{product:row.product,id:row.record.id,guidePath:row.guidePath}]).size)carryApproval(root,dir,row);
    const prior=attempt(()=>read(store(dir)),null),known=receipts(dir),next={format:1,records:{...known.records},unmapped:{...known.unmapped}};
    for(const {product,record,files} of passed)next.records[product+' '+record.id]=Object.fromEntries(files.map(path=>[path,stamp(root,record,[path])]));
    for(const path of unmapped)next.unmapped[path]=attempt(()=>sha(diskBytes(root,path)),null);
    save(store(dir),next,prior);
  },'review');
  return {accepted:true,records:passed.length,unmapped:unmapped.length,next:'The change can be committed. Any later edit to these files or records needs a new review.'};
}
// A settled record already matches today's bytes. Compare its words with the last commit too.
export function dropped(root,record,files){
  const head=headOf(root),old=[...blobs(root,head,files).values()].map(b=>b.toString('utf8')).join('\n');
  const cited=[...new Set([...(record.evidence??[]).map(e=>e.path),...files])];
  const now=new Set(tokens(cited.map(path=>attempt(()=>diskBytes(root,path)?.toString('utf8'),'')??'').join('\n'))),then=new Set(tokens(old));
  return [...new Set(tokens(words(record)))].filter(word=>telling(word)&&then.has(word)&&!now.has(word));
}
export function readInput(file){
  const stat=lstatSync(resolve(file));
  if(!stat.isFile()||stat.size>4*1024*1024)throw Error('Use a regular JSON file no larger than 4 MiB.');
  try{return JSON.parse(readFileSync(resolve(file),'utf8'))}catch{throw Error('The input is not valid JSON.')}
}
export const manifestOf=root=>localJson(root,'contexture/manifest.json');
