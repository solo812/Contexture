// The PR and main workflows use this same list. Missing history, empty
// comparisons and renames out of software paths keep full release checks.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

export const documentationPaths=[
  "README.md",
  "CONTRIBUTING.md",
  "CHANGELOG.md",
  "SECURITY.md",
  "contexture-developer-guide.md",
  "docs/**",
  "web/docs/**",
  "web/src/theme.css",
  "assets/screenshots/**",
  "assets/contexture.svg",
  "examples/monorepo/README.md",
  "tests/docs-versions.test.mjs",
  "tests/project.test.mjs",
  ".github/workflows/docs.yml",
  ".github/workflows/release.yml"
];

export function documentationOnly(base,dir=process.cwd()){
  if(!base)return false;
  const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8'});
  const sha=git('rev-parse','--verify','--end-of-options',base+'^{commit}').trim();
  const changed=git('diff','--no-renames','--name-only','-z',sha,'HEAD','--').split('\0').filter(Boolean);
  const isDoc=path=>documentationPaths.some(pattern=>
    pattern.endsWith('/**')?path.startsWith(pattern.slice(0,-2)):path===pattern);
  if(!changed.some(isDoc))return false;

  // The self-guide check runs first. A refresh can update its trace queue
  // for Markdown, and its inventory for the shared theme and guide tests.
  const guide='contexture/products/contexture/';
  const outputs=new Set();
  let parts;
  if(changed.includes('web/src/theme.css'))outputs.add(guide+'frontend.json');
  if(changed.some(path=>isDoc(path)&&path.startsWith('tests/')))outputs.add(guide+'tests.json');
  if(outputs.size){
    outputs.add(guide+'reference.json');
    parts='contexture/reference/contexture/';
    const index=guide+'index.json';
    if(changed.includes(index)){
      // Anything in the index besides its generated fingerprint is a real change.
      const metadata=ref=>{
        const {fingerprint,indexed_at,revision,...rest}=JSON.parse(git('show',ref+':'+index));
        return rest;
      };
      if(!isDeepStrictEqual(metadata(sha),metadata('HEAD')))return false;
      outputs.add(index);
    }
  }
  if(outputs.size||changed.some(path=>isDoc(path)&&path.endsWith('.md')))outputs.add(guide+'trace-work.json');
  return changed.every(path=>isDoc(path)||outputs.has(path)||parts&&path.startsWith(parts));
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!documentationOnly(process.argv[2]))process.exitCode=1;
}
