// A plugin added straight from the repository connects without a native build.
// Its two client files carry a copy of mcp.cjs. Keep the copies identical.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const files=['plugins/contexture/.mcp.json','plugins/contexture/gemini-extension.json'];
export function syncBridge(write=false){
  const script=readFileSync('distribution/mcp.cjs','utf8'),changed=[];
  for(const file of files){
    const text=readFileSync(file,'utf8'),manifest=JSON.parse(text);
    manifest.mcpServers.contexture={command:'node',args:['-e',script]};
    const next=JSON.stringify(manifest,null,2)+'\n';
    if(next===text)continue;
    changed.push(file);
    if(write)writeFileSync(file,next);
  }
  if(changed.length&&!write)throw Error('Run node distribution/bridge.mjs --write. These differ from distribution/mcp.cjs: '+changed.join(', '));
  return changed;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify({changed:syncBridge(process.argv.includes('--write'))}));
