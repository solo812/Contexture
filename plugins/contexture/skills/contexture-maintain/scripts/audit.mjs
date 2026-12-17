// Portable release check. Use a trusted copy of this file in CI. Review metadata
// remains an assertion by the Git author. Enforce independent merge approval too.
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']':
  value&&typeof value==='object'?'{'+Object.keys(value).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
    .map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}':JSON.stringify(value);
const digest=value=>createHash('sha256').update(stable(value)).digest('hex');

function review(old,next,code){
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
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:64*1024*1024});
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

function evaluate(git,root,from,to,cache){
  const changed=new Set(git('diff','--no-ext-diff','--no-renames','--name-only','-z',from,to,'--').split('\0').filter(Boolean));
  const files=rev=>git('ls-tree','-rz',rev,'--','contexture/products').split('\0')
    .map(row=>row.split('\t')).filter(([,p])=>/^contexture\/products\/[\w-]+\/business-rules\/[\w-]+\.json$/.test(p));
  const current=new Set(files(to).map(([,p])=>p));
  const findings=[];
  for(const [meta,file] of files(from)){
    const oid=meta.split(' ')[2];
    if(!cache.has(oid))cache.set(oid,JSON.parse(git('cat-file','blob',oid)));
    const old=cache.get(oid);
    const paths=(old.fields?.['Protected paths']||'').split('\n').map(p=>p.trim()).filter(Boolean);
    if(!paths.length)continue;
    const edits=paths.filter(p=>changed.has(p));
    if(!edits.length&&!changed.has(file))continue;
    const next=current.has(file)?JSON.parse(git('cat-file','blob',to+':'+file)):null;
    if(next?.evidence)for(const [i,e] of next.evidence.entries()){
      const prior=old.evidence?.[i];
      if(!prior||!edits.includes(e.path)||e.path!==prior.path||e.sha256===prior.sha256)continue;
      const blob=ref=>createHash('sha256').update(execFileSync('git',['-C',root,'cat-file','blob',ref+':'+e.path])).digest('hex');
      if(prior.sha256===blob(from)&&e.sha256===blob(to))e.sha256=prior.sha256;
    }
    const recorded=review(old,next,edits.length>0);
    findings.push({file,id:old.id,edits,recorded,...(recorded?{reviewer:next.history[0].actor,at:next.history[0].at}:{})});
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
