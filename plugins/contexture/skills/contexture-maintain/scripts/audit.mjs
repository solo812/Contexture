// Portable release check. Use a trusted copy of this file and signatures.mjs in CI.
// Every protected change needs a decision recorded in the same rule, for its exact
// text. A history entry is text that anyone who can commit could write, so this
// proves that a decision is recorded, not who made it. Review the commit for that.
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {digest,honest,pathsOf,ruleLocked} from './signatures.mjs';

const env={...process.env,...honest};

// Replay the recorded decisions on the old record. Nothing else may have changed.
export function review(old,next,code){
  const events=next?.history?.slice(0,next.history.length-(old.history?.length??0));
  if(!events?.length||!isDeepStrictEqual(next.history.slice(events.length),old.history)||
    code&&!events.some(e=>e.field!=='Protected paths'))return false;
  const cursor=structuredClone(old);
  for(const event of events.slice().reverse()){
    const {actor,at,field,previous,value,fingerprint,action,review_revision,base_digest}=event;
    if(action!=='approved'||!actor?.trim()||!Number.isFinite(Date.parse(at))||!event.reason?.trim()||
      !event.implications?.trim()||!Number.isInteger(review_revision)||review_revision<1||
      !/^[a-f0-9]{64}$/.test(fingerprint)||base_digest!==digest(cursor)||
      (cursor.fields[field]??'')!==previous||typeof value!=='string')return false;
    cursor.fields[field]=value;
    if(cursor.summary_field===field)cursor.summary=value;
    if(cursor.title_field===field)cursor.title=value;
    if(field==='Related records')cursor.links=value.split('\n').map(v=>v.trim()).filter(Boolean);
    cursor.history.unshift(event);
    cursor.version++;
  }
  return isDeepStrictEqual(next,cursor);
}

// An owner may unlock a rule. The unlock is a new entry after the ones already
// there. A removed lock or a rewritten history is not an owner's choice.
function unlockedBy(prior,lock){
  const before=prior?.history??[],all=lock?.history;
  if(!Array.isArray(before)||!Array.isArray(all)||lock.digest!==null||all.length<=before.length||
    !isDeepStrictEqual(all.slice(0,before.length),before)||
    all.some((e,i)=>typeof e?.locked!=='boolean'||(i&&e.locked===all[i-1].locked)||!Number.isFinite(Date.parse(e.at))))return null;
  return all.at(-1).locked===false?all.at(-1):null;
}

export function audit(root,base,head='HEAD'){
  const git=(...args)=>execFileSync('git',['-C',root,...args],{env,encoding:'utf8',maxBuffer:64*1024*1024});
  const commit=ref=>git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
  const from=commit(base),to=commit(head);
  // Walking each commit prevents an earlier approval in a PR from hiding a later edit.
  const commits=git('rev-list','--first-parent','--reverse',from+'..'+to).trim().split('\n').filter(Boolean);
  if(from!==to&&(!commits.length||commit(commits[0]+'^1')!==from))
    throw Error('Select a base on the first-parent chain of the release.');
  const findings=[],cache=new Map();
  let previous=from;
  for(const revision of commits){
    for(const row of evaluate(git,root,previous,revision,cache))findings.push({...row,commit:revision});
    previous=revision;
  }
  return {from,to,findings,ok:findings.every(f=>f.recorded)};
}

// Compare two commits directly. The hook uses this for a commit without a parent.
export function compare(root,from,to,cache=new Map()){
  return evaluate((...args)=>execFileSync('git',['-C',root,...args],{env,encoding:'utf8',maxBuffer:64*1024*1024}),root,from,to,cache);
}

function evaluate(git,root,from,to,cache){
  const json=(rev,path)=>git('ls-tree','--name-only',rev,'--',path).trim()?JSON.parse(git('cat-file','blob',rev+':'+path)):null;
  const changed=new Set(git('diff','--no-ext-diff','--no-renames','--name-only','-z',from,to,'--').split('\0').filter(Boolean));
  const files=rev=>git('ls-tree','-rz',rev,'--','contexture/products').split('\0')
    .map(row=>row.split('\t')).filter(([,p])=>/^contexture\/products\/[\w-]+\/business-rules\/[\w-]+\.json$/.test(p));
  const current=new Set(files(to).map(([,p])=>p));
  const findings=[];
  const indexes=new Map();
  function locks(revision,product){
    const path='contexture/products/'+product+'/index.json';
    const key=revision+':'+path;
    if(!indexes.has(key))indexes.set(key,json(revision,path)?.rule_locks??{});
    return indexes.get(key);
  }
  for(const [meta,file] of files(from)){
    const oid=meta.split(' ')[2];
    if(!cache.has(oid))cache.set(oid,JSON.parse(git('cat-file','blob',oid)));
    const old=cache.get(oid);
    const product=file.split('/')[2];
    const prior=locks(from,product)[old.id];
    if(!ruleLocked(old,prior))continue;
    const currentLock=locks(to,product)[old.id];
    if((prior && !currentLock) || !ruleLocked(old,currentLock)){
      const entry=unlockedBy(prior,currentLock);
      if(entry){
        findings.push({file,id:old.id,edits:pathsOf(old).filter(p=>changed.has(p)),recorded:true,unlock:currentLock,reviewer:entry.by??'the owner',at:entry.at,
          note:(entry.by?'Unlocked from the command line.':'Unlocked in Contexture.')+(entry.reason?' Reason: '+entry.reason:'')});
        continue;
      }
      findings.push({file,id:old.id,edits:[],recorded:false,reason:'A lock from the trusted version was removed.'});
      continue;
    }
    const paths=pathsOf(old);
    const edits=paths.filter(p=>changed.has(p));
    if(!edits.length&&!changed.has(file))continue;
    const next=current.has(file)?JSON.parse(git('cat-file','blob',to+':'+file)):null;
    if(next?.evidence)for(const [i,e] of next.evidence.entries()){
      const prior=old.evidence?.[i];
      if(!prior||!edits.includes(e.path)||e.path!==prior.path||e.sha256===prior.sha256)continue;
      const blob=ref=>createHash('sha256').update(execFileSync('git',['-C',root,'cat-file','blob',ref+':'+e.path],{env})).digest('hex');
      if(prior.sha256===blob(from)&&e.sha256===blob(to))e.sha256=prior.sha256;
    }
    if(!review(old,next,edits.length>0)){
      const reason=next?.history?.length>(old.history?.length??0)?'The recorded approval does not match this change, or the rule changed after it.':'No approval was recorded.';
      findings.push({file,id:old.id,edits,recorded:false,reason});
      continue;
    }
    // Entries from before 1.10 name a person without an email.
    const {actor,at,email,identity}=next.history[0];
    const author=git('log','-1','--format=%ae',to).trim();
    findings.push({file,id:old.id,edits,recorded:true,reviewer:actor,...(email?{email}:{}),...(identity?{identity}:{}),at,
      ...(email&&author&&email.toLowerCase()!==author.toLowerCase()?{note:'Decided by '+email+'. The commit was written by '+author+'.'}:{})});
  }
  return findings;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values:{root,base,head}}=parseArgs({options:{root:{type:'string',default:'.'},base:{type:'string'},head:{type:'string'}}});
  if(!base)throw Error('Supply --base COMMIT and optionally --head COMMIT');
  const result=audit(root,base,head);
  console.log(JSON.stringify(result,null,2));
  if(!result.ok)process.exitCode=2;
}
