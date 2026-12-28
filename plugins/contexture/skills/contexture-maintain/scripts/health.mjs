// A hook cannot diagnose a client that skips it. Ask the client separately,
// without starting a thread, running any hook, or changing a trust decision.
import {spawn,spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {serviceDrift} from './versions.mjs';

const desktop='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
const expected=['sessionStart','userPromptSubmit','preToolUse','postToolUse','stop'];
const unavailable='Could not verify Codex hooks. Check the Codex executable and run /hooks in this checkout before relying on automatic checks.';
export function auditHooks(entry,pluginId){
  const issues=[];
  const hooks=entry.hooks.filter(h=>h.pluginId===pluginId);
  if(entry.errors?.length)issues.push('Codex reported hook configuration errors. Review /hooks and repair the configuration.');
  const missing=expected.filter(event=>!hooks.some(h=>h.eventName===event&&h.command?.includes('agent.mjs')));
  if(missing.length)issues.push('Missing Contexture hooks ('+missing.join(', ')+'). Verify the enabled plugin and reload it in this checkout.');
  const disabled=hooks.filter(h=>!h.enabled);
  if(disabled.length)issues.push('Some Contexture hooks are disabled. Ask the owner whether to enable them in /hooks.');
  const trust=hooks.filter(h=>!['managed','trusted'].includes(h.trustStatus));
  if(trust.length)issues.push(trust.length+' Contexture hooks need trust review. Only the user can grant trust. Open /hooks in this checkout, review the Contexture commands, then start a fresh session and recheck.');
  return {hooks:hooks.map(({eventName,enabled,trustStatus})=>({eventName,enabled,trustStatus})),issues};
}

export async function inspectHooks(root,pluginId){
  const bin=process.env.CONTEXTURE_CODEX_BIN||(existsSync(desktop)?desktop:'codex');
  const child=spawn(bin,['app-server'],{cwd:root,stdio:['pipe','pipe','ignore']});
  const stop=()=>{child.stdin.destroy();child.kill()};
  const timeout=setTimeout(stop,5000);
  const lines=createInterface({input:child.stdout});
  child.on('error',()=>lines.close());
  child.stdin.on('error',()=>lines.close());
  const send=payload=>child.stdin.write(JSON.stringify(payload)+'\n');
  try{
    send({method:'initialize',id:1,params:{clientInfo:{name:'contexture_doctor',version:'1'},capabilities:{experimentalApi:true}}});
    for await(const line of lines){
      const message=JSON.parse(line);
      if(message.error)break;
      if(message.id===1){
        send({method:'initialized',params:{}});
        send({method:'hooks/list',id:2,params:{cwds:[root]}});
      }
      if(message.id===2){
        const entry=message.result?.data?.find(row=>row.cwd===root);
        if(entry)return auditHooks(entry,pluginId);
        break;
      }
    }
  }catch{/* Never echo client output, which may include unrelated commands. */}
  finally{clearTimeout(timeout);lines.close();stop()}
  return {issues:[unavailable]};
}

export function doctorReport(root,script,env=process.env){
  const check=spawnSync(process.execPath,[script,'doctor'],{cwd:root,env,encoding:'utf8',timeout:8000});
  if(check.status===0)try{return JSON.parse(check.stdout)}catch{/* explicit diagnostic below */}
  return {ready:false,issues:[unavailable]};
}

// A ready process can still reject the checkout. Check the workspace directory,
// without sending credentials or accepting a redirect to another service.
export async function workspaceIssue(service,manifest,request=fetch){
  const {portal,worktree}=service,{repo,products}=manifest;
  const url=new URL('/api/v1/workspaces',portal);
  if(url.hostname!=='127.0.0.1'||url.protocol!=='http:')return 'Review the local workspace address.';
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(1400)});
      if(response.status===409)return /incompatible handbook version/.test((await response.json().catch(()=>null))?.message)?serviceDrift(service,manifest,true):'Contexture returned HTTP 409. Check the service, handbook and private state versions and any active refresh. Use the local guide while resolving the conflict. Review the migration plan before changing versions.';
      if(response.status===401||response.status===403)return 'Workspace access was denied. Use the approved client credentials or the local guide.';
      if(response.status>=500&&!attempt)continue;
      if(!response.ok)return 'The local workspace check returned HTTP '+response.status+'. Verify the service and registered port.';
      const {workspaces}=await response.json();
      if(!Array.isArray(workspaces)||!products.every(product=>workspaces.some(row=>
        row?.scope?.repo===repo&&row.scope.worktree===worktree&&row.scope.product===product)))
        return 'The service does not list every registered product for this checkout. Check its port and worktree. Use the local guide.';
      return '';
    }catch{/* Retry one transient failure, without changing the host service. */}
  }
  return serviceDrift(service,manifest);
}
