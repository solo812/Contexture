// Create a private rehearsal plan from the exact Fieldwork source. No external calls or approvals.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plan } from '../../../tools/pilot.mjs';
import { revision } from './build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const tasks = {
  dispatcher: 'Save a visit with no site contact. Explain what was saved and who got a confirmation.',
  support: 'Investigate the warning from the app, file a report and return to the action that prompted it.',
  owner: 'Find the two contact rules and explain which recipient change you would approve and where.',
  developer: 'Trace the visit warning to the worker line. Identify a caller that a shared change would endanger.',
  qa: 'Determine whether this build has a verified warning and whether worker timeout recovery is covered.',
  writer: 'Prepare an internal guide for a dispatcher and preview its steps. Leave it unpublished.',
  maintainer: 'Find both callers of the shared notification policy and explain how to check each after a change.',
};

export function createStudy(parent) {
  const report = JSON.parse(readFileSync(join(here, '../../../docs/fieldwork-pilot.json')));
  assert.equal(report.healthyBuild, revision(dirname(here)), 'Recheck the current Fieldwork build');
  const workbook = readFileSync(join(here, 'pilot-trace-dispatch.xlsx'));
  assert.equal(
    createHash('sha256').update(workbook).digest('hex'),
    report.trace.workbook.xlsx,
    'Recheck the source'
  );
  const snapshot = execFileSync('python3', [join(here, 'pilot-trace-workbook.py'), '--snapshot']);
  const dir = mkdtempSync(join(resolve(parent), 'fieldwork-study-'));
  const source = join(dir, 'source.json');
  writeFileSync(source, snapshot, { flag: 'wx', mode: 0o600 });
  const result = plan(source);
  assert.equal(result.snapshot.revision, report.trace.workbook.xlsx);
  assert.equal(result.rows.length, 16);
  result.scope = report.workflows.scope;
  result.sourceOnlyScope = report.workflows.sourceOnly.scope;
  result.study.searches = report.searches;
  result.study.build = report.healthyBuild;
  result.study.people = Object.entries(tasks).flatMap(([persona, task]) =>
    Array.from({ length: result.study.targets.people }, (_, i) => ({
      person: persona + '-' + (i + 1),
      persona,
      task,
      human: null,
      unfamiliar: null,
      seconds: null,
      wrongTurns: null,
      recovery: '',
      unassisted: null,
      correct: null,
      mistookApprovalForRelease: null,
      seeded: [],
      artifact: '',
    }))
  );
  const file = join(dir, 'pilot.json');
  writeFileSync(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3)
    throw Error('Supply an existing private parent directory for a new Fieldwork study.');
  console.log(createStudy(process.argv[2]));
}
