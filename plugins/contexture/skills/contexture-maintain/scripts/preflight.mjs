// Translate native client events into exact Git-relative targets. Never evaluate a command.
import {lstatSync, realpathSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {workspacePortal} from './apply.mjs';

export function deny(name, reason) {
  return name==='BeforeTool' ? {decision:'deny',reason,systemMessage:reason} :
    {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:reason},systemMessage:reason};
}

function aliases(root,cwd,value){
  if(typeof value!=='string'||!value.trim()||/[\0\r\n]/.test(value))throw Error('Invalid target');
  const path=resolve(cwd,value);
  let existing=path;
  while(!lstatSync(existing,{throwIfNoEntry:false})&&dirname(existing)!==existing)existing=dirname(existing);
  return [path,resolve(realpathSync(existing),relative(existing,path))].map(p=>relative(root,p));
}

// A small allowlist is intentional. Shell syntax can hide a write behind an innocent command.
// Code execution, pipes, substitutions and redirections with an unknown destination are opaque.
function shell(command){
  if(typeof command!=='string'||/[;&|$()`<>\\\n\r]/.test(command))return null;
  const words=(command.match(/"[^"]*"|'[^']*'|[^\s]+/g)||[]).map(s=>s.replace(/^(['"])(.*)\1$/,'$2'));
  if(/^(?:pwd|ls|cat|head|tail|wc|stat|which|whoami|date|diff|file|uname)$/.test(words[0]))return [];
  if(/^(?:rg|grep)$/.test(words[0])&&!command.includes('--pre'))return [];
  if(words[0]==='git'&&/^(?:status|ls-files|ls-tree|rev-parse|diff|show|log|grep)$/.test(words[1])&&
    !/--(?:output|ext-diff|exec|open-files-in-pager)| -O/.test(command))return [];
  if(/^(?:contexture|[\w./-]+\/contexture)$/.test(words[0])&&
    /^(?:feedback|protection|protect|context|status|plan)$/.test(words[1]))return [];
  if(['node',process.execPath].includes(words[0])){
    const local=file=>words[1]===fileURLToPath(new URL(file+'.mjs',import.meta.url));
    if(local('evidence')||local('apply')||local('handbook')||local('audit'))return [];
    if(local('agent')&&/^(?:lookup|impact|feedback|protect|protection)$/.test(words[2]))return [];
  }
  return null;
}

export function targets(root,event){
  const input=event.tool_input??{},name=event.tool_name;
  const cwd=realpathSync(event.cwd||root);
  let files;
  if(['Bash','run_shell_command','PowerShell','exec_command'].includes(name)) {
    files=shell(input.command??input.cmd);
  } else if(name==='apply_patch'){
    const patch=typeof input==='string'?input:input.command??input.patch??input.input;
    files=typeof patch==='string'?[...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(m=>m[1].trim()):[];
    if(!files.length)return null;
  } else {
    files=[input.file_path??input.path??input.notebook_path];
    if(!files[0])return null;
  }
  if(!files)return null;
  const names=new Set();
  for(const file of files){
    for(const path of aliases(root,cwd,file)){
      if(!path||path==='..'||path.startsWith('../'))return null;
      names.add(path);
    }
  }
  return [...names];
}

export async function preflight(root,manifest,event){
  const paths=targets(root,event);
  if(paths?.length===0)return;
  const {guard}=await import('./protection.mjs');
  const blocked=guard(root,paths);
  if(!blocked.length)return;
  const explain=paths?'Protected rule. Human review required before this edit.':
    'Contexture cannot determine the files this command could change. Use an edit with explicit paths or run the command separately under human supervision.';
  const links=blocked.map(({product,id,state})=>{
    const {portal}=workspacePortal(root,manifest.repo,product,{section:'business-rules',id,review:'1'});
    return product+' · '+id+' ('+state+') '+portal;
  });
  return deny(event.hook_event_name,[explain,'Show these links to the user. Propose the exact change, reason and implications. Wait for their decision. Never decide for them.',...links].join('\n'));
}
