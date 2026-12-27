// Installed clients carry generated package metadata. The standalone native
// CLI extracts the software manifest alongside its bundled scripts.
import {existsSync,readFileSync} from 'node:fs';

export function pluginVersion(){
  const native=new URL('./manifest.json',import.meta.url);
  if(existsSync(native))return JSON.parse(readFileSync(native)).version+'.0';
  for(const path of ['.codex-plugin/plugin.json','.claude-plugin/plugin.json','gemini-extension.json']){
    const file=new URL('../../../'+path,import.meta.url);
    if(!existsSync(file))continue;
    const {version}=JSON.parse(readFileSync(file));
    if(!/^\d+\.\d+\.0(?:-local\.[a-f0-9]+)?$/.test(version))throw Error('Invalid Contexture release in '+file);
    return version.split('-')[0];
  }
  throw Error('Missing Contexture release metadata');
}
