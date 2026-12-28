// Protected files that changed outside an agent. A person in an editor or a
// terminal never meets the edit check, so compare the files themselves. Nothing
// is undone here. The person hears about it, and so does the next agent.
import {chmodSync,existsSync,mkdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {read,save,sha} from './apply.mjs';
import {registration} from './preflight.mjs';
import {compare} from './audit.mjs';
import {guard,unauthorized} from './protection.mjs';
import {pathsOf,ruleLocked} from './signatures.mjs';
import {attempt,blobs,diff,git,headOf,isAncestor,names} from './upkeep.mjs';

const agent=join(dirname(fileURLToPath(import.meta.url)),'agent.mjs');
const ruleFile=/^contexture\/products\/([a-z0-9-]+)\/business-rules\/[A-Za-z0-9_-]+\.json$/;
const store=dir=>join(dir,'protected.json');

// The files protected in one commit, each with the rule files that protect it. Two
// products can use the same rule ID, so a rule is known by its file. A rule that is
// not locked covers nothing.
const idOf=rule=>'business-rule:'+rule.split('/').at(-1).slice(0,-5);
const fileOf=({product,id})=>'contexture/products/'+product+'/business-rules/'+String(id).replace(/^business-rule:/,'')+'.json';
function covered(root,commits){
  const files=new Map();
  const collect=(path,record)=>{
    if(!ruleLocked(record))return;
    const paths=attempt(()=>pathsOf(record),[]);
    if(paths.length)for(const file of [path,...paths])(files.get(file)??files.set(file,new Set()).get(file)).add(path);
  };
  for(const commit of commits){
    const all=names(root,'ls-tree','-r','--name-only','-z',commit,'--','contexture/products');
    const rules=all.filter(p=>ruleFile.test(p));
    for(const [path,bytes] of blobs(root,commit,rules))attempt(()=>collect(path,JSON.parse(bytes)));
  }
  return files;
}
const describe=(root,commit,rows)=>rows.map(({id,file,files,commit:at})=>{
  const record=attempt(()=>JSON.parse(blobs(root,commit,[file]).get(file)),null);
  const code=String(record?.fields?.['Rule ID']??'').trim();
  return {product:ruleFile.exec(file)?.[1],id,file,files,...(record?{title:record.title,says:String(record.summary??'')}:{}),...(code?{code}:{}),...(at?{commit:at.slice(0,12)}:{})};
});

// Protected files the working tree changed without a decision.
export function uncommitted(root,only){
  const head=headOf(root);
  if(!head)return [];
  const files=covered(root,[head]);
  const changed=diff(root,'HEAD').filter(path=>files.has(path)&&(!only||only.has(path)));
  if(!changed.length)return [];
  const old=blobs(root,head,changed);
  const bad=unauthorized(root,changed.map(path=>({path,before:old.get(path)??null})),false).map(f=>f.path);
  const byRule=new Map();
  for(const path of bad)for(const rule of files.get(path))(byRule.get(rule)??byRule.set(rule,[]).get(rule)).push(path);
  // Another rule that shares the file may already have its decision.
  const waiting=new Set(attempt(()=>guard(root,bad),[]).map(fileOf));
  return describe(root,head,[...byRule].filter(([rule,paths])=>waiting.has(rule)||paths.some(p=>ruleFile.test(p))).map(([rule,files])=>({id:idOf(rule),files,file:rule})));
}

// Commits since the last look that changed protected files without a recorded
// decision. The starting point only moves on when nothing is open, so a finding
// stays until the file is put back or its owner approves the rule's new version.
export function committed(root,dir){
  const file=store(dir),head=headOf(root);
  if(!head)return [];
  const prior=attempt(()=>read(file),null),base=prior?.base;
  const keep=next=>attempt(()=>{mkdirSync(dir,{recursive:true,mode:0o700});save(file,next,prior)},0);
  if(!base||!attempt(()=>git(root,'rev-parse','--verify','--quiet',base+'^{commit}'),'')){keep({base:head});return []}
  if(base===head)return [];
  if(prior.head===head)return prior.open??[];
  const from=isAncestor(root,base,head)?base:attempt(()=>git(root,'merge-base',base,head).trim(),head);
  const files=from===head?new Map():covered(root,[from]);
  const touched=files.size?diff(root,from,head).filter(path=>files.has(path)):[];
  const open=!touched.length?[]:describe(root,from,compare(root,from,head).filter(f=>!f.recorded).map(f=>({id:f.id,file:f.file,files:f.edits?.length?f.edits:[f.file],
    commit:attempt(()=>git(root,'log','-n','1','--format=%H',from+'..'+head,'--',...(f.edits?.length?f.edits:[f.file])).trim(),'')})));
  keep(open.length?{base:from,head,open}:{base:head});
  return open;
}
// An approval covers the work it was given for. Note what an agent wrote under it,
// so a later change by hand to the same file is a new question and not a free pass.
// writes names files an agent is about to edit. agent means a command of its own ran.
export function later(root,dir,{writes=[],agent=false,only}={}){
  const file=join(dir,'approved-files.json'),head=headOf(root);
  if(!head)return [];
  const files=covered(root,[head]),prior=attempt(()=>read(file),null)??{};
  const changed=new Set(diff(root,'HEAD').filter(path=>files.has(path)&&!ruleFile.test(path)));
  const paths=new Set([...changed,...writes.filter(path=>files.has(path)&&!ruleFile.test(path))]);
  if(!paths.size&&!Object.keys(prior).length)return [];
  const approved=new Map();
  const at=rule=>approved.get(rule)??approved.set(rule,attempt(()=>JSON.parse(readFileSync(join(root,rule))).history.find(h=>h.action==='approved')?.at,'')??'').get(rule);
  const waiting=new Set(paths.size?attempt(()=>guard(root,[...paths]),[]).flatMap(row=>row.paths):[]),next={},found=new Map();
  for(const path of paths){
    // Without an approval the ordinary check speaks for this file.
    if(waiting.has(path))continue;
    const given=[...files.get(path)].map(at).sort().at(-1),now=attempt(()=>sha(readFileSync(join(root,path))),''),old=prior[path];
    const same=old?.at===given,mark=same&&(old.later||!old.open&&!agent&&old.sha!==now);
    next[path]={at:given,sha:mark?old.sha:now,...(mark?{later:true}:{}),...(writes.includes(path)&&!mark?{open:true}:{})};
    if(mark&&(!only||only.has(path)))for(const rule of files.get(path))(found.get(rule)??found.set(rule,[]).get(rule)).push(path);
  }
  if(JSON.stringify(next)!==JSON.stringify(prior))attempt(()=>{mkdirSync(dir,{recursive:true,mode:0o700});save(file,next,attempt(()=>read(file),null))},0);
  return describe(root,head,[...found].map(([rule,files])=>({id:idOf(rule),files,file:rule}))).map(row=>({...row,later:true}));
}
export const broken=(root,dir)=>[...uncommitted(root),...later(root,dir),...committed(root,dir)];

// "Business rule TOUR-01 - Minimum notice (node) · …", the way a person knows the rule.
const one=({id,code,title,product,files,says,commit,later})=>'Business rule '+(code||id.replace(/^business-rule:/,''))+(title?' - '+String(title).replace(/\s+/g,' ').trim().slice(0,120):'')+(product?' ('+product+')':'')+' · '+files.slice(0,3).map(f=>JSON.stringify(f)).join(', ')+(files.length>3?' and '+(files.length-3)+' more':'')+
  (commit?' in commit '+commit:later?', changed again after its approval':', not committed yet')+(says?' · the rule says '+JSON.stringify(says.slice(0,240)):'');
export const forPerson=rows=>'Contexture: a protected rule was changed without its owner’s decision.\n'+rows.slice(0,8).map(one).join('\n');
export const forAgent=rows=>'Protected files were changed outside an agent without the owner’s decision. Tell the user this first, in plain words: what the rule says, what the code does now and who is affected. '+
  'Then ask whether to put the file back or propose the change to the rule’s owner. Do neither without an answer, do not build on it and do not commit it.\n'+rows.slice(0,8).map(one).join('\n');

// An approval is part of the rule's own record. The release check reads it from the
// commit that holds the change, so the two have to be saved together.
export function companions(root,staged){
  const head=headOf(root);
  if(!head||!staged.size)return [];
  const files=covered(root,[head]),ids=new Set([...staged].flatMap(path=>[...files.get(path)??[]]));
  if(!ids.size)return [];
  const wanted=new Set([...files].filter(([path,by])=>ruleFile.test(path)&&[...by].some(id=>ids.has(id))).map(([path])=>path));
  return diff(root,'HEAD').filter(path=>wanted.has(path)&&existsSync(join(root,path)));
}

// The Git check for commits made without an agent. Setup adds it where no hook
// exists. Turning it off is remembered for this repository on this computer.
const mark='# Contexture commit check';
const choice=root=>join(dirname(dirname(registration('/'))),'commits',sha(realpathSync(resolve(root,git(root,'rev-parse','--git-common-dir').trim())))+'.json');
export const declined=root=>attempt(()=>read(choice(root))?.off===true,false);
const hookFile=root=>resolve(root,git(root,'rev-parse','--git-path','hooks/pre-commit').trim());
export function hookState(root){
  const file=hookFile(root);
  if(!existsSync(file))return 'off';
  return readFileSync(file,'utf8').includes(mark)?'on':'other';
}
export function setHook(root,on){
  const file=hookFile(root),state=hookState(root);
  const line='node "'+agent+'" commits check || exit 1';
  if(!on){
    if(state==='on')rmSync(file);
    mkdirSync(dirname(choice(root)),{recursive:true,mode:0o700});
    save(choice(root),{off:true},read(choice(root)));
    return {commits:state==='on'?'off':state,...(state==='other'?{next:'This hook was not written by Contexture. Remove its Contexture line by hand.'}:{})};
  }
  // A hook kept in the repository belongs to the team. Never write into it.
  rmSync(choice(root),{force:true});
  const shared=!relative(realpathSync(root),file).startsWith('..')&&!/(?:^|\/)\.git\//.test(relative(realpathSync(root),file)+'/');
  if(state==='other'||shared)return {commits:state,next:'This repository already manages its Git hooks. Add this line to its pre-commit hook: '+line};
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,`#!/bin/sh
${mark}. Turn it off with: node "${agent}" commits off
# Installed plugins move when they are updated, so look for the newest copy.
script="${agent}"
if [ ! -f "$script" ]; then
  for found in "$HOME"/.claude/plugins/cache/*/contexture/*/skills/contexture-maintain/scripts/agent.mjs "$HOME"/.codex/plugins/cache/*/contexture/*/skills/contexture-maintain/scripts/agent.mjs; do
    if [ -f "$found" ] && { [ ! -f "$script" ] || [ "$found" -nt "$script" ]; }; then script="$found"; fi
  done
fi
if [ ! -f "$script" ] || ! command -v node >/dev/null 2>&1; then
  echo "Contexture could not check this commit for protected rules. Its plugin or Node was not found." >&2
  exit 0
fi
exec node "$script" commits check
`);
  chmodSync(file,0o755);
  return {commits:'on',next:'A commit from a terminal or an editor that changes a protected rule now opens the rule in your browser and waits for its owner’s decision. git commit --no-verify skips the check, and the next agent session still reports it.'};
}
