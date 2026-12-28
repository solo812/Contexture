// Decide which records an agent still owes a review. A record is judged by the
// files it cites as they are now, so a refreshed index never counts as a review.
// Older problems, other sessions' edits and incoming Git changes are only listed.
import {execFileSync} from 'node:child_process';
import {appendFileSync,existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,statSync} from 'node:fs';
import {dirname,join,relative,resolve,sep} from 'node:path';
import {digestOf,ineligible,read,save,sha,withLock} from './apply.mjs';
import {commitFiles} from './commands.mjs';
import {guideKinds,guideRecords,localJson,usable} from './directory.mjs';
import {git as repository,pendingMerge} from './merge.mjs';
import {registration} from './preflight.mjs';
import {guard} from './protection.mjs';
import {honest,ruleLocked} from './signatures.mjs';

export const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_'))),...honest};
export const run=(root,args,options)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{env,stdio:['pipe','pipe','ignore'],maxBuffer:256*1024*1024,...options});
export const git=(root,...args)=>run(root,args,{encoding:'utf8'});
export const names=(root,...args)=>git(root,...args).split('\0').filter(Boolean);
export const attempt=(work,otherwise)=>{try{return work()}catch{return otherwise}};
export const recordFile=new RegExp('^contexture/products/([^/]+)/(?:'+guideKinds.join('|')+')s/[^/]+\\.json$');
const guideFile=path=>/^contexture\/products\/[^/]+\/[^/]+\/[^/]+\.json$/.test(path);
export const isAncestor=(root,a,b)=>attempt(()=>{git(root,'merge-base','--is-ancestor',a,b);return true},false);
export const headOf=root=>attempt(()=>git(root,'rev-parse','--verify','--quiet','HEAD').trim(),null);

// A worktree shares its repository's opt-in. Its own scope is still compared by
// the caller, so a branch cannot widen what the owner registered.
export function holder(root){
  if(existsSync(registration(root)))return root;
  const dir=dirname(registration(root));
  if(!existsSync(dir))return null;
  const common=path=>attempt(()=>realpathSync(resolve(path,git(path,'rev-parse','--git-common-dir').trim())),null);
  const own=common(root);
  if(!own)return null;
  const roots=readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).map(n=>attempt(()=>read(join(dir,n))?.root,null))
    .filter(path=>typeof path==='string'&&path!==root&&existsSync(path)&&existsSync(registration(path))&&common(path)===own).sort();
  return roots.find(path=>path===dirname(own))??roots[0]??null;
}
// Turn files for a covered worktree live in its own Git folder, where they can
// never be committed.
export function cacheDir(root,create){
  const dir=join(realpathSync(resolve(root,git(root,'rev-parse','--git-dir').trim())),'contexture-agent');
  if(create)mkdirSync(dir,{recursive:true,mode:0o700});
  return dir;
}

// Records can cite an ordinary file of a kind the index leaves out, such as YAML.
// Hidden, vendored and credential-like files stay unread.
export function diskBytes(root,path){
  const file=join(root,path);
  if(!['','type'].includes(ineligible(path)))throw Error('Contexture does not read '+JSON.stringify(path)+'.');
  const stat=lstatSync(file,{throwIfNoEntry:false});
  return stat?.isFile()&&stat.size<=512*1024&&realpathSync(file)===file?readFileSync(file):undefined;
}
// The current digest of a cited file, or null when it is gone. The product index
// leaves some files out, so read those directly. Undefined means it cannot be judged.
function reader(root,inputs){
  const seen=new Map();
  return path=>{
    if(inputs[path])return inputs[path];
    if(!seen.has(path))seen.set(path,attempt(()=>{
      if(ineligible(path)==='path')return undefined;
      if(!lstatSync(join(root,path),{throwIfNoEntry:false}))return null;
      const bytes=diskBytes(root,path);
      return bytes?sha(bytes):undefined;
    },undefined));
    return seen.get(path);
  };
}

// Text that a record quotes from a file, with the lines it was taken from.
export function quotes(record){
  const rows=attempt(()=>JSON.parse(record.fields?.['Source excerpts']||'[]'),[]);
  return Array.isArray(rows)?rows.filter(q=>q&&typeof q.path==='string'&&typeof q.code==='string'&&q.code.trim()):[];
}
export const plain=text=>text.replaceAll('\r\n','\n');
const quoteKey=q=>digestOf([q.path,plain(q.code)]).slice(0,16);
export function quoteStates(root,record,only,files=new Map()){
  return quotes(record).filter(q=>!only||only.has(q.path)).map(q=>{
    if(!files.has(q.path))files.set(q.path,attempt(()=>{const bytes=diskBytes(root,q.path);return bytes?plain(bytes.toString('utf8')):null},null));
    const text=files.get(q.path),code=plain(q.code);
    // A file that exists but cannot be read here is not evidence of a lost quote.
    const state=text===null?existsSync(join(root,q.path))?'unread':'file removed':
      !text.includes(code)?'text gone':
      Number.isInteger(q.start)&&Number.isInteger(q.end)&&text.split('\n').slice(q.start-1,q.end).join('\n')!==code?'moved':'exact';
    return {path:q.path,line:q.start??q.line,state,key:quoteKey(q),code};
  });
}
export const lost=q=>q.state==='text gone'||q.state==='file removed';

// What a record said, apart from its proof. Changing only the proof means someone
// marked it as checked, which needs a reason in the record's history.
export const mark=entry=>digestOf(entry).slice(0,16);
export function seal(record){
  const {evidence,history,version,fields,...rest}=record;
  const {'Source excerpts':_,...said}=fields??{};
  return {evidence:Object.fromEntries((evidence??[]).map(e=>[e.path,e.sha256])),
    roles:digestOf((evidence??[]).map(e=>e.role??null)),
    said:digestOf([rest,said]),history:(history??[]).map(mark)};
}
// A reason covers the bytes it was written for. A later edit needs its own.
const explaining=(record,then,path,digest)=>(record.history??[]).find(h=>String(h?.reason??'').trim().length>=12&&
  !then.history.includes(mark(h))&&(!h.checked||h.checked[path]===digest));
const explained=(...args)=>!!explaining(...args);

// Where a turn starts: every record's proof, the quotes already lost, cited files
// the index leaves out, and records that could not be read.
export function startingPoint(root,manifest,snapshots,earlier=new Map(),old=new Map()){
  const $records={},$cited={},$unread=[],files=new Map(),had=q=>plain(old.get(q.path)?.toString('utf8')??'').includes(q.code);
  for(const product of manifest.products){
    const {inputs}=snapshots[product],current=reader(root,inputs);
    const records=$records[product]={},cited=$cited[product]={};
    for(const {guidePath,record} of guideRecords(root,product,$unread)){
      const quoted=quoteStates(root,record,undefined,files);
      if(!record.evidence?.length&&!quoted.length)continue;
      // One ID in two files is an older problem. Compare only the first with itself.
      if(Object.hasOwn(records,record.id)){$unread.push(guidePath);continue}
      const gone=quoted.filter(q=>lost(q)&&!had(q)).map(q=>q.key);
      records[record.id]={...seal(record),guidePath,...(gone.length?{gone}:{})};
      for(const path of [...(record.evidence??[]).map(e=>e.path),...quoted.map(q=>q.path)])
        if(!inputs[path]&&!Object.hasOwn(cited,path)&&current(path)!==undefined)cited[path]=earlier.get(path)??current(path);
    }
  }
  return {$records,$cited,$unread};
}

const reasons={copied:'was marked as checked with a reason copied from another record. Give it its own',merged:'was changed on both branches',stale:'cites a changed file',quote:'quotes text that is gone',unreadable:'cannot be read as a record. Repair the file',
  unexplained:'was marked as checked with no text change or reason',unlinked:'lost its source reference without a reason'};

// changed: path to 'modified', 'added' or 'removed'. then(id,guidePath) gives the
// record's earlier seal. fresh(id,guidePath) is true for a record known to be new.
function owed(root,product,{changed,then,fresh,inputs}){
  const rows=[],current=reader(root,inputs),files=new Map(),unread=[],given=new Map();
  for(const {guidePath,record} of guideRecords(root,product,unread)){
    const prior=then(record.id,guidePath),created=!prior&&fresh(record.id,guidePath);
    const add=(kind,path,change)=>rows.push({product,id:record.id,guidePath,kind,path,change,source:changed.has(path)&&(kind==='stale'||kind==='quote')});
    const now=new Map((record.evidence??[]).map(e=>[e.path,e.sha256])),mine=prior||created?seal(record):null;
    const touched=new Set(),checked=[];
    for(const [path,digest] of now){
      const was=prior?.evidence[path],rebound=was!==undefined&&was!==digest;
      if(!changed.has(path)&&!rebound&&!(created||prior&&was===undefined))continue;
      touched.add(path);
      const is=current(path);
      if(is===undefined)continue;
      if(is!==digest)add('stale',path,changed.get(path)??'evidence edited');
      else if(rebound)checked.push(path);
    }
    if(prior&&prior.said===mine.said){
      if(prior.roles===mine.roles)for(const path of checked){
        const why=explaining(record,prior,path,now.get(path));
        if(!why){add('unexplained',path,'marked as checked');continue}
        // One sentence cannot say what was compared in two records.
        const text=why.reason.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
        if((given.get(text)??given.set(text,record.id).get(text))!==record.id)add('copied',path,'marked as checked');
      }
      if(![...now.keys()].some(path=>!Object.hasOwn(prior.evidence,path)))
        for(const path of Object.keys(prior.evidence))if(!now.has(path)&&current(path)&&!explained(record,prior,path))add('unlinked',path,'evidence removed');
    }
    for(const q of quoteStates(root,record,new Set([...touched,...quotes(record).map(q=>q.path).filter(p=>changed.has(p))]),files))
      if(lost(q)&&!prior?.gone?.includes(q.key))add('quote',q.path,'quoted '+(q.line?'line '+q.line+' ':'')+q.state);
  }
  return {rows,unread};
}
const broken=(product,guidePath)=>({product,id:guidePath,guidePath,kind:'unreadable',path:guidePath,change:'unreadable'});

// A protected or locked rule waits for its owner. The agent cannot settle it alone.
export function ownerHeld(root,rows){
  if(!rows.length)return new Set();
  const held=new Set(guard(root,[...new Set(rows.map(r=>r.guidePath))]).flatMap(b=>b.paths??[]));
  // A rule that cannot be read, such as one with conflict markers, is judged by guard from its last commit.
  for(const {id,guidePath} of rows)if(String(id).startsWith('business-rule:')&&attempt(()=>ruleLocked(localJson(root,guidePath)),false))held.add(guidePath);
  return held;
}
// Judge each row by what caused it: the changed source, or else the changed record.
function split(root,rows,claimed){
  const waiting=ownerHeld(root,rows.filter(r=>r.kind!=='unreadable')),own=[],listed=[];
  for(const row of rows)(waiting.has(row.guidePath)||claimed(row.source?row.path:row.guidePath)?listed:own).push(row);
  return {own,listed};
}

// Each session notes the files it edits and when its commands ran, so one session
// is not held for another's work. An unknown author counts as this session.
const log=(dir,key)=>join(dir,'edits-'+key+'.jsonl');
const append=(dir,key,rows)=>appendFileSync(log(dir,key),rows.map(row=>JSON.stringify(row)+'\n').join(''),{mode:0o600});
// Tracked files missing before and after a command show what that command deleted.
// A deleted file has no times of its own, so this is how its author is known.
// `git rm` and `git mv` also take the file out of the index, so compare with HEAD as well.
const missingNow=root=>root?attempt(()=>[...new Set([...names(root,'ls-files','-d','-z'),
  ...names(root,'diff','-z','--name-only','--no-renames','--diff-filter=D','HEAD','--')])].slice(0,5000),undefined):undefined;
export const noteCommand=(dir,key,event,done,root)=>append(dir,key,[{[done?'done':'run']:digestOf(event.tool_use_id??event.tool_input),at:Date.now(),missing:missingNow(root)}]);
export const noteEnd=(dir,key)=>append(dir,key,[{end:true,at:Date.now()}]);
export function noteEdits(dir,key,root,files){
  const rows=files.map(path=>{
    const parent=attempt(()=>realpathSync(dirname(path)),dirname(path));
    return relative(root,join(parent,path.slice(dirname(path).length+1))).split(sep).join('/');
  }).filter(path=>path&&!path.startsWith('../')&&path!=='..').map(path=>({path,at:Date.now()}));
  if(rows.length)append(dir,key,rows);
}
function edited(dir,key,since){
  const by=new Map();
  if(!existsSync(dir))return by;
  for(const name of readdirSync(dir)){
    const id=/^edits-([a-f0-9]{64})\.jsonl$/.exec(name)?.[1];
    if(!id)continue;
    const own=id===key,paths=new Map(),runs=new Map(),deleted=new Set();
    let order=[],ended=0;
    for(const line of attempt(()=>readFileSync(join(dir,name),'utf8'),'').split('\n')){
      const row=line&&attempt(()=>JSON.parse(line),null);
      if(!row||own&&row.at<since)continue;
      if(row.path&&row.at>=since)paths.set(row.path,Infinity);
      else if(row.run){runs.set(row.run,{from:row.at,to:null,next:Infinity,missing:row.missing});for(const k of order)if(runs.get(k).next===Infinity)runs.get(k).next=row.at;order=[...order.filter(k=>k!==row.run),row.run].slice(-50)}
      else if(row.done&&runs.has(row.done)){
        const r=runs.get(row.done);
        r.to=row.at;
        if(row.at>=since&&r.missing&&row.missing){const was=new Set(r.missing);for(const path of row.missing)if(!was.has(path))deleted.add(path)}
      }
      else if(row.end){
        ended=row.at;
        // A settled turn no longer explains later changes to the same files.
        for(const path of paths.keys())if(paths.get(path)===Infinity)paths.set(path,row.at);
        for(const r of runs.values())if(r.next===Infinity)r.next=row.at;
      }
    }
    // A refused or cancelled command never reports back. It wrote nothing here.
    // Another session's may still be running, until that session starts the next.
    const spans=[...runs.values()].map(r=>[r.from,r.to??(own?r.from:r.next)]).filter(([,to])=>to>=since);
    by.set(id,{paths,runs:spans,ended,deleted});
  }
  return by;
}
// Session files are disposable. Current records carry every open problem.
export function forget(dir,days=14){
  if(existsSync(dir))for(const name of readdirSync(dir))if(/^(?:edits-|commit-|said-)?[a-f0-9]{64}\.jsonl?$/.test(name)){
    const file=join(dir,name);
    if(Date.now()-(statSync(file,{throwIfNoEntry:false})?.mtimeMs??0)>days*86400000)rmSync(file,{force:true});
  }
}
// The checkouts where a session has a starting point, wherever it runs now.
const visits=key=>join(dirname(registration('/')),'sessions',key+'.jsonl');
export function visit(key,root){
  mkdirSync(dirname(visits(key)),{recursive:true,mode:0o700});
  forget(dirname(visits(key)));
  if(!visited(key).includes(root))appendFileSync(visits(key),JSON.stringify(root)+'\n',{mode:0o600});
}
export const visited=key=>[...new Set(attempt(()=>readFileSync(visits(key),'utf8'),'').split('\n').filter(Boolean)
  .map(line=>attempt(()=>JSON.parse(line),null)))].filter(root=>typeof root==='string'&&existsSync(root));

// Walk this checkout's own HEAD moves. Git's local log tells a new commit made
// here from a pull, merge or branch switch.
function journal(root,limit){
  return attempt(()=>git(root,'log','-g','-n',String(limit),'--format=%H%x09%gs','HEAD','--').split('\n').filter(Boolean),[])
    .map(row=>{const at=row.indexOf('\t');return {to:row.slice(0,at),action:row.slice(at+1)}});
}
export const journalSize=root=>attempt(()=>Number(git(root,'rev-list','-g','--count','HEAD','--').trim()),0);
// The commit being picked or rebased while its conflicts are open.
const commitAt=(root,name)=>attempt(()=>git(root,'rev-parse','--verify','--quiet',name).trim(),null);
// Git can leave REBASE_HEAD behind when a rebase is over.
export const picking=root=>commitAt(root,'CHERRY_PICK_HEAD')??
  (attempt(()=>existsSync(resolve(root,git(root,'rev-parse','--git-path','rebase-merge').trim())),false)?commitAt(root,'REBASE_HEAD'):null);
const finishedPick=/^(?:commit \(cherry-pick\)|(?:pull|rebase)\b.*?\(continue\)):/;
// As in a merge, a picked file is only this session's when it matches neither side
// nor what Git makes of the two. Before Git 2.40 only the two sides are compared.
function solved(root,pick,{from,to}){
  const args=['merge-tree','--write-tree','--merge-base='+pick+'^',from,pick];
  let made;
  // A conflict exits with 1 and still names the tree first.
  try{made=git(root,...args)}catch(error){made=String(error.stdout??'')}
  const tree=/^[0-9a-f]{40,64}(?=\s)/.exec(made)?.[0],theirs=new Set(diff(root,pick,to)),merged=tree?new Set(diff(root,tree,to)):theirs;
  return {sure:!!tree,files:diff(root,from,to).filter(path=>theirs.has(path)&&merged.has(path))};
}
export function moves(root,since){
  if(!since)return null;
  const head=headOf(root);
  if(!head||head===since)return head?[]:null;
  const rows=journal(root,2000),end=rows.findIndex(r=>r.to===since);
  if(end<0||rows[0].to!==head)return null;
  return rows.slice(0,end).map((r,i)=>({...r,from:rows[i+1].to}));
}
const plainCommit=/^(?:commit(?: \((?:initial|amend)\))?|revert):/;
export const mergedAction=action=>/^(?:commit \(merge\)|merge |pull)/.test(action)&&!/: Fast-forward$/.test(action);
// False when the newest commit arrived as it is, for example by a fast-forward pull.
export function mergedHere(root){
  if(attempt(()=>pendingMerge(repository(root)),[]).length)return true;
  const [last]=journal(root,1);
  return !last||mergedAction(last.action)||plainCommit.test(last.action);
}
export const diff=(root,...refs)=>names(root,'diff','--name-only','--no-renames','--no-ext-diff','-z',...refs,'--');
function own(root,{from,to,action}){
  if(plainCommit.test(action))return diff(root,from,to);
  // A merge made here is only answerable for files that match neither side.
  if(!mergedAction(action)||git(root,'rev-list','--no-walk','--parents',to,'--').trim().split(' ').length<3)return [];
  return names(root,'diff-tree','--cc','--no-commit-id','--name-only','-r','-z',to);
}
// Files that arrived unchanged from another branch or person.
function arrivals(root,since){
  const found=new Set(),mine=new Set();
  for(const step of moves(root,since)??[]){
    for(const path of diff(root,step.from,step.to))found.add(path);
    for(const path of own(root,step))mine.add(path);
  }
  if(found.size)for(const path of diff(root,'HEAD'))mine.add(path);
  for(const side of attempt(()=>pendingMerge(repository(root)),[])){
    const differs=new Set(diff(root,side));
    for(const path of diff(root,'HEAD',side))if(!differs.has(path)){found.add(path);mine.delete(path)}
  }
  for(const path of mine)found.delete(path);
  return found;
}
function claims(root,{dir,key,before},incoming){
  const since=before?.$at??Date.now()-43200000,logs=edited(dir,key,since),mine=logs.get(key)??{paths:new Map(),runs:[]};
  logs.delete(key);
  const others=[...logs.values()],slack=20;
  const arrived=incoming?attempt(()=>arrivals(root,before?.$head),new Set()):new Set();
  const during=({runs},times)=>times.some(at=>runs.some(([from,to])=>at>=from-slack&&at<=to+slack));
  return path=>{
    if(mine.paths.has(path))return false;
    if(arrived.has(path))return true;
    const stat=others.length?statSync(join(root,path),{throwIfNoEntry:false}):undefined;
    if(others.some(o=>o.paths.has(path)&&(!stat||stat.mtimeMs<=o.paths.get(path)+slack)))return true;
    if(!others.some(o=>o.runs.length))return false;
    // A deleted file has no times. A command that removed it says so in the journal.
    // A deletion committed in the same command leaves no trace there. Then only a
    // session that ran nothing is clearly not its author.
    if(!stat){
      if(mine.deleted?.has(path))return false;
      return others.some(o=>o.deleted?.has(path))||!mine.runs.length;
    }
    // Renames and copies can keep an old modification time.
    const times=[stat.mtimeMs,stat.ctimeMs];
    return !during(mine,times)&&others.some(o=>during(o,times));
  };
}

// Everything this session changed since its baseline and has not settled.
export function review(root,manifest,before,snapshots,session){
  const rows=[],removed=[],claimed=claims(root,{...session,before},true);
  for(const product of manifest.products){
    const old=before[product]?.inputs,inputs=snapshots[product].inputs,changed=new Map();
    if(!old)continue;
    for(const path of new Set([...Object.keys(old),...Object.keys(inputs)]))if(old[path]!==inputs[path])
      changed.set(path,!Object.hasOwn(inputs,path)?'removed':Object.hasOwn(old,path)?'modified':'added');
    const current=reader(root,inputs);
    for(const [path,was] of Object.entries(before.$cited?.[product]??{}))if(!changed.has(path)){
      const is=current(path);
      if(is!==undefined&&is!==was)changed.set(path,is===null?'removed':was===null?'added':'modified');
    }
    const records=before.$records?.[product],known=new Set(before.$unread??[]);
    const found=owed(root,product,{changed,inputs,then:(id,path)=>{const r=records?.[id];return r&&(r.guidePath===path||!known.has(path)&&!existsSync(join(root,r.guidePath)))?r:undefined},fresh:(id,path)=>!!records&&!known.has(path)});
    // Going back to an earlier version, for example with git revert, claims nothing new.
    rows.push(...found.rows.filter(r=>r.kind!=='unexplained'||!undone(root,r,records[r.id])));
    rows.push(...found.unread.filter(path=>!known.has(path)).map(path=>broken(product,path)));
    if(!records)continue;
    const present=new Set([...guideRecords(root,product,[])].map(({record})=>record.id));
    for(const [id,prior] of Object.entries(records))if(!present.has(id)&&!existsSync(join(root,prior.guidePath))&&!claimed(prior.guidePath)){
      const path=Object.keys(prior.evidence).find(path=>changed.has(path)&&current(path));
      if(path)removed.push({product,id,path,change:'record deleted, source still exists'});
    }
  }
  return {...split(root,rows,claimed),removed,claimed};
}
function undone(root,row,prior){
  const history=attempt(()=>(read(join(root,row.guidePath)).history??[]).map(mark),null);
  return !!history&&history.length<prior.history.length&&prior.history.slice(-history.length||prior.history.length).join()===history.join()&&
    (!diff(root,'HEAD').some(path=>path===row.path||path===row.guidePath)||
      // The same bytes were committed together before, for example with git restore.
      names(root,'log','-z','-n','50','--format=%H','--',row.guidePath).some(commit=>{
        const old=blobs(root,commit,[row.guidePath,row.path]);
        return [row.guidePath,row.path].every(path=>old.has(path)&&attempt(()=>old.get(path).equals(readFileSync(join(root,path))),false));
      }));
}
// A session can change a checkout by path, from a script or in the command that
// made it. Judge the files written while its own commands ran, in any checkout it
// visited, by the commit from before.
export function rewound(root,snapshots,dirs,key,dir){
  const none={earlier:new Map(),snapshots,at:Date.now()};
  // A Stop that settled this checkout has already judged everything before it.
  const ended=edited(dir,key,0).get(key)?.ended??0;
  const runs=dirs.flatMap(dir=>edited(dir,key,0).get(key)?.runs??[]).filter(([,to])=>to>=ended).map(([from,to])=>[Math.max(from-20,ended),to+20]);
  if(!runs.length||!headOf(root))return none;
  const during=path=>{
    let stat;
    for(let at=join(root,path);!(stat=statSync(at,{throwIfNoEntry:false}));)at=dirname(at);
    return runs.find(([from,to])=>stat.ctimeMs>=from&&stat.ctimeMs<=to);
  };
  // Compare with HEAD just before the earliest command that wrote one of these
  // files or moved HEAD. A commit made before that is not this session's.
  const moved=attempt(()=>git(root,'log','-g','-n','2000','--date=unix','--format=%gd','HEAD','--').match(/\d+(?=\}$)/gm).map(Number),[]);
  const movers=runs.filter(([from,to])=>moved.some(at=>at>=Math.floor(from/1000)&&at<=to/1000)).map(r=>r[0]);
  let first=Math.min(...runs.map(r=>r[0])),head,late;
  for(;;){
    head=attempt(()=>git(root,'rev-parse','--verify','--quiet','HEAD@{'+(Math.floor(first/1000)-1)+'}').trim().split('\n').at(-1),null)||headOf(root);
    late=diff(root,head).map(path=>[path,during(path)]).filter(([,run])=>run);
    const next=Math.min(...movers,...late.map(([,run])=>run[0]));
    if(!late.length||next<=first)break;
    first=next;
  }
  if(!late.length)return none;
  const old=blobs(root,head,late.map(([path])=>path)),earlier=new Map([...old].map(([path,bytes])=>[path,sha(bytes)]));
  const inputs=s=>({...s.inputs,...Object.fromEntries([...earlier].filter(([path])=>s.inputs[path]))});
  return {earlier,old,head,at:Math.min(...late.map(([,run])=>run[0])),snapshots:Object.fromEntries(Object.entries(snapshots).map(([product,s])=>[product,{...s,inputs:inputs(s)}]))};
}
// True for a checkout that did not exist when this command began.
export const justMade=(root,began)=>attempt(()=>statSync(resolve(root,git(root,'rev-parse','--git-dir').trim())).birthtimeMs>=began,false);

// Every authored record that no longer matches the working tree, whoever caused it.
export function outstanding(root,manifest,snapshots){
  const found=new Map(),files=new Map();
  const add=(product,id,kind)=>{
    const key=product+' '+id,row=found.get(key)??found.set(key,{product,id,kinds:new Set()}).get(key);
    row.kinds.add(kind);
  };
  for(const product of manifest.products){
    const {inputs,pages}=snapshots[product],current=reader(root,inputs),unread=[];
    for(const {record} of guideRecords(root,product,unread)){
      if((record.evidence??[]).some(e=>{const is=current(e.path);return is!==undefined&&is!==e.sha256}))add(product,record.id,'source changed');
      if(quoteStates(root,record,undefined,files).some(lost))add(product,record.id,'quote gone');
    }
    for(const path of unread)add(product,path,'cannot be read');
    for(const {review} of pages)if(review.stale)add(product,review.id,'page changed');
  }
  // Records with proof against them first. A page only says that a folder changed.
  return [...found.values()].map(r=>({...r,kinds:[...r.kinds]})).sort((a,b)=>(a.kinds[0]==='page changed')-(b.kinds[0]==='page changed'));
}

// Read many committed files with one Git process.
export function blobs(root,commit,paths,options){
  const found=new Map(),list=paths.filter(p=>!p.includes('\n'));
  if(!list.length)return found;
  const out=run(root,['cat-file','--batch'],{input:list.map(p=>commit+':'+p).join('\n')+'\n',...options});
  let at=0;
  for(const path of list){
    const end=out.indexOf(10,at),size=/ blob (\d+)$/.exec(out.subarray(at,end).toString())?.[1];
    at=end+1;
    if(size===undefined)continue;
    found.set(path,out.subarray(at,at+Number(size)));
    at+=Number(size)+1;
  }
  return found;
}
export const record=bytes=>attempt(()=>{const value=JSON.parse(bytes);return usable(value)?value:null},null);
export function busy(root){
  const dir=resolve(root,git(root,'rev-parse','--git-dir').trim());
  return ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply'].some(n=>existsSync(join(dir,n)));
}
// True for a problem that was there when the session started: neither the record
// nor the file it cites has changed since.
function older(before,inputs,current){
  return ({product,id,path,kind,guidePath:from},now)=>{
    const start=before?.[product]?.inputs;
    if(!start)return false;
    if(kind==='unreadable')return !!before.$unread?.includes(path);
    const was=start[path]??before.$cited?.[product]?.[path]??null,then=before.$records?.[product]?.[id];
    if(!then||!now||was!==(inputs[product][path]??current(path)??null))return false;
    // Only the first record with an ID has a starting seal.
    if(before.$unread?.includes(from))return true;
    const {guidePath,gone,...seen}=then;
    return digestOf(seen)===digestOf(seal(now));
  };
}

// Judge the files a commit command would include, before it runs.
export function committing(root,command){
  // A merge, pick or rebase is judged by its result.
  if(busy(root)||!headOf(root))return new Set();
  const staged=diff(root,'--cached'),dirty=diff(root),untracked=names(root,'ls-files','--others','--exclude-standard','-z');
  return commitFiles(root,command,{staged,dirty,untracked});
}
export function beforeCommit(root,manifest,files,snapshots,session){
  if(!files.size)return [];
  const changed=new Map([...files].filter(p=>!guideFile(p)).map(path=>[path,lstatSync(join(root,path),{throwIfNoEntry:false})?'modified':'removed']));
  const guides=[...files].filter(p=>recordFile.test(p));
  const old=blobs(root,'HEAD',guides),inputs=Object.fromEntries(manifest.products.map(p=>[p,snapshots[p].inputs]));
  // A quote that the last commit had already lost is an older problem too.
  const newlyLost=(row,now)=>{
    const head=blobs(root,'HEAD',[row.guidePath,row.path]),prior=head.has(row.guidePath)?record(head.get(row.guidePath)):null;
    const text=plain(head.get(row.path)?.toString('utf8')??''),had=new Set(prior?quotes(prior).map(quoteKey):[]);
    return quoteStates(root,now,new Set([row.path])).some(q=>lost(q)&&(text.includes(q.code)||!had.has(q.key)));
  };
  const then=(_,guidePath)=>{
    const prior=files.has(guidePath)&&old.has(guidePath)?record(old.get(guidePath)):null;
    return prior?seal(prior):undefined;
  };
  const isOld=older(session.before,inputs,reader(root,{}));
  const rows=manifest.products.flatMap(product=>{
    const found=owed(root,product,{changed,then,inputs:inputs[product],fresh:(_,guidePath)=>files.has(guidePath)&&!old.has(guidePath)});
    const now=new Map(found.rows.length?[...guideRecords(root,product,[])].map(({guidePath,record})=>[guidePath,record]):[]);
    return [...found.rows.filter(row=>row.kind==='quote'?newlyLost(row,now.get(row.guidePath)):row.kind!=='unexplained'||!undone(root,row,then(row.id,row.guidePath))),...found.unread.filter(p=>files.has(p)).map(p=>broken(product,p))] // This commit saves the change itself, so it does not matter which session made it.
      .filter(row=>row.source||!isOld(row,now.get(row.guidePath)));
  });
  return split(root,rows,claims(root,session,false)).own;
}

// Judge the new commits themselves. A record fixed on disk but left out of the
// commit is still missing, even when the command then switched to another branch.
export function afterCommit(root,manifest,{size,pick},session){
  const added=journalSize(root)-size;
  if(added<=0)return null;
  const rows=journal(root,Math.min(added+1,200));
  const all=rows.slice(0,added).map((r,i)=>({...r,from:rows[i+1]?.to})).filter(s=>s.from);
  let steps=all.filter(s=>/^commit(?: \((?:amend|merge)\))?:/.test(s.action)||finishedPick.test(s.action));
  // A rebase makes the commit again, so a file it carried over is not undone.
  const carried=new Set(all.filter(s=>/^(?:pull|rebase)\b.*?\((?:pick|continue|squash|fixup|reword)\):/.test(s.action)).flatMap(s=>diff(root,s.from,s.to)));
  // Only the oldest of these was open when the command began.
  const first=pick?all.findLast(s=>finishedPick.test(s.action)):undefined,picked=first?solved(root,pick,first):{files:[]};
  const made=s=>finishedPick.test(s.action)?s===first?picked.files:[]:own(root,s);
  const claimed=claims(root,session,false),found=[],head=headOf(root);
  let commit;
  for(let i=0;steps.length&&i<5;i++){
    let tip=steps[0].to;
    const group=steps.filter(s=>s.to===tip||isAncestor(root,s.to,tip));
    steps=steps.filter(s=>!group.includes(s));
    // A commit that the same command undid is gone.
    // One that it amended or rebased is judged by what HEAD still holds of it.
    const files=new Set(group.flatMap(made));
    if(tip!==head&&!git(root,'for-each-ref','--count=1','--contains',tip,'refs/heads').trim()){
      if(!head)continue;
      for(const path of diff(root,tip,head))if(!carried.has(path))files.delete(path);
      tip=head;
    }
    if(!files.size)continue;
    const guides=names(root,'ls-tree','-r','--name-only','-z',tip,'--','contexture/products').filter(p=>manifest.products.includes(recordFile.exec(p)?.[1]));
    const saved=[...blobs(root,tip,guides)].map(([guidePath,bytes])=>({guidePath,record:record(bytes)}))
      .filter(({record:r})=>r&&!r.managed&&r.evidence?.some(e=>files.has(e.path)));
    const sources=blobs(root,tip,[...new Set(saved.flatMap(({record:r})=>r.evidence.map(e=>e.path)).filter(p=>files.has(p)))]);
    // Git can store LF and check out CRLF. Either form is the same reviewed text.
    const forms=new Map([...sources].map(([path,bytes])=>[path,[sha(bytes),sha(Buffer.from(bytes.toString('latin1').replace(/\r?\n/g,'\r\n'),'latin1'))]]));
    const current=reader(root,{});
    for(const {guidePath,record:r} of saved){
      const product=recordFile.exec(guidePath)[1],now=attempt(()=>read(join(root,guidePath)),null);
      for(const e of r.evidence)if(files.has(e.path)&&!forms.get(e.path)?.includes(e.sha256)){
        const row={product,id:r.id,guidePath,kind:'stale',path:e.path,change:'modified',source:true};
        // A Git filter can store other bytes for the very file that was reviewed.
        if(current(e.path)===e.sha256&&!names(root,'diff','--name-only','--no-ext-diff','-z',tip,'--',e.path).length)continue;
        const open=now?.evidence?.some(x=>x.path===e.path&&x.sha256!==current(e.path));
        if(open&&older(session.before,{[product]:{}},current)(row,now))continue;
        found.push(row);commit??=tip.slice(0,12);
      }
    }
  }
  const {own:mine}=split(root,found,claimed),solvedHere=[...new Set(mine.map(r=>r.path))].filter(path=>picked.sure&&picked.files.includes(path));
  // Stop reads a pick as incoming. Note what was resolved here as an edit.
  if(solvedHere.length)append(session.dir,session.key,solvedHere.map(path=>({path,at:Date.now()})));
  return mine.length?{commit,rows:mine}:null;
}

// Record that a person or agent compared a claim and kept its text. The reason
// stays in the guide's own history, where a reviewer can see it.
export function noted(record,reason,checked,at=new Date().toISOString()){
  const version=(Number.isInteger(record.version)?record.version:0)+1,any=Object.keys(checked).length;
  return {...record,version,history:[{field:'Evidence',previous:'Earlier source references',
    value:any?'Compared with the current source. The text did not need a change.':'The source reference was removed. The text did not need a change.',
    version,at,actor:'Agent',action:'edit',reason,...(any?{checked}:{})},...(record.history??[])]};
}
export function checkReason(reason){
  const text=String(reason??'').trim();
  if(text.length<12||text.length>600||/[\x00-\x1f\x7f]/.test(text))throw Error('Give --reason as one line of 12 to 600 characters that says why the text is still right.');
  return text;
}
export function resolveRecord(root,{product,id,path,reason},known){
  const text=checkReason(reason);
  return withLock(root,()=>{
    // One ID can be in two files. Take the one that still needs it.
    const all=known?[known.found]:[...guideRecords(root,product,[])].filter(({record})=>record.id===id),now=reader(root,{});
    const found=all.find(({record})=>record.evidence?.some(e=>(!path||e.path===path)&&![undefined,e.sha256].includes(now(e.path))))??all[0];
    if(!found)throw Error('Choose an authored record with --id.');
    const {guidePath,record}=found,targets=(record.evidence??[]).filter(e=>!path||e.path===path);
    if(path&&!targets.length)throw Error('This record does not cite that file.');
    if(known?known.held:ownerHeld(root,[{product,id,guidePath}]).size)throw Error('A protected or locked rule needs its owner. Propose the change and wait for the decision.');
    const checked={},skipped=[];
    for(const e of targets){
      if(ineligible(e.path)!=='path'&&!lstatSync(join(root,e.path),{throwIfNoEntry:false}))throw Error(e.path+' no longer exists. Update the record to cite the current source.');
      const bytes=attempt(()=>diskBytes(root,e.path),undefined);
      if(bytes)checked[e.path]=sha(bytes);
      else skipped.push(e.path);
    }
    if(targets.length&&!Object.keys(checked).length)throw Error('Contexture cannot read '+skipped.map(p=>JSON.stringify(p)).join(', ')+'. Review the reference by hand.');
    const gone=quoteStates(root,record).filter(lost);
    if(gone.length)throw Error('This record quotes text that is no longer in '+gone[0].path+'. Replace or remove the quote first.');
    const next=noted({...record,...(record.evidence?{evidence:record.evidence.map(e=>checked[e.path]?{...e,sha256:checked[e.path]}:e)}:{})},text,checked);
    save(join(root,guidePath),next,record);
    return {product,id,guidePath,checked:Object.keys(checked),...(skipped.length?{skipped}:{}),version:next.version};
  },'resolve');
}

// Record text is data. Show an unusual ID as a quoted string on one line.
export const label=id=>/^[a-z-]+:[\w.-]{1,120}$/.test(id)?id:JSON.stringify(String(id).slice(0,120));
export function grouped(rows){
  const found=new Map();
  for(const row of rows){
    const key=row.product+' '+row.id;
    (found.get(key)??found.set(key,{product:row.product,id:row.id,rows:[]}).get(key)).rows.push(row);
  }
  return [...found.values()];
}
const order=Object.keys(reasons);
export function lines(rows,room=1400){
  const all=grouped([...rows].sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind))),shown=[],named=new Set();
  // Give a long path once. Its file name is enough after that.
  const short=path=>{if(named.has(path))return '…/'+path.split('/').pop();named.add(path);return path};
  let used=0;
  for(const {product,id,rows:list} of all){
    const kinds=[...new Set(list.map(r=>reasons[r.kind]))].join(' and '),paths=[...new Set(list.filter(r=>r.kind!=='unreadable').map(r=>r.path))];
    const text=product+' '+label(id)+' '+kinds+(paths.length?' · '+paths.slice(0,2).map(p=>JSON.stringify(short(p))).join(', ')+(paths.length>2?' and '+(paths.length-2)+' more':''):'');
    if(used+text.length>room&&shown.length)break;
    used+=text.length;shown.push(text);
  }
  return {total:all.length,text:shown.join('\n'),more:all.length-shown.length};
}
