// The team's list of protected business rules, as one YAML file a person can edit.
// It describes protection. The rule records and the owner's decisions on them still
// enforce it, so any difference between the two is reported and never settled here.
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {read} from './apply.mjs';
import {honest,pathsOf,ruleLocked} from './signatures.mjs';

const agent=join(dirname(fileURLToPath(import.meta.url)),'agent.mjs');
export const protectionsPath='contexture/business_protections.yaml',declinedPath='contexture/business_protections_declined.yaml';
// From weakest to strongest. The rule record itself is covered by both.
export const levels=['wording','wording and code'];
export const origins=['backfilled','added by hand','accepted suggestion'];
export const attempt=(work,otherwise)=>{try{return work()}catch{return otherwise}};
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_'))),...honest};
export const git=(root,...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],{env,encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:64*1024*1024});

const shapes={
  protections:{fields:['id','product','protection','files','left_open','note','added','added_by','source'],lists:['files','left_open'],needs:['id','product','protection'],one:'protection',key:e=>[e.product,e.id],
    header:`# Business rules that nobody may change without the owner's decision.
#
# Each entry is one rule:
#   id          the rule's ID in the guide, such as business-rule:late-fee
#   product     the product it belongs to
#   protection  "wording" covers the rule's own text.
#               "wording and code" also covers the files below, and every file
#               the rule lists under "Implemented in".
#   files       whole files that are covered
#   left_open   files that implement the rule and stay open on purpose
#   note        optional, in your own words
#   added, added_by, source   when, by whom (Git email) and where it came from
#
# To protect another rule, copy an entry and change it. Keep the indentation, use
# spaces and put each comment on its own line. Removing or weakening an entry needs
# the owner's decision in Contexture first.
`},
  declined:{fields:['id','product','file','function','code','when','answered_by','answer'],lists:[],needs:['product','file','function','code','when','answer'],one:'answer',key:e=>[e.product,e.file,e.function,e.when],
    header:`# Business logic that Contexture offered to lock and a person left open.
# Contexture adds these entries. "code" identifies the version it asked about. It asks
# again only after that code changed substantially. Delete an entry to be asked again.
`}
};

const plainScalar=/^(?![\s\-?:,[\]{}#&*!|>'"%@`])(?!.*(?:: |:$| #))[^\x00-\x1f\x7f]*[^\s\x00-\x1f\x7f]$/;
const ambiguous=/^(?:true|false|null|yes|no|on|off|y|n|~|[-+.]?[\d.][\d_,.:]*(?:e[-+]?\d+)?|0x[\da-f]+|0o[0-7]+|\.(?:inf|nan))$/i;
const quote=value=>plainScalar.test(value)&&!ambiguous.test(value)?value:JSON.stringify(value);
function scalar(raw,fail){
  if(raw[0]==='"'){
    const value=attempt(()=>JSON.parse(raw),undefined);
    return typeof value==='string'?value:fail('has a quoted value that does not end properly. Close the quote and put nothing after it');
  }
  if(raw[0]==="'")return /^'(?:[^']|'')*'$/.test(raw)?raw.slice(1,-1).replaceAll("''","'"):fail('has a quoted value that does not end properly. Close the quote and put nothing after it');
  if(/ #/.test(raw))fail('has a comment after a value. Put the comment on its own line');
  if(!plainScalar.test(raw))fail('uses YAML that this file does not support. Write plain text, or put the value in double quotes');
  return raw;
}
// A path in Git, written the way Git writes it.
const ordinary=path=>path.length<=400&&!/^\/|\\|[\x00-\x1f]/.test(path)&&path.split('/').every(s=>s&&s!=='.'&&s!=='..');

// Reads the small part of YAML this file uses. Everything else is an error that
// names its line, so a typing mistake can never quietly remove a protection.
export function parse(text,name='protections'){
  const shape=shapes[name],lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),file=name==='protections'?protectionsPath:declinedPath;
  const doc={header:'',entries:[],tail:[]};
  let at=0,started=false,versioned=false,entry,list,comments=[];
  const fail=(why,line=at+1)=>{throw Error('Line '+line+' of '+file+' '+why+'.')};
  const finish=()=>{
    if(!entry)return;
    for(const field of shape.needs)if(entry.value[field]===undefined)fail('starts an entry without "'+field+'"',entry.line);
    for(const field of shape.lists)entry.value[field]??=[];
    if(name==='protections')check(entry.value,why=>fail('starts an entry that '+why,entry.line));
    if(doc.entries.some(e=>isDeepStrictEqual(shape.key(e.value),shape.key(entry.value))))fail('repeats '+(entry.value.id??entry.value.function)+' in '+entry.value.product+'. Keep one entry',entry.line);
    doc.entries.push(entry);entry=undefined;
  };
  for(;at<lines.length;at++){
    const line=lines[at],indent=/^ */.exec(line)[0].length,body=line.slice(indent).trimEnd();
    if(/^(?:<{7}|={7}|>{7}|\|{7})(?: |$)/.test(line))fail('is part of an unresolved Git conflict. Keep the entries of both branches and remove the markers');
    if(!body)continue;
    if(body[0]==='\t')fail('is indented with a tab. Use spaces');
    if(body[0]==='#'){comments.push(body);continue}
    if(!versioned){
      if(line.trimEnd()!=='version: 1')fail(/^version:/.test(body)?'names a version this Contexture cannot read. Expected "version: 1"':'should be "version: 1", before any entry');
      doc.header=comments.map(c=>c+'\n').join('');comments=[];versioned=true;continue;
    }
    if(!started){
      if(!indent&&body===name+': []'){started='empty';continue}
      if(indent||body!==name+':')fail('should be "'+name+':"');
      started=true;continue;
    }
    if(started==='empty')fail('follows an empty list. Remove the [] after "'+name+':" to add entries');
    const item=/^- +(.*)$/.exec(body);
    if(indent===2&&item){
      finish();
      entry={value:{},line:at+1,comments};comments=[];list=undefined;
      field(item[1]);continue;
    }
    if(!entry)fail('should start an entry with "  - id: "');
    if(list&&(indent===4||indent===6)&&item){
      const value=scalar(item[1],fail);
      if(entry.value[list].includes(value))fail('repeats '+JSON.stringify(value));
      entry.value[list].push(value);continue;
    }
    if(indent!==4||item)fail('has unexpected indentation. Start an entry with two spaces and "- ", its fields with four spaces, and the files in a list with six');
    list=undefined;field(body);
  }
  function field(body){
    entry.comments.push(...comments);comments=[];
    const match=/^([a-z_]+):(?: +(.*))?$/.exec(body);
    if(!match)fail('should be a field such as "'+shape.one+': ..."');
    const [,key,raw='']=match;
    if(!shape.fields.includes(key))fail('has an unknown field "'+key+'". Use '+shape.fields.join(', '));
    if(Object.hasOwn(entry.value,key))fail('repeats "'+key+'"');
    if(shape.lists.includes(key)){
      if(raw&&raw!=='[]')fail('should list one file per line under "'+key+':", each starting with "- "');
      entry.value[key]=[];if(!raw)list=key;
    }else if(!raw)fail('has no value for "'+key+'"');
    else entry.value[key]=scalar(raw,fail);
  }
  if(!versioned)fail('should be "version: 1", before any entry',1);
  if(!started)fail('is missing. Expected "'+name+':"');
  finish();
  doc.tail=comments;
  // Comments stay with the entry they were written in or above.
  doc.comments=new Map(doc.entries.map(e=>[e.value,e.comments]));
  doc.entries=doc.entries.map(e=>e.value);
  return doc;
}
export function check(entry,fail){
  const {id,product,protection,files,left_open:open}=entry;
  if(!/^business-rule:[\w-]{1,150}$/.test(id))fail('needs an ID such as business-rule:late-fee');
  if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(product))fail('needs a registered product');
  if(!levels.includes(protection))fail('needs "wording" or "wording and code" as its protection');
  if(protection==='wording'&&(files.length||open.length))fail('covers only wording but lists files. Use "wording and code", or remove the files');
  if(protection==='wording and code'&&!files.length)fail('covers code but lists no files');
  for(const path of [...files,...open])if(!ordinary(path))fail('lists '+JSON.stringify(path)+', which is not a path inside the project');
  if(files.some(path=>open.includes(path)))fail('lists the same file as covered and left open');
  if(entry.source!==undefined&&!origins.includes(entry.source))fail('needs '+origins.map(o=>'"'+o+'"').join(', ')+' as its source');
}
const order=(a,b)=>a<b?-1:a>b?1:0;
export function format(doc,name='protections'){
  const shape=shapes[name],entries=[...doc.entries].sort((a,b)=>shape.key(a).map((v,i)=>order(v,shape.key(b)[i])).find(Boolean)??0);
  const body=entries.flatMap(entry=>[...(doc.comments?.get(entry)??[]).map(c=>'  '+c),
    ...shape.fields.filter(f=>entry[f]!==undefined).flatMap((f,i)=>{
      const lead=i?'    ':'  - ',value=entry[f];
      return !shape.lists.includes(f)?[lead+f+': '+quote(value)]:value.length?[lead+f+':',...[...value].sort(order).map(v=>'      - '+quote(v))]:[lead+f+': []'];
    })]);
  return (doc.header||shape.header)+'version: 1\n'+name+(body.length?':\n'+body.join('\n'):': []')+'\n'+(doc.tail??[]).map(c=>c+'\n').join('');
}
const fileOf=(data,name)=>join(data,name==='protections'?'business_protections.yaml':'business_protections_declined.yaml');
export function load(data,name='protections'){
  const file=fileOf(data,name),stat=lstatSync(file,{throwIfNoEntry:false});
  if(!stat)return null;
  if(!stat.isFile())throw Error('Expected an ordinary file at '+file+'.');
  const text=readFileSync(file,'utf8');
  return {...parse(text,name),text};
}
export const blank=()=>({header:'',entries:[],comments:new Map(),tail:[]});
// Check the result by reading it back, and never write over someone else's save.
export function store(data,doc,name='protections'){
  const file=fileOf(data,name),next=format(doc,name),now=existsSync(file)?readFileSync(file,'utf8'):undefined;
  parse(next,name);
  if(now===next)return 0;
  if(now!==doc.text)throw Error('Someone else changed '+file+' at the same time. Run this again.');
  const scratch=file+'.'+randomUUID()+'.tmp';
  try{writeFileSync(scratch,next,{flag:'wx'});renameSync(scratch,file)}finally{rmSync(scratch,{force:true})}
  doc.text=next;
  return 1;
}

// What the rule records and locks say today. This is what the checks enforce.
const rows=value=>String(value??'').split('\n').map(row=>row.trim()).filter(Boolean);
const onDisk=data=>({list:path=>lstatSync(join(data,path),{throwIfNoEntry:false})?.isDirectory()?readdirSync(join(data,path)):[],read:path=>read(join(data,path))});
export const ruleData=(root,manifest,data=join(root,'contexture'))=>rulesOf(manifest.products,onDisk(data));
// guide lists and reads files by their path under contexture/, also during an upgrade.
function rulesOf(products,guide){
  const found=new Map();
  for(const product of products){
    const folder='products/'+product+'/business-rules',locks=attempt(()=>guide.read('products/'+product+'/index.json'),null)?.rule_locks??{};
    for(const name of attempt(()=>guide.list(folder),[]).filter(n=>n.endsWith('.json')).sort()){
      const record=attempt(()=>guide.read(folder+'/'+name),null);
      if(record?.id!=='business-rule:'+name.slice(0,-5)||record.managed)continue;
      const named=rows(record.fields?.['Protected paths']),lock=locks[record.id],locked=ruleLocked(record,lock),files=named.filter(p=>p[0]!=='!');
      found.set(product+' '+record.id,{product,id:record.id,record,lock,title:record.title,code:String(record.fields?.['Rule ID']??'').trim(),guidePath:'contexture/products/'+product+'/business-rules/'+name,
        protection:!locked?null:files.length?levels[1]:levels[0],files:locked?files:[],left_open:locked&&files.length?named.filter(p=>p[0]==='!').map(p=>p.slice(1).trim()):[],
        implementing:rows(record.fields?.['Implemented in']).map(row=>row.split(' · ')[0].trim()),covers:locked?attempt(()=>pathsOf(record),files):[]});
    }
  }
  return found;
}
export const keyOf=e=>e.product+' '+e.id;
// Every way in which the second entry protects less than the first.
export function weaker(from,to){
  if(!from?.protection)return [];
  if(!to?.protection)return ['no longer protects the rule'];
  const gone=from.files.filter(p=>!to.files.includes(p)),open=to.left_open.filter(p=>!from.left_open.includes(p));
  return [...(levels.indexOf(to.protection)<levels.indexOf(from.protection)?['protects only the wording']:gone.length?['no longer covers '+gone.join(', ')]:[]),...(open.length?['leaves '+open.join(', ')+' open']:[])];
}
const same=(a,b)=>isDeepStrictEqual([...a].sort(),[...b].sort());
export const command='node "'+agent+'" protections ';
const word=text=>/^[\w./:-]+$/.test(text)?text:"'"+text.replaceAll("'","'\\''")+"'";
const asRecorded=rule=>command+'change --product '+rule.product+' --id '+rule.id+' --protection '+word(rule.protection)+rule.files.map(p=>' --file '+word(p)).join('')+(rule.left_open.length?rule.left_open.map(p=>' --open '+word(p)).join(''):rule.files.length?' --open none':'');

// Where the file and the rule records disagree. Neither side wins here.
export function differences(entries,rules,removed=[]){
  const out=[];
  for(const entry of entries){
    const rule=rules.get(keyOf(entry)),add=(kind,say,next)=>out.push({product:entry.product,id:entry.id,kind,say,next});
    if(!rule){add('no rule record','The file protects this rule, but the guide has no record of it, so nothing stops an edit yet.','Draft the rule record and show the owner its wording.');continue}
    if(!rule.protection){add('not enforced','The file protects this rule, but its record is not locked, so nothing stops an edit yet.','The owner locks the rule in Contexture, or removes this entry.');continue}
    const parts=[...(entry.protection!==rule.protection?['The file says "'+entry.protection+'" and the rule record says "'+rule.protection+'".']:[]),
      ...(entry.protection===rule.protection&&!same(entry.files,rule.files)?['The file covers '+entry.files.join(', ')+'. The rule record covers '+rule.files.join(', ')+'.']:[]),
      ...(entry.protection===rule.protection&&!same(entry.left_open,rule.left_open)?['The file leaves open '+(entry.left_open.join(', ')||'nothing')+'. The rule record leaves open '+(rule.left_open.join(', ')||'nothing')+'.']:[])];
    if(parts.length)add('differs',parts.join(' '),'The rule record is what the checks use today. To take it over run '+asRecorded(rule)+'. To keep the file, the owner changes the protected files in Contexture.');
  }
  for(const rule of removed)out.push({product:rule.product,id:rule.id,kind:'removed',say:'This entry was taken out of the file, but the rule is still protected.',next:'Put the entry back, or have the owner unlock the rule in Contexture.'});
  return out;
}
// When the current protected files were last decided, from one look at Git history.
// Every computer finds the same answer, so two branches create the same file.
function decided(root,rules){
  const found=new Map(),files=rules.filter(r=>r.files.length).map(r=>r.guidePath);
  const text=files.length?attempt(()=>git(root,'log','--no-show-signature','--format=%x01%aI%x09%ae','--name-only','-G"Protected paths"','--',...files),''):'';
  for(const part of text.split('\x01').slice(1)){
    const [head,...paths]=part.split('\n').filter(Boolean),[at,by]=head.split('\t');
    for(const path of paths)if(!found.has(path))found.set(path,{at,by});
  }
  return found;
}
const time=value=>{const at=new Date(value);return Number.isNaN(+at)?undefined:at.toISOString().replace(/\.\d+Z$/,'Z')};
export const now=()=>time(Date.now());
export const person=root=>attempt(()=>git(root,'config','user.email').trim(),'')||'unknown';
export const committed=root=>attempt(()=>parse(git(root,'cat-file','blob','HEAD:'+protectionsPath)),null);

const bare=rule=>({id:rule.id,product:rule.product,protection:rule.protection,files:rule.files,left_open:rule.left_open,source:'backfilled'});
// Creates the file if it is missing and adds rules that are protected and not listed.
// Safe to run on every refresh. It never removes an entry, and only fills in the date and
// author of one that an upgrade added without Git at hand. The caller holds
// the writer lock. data is a scratch copy of the guide when a check asks for one.
export function backfill(root,{data=join(root,'contexture')}={}){
  const manifest=attempt(()=>read(join(data,'manifest.json')),null);
  if(!Array.isArray(manifest?.products))return {changed:0,added:[],differences:[]};
  let doc;
  // A file that cannot be read is a person's work in progress. Say so and leave it.
  try{doc=load(data)}catch(error){return {changed:0,added:[],differences:[],problem:error.message}}
  const rules=ruleData(root,manifest,data),known=new Set(doc?.entries.map(keyOf)),missing=[...rules.values()].filter(r=>r.protection&&!known.has(keyOf(r)));
  const before=doc&&missing.length?new Set(committed(root)?.entries.map(keyOf)):new Set(),removed=missing.filter(r=>before.has(keyOf(r))),fresh=missing.filter(r=>!before.has(keyOf(r)));
  doc??=blank();
  const undated=doc.entries.filter(e=>e.source==='backfilled'&&(!e.added||!e.added_by)&&rules.get(keyOf(e))?.protection);
  const when=decided(root,[...fresh,...undated.map(e=>rules.get(keyOf(e)))]);
  const origin=rule=>{
    const seen=when.get(rule.guidePath),lock=rule.lock?.history?.at(-1)?.at;
    return {added:(seen&&time(seen.at))??(lock&&time(lock))??now(),added_by:seen?.by||(lock?'unknown':person(root))};
  };
  for(const entry of undated){const found=origin(rules.get(keyOf(entry)));entry.added??=found.added;entry.added_by??=found.added_by}
  for(const rule of fresh)doc.entries.push({...bare(rule),...origin(rule)});
  return {changed:store(data,doc),added:fresh.map(({product,id})=>({product,id})),differences:differences(doc.entries,rules,removed)};
}
// Creates the file during an upgrade, where a step sees only the guide and not Git. The
// entries stay undated until the next backfill. A file that exists is never touched.
export function createList(guide){
  const name='business_protections.yaml';
  if(!guide.exists(name))guide.write(name,format({entries:[...rulesOf(guide.products,guide).values()].filter(r=>r.protection).map(bare)}));
}
