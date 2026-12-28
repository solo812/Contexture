// A prepared lab keeps the version it was made with. Newer software does not open an
// older guide, and its container would only restart. Compare them before anything resumes.
// Compose runs this file alone, so it imports nothing from the plugin.
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const example=dirname(dirname(fileURLToPath(import.meta.url)));
const read=file=>JSON.parse(readFileSync(file,'utf8'));
// One sentence with both versions and what to run, or '' when the lab can be used.
export function labIssue(lab=join(example,'.lab'),software=resolve(example,'../..')){
  const release=read(join(software,'manifest.json')).version;
  if(!existsSync(join(lab,'lab.json')))return 'No sample lab is prepared in '+lab+'. Run node scripts/prepare.mjs in examples/real-estate first.';
  let made;
  try{made=read(join(lab,'lab.json')).version}catch{/* Reported as unknown below. */}
  if(made===release)return '';
  return 'This sample lab was prepared with Contexture '+(typeof made==='string'?made:'an unknown version')+' and the software is now '+release+'. '+
    'In examples/real-estate run docker compose --env-file .lab/compose.env down, move .lab aside and run node scripts/prepare.mjs. Your edits stay in the folder you moved.';
}
export function requireLab(...args){
  const issue=labIssue(...args);
  if(issue)throw Error(issue);
}
if(process.argv[1]&&existsSync(process.argv[1])&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  const issue=labIssue();
  if(issue){console.error(issue);process.exitCode=1}
}
