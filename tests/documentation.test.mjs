import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {guideFiles,syncGuidePages} from '../tools/guide-pages.mjs';

const read = (file) => readFileSync(file, 'utf8');
const children = (path) => readdirSync(path, { withFileTypes: true });

test('offline guides must match the manual, current checks and exact example bytes', t => {
  syncGuidePages();
  const folder=mkdtempSync(join(tmpdir(),'contexture-guides-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  mkdirSync(join(folder,'docs'));
  assert.throws(()=>syncGuidePages({folder}),/Outdated or missing/);
  syncGuidePages({folder,write:true});
  for(const path of guideFiles){
    const html=read(path);
    assert.equal(read(join(folder,path)),html);
    assert.ok(html.includes('aria-current="page"'));
    const samples=[...html.matchAll(/<details>.*?<pre><code>([^<]*)<\/code><\/pre>.*?class="hash">([\da-f]{64})</gs)];
    assert.ok(samples.length>=3);
    for(const [,source,digest] of samples)assert.equal(createHash('sha256').update(source).digest('hex'),digest);
  }
  const manual=read('contexture-developer-guide.md').replace('Find the overlap','How to find the overlap');
  assert.throws(()=>syncGuidePages({folder,manual}),/merge-review.html/);
  writeFileSync(join(folder,guideFiles[0]),'old page');
  assert.throws(()=>syncGuidePages({folder}),/file-fingerprints.html/);
});
function manuals(folder) {
  return children(folder).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory() && !['node_modules','.lab'].includes(entry.name)) return manuals(path);
    return entry.name.endsWith('.md') ? [path] : [];
  });
}
function anchors(path) {
  const ids = new Set();
  for (const [, heading] of read(path).matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const id = heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-');
    let slug = id;
    for (let n = 1; ids.has(slug); n++) slug = id + '-' + n;
    ids.add(slug);
  }
  return ids;
}

test('maintained manuals link to existing files and Markdown headings', () => {
  const files = [
    ...children('.')
      .filter((e) => e.isFile() && e.name.endsWith('.md'))
      .map((e) => e.name),
    ...['docs', 'plugins', 'examples', 'design'].flatMap(manuals),
  ];
  const bad = [];
  for (const file of files) {
    const text = read(file).replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
    for (const [, target] of text.matchAll(/\]\(([^)\n]+)\)/g)) {
      if (/^[a-z][\w.-]*:/i.test(target)) continue;
      const [raw, hash] = target.split('#');
      const path = raw ? resolve(dirname(file), decodeURIComponent(raw.split('?')[0])) : resolve(file);
      if (
        relative('.', path).startsWith('..') ||
        !existsSync(path) ||
        (hash && path.endsWith('.md') && !anchors(path).has(decodeURIComponent(hash)))
      )
        bad.push(file + ' → ' + target);
    }
  }
  assert.deepEqual(bad, []);
});

test('every product scenario, workbook workflow and redesign criterion has a verification entry', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const rows = (file, prefix) =>
    [...read(file).matchAll(new RegExp('^\\| ' + prefix + '-(\\d+) \\|', 'gm'))].map((m) => Number(m[1]));
  assert.deepEqual(rows('docs/acceptance-catalog.md', 'CTX'), ids(130));
  assert.deepEqual(rows('docs/workbook-parity-matrix.md', 'WB'), ids(14));
  const assigned = [];
  for (const line of read('docs/verification-plan.md')
    .split('\n')
    .filter((l) => l.startsWith('| ['))) {
    for (const [, a, b] of line.matchAll(/CTX-(\d+)(?:–(\d+))?/g)) {
      for (let i = Number(a); i <= Number(b ?? a); i++) assigned.push(i);
    }
  }
  assert.deepEqual(
    assigned.sort((a, b) => a - b),
    ids(130)
  );
  const handoff = read('contexture_redesign.md');
  const checks = [...handoff.matchAll(/^- \*\*(P\d{2}\.\d+)\*\*/gm)].map((m) => m[1]);
  const evidence = [...handoff.matchAll(/^\| (P\d{2}\.\d+) \| (?:Pass|Partial|Fail|Unrun) \| .+ \|$/gm)].map(
    (m) => m[1]
  );
  assert.equal(new Set(checks).size, 49);
  assert.deepEqual(evidence, checks);
});

test('each runnable sample contains two independent products and uses the current data model', () => {
  assert.deepEqual(
    children('examples')
      .filter((e) => e.isDirectory())
      .map((e) => e.name).sort(),
    ['monorepo','real-estate']
  );
  for(const dir of ['monorepo','real-estate']){
    const root=join('examples',dir);
    assert.ok(existsSync(join(root,'compose.yaml')));
    const data=JSON.parse(read(join(root,'contexture/manifest.json')));
    assert.equal(data.schemaVersion,JSON.parse(read('manifest.json')).version);
    assert.equal(data.products.length,2);
    for(const product of data.products)
      for(const scope of data.roots[product])assert.ok(existsSync(join(root,scope)));
  }
  const root = 'examples/monorepo';
  assert.ok(existsSync(join(root, 'compose.yaml')));
  const manifest = JSON.parse(read(join(root, 'contexture/manifest.json')));
  assert.deepEqual(manifest.products, ['dispatch', 'billing']);
  for (const product of manifest.products) {
    assert.deepEqual(manifest.roots[product], ['apps/' + product, 'packages/notifications']);
  }
});

test('the Fieldwork pilot report describes the checked-in application and a completed rollback', async () => {
  const { revision } = await import('../examples/monorepo/scripts/build.mjs');
  const raw = read('docs/fieldwork-pilot.json');
  assert.doesNotMatch(raw, /SV-10482|Bearer |\/Users\/|\/private\/tmp\/|\/keys\//);
  const report = JSON.parse(raw);
  assert.equal(
    report.healthyBuild,
    revision(resolve('examples/monorepo')),
    'Refresh the Fieldwork pilot evidence'
  );
  assert.equal(report.healthyBuild, report.release.revision);
  assert.notEqual(report.faultyBuild, report.release.revision);
  assert.ok(report.control.observations.every((row) => row.status === 'passed'));
  assert.equal(
    report.control.fingerprint,
    report.trace.products.find((p) => p.product === 'dispatch').fingerprint
  );
  assert.equal(report.trace.traces.sequentialMatch, true);
  assert.equal(report.guides.withdrawalBlockedDownload, true);
  const {
    workflows,
    accounts,
    trace: { workbook },
    workflowRestore,
    searches,
  } = report;
  assert.equal(accounts.distinct, 9);
  assert.deepEqual(report.accountSwitch, {
    ownerSearch: true,
    backDenied: true,
    readerSearch: true,
    restrictedResponses: 0,
    storageClean: true,
  });
  for (const role of ['reader', 'reporter']) {
    assert.deepEqual(accounts.directory[role], ['dispatch']);
    assert.ok(report.denials.some((r) => r.role === role && r.product === 'billing' && r.status === 404));
    assert.ok(report.denials.some((r) => r.role === role && r.path === '/studio' && r.status === 403));
  }
  assert.deepEqual(report.inbox.roles, ['owner', 'reporter']);
  assert.equal(report.reporterVerifiedInBrowser, true);
  assert.deepEqual(report.restore, {
    exactJournal: true,
    emptyDestination: true,
    reporterReentry: true,
    readerReentry: true,
  });
  assert.equal(searches.length, 20);
  assert.equal(new Set(searches.map((s) => s.product + '/' + s.q)).size, 20);
  assert.ok(searches.every((s) => s.rank >= 1 && s.rank <= (s.exact ? 1 : 5)));
  assert.equal(workbook.rejected.length, 8);
  assert.equal(workbook.cells.length, 103);
  assert.equal(workbook.cells.filter((c) => c.outside).length, 12);
  assert.equal(workbook.ownerExceptionsApproved, 0);
  assert.equal(workbook.accountCheck.unchanged, true);
  assert.equal(workbook.xlsx, workflows.xlsx);
  assert.equal(workflows.automated, true);
  assert.equal(workflows.sourceOnly.unchanged, true);
  assert.equal(workflows.sourceOnly.scope, 'fieldwork/example/billing');
  assert.equal(workflows.ids.length, 14);
  assert.equal(workflowRestore.emptyDestination, true);
  assert.equal(workflowRestore.restoredReaderLinks, 14);
  assert.deepEqual(workflowRestore.scope, { repo: 'fieldwork', worktree: 'example', product: 'dispatch' });
  assert.deepEqual(Object.keys(workflows.workflow), Object.keys(workbook.counts));
  for (const row of Object.values(workflows.workflow)) {
    assert.equal(row.owner.digest, row.reader.digest);
    assert.equal(row.owner.version, row.reader.version);
    assert.ok(workflows.idVersions[row.id] >= row.owner.version);
    assert.match(row.reader.rendered, /^[a-f0-9]{64}$/);
  }
  assert.ok(report.failedMerge.postMerge.some((row) => row.status === 'failed'));
  assert.ok(report.release.postMerge.every((row) => row.status === 'passed'));
  assert.equal(report.acceptedViews.state, 'accepted');
  assert.equal(report.reopenedViews.state, 'reopened');
  assert.ok(report.acceptedViews.timeoutGapPreserved && report.reopenedViews.timeoutGapPreserved);
  assert.equal(report.release.work, 'Open');
  assert.deepEqual(report.before, report.rollback);
  assert.deepEqual(report.deployed, report.placement);
  assert.equal(report.logSentinelsAbsent, true);
});
