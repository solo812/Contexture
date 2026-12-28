// A person's way out of any lock. Only Node built-ins and Git, so it works when
// the Contexture service is stopped and its release files are missing.
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,join,relative,resolve,sep} from 'node:path';
import {isDeepStrictEqual,parseArgs} from 'node:util';

export const commands=['locks','unlock','lock','checks'];
export const usage=`contexture locks [--product NAME] [--json]        list the locked rules
contexture unlock RULE_OR_FILE [--product NAME]  let agents edit it without a review
contexture unlock --all                          unlock every rule
contexture lock RULE [--product NAME]            lock a rule again
contexture checks off | on                       switch the agent checks off or on for this project
Add --reason "why" to unlock or lock to keep a note in the history.`;

// Keep in step with approve.mjs, signatures.mjs and protection.mjs in the plugin.
// tests/locks.test.mjs compares these copies with the originals.
const unattended=env=>!!(env.CI||env.CLAUDECODE||env.CODEX_SANDBOX||env.CODEX_THREAD_ID||env.GEMINI_CLI);
const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']':
  value&&typeof value==='object'?'{'+Object.keys(value).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
    .map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}':JSON.stringify(value);
const sha=text=>createHash('sha256').update(text).digest('hex');
export const digest=value=>sha(stable(value));
const tidy=v=>v.replace(/^[ \t\r]+|[ \t\r]+$/g,'');
const rows=value=>typeof value==='string'?value.split('\n').map(tidy).filter(Boolean):[];
const isFile=p=>!p.startsWith('/')&&!p.includes('://')&&p.split('/').every(s=>s&&s!=='.'&&s!=='..')&&
  p.split('/').at(-1).replace(/^\.+|\.+$/g,'').includes('.');
export function pathsOf(record){
  const all=rows(record?.fields?.['Protected paths']),open=new Set(all.filter(p=>p[0]==='!').map(p=>tidy(p.slice(1))));
  const named=all.filter(p=>p[0]!=='!');
  if(!named.length)return [];
  const implementing=rows(record.fields['Implemented in']).map(row=>tidy(row.split(' · ')[0])).filter(isFile);
  return [...new Set([...named,...implementing])].filter(p=>!open.has(p));
}
function ruleLocked(record,lock){
  if(!record)return false;
  if(lock===undefined)return pathsOf(record).length>0;
  return lock?.digest!==null||!Array.isArray(lock.history)||lock.history.at(-1)?.locked!==false;
}

const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_'))),
  GIT_NO_REPLACE_OBJECTS:'1',GIT_GRAFT_FILE:'/dev/null/none'};
const git=(root,args,input)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],
  {env,input,stdio:['pipe','pipe','ignore'],maxBuffer:512*1024*1024});
const attempt=(work,other)=>{try{return work()}catch{return other}};
const config=()=>join(resolve(process.env.XDG_CONFIG_HOME||join(homedir(),'.config')),'contexture');
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const committed=(root,path)=>attempt(()=>JSON.parse(git(root,['cat-file','blob','HEAD:'+path])),null);
const indexOf=product=>'contexture/products/'+product+'/index.json';
const folderOf=product=>'contexture/products/'+product+'/business-rules';

// Replace a JSON file in one step. If someone saved it meanwhile, start from their version.
function update(file,change,mode){
  for(let i=0;i<5;i++){
    const now=()=>existsSync(file)?readFileSync(file,'utf8'):null;
    const text=now(),next=change(text===null?null:JSON.parse(text));
    const scratch=file+'.'+randomUUID()+'.tmp';
    try{
      writeFileSync(scratch,JSON.stringify(next,null,2)+'\n',{flag:'wx',mode:text===null?mode:statSync(file).mode&0o777});
      if(now()!==text)continue;
      renameSync(scratch,file);
      return;
    }finally{rmSync(scratch,{force:true})}
  }
  throw Error('Something else keeps changing '+file+'. Wait a moment and run this again.');
}

// Every rule in the working copy and in the last commit. A rule that was deleted
// or damaged since the last commit is still locked there, so it can be unlocked too.
function load(root,only){
  const manifest=attempt(()=>json(join(root,'contexture/manifest.json')),null)??committed(root,'contexture/manifest.json');
  const products=(manifest?.products??[]).filter(p=>/^[a-z0-9-]+$/.test(p));
  if(!products.length)throw Error('This project has no readable Contexture guide. Run "contexture checks off" to stop the agent checks here.');
  if(only&&!products.includes(only))throw Error('There is no product '+only+' here. Choose from '+products.join(', ')+'.');
  const key=sha(root).slice(0,24);
  const state=process.env.CONTEXTURE_STATE_DIR||attempt(()=>json(join(config(),'hosting',key+'.json')).state)||join(config(),'state');
  const rules=[];
  for(const product of products){
    if(only&&product!==only)continue;
    const folder=folderOf(product),index=join(root,indexOf(product));
    const names=new Set(attempt(()=>readdirSync(join(root,folder)),[]).filter(n=>n.endsWith('.json')));
    const heads=before(root,folder);
    for(const name of heads.keys())names.add(name);
    const store=join(state,sha('/api/v1/workspaces/'+manifest.repo+'/local-'+key+'/'+product),'private.json');
    const prior=committed(root,indexOf(product))?.rule_locks??{};
    // Conflict markers count as the last commit, the same way the agent check reads them.
    const meta=attempt(()=>json(index),null),now=meta?.rule_locks??prior;
    const choice=attempt(()=>json(store).rule_locks,null)??{};
    for(const name of [...names].sort()){
      const slug=name.slice(0,-5),id='business-rule:'+slug;
      if(!/^[A-Za-z0-9_-]+$/.test(slug))continue;
      const disk=attempt(()=>json(join(root,folder,name)),null),record=disk?.id===id?disk:null,old=heads.get(name);
      if(!record&&!old)continue;
      // The same decision as lockState in protection.mjs.
      const lock=now[id],chosen=lock!==undefined&&isDeepStrictEqual(lock,choice[id]);
      const locked=ruleLocked(record??old,lock)||ruleLocked(old,prior[id])&&!chosen;
      rules.push({product,id,key:slug,ruleId:String((record??old).fields?.['Rule ID']??'').trim(),title:(record??old).title??'',
        file:folder+'/'+name,files:[...new Set([...pathsOf(record??old),...pathsOf(old)])],locked,
        known:lock!==undefined||prior[id]!==undefined,record,lock,prior:prior[id],index,readable:!!meta,store});
    }
  }
  return rules;
}
function before(root,folder){
  const list=attempt(()=>git(root,['ls-tree','-z','HEAD','--',folder+'/']).toString(),'').split('\0')
    .map(row=>row.split('\t')).filter(([,path])=>path?.endsWith('.json'));
  const found=new Map();
  if(!list.length)return found;
  const bytes=git(root,['cat-file','--batch'],list.map(([meta])=>meta.split(' ')[2]+'\n').join(''));
  let start=0;
  for(const [,path] of list){
    const end=bytes.indexOf(10,start),size=Number(bytes.toString('utf8',start,end).split(' ')[2]);
    const record=attempt(()=>JSON.parse(bytes.toString('utf8',end+1,end+1+size)),null);
    if(record)found.set(path.split('/').at(-1),record);
    start=end+size+2;
  }
  return found;
}

const label=rule=>rule.id+(rule.ruleId?' ('+rule.ruleId+')':'');
const several=files=>files.slice(0,3).join(', ')+(files.length>3?' and '+(files.length-3)+' more files':'');

// A rule by its id, key or Rule ID. An exact spelling wins over a different case.
function named(rules,text){
  const names=rule=>[rule.id,rule.key,rule.ruleId].filter(Boolean),low=text.toLowerCase();
  const exact=rules.filter(rule=>names(rule).includes(text));
  const found=exact.length?exact:rules.filter(rule=>names(rule).some(name=>name.toLowerCase()===low));
  if(found.length>1)throw Error('More than one rule is called '+text+'. Use one of these:\n'+
    found.map(rule=>'  '+rule.id+' --product '+rule.product).join('\n'));
  return found[0];
}
function covering(root,rules,text){
  // A deleted file has no real path, so resolve its nearest existing folder.
  const real=path=>existsSync(path)||dirname(path)===path?realpathSync(path):join(real(dirname(path)),basename(path));
  const fold=p=>['darwin','win32'].includes(process.platform)?p.normalize('NFC').toLowerCase():p;
  const find=path=>{
    const target=fold(relative(root,real(path)).split(sep).join('/'));
    return target?rules.filter(rule=>[rule.file,...rule.files].some(p=>fold(p)===target||fold(p).startsWith(target+'/'))):[];
  };
  const here=find(resolve(text));
  // From a subfolder, a path copied from a message still starts at the project root.
  return here.length?here:find(resolve(root,text));
}

const valid=history=>Array.isArray(history)&&history.every((e,i)=>typeof e?.locked==='boolean'&&
  Number.isFinite(Date.parse(e.at))&&(!i||e.locked!==history[i-1].locked));
// Write the choice in the guide, which Git keeps, and in this computer's private
// record. The agent check believes an unlock only when both agree.
function toggle(root,rule,locked,reason){
  const conflict=()=>Error(indexOf(rule.product)+' cannot be read. It may hold merge conflict markers. Fix that file and run this again, or run "contexture checks off" to work without the checks for now.');
  if(!rule.readable)throw conflict();
  const old=rule.prior?.history,mine=rule.lock?.history;
  // Keep every committed entry. A damaged list starts again from the last commit.
  const history=valid(mine)&&isDeepStrictEqual(mine.slice(0,old?.length??0),old??[])?[...mine]:valid(old)?[...old]:[];
  if(history.at(-1)?.locked!==locked){
    const by=attempt(()=>git(root,['config','--get','user.email']).toString().trim(),'');
    history.push({at:new Date().toISOString(),locked,...(by?{by}:{}),...(reason?{reason}:{})});
  }
  const lock={digest:locked?digest(rule.record):null,history},id=rule.id;
  mkdirSync(dirname(rule.store),{recursive:true,mode:0o700});
  if(existsSync(rule.store)&&!attempt(()=>json(rule.store),null)){
    const aside=rule.store+'.unreadable-'+Date.now();
    renameSync(rule.store,aside);
    console.log('This computer’s private review file could not be read. It was moved to '+aside+'.');
  }
  update(rule.store,value=>{
    const next={...value,rule_locks:{...value?.rule_locks,[id]:lock}},reviews=value?.protections?.[id];
    if(Array.isArray(reviews))next.protections={...value.protections,
      [id]:reviews.map(row=>row?.state==='pending'?{...row,state:'superseded'}:row)};
    return next;
  },0o600);
  update(rule.index,value=>({...value,rule_locks:{...value.rule_locks,[id]:lock}}),0o644);
}

function change(root,command,args){
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{product:{type:'string'},reason:{type:'string'},all:{type:'boolean'}}});
  const locking=command==='lock',[target]=positionals;
  if(locking&&values.all)throw Error('Lock one rule at a time.\n'+usage);
  if(values.all?positionals.length:positionals.length!==1||!target.trim())throw Error(usage);
  const reason=(values.reason??'').replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,2000);
  const rules=load(root,values.product);
  let chosen=values.all?rules.filter(rule=>rule.locked):[named(rules,target)].filter(Boolean);
  if(!chosen.length&&!values.all&&!locking){
    chosen=covering(root,rules,target);
    const locked=chosen.filter(rule=>rule.locked);
    if(chosen.length&&!locked.length){
      console.log('Nothing to unlock. '+target+' is covered by '+chosen.map(label).join(', ')+', which '+(chosen.length>1?'are':'is')+' already unlocked.');
      return;
    }
    chosen=locked;
  }
  if(!chosen.length){
    if(values.all){console.log('Nothing to unlock. No rule is locked.');return}
    throw Error((locking?'There is no rule called '+target:'There is no rule called '+target+', and no rule covers a file with that name')+'. Run "contexture locks" to see every locked rule and its files.');
  }
  const done=[],every=values.product?load(root):rules;
  const twice=rule=>every.filter(r=>r.id===rule.id).length>1?' --product '+rule.product:'';
  for(const rule of chosen){
    if(locking&&!rule.record)throw Error(rule.file+' is missing or cannot be read, so it cannot be locked. Restore the file and run this again.');
    if(rule.locked===locking){console.log(label(rule)+' is already '+(locking?'locked':'unlocked')+'.');continue}
    toggle(root,rule,locking,reason);
    done.push(rule);
    const files=rule.files.length?several(rule.files):'the text of this rule';
    console.log(locking?'Locked '+label(rule)+'. Agents now need a review before they edit '+files+'. Undo: contexture unlock '+rule.id+twice(rule):
      'Unlocked '+label(rule)+'. Agents can now edit '+files+' without a review. Undo: contexture lock '+rule.id+twice(rule));
  }
  if(!done.length)return;
  const indexes=[...new Set(done.map(rule=>indexOf(rule.product)))];
  console.log('Commit '+indexes.join(', ')+' with your work so the pull request shows this.');
  if(existsSync(join(root,'contexture/business_protections.yaml')))
    console.log('contexture/business_protections.yaml catches up at the next guide refresh.');
}

function list(root,args){
  const {values}=parseArgs({args,options:{product:{type:'string'},json:{type:'boolean'}}});
  const rules=load(root,values.product).filter(rule=>rule.locked||rule.known);
  if(values.json){
    console.log(JSON.stringify(rules.map(({product,id,ruleId,title,locked,files})=>({product,id,ruleId,title,locked,files})),null,2));
    return;
  }
  if(!rules.some(rule=>rule.locked))console.log('No rule is locked.');
  for(const product of new Set(rules.map(rule=>rule.product))){
    console.log(product);
    for(const rule of rules.filter(r=>r.product===product))
      console.log('  '+(rule.locked?'locked    ':'unlocked  ')+label(rule)+(rule.title?' · '+rule.title:'')+
        '\n            '+(rule.files.length?rule.files.join('\n            '):'covers only the text of the rule'));
  }
  if(rules.some(rule=>rule.locked))console.log('\nUnlock one: contexture unlock RULE_OR_FILE\nUnlock all: contexture unlock --all');
}

// The checks are switched on per checkout, but one that is on also covers the other
// worktrees of its repository. So all of them go off together.
const agents=()=>join(config(),'agents');
const registration=root=>join(agents(),sha(JSON.stringify(root))+'.json');
const shared=root=>attempt(()=>realpathSync(resolve(root,git(root,['rev-parse','--git-common-dir']).toString().trimEnd())),null);
const listed=(root,ending)=>attempt(()=>readdirSync(agents()),[]).filter(name=>/^[a-f0-9]{64}\.json/.test(name)&&name.slice(64)===ending)
  .map(name=>attempt(()=>json(join(agents(),name)),null)).filter(row=>typeof row?.root==='string'&&
    (row.root===root||existsSync(row.root)&&shared(row.root)===shared(root)));
const mark='# Contexture commit check';
const hook=root=>resolve(root,git(root,['rev-parse','--git-path','hooks/pre-commit']).toString().trimEnd());
const hooked=root=>attempt(()=>readFileSync(hook(root),'utf8').includes(mark),false);

// The newest copy of the agent script: this project's release first, then an installed plugin.
function script(root){
  const tail='skills/contexture-maintain/scripts/agent.mjs',newest=(a,b)=>b[0].localeCompare(a[0],'en',{numeric:true});
  const versions=(dir,rest)=>attempt(()=>readdirSync(dir),[]).filter(v=>/^\d+(?:\.\d+)+$/.test(v)).map(v=>[v,join(dir,v,rest)]).filter(([,file])=>existsSync(file));
  // Release folders are not in Git, so a worktree finds them in its main checkout.
  const [own]=[root,dirname(shared(root))].flatMap(dir=>versions(join(dir,'contexture'),'plugins/contexture/'+tail)).sort(newest);
  if(own)return own[1];
  const caches=[process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude'),process.env.CODEX_HOME||join(homedir(),'.codex')].map(dir=>join(dir,'plugins/cache'));
  return caches.flatMap(dir=>attempt(()=>readdirSync(dir),[]).flatMap(name=>versions(join(dir,name,'contexture'),tail))).sort(newest)[0]?.[1];
}
const agent=(file,root,...args)=>spawnSync(process.execPath,[file,...args],{cwd:root,encoding:'utf8',env});

function off(root){
  const found=listed(root,'.json');
  // A damaged registration cannot be listed, but its name still belongs to this folder.
  if(!found.some(row=>row.root===root)&&existsSync(registration(root)))found.push({root});
  const commits=hooked(root);
  if(!found.length&&commits)found.push({root});
  if(!found.length){console.log('Contexture’s agent checks are already off here. Turn them on: contexture checks on');return}
  const file=script(root);
  mkdirSync(agents(),{recursive:true,mode:0o700});
  for(const {root:place} of found){
    const path=registration(place);
    // Leave the note first. A check that is running now would put the setting back without it.
    writeFileSync(path+'.off',JSON.stringify({root:place,commits})+'\n',{mode:0o600});
    if(file)agent(file,place,'disable');
    for(const rest of ['','.guidance'])rmSync(path+rest,{force:true});
  }
  // The same steps "agent.mjs disable" takes for the Git check.
  if(hooked(root)){
    const choice=join(config(),'commits',sha(shared(root))+'.json');
    rmSync(hook(root));
    mkdirSync(dirname(choice),{recursive:true,mode:0o700});
    writeFileSync(choice,JSON.stringify({off:true},null,2)+'\n',{mode:0o600});
  }
  const others=found.map(row=>row.root).filter(place=>place!==root);
  console.log('Contexture’s agent checks are off for '+root+(others.length?' and '+others.join(', '):'')+
    '. Agents can edit every file without a review. Undo: contexture checks on');
}
function on(root){
  const notes=listed(root,'.json.off'),kept=notes.map(row=>row.root).filter(place=>existsSync(place)),wanted=kept.length?kept:[root];
  if(!notes.length&&listed(root,'.json').length){console.log('Contexture’s agent checks are already on here. Turn them off: contexture checks off');return}
  const file=script(root);
  if(!file)throw Error('The checks could not be switched on, because Contexture’s files are not on this computer. Run "contexture up" to get them, then run "contexture checks on" again.');
  for(const place of wanted){
    const result=agent(file,place,'enable');
    if(result.status!==0)throw Error('The checks could not be switched on for '+place+'. '+(result.stderr||'').trim());
    if(notes.find(row=>row.root===place)?.commits)agent(file,place,'commits','on');
  }
  for(const row of notes)rmSync(registration(row.root)+'.off',{force:true});
  console.log('Contexture’s agent checks are on for '+wanted.join(', ')+'. Locked rules need a review again. Undo: contexture checks off');
}

/** Run one command. Returns the exit code. */
export function run(command,args,vars=process.env){
  try{
    if(args.includes('--help')){console.log(usage);return 0}
    if(command!=='locks'&&unattended(vars))
      throw Error('Only a person can do this, from their own terminal. Ask the user to run: contexture '+[command,...args].join(' '));
    let root;
    try{root=realpathSync(git(process.cwd(),['rev-parse','--show-toplevel']).toString().trimEnd())}
    catch{throw Error('Run this inside your application’s Git repository.')}
    if(command==='locks')list(root,args);
    else if(command==='checks'){
      if(args.length!==1||!['on','off'].includes(args[0]))throw Error('Use "contexture checks off" or "contexture checks on".');
      (args[0]==='off'?off:on)(root);
    }else change(root,command,args);
    return 0;
  }catch(error){
    console.error(error.code?.startsWith?.('ERR_PARSE_ARGS')?error.message+'\n'+usage:error.message);
    return 1;
  }
}
