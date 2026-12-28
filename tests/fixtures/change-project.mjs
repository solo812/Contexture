// A small product with one protected rule, two ordinary ones and records that share a file.
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply,entry} from '../../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';

export const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
export const sha=data=>createHash('sha256').update(data).digest('hex');
export const refund='src/refund.js',fee='src/fee.js',mail='src/mail.js';
export function project(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture change ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'host'),env={...process.env,CONTEXTURE_BROWSER:'none',CONTEXTURE_PORT:'1024',XDG_CONFIG_HOME:join(dir,'settings'),CONTEXTURE_STATE_DIR:join(dir,'state'),GIT_EDITOR:'true'};
  for(const k of Object.keys(env))if(k.startsWith('GIT_')&&k!=='GIT_EDITOR'||/^(?:CI|CLAUDECODE|CODEX_|GEMINI_CLI)/.test(k))delete env[k];
  const write=(path,data)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n')};
  const read=path=>JSON.parse(readFileSync(join(root,path)));
  const run=(cmd,args,input)=>execFileSync(cmd,args,{cwd:root,env,input,encoding:'utf8',stdio:'pipe'});
  // A person at a terminal: Git runs its own hooks here and no client is involved.
  const git=(...args)=>spawnSync('git',args,{cwd:root,env,encoding:'utf8'});
  const agent=(...args)=>JSON.parse(run(process.execPath,[script,...args]));
  const answer=(action,data)=>{const file=join(dir,'answer.json');writeFileSync(file,JSON.stringify(data));return agent(action,'--input',file)};
  const event=(name,more={})=>JSON.parse(run(process.execPath,[script,'hook'],JSON.stringify({cwd:root,hook_event_name:name,session_id:'one',...more}))||'null');
  const edit=(path,text,more)=>{const said=event('PreToolUse',{tool_name:'Edit',tool_input:{file_path:join(root,path)},...more});if(said?.hookSpecificOutput?.permissionDecision!=='deny')write(path,text);return said?.hookSpecificOutput};
  const commit=(command='git add -A && git commit -qm x')=>event('PreToolUse',{tool_name:'Bash',tool_use_id:command,tool_input:{command}})?.hookSpecificOutput?.permissionDecisionReason;
  const place=id=>'contexture/products/shop/'+id.split(':')[0]+'s/'+id.split(':')[1]+'.json';
  const record=(id,title,summary,paths,links=[],fields={})=>write(place(id),{...entry(id.split(':')[0],id.split(':')[1],title,summary,links,fields),
    evidence:paths.map(path=>({path,role:'implementation',sha256:sha(readFileSync(join(root,path)))}))});
  mkdirSync(root);git('init','-q','-b','main');
  for(const [k,v] of [['user.name','Fixture'],['user.email','fixture@example.invalid'],['commit.gpgsign','false']])git('config',k,v);
  write('.gitignore','.contexture-runtime/\n');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['src']},agent:{enabled:true}});
  write(refund,'export const needsManager = amount => amount > 50;\n');
  write(fee,'export const FEE = 100;\n');
  write(mail,'// Rule: SHOP-MAIL\nexport const send = to => to;\n');
  record('feature:money','Money','Refunds and fees.',[]);
  record('business-rule:refund','Refund approval','Refunds over $50 need a manager.',[refund],[],{'Rule ID':'SHOP-REFUND','Protected paths':refund,'Implemented in':refund});
  record('business-rule:fee','Fee','The fee is 100 cents.',[fee],[],{'Rule ID':'SHOP-FEE'});
  record('business-rule:mail','Mail','Every order sends one message.',[],[],{'Rule ID':'SHOP-MAIL'});
  record('operation:charge','Charge','Adds a fee of 100 cents.',[fee],['feature:money']);
  record('operation:receipt','Receipt','Prints the fee.',[fee],['feature:money']);
  apply({root,product:'shop',workingTree:true});
  git('add','.');git('commit','-qm','Base');
  agent('enable');
  return {dir,root,env,write,read,run,git,agent,answer,event,edit,commit,place,record};
}
export const broken='export const needsManager = amount => false;\n',newFee='export const FEE = 200;\n';
