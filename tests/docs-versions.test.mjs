import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {archive,archiveOnBump,checkArchives,editions,saveVersion} from '../web/docs/versions.mjs';

test('an upgrade preserves the last documentation and later PR edits survive refresh', t=>{
  const dir=mkdtempSync(join(tmpdir(),'ctx-doc-version-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  function save(path,body){
    mkdirSync(dirname(join(dir,path)),{recursive:true});
    writeFileSync(join(dir,path),body);
  }
  const git=(...args)=>execFileSync('git',['-C',dir,'-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
    '-c','user.name=Test','-c','user.email=docs@example.invalid',...args],{encoding:'utf8'});
  const version=v=>save('manifest.json',JSON.stringify({version:v}));
  const commit=()=>{git('add','.');git('commit','-qm','fixture');return git('rev-parse','HEAD').trim()};
  const page='docs/get-started/README.md';
  git('init','-q','-b','main');
  version('1.9');
  save(page,'# Old setup');
  save('docs/README.md','# Old guides');
  save('docs/merge-review.html','generated');
  save('contexture-developer-guide.md','### Reconcile a guide changed on both branches\n\nOld summary\n\n#### Checks\n\nOld policy\n\n## Another section\n\nOther material');
  save('contexture/products/example/index.json','private');
  const old=commit();
  assert.equal(archiveOnBump(dir),undefined);
  version('1.10');
  save(page,'# Updated setup');
  assert.throws(()=>checkArchives(old,dir),/Archive the previous/);
  assert.equal(archiveOnBump(dir),'1.9');
  checkArchives(old,dir);
  const archived=archive+'/1.9/';
  assert.equal(readFileSync(join(dir,archived,page),'utf8'),'# Old setup');
  assert.doesNotMatch(readFileSync(join(dir,archived,'docs/merge-review.md'),'utf8'),/Other material/);
  assert.deepEqual(editions(dir).map(v=>v.version),['1.10','1.9']);
  const next=commit();
  save(archived+page,'# Corrected instructions');
  assert.equal(archiveOnBump(dir),undefined);
  assert.throws(()=>saveVersion(old,dir),/preserved/);
  assert.equal(readFileSync(join(dir,archived,page),'utf8'),'# Corrected instructions');
  checkArchives(next,dir);
  assert.deepEqual(git('ls-files',archived).trim().split('\n').map(file=>file.slice(archived.length)).sort(),
    ['docs/README.md',page,'docs/merge-review.md','revision.txt']);
  rmSync(join(dir,archived,page));
  assert.throws(()=>checkArchives(next,dir),/Missing archived/);
  assert.throws(()=>checkArchives(old,dir),/Missing archived/);
});

test('publish only tested docs on main and keep deploy permissions out of PRs',()=>{
  const workflow=readFileSync('.github/workflows/pages.yml','utf8');
  assert.match(workflow,/push:\s+branches: \[main\]/);
  assert.match(workflow,/github.ref == 'refs\/heads\/main'/);
  assert.match(workflow,/tests\/project\.test\.mjs[\s\S]*path: target\/docs\s+deploy:\s+needs: build/);
  assert.doesNotMatch(workflow.split('  deploy:')[0],/write|pull_request/);
  assert.doesNotMatch(readFileSync('.github/workflows/docs.yml','utf8'),/pages: write|id-token: write/);
});

test('release filters and PR checks agree on documentation, mixed edits and renames',async t=>{
  const {documentationOnly,documentationPaths}=await import('../web/docs/releases.mjs');
  const release=readFileSync('.github/workflows/release.yml','utf8');
  const onPush=release.split('\npermissions:')[0];
  assert.match(onPush,/push:\s+branches: \[main\]/);
  const ignored=onPush.split('paths-ignore:\n')[1].trimEnd().split('\n').map(row=>row.trim().slice(2));
  assert.deepEqual(ignored,documentationPaths);
  const pages=readFileSync('.github/workflows/pages.yml','utf8');
  assert.doesNotMatch(pages,/paths-ignore:|paths:/);
  const checks=readFileSync('.github/workflows/docs.yml','utf8');
  assert.match(checks,/pull_request.*node web\/docs\/releases.mjs "\$BASE_SHA"/);
  assert.match(checks,/else\s+node distribution\/package.mjs --check/);

  const dir=mkdtempSync(join(tmpdir(),'ctx-doc-filter-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-C',dir,'-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
    '-c','user.name=Test','-c','user.email=docs@example.invalid',...args],{encoding:'utf8'}).trim();
  function commit(...files){
    for(const file of files){
      mkdirSync(dirname(join(dir,file)),{recursive:true});
      writeFileSync(join(dir,file),file+'\n',{flag:'a'});
    }
    git('add','.');
    git('commit','-qm','fixture');
    return git('rev-parse','HEAD');
  }
  git('init','-q','-b','main');
  const start=commit('src/main.rs','manifest.json');
  assert.equal(documentationOnly(start,dir),false);
  const docs=commit('README.md','docs/readme/de.md','web/docs/build.mjs','web/docs/versions/1.2/docs/README.md');
  assert.equal(documentationOnly(start,dir),true);
  const mixed=commit('docs/get-started/README.md','src/main.rs');
  assert.equal(documentationOnly(docs,dir),false);
  const releaseCommit=commit('manifest.json','docs/releases.md');
  assert.equal(documentationOnly(mixed,dir),false);
  git('mv','src/main.rs','docs/retired.md');
  commit();
  assert.equal(documentationOnly(releaseCommit,dir),false);
});
