// An opt-in observer for the Fieldwork experiment. Forward the task worker's
// restrictions unmodified and retain only CLI usage fields and the final answer.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function observation(provider, stdout) {
  if (provider === 'claude') {
    const result = JSON.parse(stdout);
    if (result.is_error || result.subtype !== 'success') throw Error('Claude returned no candidate');
    const u = result.usage;
    const models = Object.keys(result.modelUsage || {});
    return {
      text: result.result,
      model: models.length === 1 ? models[0] : null,
      input: u.input_tokens + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
      cached: u.cache_read_input_tokens || 0,
      output: u.output_tokens,
      costUsd: result.total_cost_usd ?? null,
    };
  }
  const events = stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const items = events.filter((e) => e.type === 'item.completed').map((e) => e.item);
  if (items.some((i) => !['agent_message', 'reasoning', 'plan'].includes(i.type)))
    throw Error('Unexpected tool use');
  const text = items.findLast((i) => i.type === 'agent_message')?.text;
  const usage = events.findLast((e) => e.type === 'turn.completed')?.usage;
  if (!text || !usage) throw Error('Codex returned no completed turn');
  return {
    text,
    model: null,
    input: usage.input_tokens,
    cached: usage.cached_input_tokens,
    output: usage.output_tokens,
    costUsd: null,
  };
}

// Only the offline, synthetic experiment uses this compatibility pair. No live
// prompt, saved answer, receipt, service validation or historical metric changes.
export const replayMetadata = Object.freeze({
  archived: '84b4c608e219bcada1473e8bc97d0ae9cef8d4aa45ae0dcb8113224bb5c32723',
  current: '845d67900bc54e3eca64e50997db11cc33ded8e4e8108cc354ca5ecfb780684d',
  boundedPrompt: '987b9b533f3c4861fb7ecd8abaac2b531264cfed5b40760e06910bda69f05cc8',
});

export function replayAnswer(rows) {
  const prompt = readFileSync(0);
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  const digest = sha(prompt);
  let row = rows.find((r) => r.promptHash === digest && r.promptBytes === prompt.length);
  if (!row && digest === replayMetadata.boundedPrompt) {
    const parts = prompt.toString().split('"digest":"' + replayMetadata.current + '"');
    if (parts.length !== 2) throw Error('Unexpected Fieldwork digest count');
    const archived = sha(parts.join('"digest":"' + replayMetadata.archived + '"'));
    row = rows.find(r => r.mode === 'bounded' && r.promptBytes === prompt.length && r.promptHash === archived);
  }
  if (!row) throw Error('Unknown Fieldwork prompt');
  const text = JSON.stringify(row.answer);
  if (createHash('sha256').update(text).digest('hex') !== row.candidateHash) throw Error('Candidate changed');
  process.stdout.write(text);
}

export function observe({ provider, executable, stats }, args) {
  const prompt = readFileSync(0, 'utf8');
  const t = performance.now();
  let category = 'invocation';
  try {
    if (provider === 'codex') {
      if (args[0] !== 'exec' || args.at(-1) !== '-' || !args.includes('read-only')) throw Error();
      args.splice(-1, 0, '--json');
    } else {
      const pos = args.indexOf('--output-format');
      if (pos < 0 || args[pos + 1] !== 'text' || args[args.indexOf('--tools') + 1] !== '') throw Error();
      args[pos + 1] = 'json';
    }
    const p = spawnSync(executable, args, {
      input: prompt,
      encoding: 'utf8',
      timeout: 160000,
      maxBuffer: 2097152,
    });
    if (p.status !== 0) {
      const diagnosis = String(p.stderr) + ' ' + String(p.stdout);
      category =
        [
          'model',
          'authentication',
          'unknown feature',
          'unexpected argument',
          'rate limit',
          'network',
          'usage limit',
        ].find((key) => diagnosis.toLowerCase().includes(key)) || 'provider';
      throw Error();
    }
    category = 'unconfirmed response format';
    const { text, ...usage } = observation(provider, p.stdout);
    if (!text || ![usage.input, usage.output].every(Number.isInteger)) throw Error();
    const details = {
      ...usage,
      promptBytes: Buffer.byteLength(prompt),
      seconds: Math.round(performance.now() - t) / 1000,
      tokens: usage.input + usage.output,
      promptHash: createHash('sha256').update(prompt).digest('hex'),
    };
    writeFileSync(stats, JSON.stringify(details), { mode: 0o600 });
    process.stdout.write(text);
  } catch {
    writeFileSync(stats, JSON.stringify({ failure: category }), { mode: 0o600 });
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  throw Error('Run pilot-models.mjs to start the study.');
