// Portable release check. Lists every change to a locked rule or its files, with the
// approval recorded in the rule, if any. A locked rule is one whose record says
// "Locked": "yes". A missing approval is a warning for the pull request's reviewer:
// the command exits 0 unless --strict is given. A history entry is text anyone who can
// commit could write, so this shows that a decision is recorded, not who made it.
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {digest,honest,lockOnly,pathsOf,ruleLocked} from './signatures.mjs';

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
  for(const [meta,file] of files(from)){
    const oid=meta.split(' ')[2];
    if(!cache.has(oid))cache.set(oid,JSON.parse(git('cat-file','blob',oid)));
    const old=cache.get(oid);
    if(!ruleLocked(old))continue;
    const unlocked=current.has(file)&&changed.has(file)?JSON.parse(git('cat-file','blob',to+':'+file)):null;
    // A person unlocked the rule in this commit. Work in the same commit counts as theirs.
    if(unlocked&&!ruleLocked(unlocked)){
      const entry=(unlocked.history??[]).find(e=>e?.field==='Locked');
      findings.push({file,id:old.id,edits:pathsOf(old).filter(p=>changed.has(p)),recorded:true,unlocked:true,
        reviewer:entry?.email??entry?.actor??'the owner',...(entry?.at?{at:entry.at}:{}),
        note:'Unlocked'+(lockOnly(old,unlocked)?'':' and changed')+' in this commit.'+(entry?.reason?' Reason: '+entry.reason:'')});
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
  const {values:{root,base,head,strict}}=parseArgs({options:{root:{type:'string',default:'.'},base:{type:'string'},head:{type:'string'},strict:{type:'boolean',default:false}}});
  if(!base)throw Error('Supply --base COMMIT and optionally --head COMMIT');
  const result=audit(root,base,head);
  console.log(JSON.stringify(result,null,2));
  const open=result.findings.filter(f=>!f.recorded);
  if(open.length)console.error('Warning: '+open.length+' change'+(open.length===1?'':'s')+' to locked rules without an approval: '+
    [...new Set(open.map(f=>f.id))].join(', ')+'. Review them in the pull request.');
  if(!result.ok&&strict)process.exitCode=2;
}
