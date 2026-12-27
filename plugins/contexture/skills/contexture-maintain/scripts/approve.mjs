// A person is committing code behind a business rule that nobody has looked at.
// Prepare what they need to see, open it in their browser as a warning and wait.
// Every decision is made in the portal. Nothing here can approve anything.
import {spawn} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';
import {apply,read,save,sha,workspacePortal} from './apply.mjs';
import {affected,dropped,isRule,receipted,usedBy} from './change.mjs';
import {guideRecords,localJson} from './directory.mjs';
import {attempt,blobs,checkReason,diskBytes,git,headOf,names,noted,ownerHeld} from './upkeep.mjs';

// An agent or a build has no person in front of a browser.
export const unattended=(env=process.env)=>!!(env.CI||env.CLAUDECODE||env.CODEX_SANDBOX||env.CODEX_THREAD_ID||env.GEMINI_CLI);
const begin='Start Contexture with npx @solo812/contexture up, then commit again.';

export function browse(url,env=process.env){
  if(env.CONTEXTURE_BROWSER==='none')return;
  const [command,...args]=env.CONTEXTURE_BROWSER?[env.CONTEXTURE_BROWSER,url]:
    process.platform==='darwin'?['open',url]:process.platform==='win32'?['rundll32','url.dll,FileProtocolHandler',url]:['xdg-open',url];
  // The link is printed as well, so a computer without a browser only needs a copy.
  spawn(command,args,{stdio:'ignore',detached:true}).on('error',()=>{}).unref();
}

// Ordinary rules interrupt only when the code dropped a number or a name the rule still uses.
// One that a person already answered for this exact text and code is left alone.
function answered(root,dir,{product,guidePath,record},hit){
  if(receipted(root,dir,product,record,hit))return true;
  const before=attempt(()=>JSON.parse(blobs(root,headOf(root),[guidePath]).get(guidePath)),null),last=record.history?.[0];
  if(!last||before?.history?.[0]?.at===last.at&&before.history[0].reason===last.reason)return false;
  const known=new Map((record.evidence??[]).map(e=>[e.path,e.sha256]));
  for(const [path,digest] of Object.entries(last.checked??{}))known.set(path,digest);
  return hit.every(path=>known.get(path)===attempt(()=>sha(diskBytes(root,path)),null));
}
export function contradicted(root,dir,files){
  const manifest=localJson(root,'contexture/manifest.json'),source=[...files].filter(path=>!path.startsWith('contexture/'));
  if(!source.length||!headOf(root))return [];
  return affected(root,manifest,source,usedBy(root,manifest,source)).found.filter(row=>isRule(row.record)).flatMap(row=>{
    const {product,guidePath,record,files:hit}=row;
    // A protected rule has its own decision. One that is approved is settled.
    if(ownerHeld(root,[{product,id:record.id,guidePath}]).size)return [];
    if(answered(root,dir,row,hit))return [];
    const missing=attempt(()=>dropped(root,record,hit),[]);
    return missing.length?[{product,id:record.id,title:record.title,file:guidePath,files:hit,missing:missing.slice(0,20)}]:[];
  });
}

const said=record=>String(record.fields?.[record.summary_field]||record.summary||'').trim();
// What someone changed in the rule's own record: one field, or more than a review can hold.
function reworded(old,now){
  const plain=({version,history,evidence,...r})=>({...r,evidence:evidence?.map(({sha256,...e})=>e)});
  if(isDeepStrictEqual(plain(old),plain(now)))return null;
  const changed=[...new Set([...Object.keys(old.fields??{}),...Object.keys(now.fields??{})])].filter(k=>old.fields?.[k]!==now.fields?.[k]);
  const field=changed[0]??(old.summary!==now.summary?old.summary_field:old.title!==now.title?old.title_field:null);
  if(changed.length>1||!field)return {many:true};
  const value=changed.length?now.fields[field]??'':field===old.summary_field?now.summary:now.title;
  // A half-finished edit, such as a new summary beside the old field, still means one new text.
  if(typeof value!=='string'||field===old.summary_field&&now.summary!==old.summary&&now.summary!==value)return {many:true};
  return {field,value};
}
const short=(text,room)=>{const bytes=Buffer.from(text);return bytes.length<=room?text:bytes.subarray(0,room-8).toString('utf8').replace(/\uFFFD+$/,'')+'\n…'};
// Both sides of each changed place, with two lines around it.
function sides(root,path){
  const before=[],after=[];
  for(const line of git(root,'diff','--no-ext-diff','--no-renames','-U2','HEAD','--',path).split('\n').slice(4)){
    if(line.startsWith('@@')){if(before.length||after.length){before.push('…');after.push('…')}continue}
    if(line[0]!=='+'&&line[0]!=='\\')before.push(line.slice(1));
    if(line[0]!=='-'&&line[0]!=='\\')after.push(line.slice(1));
  }
  return {path,before:short(before.join('\n').trimEnd(),7900),after:short(after.join('\n').trimEnd(),7900)};
}
// A rule someone acknowledged is confirmed in its own record, so the answer is kept in Git too.
function confirmed(root,row,{name,note}){
  const file=join(root,row.file),record=read(file),checked={};
  for(const path of new Set([...(record.evidence??[]).map(e=>e.path),...row.files])){const bytes=attempt(()=>diskBytes(root,path),undefined);if(bytes)checked[path]=sha(bytes)}
  const next=noted({...record,...(record.evidence?{evidence:record.evidence.map(e=>checked[e.path]?{...e,sha256:checked[e.path]}:e)}:{})},
    'The user confirmed that the rule still holds'+(row.missing.length?' although the code no longer says '+row.missing.join(', '):'')+(note?'. '+note:'.'),checked);
  next.history[0]={...next.history[0],actor:name};
  if(row.wording!==undefined){
    const field=record.summary_field;
    Object.assign(next,{summary:row.wording,...(field?{fields:{...record.fields,[field]:row.wording}}:{})});
    Object.assign(next.history[0],{field:field??'Summary',previous:said(record),value:row.wording,reason:'The user approved this wording.'+(note?' '+note:'')});
  }
  save(file,next,record);
}

const hash=value=>sha(JSON.stringify(value)).slice(0,24);

// Everything in the commit is prepared first and shown in one sitting, the way
// Git lists every conflict. The commit is settled only after the last answer.
// Resolves to {problem} when it must stop, or to {saved}, the record files that
// now hold an answer and belong in the same commit.
export async function decide(root,rows,ordinary=[],{say=text=>console.error(text),env=process.env,agent=false}={}){
  const manifest=localJson(root,'contexture/manifest.json'),head=headOf(root);
  const limit=Number(env.CONTEXTURE_APPROVAL_WAIT)||(agent?540:900),undo=new Map(),name=row=>'“'+(row.title??row.id)+'”';
  const stop=problem=>({problem}),giveBack=()=>{for(const [file,bytes] of undo)writeFileSync(file,bytes);undo.clear()};
  const interrupted=()=>{giveBack();process.exit(130)};
  const link=(product,target)=>workspacePortal(root,manifest.repo,product,{section:'business-rules',...target});
  const call=async(product,path,{id,key,body}={})=>{
    const {worktree,portal}=link(product,{}),url=new URL('/api/v1/workspaces/'+manifest.repo+'/'+worktree+'/'+product+'/context/'+path,portal);
    if(id)url.searchParams.set('id',id);
    if(key)url.searchParams.set('key',key);
    const response=await fetch(url,{method:body?'POST':'GET',headers:{'X-Contexture-Client':'agent','Content-Type':'application/json'},
      ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(Error(result.message||'The review could not be prepared.'),{status:response.status});
    return result;
  };
  if(rows.some(row=>row.id==='approvers'||!row.product))return stop('The list of approvers may only be changed in Contexture.');
  const digest=path=>attempt(()=>sha(diskBytes(root,path)),null),all=[...rows,...ordinary];
  const sources=[...new Set(all.flatMap(row=>row.files))].filter(path=>!path.startsWith('contexture/')).sort(),start=JSON.stringify(sources.map(digest));
  process.once('SIGINT',interrupted);process.once('SIGTERM',interrupted);
  try{
    // Find everything that cannot be reviewed as it is, and say it together.
    const bad=[];
    for(const row of rows){
      row.disk=join(root,row.file);row.behind=row.files.filter(path=>path!==row.file);
      if(agent){row.old=read(row.disk);continue}
      row.old=JSON.parse(blobs(root,head,[row.file]).get(row.file));
      const bytes=attempt(()=>readFileSync(row.disk),null),now=bytes&&attempt(()=>JSON.parse(bytes),null);
      if(!now){bad.push(name(row)+' was deleted or cannot be read. Restore '+row.file+'. To retire a rule, unlock it in Contexture first.');continue}
      row.edited=row.files.includes(row.file)?reworded(row.old,now):null;
      if(row.edited?.many)bad.push('More than one part of '+name(row)+' was changed. Change it in Contexture instead: '+link(row.product,{id:row.id}).portal);
      else if(row.edited)row.bytes=bytes;
    }
    if(bad.length)return stop(bad.join('\n'));
    for(const row of rows)if(row.bytes){
      // The service writes approved wording itself, so start from the wording it approved last.
      const dir=resolve(root,git(root,'rev-parse','--git-dir').trim(),'contexture-held');
      mkdirSync(dir,{recursive:true,mode:0o700});
      copyFileSync(row.disk,join(mkdtempSync(join(dir,'edit-')),row.file.split('/').pop()));
      undo.set(row.disk,row.bytes);
      writeFileSync(row.disk,blobs(root,head,[row.file]).get(row.file));
    }
    const used=usedBy(root,manifest,sources);
    const users=files=>used.callers.filter(c=>files.includes(c.from)).slice(0,60).map(c=>(c.name+' · '+c.path+':'+c.line+(c.route?' · '+c.route:'')+(c.sure?'':' · possible')).slice(0,480));
    const propose=async row=>{
      const {version,summary_field,revisions}=await call(row.product,'protection',{id:row.id}),open=revisions[0];
      const field=row.edited?.field??summary_field,value=row.edited?.value??read(row.disk).fields?.[field];
      if(!field||typeof value!=='string')throw Object.assign(Error('Open the rule and propose the change there: '+link(row.product,{id:row.id,review:'1'}).portal),{status:409});
      if(agent&&['approved','denied'].includes(open?.state)&&open.field===field&&open.after===value&&open.reason===row.reason&&open.implications===row.implications&&
        (open.state==='denied'||open.expires_at>Date.now()/1000))return {field,value};
      const reason=row.reason??(row.behind.length?'A person changed the code behind this rule outside an agent and is committing it.':'A person reworded this rule outside an agent and is committing it.');
      const lines=row.behind.slice(0,40).map(path=>sides(root,path)).map(c=>c.path+'\nBefore:\n'+short(c.before,1200)+'\nNow:\n'+short(c.after,1200)).join('\n\n');
      const implications=row.implications??short((lines?lines+'\n\n':'')+(row.users.length?'Used by: '+row.users.slice(0,12).join(', ')+'.\n':'')+'Approve only if the code still does what the rule says.',5800);
      if(!(open?.state==='pending'&&!open.stale&&open.field===field&&open.after===value&&open.implications===implications))
        await call(row.product,'protection',{body:{id:row.id,version,revision:revisions.length,field,value,reason,implications}});
      return {field,value};
    };
    const sittings=[],products=[...new Set(all.map(row=>row.product))];
    try{
      for(const product of products){
        const mine=rows.filter(row=>row.product===product),behind=[...new Set(mine.flatMap(row=>row.behind))];
        // A decision counts from the committed files. The index may already hold the new ones.
        const committed=blobs(root,head,behind),indexed=new Map(['frontend','backend','tests','documentation'].flatMap(layer=>localJson(root,'contexture/products/'+product+'/'+layer+'.json')??[]).map(f=>[f.path,f.sha256??f.digest]));
        if(behind.some(path=>committed.has(path)&&indexed.get(path)!==sha(committed.get(path))))apply({root,product});
        const shown=[];
        // Approving new wording affects the rules linked to it, so that comes first.
        for(const row of mine.sort((a,b)=>!!b.edited-!!a.edited)){
          row.users=users(row.behind);
          const {field,value}=await propose(row),text=said(row.edited?row.old:read(row.disk)),main=field===row.old.summary_field;
          row.missing=attempt(()=>dropped(root,row.old,row.behind),[]).slice(0,20);
          shown.push({id:row.id,text:row.edited?value:text,...(row.edited?{was:main?text:String(row.old.fields?.[field]??row.old.title)}:{}),missing:row.missing,files:row.files,used_by:row.users,about:agent?row.reason+'\n\n'+row.implications:''});
        }
        for(const row of ordinary.filter(row=>row.product===product))
          shown.push({id:row.id,text:row.wording??said(read(join(root,row.file))),...(row.wording===undefined?{}:{was:said(read(join(root,row.file)))}),missing:row.missing,files:row.files,used_by:users(row.files),about:row.about??''});
        for(const rule of shown)rule.state=hash([rule.id,rule.text,rule.was??null,rule.files.filter(path=>!path.startsWith('contexture/')).map(path=>[path,digest(path)])]);
        const code=[...new Set(shown.flatMap(rule=>rule.files))].filter(path=>sources.includes(path)).slice(0,40).map(path=>sides(root,path));
        sittings.push({product,body:{from:agent?'agent':'commit',key:hash([product,shown.map(rule=>rule.state)]),rules:shown,code}});
      }
      // The first page also lists the other products, so one visit covers the commit.
      const [first,...rest]=sittings;
      for(const one of rest)one.notice=await call(one.product,'changes',{body:one.body});
      first.notice=await call(first.product,'changes',{body:{...first.body,also:rest.map(({product,body})=>({product,key:body.key}))}});
    }catch(error){
      if(rows.length)return stop(error.status?'Contexture could not open the review: '+error.message+(error.status===404?' Update Contexture with npx @solo812/contexture up.':''):'Contexture is not running, so a protected rule cannot be approved. '+begin);
      // An ordinary rule informs. It does not hold work when nobody can be asked.
      say('Contexture could not show this in the browser'+(error.status?' ('+error.message+')':' because it is not running')+'. Check these rules yourself:\n'+
        ordinary.map(row=>name(row)+' still says '+row.missing.join(', ')+'. The code no longer does.').join('\n'));
      return {saved:[]};
    }
    const portal=link(sittings[0].product,{change:sittings[0].body.key}).portal,answers=new Map(),keyOf=row=>row.product+' '+row.id;
    const answered=async()=>{
      for(const {product,body} of sittings)for(const rule of (await call(product,'changes',{key:body.key})).changes[0]?.rules??[])
        if(rule.answer)answers.set(product+' '+rule.id,rule.answer);else answers.delete(product+' '+rule.id);
      for(const row of rows){
        if(row.decision)continue;
        const [last]=(await call(row.product,'protection',{id:row.id})).revisions;
        if(last.state==='pending'){
          // Another approval in this sitting can change a linked rule. Ask with the current text.
          if(last.stale)await propose(row);
        }else{
          row.decision={accept:last.state==='approved',name:last.reviewer??'The owner',note:last.note};
          if(row.decision.accept)undo.delete(row.disk);
          say((row.decision.accept?'Approved by ':'Denied by ')+row.decision.name+': '+name(row));
        }
      }
      return all.filter(row=>!(row.decision??answers.get(keyOf(row)))).length;
    };
    const until=Date.now()+limit*1000;
    let left,told=false;
    try{
      while((left=await answered())){
        if(!told){
          told=true;
          say('\nContexture needs an answer about '+(all.length===1?'a sensitive change':all.length+' sensitive changes')+': '+all.map(name).join(', ')+
            '.\nYour browser is opening. Go through '+(all.length===1?'it':'all of them')+' there:\n'+portal+'\nWork continues after the last answer. Press Ctrl+C to stop.');
          browse(portal,env);
        }
        if(JSON.stringify(sources.map(digest))!==start)return stop('The files changed during the review. Start again to review the current version.');
        if(Date.now()>until)return stop(left+' of '+all.length+' still need an answer. The review stays open: '+portal);
        await delay(1000);
      }
    }catch(error){return stop('Contexture stopped answering during the review: '+error.message+'\nYour answers so far are kept. Start again to continue: '+portal)}
    const given=all.map(row=>({row,answer:row.decision??answers.get(keyOf(row))})),no=given.filter(({answer})=>!answer.accept);
    if(no.length&&!agent)return stop(no.map(({row,answer})=>answer.name+' said no to '+name(row)+(answer.note?': '+answer.note:'.')).join('\n'));
    for(const row of rows)if(row.decision.accept){
      const next=read(row.disk);
      if(next.evidence?.some(e=>row.behind.includes(e.path)))save(row.disk,{...next,evidence:next.evidence.map(e=>{
        const bytes=row.behind.includes(e.path)?attempt(()=>diskBytes(root,e.path),undefined):undefined;
        return bytes?{...e,sha256:sha(bytes)}:e;
      })},next);
    }
    const kept=ordinary.filter(row=>answers.get(keyOf(row)).accept);
    for(const row of kept)confirmed(root,row,answers.get(keyOf(row)));
    return {saved:kept.map(row=>row.file),answers:given.map(({row,answer})=>({product:row.product,id:row.id,accepted:answer.accept,by:answer.name,...(answer.note?{note:answer.note}:{})}))};
  }finally{giveBack();process.off('SIGINT',interrupted);process.off('SIGTERM',interrupted)}
}

// An agent needs its user now, before or during the work. Every rule in the list
// is asked in one sitting. An answer given here counts at the commit as well.
export async function ask(root,manifest,input,options={}){
  const list=Array.isArray(input)?input:input?.rules;
  if(!Array.isArray(list)||!list.length||list.length>50)throw Error('Give a list of 1 to 50 rules.');
  const rows=[],ordinary=[],seen=new Set();
  const changed=headOf(root)?[...new Set([...names(root,'diff','--name-only','--no-renames','-z','HEAD','--'),...names(root,'ls-files','--others','--exclude-standard','-z')])].filter(path=>!path.startsWith('contexture/')):[];
  const {found}=affected(root,manifest,changed,usedBy(root,manifest,changed));
  for(const one of list){
    const product=one?.product??(manifest.products.length===1?manifest.products[0]:undefined),id=one?.id,at=product+' '+id;
    if(!manifest.products.includes(product)||typeof id!=='string'||seen.has(at))throw Error('Name each rule once, with its registered product and ID.');
    seen.add(at);
    const guide=[...guideRecords(root,product,[])].find(({record})=>record.id===id);
    if(!guide||!isRule(guide.record))throw Error('There is no authored rule '+id+' in '+product+'.');
    const {guidePath,record}=guide,files=found.find(row=>row.product===product&&row.record.id===id)?.files??[];
    if(one.value!==undefined&&(typeof one.value!=='string'||!one.value.trim()))throw Error('Give the new wording of '+id+' as words.');
    const reason=checkReason(one.reason),base={product,id,title:record.title,file:guidePath,files};
    if(ownerHeld(root,[{product,id,guidePath}]).size){
      if(typeof one.implications!=='string'||one.implications.trim().length<12||one.implications.length>6000)throw Error('Say in implications who is affected by '+id+', what they should see and what could go wrong.');
      rows.push({...base,reason,implications:one.implications.trim(),edited:one.value===undefined?null:{field:one.field??record.summary_field,value:one.value}});
    }else{
      if(one.field&&one.field!==record.summary_field)throw Error(id+' is not protected. Only its wording is asked here.');
      ordinary.push({...base,about:reason+(one.implications?'\n\n'+String(one.implications).slice(0,6000):''),...(one.value===undefined?{}:{wording:one.value.trim()}),
        missing:one.value===undefined?attempt(()=>dropped(root,record,files),[]).slice(0,20):[]});
    }
  }
  const result=await decide(root,rows,ordinary,{...options,agent:true});
  if(result.problem)return {answered:false,problem:result.problem,next:'Tell the user where the review is. Run ask again with the same file to keep waiting. Do not go on without an answer.'};
  if(!result.answers)return {answered:false,problem:'Contexture is not running.',next:'Ask the user in chat instead.'};
  return {answered:true,answers:result.answers,next:'Continue with what was accepted. Where the answer was no, do not make that change. Read the note and propose something else only if it asks for it. The same question is not asked again at the commit.'};
}
