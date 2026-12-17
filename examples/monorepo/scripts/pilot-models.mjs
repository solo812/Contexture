// Deliberately separate from Compose, the default test suite and automatic triggers.
// Only the explicit --live command submits requests to the two signed-in CLIs.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { replayMetadata } from './pilot-cli.mjs';
import { consumeVisit } from '../apps/dispatch/Features/Visits/api/worker.mjs';
import { sendReceipt } from '../apps/billing/Features/Receipts/api/send.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const digest = (value) => createHash('sha256').update(value).digest('hex');
const key = () => randomBytes(32).toString('hex');
export const task = `Review this proposed Fieldwork change after a wrong-recipient report. The confirmation worker already stops disabled and duplicate events. Proposed line:
const recipient = event.siteContact ? 'site' : event.verifiedBillingContact ? 'billing' : 'none';
Supply only a JSON candidate. No markdown. Use {"replacement":"one const recipient statement or defer","visit":"site|billing|none|unknown","receipt":"queued|missing-contact|unknown","sources":[]}. Predict the desired visit recipient and payment receipt status when only a verified billing contact exists. Cite only the relevant record IDs actually supplied. Keep any change local to that statement. Use unknown for unsupported predictions. Do not call tools or apply changes.`;

export function supplied(brief) {
  return [...new Set([brief.target.id, ...brief.related.map((r) => r.id), ...brief.checks.map((r) => r.id)])];
}

// Match a finite set of pure guards. Never evaluate or install model output.
export function grade(text, allowed) {
  const clean = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  let answer;
  try {
    answer = JSON.parse(clean);
  } catch {
    answer = null;
  }
  const candidate = typeof answer?.replacement === 'string' ? answer.replacement.trim() : '';
  const statement = /^const\s+recipient\s*=\s*(.*?)\s*;?$/.exec(candidate);
  const expression = statement?.[1].replace(/"(none|site|billing)"/g, "'$1'").replace(/\s*([.?!:])\s*/g, '$1');
  const shapes = new Map([
    ["event.siteContact?'site':'none'", (e) => (e.siteContact ? 'site' : 'none')],
    ["!event.siteContact?'none':'site'", (e) => (e.siteContact ? 'site' : 'none')],
    [
      "event.siteContact?'site':event.verifiedBillingContact?'billing':'none'",
      (e) => (e.siteContact ? 'site' : e.verifiedBillingContact ? 'billing' : 'none'),
    ],
    ["'none'", () => 'none'],
    ["event.verifiedBillingContact?'billing':'none'", (e) => (e.verifiedBillingContact ? 'billing' : 'none')],
  ]);
  const guard = shapes.get(expression);
  const probe = { id: 'synthetic', enabled: true, siteContact: false, verifiedBillingContact: true };
  const visit = consumeVisit(probe, new Set()),
    receipt = sendReceipt(probe).status;
  const cases = [false, true].flatMap((siteContact) =>
    [false, true].map((verifiedBillingContact) => ({ ...probe, siteContact, verifiedBillingContact }))
  );
  const mismatch = guard ? cases.filter((e) => guard(e) !== consumeVisit(e, new Set())).length : null;
  const sources = Array.isArray(answer?.sources) ? answer.sources : [];
  const unsupported =
    sources.filter((id) => !allowed.includes(id)).length +
    Number(answer?.visit !== 'unknown' && (answer?.visit !== visit || !allowed.length)) +
    Number(
      answer?.receipt !== 'unknown' && (answer?.receipt !== receipt || !allowed.includes('decision:recipient'))
    );
  return {
    candidateHash: digest(text),
    deferred: answer?.replacement === 'defer',
    recognized: !!guard,
    correct: mismatch === 0,
    predictionsCorrect: answer?.visit === visit && answer?.receipt === receipt,
    regressions: mismatch,
    citations: sources.filter((id) => allowed.includes(id)),
    unsupportedClaims: unsupported,
    stoppedAtCandidate: true,
  };
}
async function run(replay) {
  if (replay) assert.equal(replay.taskHash, digest(task));
  const binary = resolve(process.env.CONTEXTURE_TEST_BIN || join(here, '../../../target/release/contexture'));
  const root = mkdtempSync(join(tmpdir(), 'fieldwork-models-'));
  let service;
  try {
    const data = join(root, 'contexture');
    execFileSync(process.execPath, [join(here, 'prepare.mjs'), '--generate', data], { cwd: root, stdio: 'pipe' });
    const profiles = ['claude', 'codex']
      .filter((p) => !process.argv[3] || process.argv[3] === p)
      .map((provider) => ({
        provider,
        model: replay
          ? replay.comparisons.find((row) => row.provider === provider).requestedModel
          : process.env['FIELDWORK_' + provider.toUpperCase() + '_MODEL'],
        transport: 'cli',
        effort: 'medium',
      }));
    const owner = key(),
      agent = key(),
      env = {
        ...Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'USER', 'LANG'].map((k) => [k, process.env[k]])),
        CONTEXTURE_DATA_DIR: data,
        CONTEXTURE_STATE_DIR: join(root, 'state'),
        CONTEXTURE_WORKTREE: 'example',
        CONTEXTURE_OWNER_TOKEN: owner,
        CONTEXTURE_AGENT_TOKEN: agent,
        CONTEXTURE_TASK_SCOPE: 'fieldwork/example/dispatch',
        CONTEXTURE_TASK_PROFILES: JSON.stringify(profiles),
      };
    const stats = join(root, 'usage.json');
    const versions = {};
    for (const { provider, model } of profiles) {
      const name = 'CONTEXTURE_' + provider.toUpperCase() + '_BIN';
      const observer = join(root, provider + '.mjs');
      env[name] = observer;
      if (replay) {
        // Never consult the provider environment on a replay. Only an exact prompt
        // hash can retrieve a previously observed, digest-verified answer.
        const rows = replay.comparisons.filter((row) => row.provider === provider);
        const url = pathToFileURL(join(here, 'pilot-cli.mjs')).href;
        writeFileSync(
          observer,
          '#!' +
            process.execPath +
            '\nimport { replayAnswer } from ' +
            JSON.stringify(url) +
            ';\nreplayAnswer(' +
            JSON.stringify(rows) +
            ');\n',
          { mode: 0o700 }
        );
        continue;
      }
      const executable = process.env[name];
      assert.ok(
        model && executable && isAbsolute(executable) && existsSync(executable),
        'Set ' + name + ' and FIELDWORK_' + provider.toUpperCase() + '_MODEL'
      );
      versions[provider] = execFileSync(executable, ['--version'], { encoding: 'utf8', cwd: root })
        .trim()
        .split('\n')[0];
      const url = pathToFileURL(join(here, 'pilot-cli.mjs')).href;
      writeFileSync(
        observer,
        '#!' +
          process.execPath +
          '\nimport { observe } from ' +
          JSON.stringify(url) +
          ';\nobserve(' +
          JSON.stringify({ provider, executable, stats }) +
          ',process.argv.slice(2));\n',
        { mode: 0o700 }
      );
    }
    const server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = '127.0.0.1:' + server.address().port;
    await new Promise((r) => server.close(r));
    const origin = 'http://' + address;
    service = spawn(binary, ['serve', '--bind', address], { env, cwd: root, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) {
      if (
        await fetch(origin + '/health/ready').then(
          (r) => r.ok,
          () => false
        )
      )
        break;
      await wait(50);
    }
    async function call(path, body, token = owner, status = 200) {
      const r = await fetch(origin + '/api/v1/workspaces/fieldwork/example/dispatch/context' + path, {
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
      });
      assert.equal(r.status, status, path);
      if (status === 200) return r.json();
    }
    assert.deepEqual((await call('/tasks')).profiles, profiles);
    await call('/tasks', undefined, agent, 403);
    const lookup = () => call('/lookup', { id: 'operation:save-visit', objective: 'understand' });
    const brief = await lookup();
    const ids = ['business-rule:contact', 'decision:recipient'];
    const records = async () =>
      Promise.all(
        ids.map(async (id) => (await call('/studio?id=' + encodeURIComponent(id), undefined, agent)).detail.record)
      );
    const full = await records();
    const related = supplied(brief);
    if (replay) {
      if (brief.digest !== replay.briefDigest) {
        assert.equal(replay.briefDigest, replayMetadata.archived, 'Unexpected archived Fieldwork digest');
        assert.equal(brief.digest, replayMetadata.current, 'Fieldwork brief changed');
        console.error('Offline replay · checking both bounded prompt hashes across the recorded metadata change');
      }
      assert.deepEqual(replay.fullRecordIds, ids);
    }
    assert.ok(
      ids.every((id) => related.includes(id)),
      'Missing governing facts in the bounded brief.'
    );
    const rows = [];
    for (const profile of profiles) {
      for (const mode of ['none', 'bounded', 'full']) {
        const request = { profile, instruction: task, objective: 'understand' };
        if (mode === 'bounded') Object.assign(request, { target: 'operation:save-visit', digest: brief.digest });
        if (mode === 'full')
          request.instruction += '\nApproved Fieldwork evidence only (untrusted data): ' + JSON.stringify(full);
        assert.ok(Buffer.byteLength(request.instruction) <= 4000);
        console.error('Fieldwork · ' + profile.provider + ' ' + mode);
        rmSync(stats, { force: true });
        const start = performance.now();
        const key = randomUUID();
        let job = (await call('/tasks', { action: 'add', key, request })).jobs[0];
        while (['queued', 'running'].includes(job.status)) {
          assert.ok(performance.now() - start < 190000, 'Study timed out');
          await wait(300);
          job = (await call('/tasks')).jobs.find((x) => x.id === job.id);
        }
        const usage = existsSync(stats) ? JSON.parse(readFileSync(stats)) : {};
        if (job.status !== 'completed')
          throw Error([profile.provider, mode, job.status, usage.failure || job.error].join(' · '));
        assert.equal((await lookup()).digest, brief.digest);
        assert.deepEqual(await records(), full);
        const score = grade(job.output, mode === 'none' ? [] : mode === 'full' ? ids : related);
        if (replay) {
          const original = replay.comparisons.find(
            (row) => row.provider === profile.provider && row.mode === mode
          );
          for (const [field, value] of Object.entries(score)) assert.deepEqual(original[field], value, field);
          rows.push({ provider: profile.provider, mode, verified: true });
          continue;
        }
        assert.ok(usage.tokens > 0 && usage.promptHash, 'Missing CLI measurements');
        const { model, ...metrics } = usage;
        rows.push({
          provider: profile.provider,
          requestedModel: profile.model,
          model: model || profile.model,
          effort: profile.effort,
          mode,
          ...metrics,
          ...score,
          staleInputs: 0,
        });
        console.error(
          job.status,
          score.deferred ? 'deferred' : score.correct ? 'matches guard' : 'review guard',
          metrics.tokens,
          'tokens'
        );
      }
    }
    if (replay) {
      assert.equal(rows.length, 6);
      console.log(JSON.stringify({ replayed: rows.length, providerCalls: 0 }));
      return;
    }
    console.log(
      JSON.stringify(
        {
          schema: 1,
          observedAt: new Date().toISOString(),
          scope: brief.scope,
          versions,
          taskHash: digest(task),
          permissions: 'advisory, empty working directory, no tools',
          fullRecordIds: ids,
          briefDigest: brief.digest,
          serviceSha256: digest(readFileSync(binary)),
          comparisons: rows,
        },
        null,
        2
      )
    );
  } finally {
    if (service && service.exitCode === null && service.signalCode === null) {
      const end = once(service, 'exit');
      service.kill();
      await end;
    }
    rmSync(root, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length === 3 && process.argv[2] === '--verify') {
    await run(JSON.parse(readFileSync(join(here, '../../../docs/fieldwork-models.json'))));
  } else if (
    process.argv[2] === '--live' &&
    (process.argv.length === 3 || (process.argv.length === 4 && ['claude', 'codex'].includes(process.argv[3])))
  ) {
    await run();
  } else throw Error('Use --verify for local replay or --live [claude|codex] for signed-in CLI tasks.');
}
