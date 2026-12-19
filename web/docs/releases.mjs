// This matches the release workflow's paths-ignore list. Fail closed for
// missing history, empty comparisons and renames that remove software files.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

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
  ".github/workflows/pages.yml",
  ".github/workflows/docs.yml",
  ".github/workflows/release.yml"
];

export function documentationOnly(base,dir=process.cwd()){
  if(!base)return false;
  const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8'});
  const sha=git('rev-parse','--verify','--end-of-options',base+'^{commit}').trim();
  const changed=git('diff','--no-renames','--name-only','-z',sha,'HEAD','--').split('\0').filter(Boolean);
  return changed.length>0&&changed.every(path=>documentationPaths.some(pattern=>
    pattern.endsWith('/**')?path.startsWith(pattern.slice(0,-2)):path===pattern));
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!documentationOnly(process.argv[2]))process.exitCode=1;
}
