// Read and change the list of protected rules. Nothing here can approve anything: an
// entry may protect less only after the owner decided the same about the rule itself.
import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {withLock,workspacePortal} from './apply.mjs';
import {browse,unattended} from './approve.mjs';
import {localJson} from './directory.mjs';
import {privateReviews,unauthorized} from './protection.mjs';
import {attempt,backfill,blank,check,command,committed,declinedPath,differences,git,keyOf,levels,load,now,parse,person,protectionsPath,ruleData,store,weaker} from './protections.mjs';

// A weaker entry counts only after the owner decided the same about the rule itself:
// an approved change of its protected files, or an unlock in the portal, since the entry
// was added.
function ownerAgreed(root,manifest,rule,old,next){
  if(!rule||weaker(rule,next).length)return false;
  const saved=path=>attempt(()=>git(root,'cat-file','blob','HEAD:'+path),null),before=saved(rule.guidePath);
  if(before!==null&&unauthorized(root,[{path:rule.guidePath,before}]).length)return false;
  const since=at=>!old.added||Date.parse(at)>=Date.parse(old.added);
  if((rule.record.history??[]).some(h=>h?.field==='Protected paths'&&since(h.at)))return true;
  const last=rule.lock?.history?.at(-1);
  if(rule.protection||last?.locked!==false||!since(last.at))return false;
  // An edited index alone cannot prove an unlock.
  const known=attempt(()=>JSON.parse(saved('contexture/products/'+rule.product+'/index.json')).rule_locks?.[rule.id],undefined);
  return isDeepStrictEqual(known,rule.lock)||isDeepStrictEqual(privateReviews(root,manifest.repo,rule.product).rule_locks?.[rule.id],rule.lock);
}
// Entries that the committed file has and this version protects less, without a decision.
export function weakened(root,text){
  const before=committed(root),manifest=localJson(root,'contexture/manifest.json');
  if(!before?.entries.length||!manifest)return [];
  const after=new Map((text===null?[]:parse(text).entries).map(e=>[keyOf(e),e]));
  let rules;
  return before.entries.flatMap(entry=>{
    const next=after.get(keyOf(entry)),why=weaker(entry,next);
    if(!why.length)return [];
    rules??=ruleData(root,manifest);
    const rule=rules.get(keyOf(entry));
    return ownerAgreed(root,manifest,rule,entry,next)?[]:[{product:entry.product,id:entry.id,why,rule:!!rule,next}];
  });
}
const link=(root,repo,{product,id})=>workspacePortal(root,repo,product,{section:'business-rules',id,review:'1'}).portal;
const refused='Protected rule. Human review required before this edit.';
export function refusal(root,list,opening=refused){
  const {repo}=localJson(root,'contexture/manifest.json');
  return [opening,...list.map(row=>row.product+' · '+row.id+' '+row.why.join(' and ')+'. '+(row.rule?link(root,repo,row):'It has no rule record yet, so there is no review to open. Only a person may take it out, by editing '+protectionsPath+'.')),
    ...(list.some(row=>row.rule)?['Show these links to the user. Propose the change to "Protected paths" of the rule with protect --input, with the reason and implications, or ask the owner to unlock the rule there. Wait for their decision. Never decide for them. The entry can change after that.']:[])].join('\n');
}
// An agent never edits these files directly. One with merge conflicts has to be, and is
// checked at the commit.
export function directEdit(root,paths){
  for(const [path,name] of [[protectionsPath,'protections'],[declinedPath,'declined']]){
    if(!paths.some(p=>p.toLowerCase()===path)||!attempt(()=>load(join(root,'contexture'),name),null))continue;
    return name==='protections'?'This file lists the protected business rules, so an agent changes it only with a command that checks each entry.\nAdd a rule with '+command+'add --product PRODUCT --id business-rule:KEY --file PATH. Use list, change and remove in the same way. Removing or weakening an entry needs the owner’s decision first.':
      'This file records what a person declined to lock. Contexture writes it when you run '+command+'answer --id ID --answer no.';
  }
}
// Before a commit that includes the file. A person may take out an entry that has no
// rule behind it. text is the file as the commit would save it.
export function commitCheck(root,files,{text,byPerson=false}={}){
  if(!files.has(protectionsPath))return;
  const now=text!==undefined?text:attempt(()=>readFileSync(join(root,protectionsPath),'utf8'),null);
  let open;
  try{open=weakened(root,now).filter(row=>row.rule||!byPerson)}catch(error){return 'This commit would save a list of protected rules that Contexture cannot read. '+error.message}
  if(!open.length)return;
  return byPerson?'Contexture: this commit would weaken the list of protected rules in '+protectionsPath+'.\n'+open.map(row=>row.product+' · '+row.id+' '+row.why.join(' and ')+'. '+link(root,localJson(root,'contexture/manifest.json').repo,row)).join('\n')+
    '\nUnlock the rule there, or have a change of its protected files approved. Then commit again. This commit was stopped. Your files are unchanged.':refusal(root,open,'This commit would weaken a protected rule. Human review required first.');
}

// Name a rule by its record ID or by the code people use, such as PAY-001.
export function resolveId(rules,product,id){
  const text=String(id??'').trim(),hit=[...rules.values()].filter(r=>r.product===product&&(r.id===text||r.code&&r.code.toUpperCase()===text.toUpperCase()));
  if(hit.length>1)throw Error('More than one rule in '+product+' uses '+text+'. Give the record ID.');
  if(hit.length)return hit[0].id;
  if(!/^business-rule:[\w-]{1,150}$/.test(text))throw Error('There is no written rule '+JSON.stringify(text)+' in '+product+'. Use its rule ID, or business-rule:KEY for one that is not written yet.');
  return text;
}
export async function run(args,open){
  const {positionals:[action='list',...rest],values}=parseArgs({args,allowPositionals:true,options:{product:{type:'string'},id:{type:'string'},protection:{type:'string'},file:{type:'string',multiple:true},open:{type:'string',multiple:true},note:{type:'string'},answer:{type:'string'},all:{type:'boolean'}}});
  if(rest.length)throw Error('Unexpected '+JSON.stringify(rest[0])+'. Name files with --file.');
  const {root,manifest,check:enabled}=open(),data=join(root,'contexture');
  if(action==='suggest'||action==='answer'){
    const {suggest,answer}=await import('./suggestions.mjs');
    if(action==='suggest')return suggest(root,manifest,values);
    enabled();
    return answer(root,manifest,values);
  }
  if(!['list','add','change','remove','backfill'].includes(action))throw Error('Choose protections list, add, change, remove, backfill, suggest or answer');
  if(values.product!==undefined&&!manifest.products.includes(values.product))throw Error('Select a registered --product');
  if(action==='list'){
    const doc=load(data),rules=ruleData(root,manifest),entries=(doc?.entries??[]).filter(e=>!values.product||e.product===values.product);
    const gone=[...rules.values()].filter(r=>r.protection&&!doc?.entries.some(e=>keyOf(e)===keyOf(r))&&(!values.product||r.product===values.product));
    return {file:protectionsPath,exists:!!doc,total:entries.length,protections:entries.map(e=>{
      const rule=rules.get(keyOf(e));
      return {...e,...(rule?{title:rule.title}:{}),enforced:!!rule&&!weaker(e,rule).length,covers:rule?.covers??[]};
    }),differences:[...differences(entries,rules),...gone.map(({product,id})=>({product,id,kind:'not listed',say:'The rule is protected but the file does not list it.',next:'Run '+command+'backfill.'}))]};
  }
  enabled();
  return withLock(root,()=>{
    if(action==='backfill')return backfill(root);
    const product=values.product??(manifest.products.length===1?manifest.products[0]:undefined);
    if(!product)throw Error('Select a registered --product');
    if(!values.id)throw Error('Choose the rule with --id');
    const doc=load(data)??blank(),rules=ruleData(root,manifest),id=resolveId(rules,product,values.id),old=doc.entries.find(e=>e.product===product&&e.id===id),rule=rules.get(product+' '+id);
    if(action==='add'&&old)throw Error(id+' is already listed. Use change.');
    if(action!=='add'&&!old)throw Error(id+' is not listed in '+protectionsPath+'. Use add.');
    let next;
    if(action!=='remove'){
      const paths=(list,prior)=>list===undefined?prior:list.length===1&&list[0]==='none'?[]:[...new Set(list)];
      let files=paths(values.file,old?.files??[]),left=paths(values.open,old?.left_open??[]);
      const protection=values.protection??(files.length?levels[1]:old?.protection??levels[0]);
      if(protection===levels[0]&&values.file===undefined)files=[];
      if(protection===levels[0]&&values.open===undefined)left=[];
      next={...old,id,product,protection,files,left_open:left,...(values.note?{note:values.note.replace(/\s+/g,' ').trim()}:{}),...(old?{}:{added:now(),added_by:person(root),source:'added by hand'})};
      check(next,why=>{throw Error('This entry '+why+'.')});
      for(const path of [...files,...left])if(![...(old?.files??[]),...(old?.left_open??[])].includes(path)&&!lstatSync(join(root,path),{throwIfNoEntry:false})?.isFile())throw Error('There is no file '+path+' in this checkout.');
    }
    const why=weaker(old,next);
    if(why.length&&!ownerAgreed(root,manifest,rule,old,next)){
      if(!unattended()&&rule)browse(link(root,manifest.repo,{product,id}));
      throw Error(refusal(root,[{product,id,why,rule:!!rule}])+(rule&&!unattended()?'\nThe review is opening in your browser. Decide there, then run this again.':''));
    }
    doc.entries=doc.entries.filter(e=>e!==old);
    if(next){doc.entries.push(next);doc.comments.set(next,doc.comments.get(old)??[])}
    store(data,doc);
    const [open]=next?differences([next],rules):[];
    return {file:protectionsPath,[action==='add'?'added':action==='change'?'changed':'removed']:next??{product,id},...(next?{enforced:!open}:{}),...(open?{notice:open.say,next:open.next}:{})};
  },'protections');
}
