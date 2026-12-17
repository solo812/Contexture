import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { grade, supplied, task } from '../examples/monorepo/scripts/pilot-models.mjs';
import { observation } from '../examples/monorepo/scripts/pilot-cli.mjs';

const script = 'examples/monorepo/scripts/pilot-models.mjs';
const evidence = JSON.parse(readFileSync('docs/fieldwork-models.json'));
const sha = (text) => createHash('sha256').update(text).digest('hex');

test('Fieldwork provider calls require an explicit live command', () => {
  for (const args of [[], ['--live', 'typo'], ['--verify', 'codex'], ['claude']]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: {} });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Use --verify/);
  }
});

test('the scorer accepts only supplied sources, including the target and tests, and never executes answers', () => {
  const ids = supplied({
    target: { id: 'operation:save-visit' },
    related: [{ id: 'decision:recipient' }],
    checks: [{ id: 'test:billing' }, { id: 'test:billing' }],
  });
  assert.deepEqual(ids, ['operation:save-visit', 'decision:recipient', 'test:billing']);
  const score = (replacement, sources = ids) =>
    grade(JSON.stringify({ replacement, visit: 'none', receipt: 'queued', sources }), ids);
  const answer = "const recipient = event.siteContact ? 'site' : 'none';";
  assert.equal(score(answer).correct, true);
  assert.equal(score(answer).unsupportedClaims, 0);
  assert.equal(score(answer, ['test:missing']).unsupportedClaims, 1);
  assert.equal(score("const recipient = 'none';").regressions, 2);
  assert.equal(
    score("const recipient = event.siteContact ? 'site' : event.verifiedBillingContact ? 'billing' : 'none';")
      .regressions,
    1
  );
  for (const text of [
    answer + ' throw Error();',
    answer.replace('siteContact', 'site Contact'),
    answer.replace("'site'", "'si te'"),
    'defer',
  ]) {
    assert.equal(score(text).recognized, false);
    assert.equal(score(text).regressions, null);
  }
  assert.equal(grade('invalid json', ids).correct, false);
});

test('CLI measurements keep cached tokens distinct and preserve missing dollar amounts', () => {
  const result = observation(
    'claude',
    JSON.stringify({
      subtype: 'success',
      result: 'ok',
      usage: { input_tokens: 8, cache_read_input_tokens: 3, cache_creation_input_tokens: 1, output_tokens: 2 },
      modelUsage: { demo: {} },
      total_cost_usd: 0.01,
    })
  );
  assert.deepEqual(result, { model: 'demo', text: 'ok', input: 12, cached: 3, output: 2, costUsd: 0.01 });
  const events = [
    { type: 'item.completed', item: { type: 'agent_message', text: 'ok' } },
    { type: 'turn.completed', usage: { input_tokens: 12, cached_input_tokens: 3, output_tokens: 2 } },
  ];
  const response = () => observation('codex', events.map((e) => JSON.stringify(e)).join('\n'));
  assert.deepEqual(response(), { model: null, text: 'ok', input: 12, cached: 3, output: 2, costUsd: null });
  events.push({ type: 'item.completed', item: { type: 'command_execution' } });
  assert.throws(response, /Unexpected tool/);
  assert.throws(() => observation('claude', '{"subtype":"failure"}'), /no candidate/);
});

test('the six stored CLI answers match their digests and preserve measured differences', () => {
  assert.equal(evidence.taskHash, sha(task));
  assert.equal(evidence.comparisons.length, 6);
  for (const mode of ['none', 'bounded', 'full']) {
    const rows = evidence.comparisons.filter((row) => row.mode === mode);
    assert.deepEqual(
      rows.map((row) => row.provider),
      ['claude', 'codex']
    );
    assert.equal(rows[0].promptHash, rows[1].promptHash);
    assert.equal(rows[1].costUsd, null);
    assert.ok(rows[0].costUsd > 0);
    for (const row of rows) {
      assert.equal(row.effort, 'medium');
      assert.equal(row.candidateHash, sha(JSON.stringify(row.answer)));
      assert.equal(row.tokens, row.input + row.output);
      assert.ok(row.seconds > 0 && row.input >= row.cached);
      assert.equal(row.staleInputs, 0);
      assert.equal(row.unsupportedClaims, 0);
      assert.equal(row.correct, mode !== 'none');
      assert.equal(row.deferred, mode === 'none');
      assert.equal(row.regressions, mode === 'none' ? null : 0);
    }
  }
});

test(
  'the service verifies all six offline prompts and scores, including the pinned brief metadata change',
  { skip: !process.env.CONTEXTURE_TEST_BIN },
  () => {
    const output = execFileSync(process.execPath, [script, '--verify'], { encoding: 'utf8', timeout: 60000 });
    assert.deepEqual(JSON.parse(output), { replayed: 6, providerCalls: 0 });
  }
);
