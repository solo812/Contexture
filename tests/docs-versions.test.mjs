import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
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

test('one main workflow deploys the tested site after both checks, with read-only PRs',()=>{
  const workflows='.github/workflows';
  const read=name=>readFileSync(join(workflows,name),'utf8');
  const release=read('release.yml'), checks=read('docs.yml');
  const publishers=readdirSync(workflows).filter(name=>/\.ya?ml$/.test(name)&&read(name).includes('actions/deploy-pages@'));
  assert.deepEqual(publishers,['release.yml']);
  assert.match(release,/push:\s+branches: \[main\]/);
  assert.match(release,/workflow_dispatch:/);
  assert.doesNotMatch(release,/paths-ignore:|paths:|pull_request:/);
  assert.match(release,/queue: max/);
  assert.match(release,/checks:[\s\S]*uses: \.\/.github\/workflows\/docs.yml/);
  const pages=release.split('\n  pages:')[1].split('\n  images:')[0];
  assert.match(pages,/needs: checks/);
  assert.match(pages,/github.repository == 'solo812\/Contexture' && github.ref == 'refs\/heads\/main'/);
  assert.match(pages,/pages: write\s+id-token: write/);
  assert.match(pages,/name: github-pages[\s\S]*actions\/deploy-pages@/);
  assert.doesNotMatch(pages,/checkout@|packages: write|contents: write/);
  assert.match(checks,/pull_request:\s+workflow_call:/);
  assert.match(checks,/^  verify:/m);
  assert.match(checks,/^  rust:/m);
  assert.doesNotMatch(checks,/pages: write|id-token: write|contents: write|packages: write/);
  assert.match(checks,/CONTEXTURE_PLAYWRIGHT_MODULE[\s\S]*tests\/project.test.mjs[\s\S]*github.event_name != 'pull_request'\s+uses: actions\/upload-pages-artifact@[a-f0-9]{40}[^\n]*\s+with:\s+path: target\/docs\s+rust:/);
});

test('only software pushes can start image builds and publish packages',()=>{
  const release=readFileSync('.github/workflows/release.yml','utf8');
  const checks=readFileSync('.github/workflows/docs.yml','utf8');
  assert.match(checks,/workflow_dispatch \]\] \|\| node web\/docs\/releases.mjs/);
  assert.match(checks,/documentation=true[\s\S]*else\s+node distribution\/package.mjs --check\s+echo "documentation=false"/);
  assert.match(checks,/jobs.verify.outputs.documentation/);
  assert.match(checks,/steps.scope.outputs.documentation/);
  assert.match(release,/images:\s+needs: checks\s+if: .*github.event_name == 'push' && needs.checks.outputs.documentation == 'false'/);
  assert.match(release,/publish:\s+if: [^\n]+\s+needs: images\s+environment: release/);
});

test('one change classifier handles documentation, mixed edits and renames',async t=>{
  const {documentationOnly}=await import('../web/docs/releases.mjs');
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
  const guide='contexture/products/contexture/';
  const saveIndex=fields=>{
    mkdirSync(join(dir,guide),{recursive:true});
    writeFileSync(join(dir,guide,'index.json'),JSON.stringify(fields));
  };
  saveIndex({fingerprint:'a'});
  const start=commit('src/main.rs','manifest.json');
  assert.equal(documentationOnly('',dir),false);
  assert.equal(documentationOnly(start,dir),false);
  const docs=commit('README.md','docs/readme/de.md','web/docs/build.mjs','web/docs/versions/1.2/docs/README.md',guide+'trace-work.json');
  assert.equal(documentationOnly(start,dir),true);
  const queue=commit(guide+'trace-work.json');
  assert.equal(documentationOnly(docs,dir),false);
  saveIndex({fingerprint:'b'});
  const theme=commit('web/src/theme.css',guide+'frontend.json',guide+'trace-work.json');
  assert.equal(documentationOnly(queue,dir),true);
  // Anything in the index besides its fingerprint is not documentation.
  saveIndex({fingerprint:'c',products:['other']});
  commit('tests/project.test.mjs',guide+'tests.json');
  assert.equal(documentationOnly(theme,dir),false);
  const mixed=commit('docs/get-started/README.md','src/main.rs');
  assert.equal(documentationOnly('HEAD^',dir),false);
  const releaseCommit=commit('manifest.json','docs/releases.md');
  assert.equal(documentationOnly(mixed,dir),false);
  git('mv','src/main.rs','docs/retired.md');
  commit();
  assert.equal(documentationOnly(releaseCommit,dir),false);
});
