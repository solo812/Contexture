// The user explicitly starts a local client. The verifier uses only the guide and MCP protocol.
import {spawnSync,execFileSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {example,environment,agentPath} from './prepare.mjs';
import {requireLab} from './lab.mjs';

const lab=join(example,'.lab');
requireLab(lab);
const {host}=JSON.parse(readFileSync(join(lab,'lab.json')));
const [action,product='node',...args]=process.argv.slice(2);
if(!['node','python'].includes(product))throw Error('Choose node or python.');
const env={...environment(lab),CONTEXTURE_PRODUCT:product};
if(['claude','codex'].includes(action)){
  const apple='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
  const cli=action==='codex'?(process.env.CONTEXTURE_CODEX_BIN||(existsSync(apple)?apple:'codex')):'claude';
  console.log('Opening the '+product+' example in '+host+'. Review local project trust and hooks in your client.');
  const options=action==='codex'?['-c','mcp_servers.contexture_oceanside_realty.command="node"',
    '-c','mcp_servers.contexture_oceanside_realty.args=['+JSON.stringify(join(lab,'mcp.cjs'))+']']:[];
  const result=spawnSync(cli,[...options,...args],{cwd:host,env,stdio:'inherit'});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}else if(['lookup','protection','protect','feedback'].includes(action)){
  console.log(execFileSync(process.execPath,[agentPath,action,'--product',product,...args],{cwd:host,env,encoding:'utf8'}).trim());
}else{
  throw Error('Use codex, claude, lookup, protection, protect or feedback, followed by node or python.');
}
