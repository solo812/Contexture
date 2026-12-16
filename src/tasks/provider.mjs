// Embedded by the Rust service. No URL, headers or command from a workspace.
import { stdin } from 'node:process';
let input = '';
for await (const chunk of stdin) input += chunk;
const {
  profile: { provider, model, effort },
  prompt,
} = JSON.parse(input);
const claude = provider === 'claude';
const key = process.env.PROVIDER_KEY;
const url = claude ? 'https://api.anthropic.com/v1/messages' : 'https://api.openai.com/v1/responses';
const headers = claude
  ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
  : { Authorization: 'Bearer ' + key };
const body = claude
  ? { model, output_config: { effort }, max_tokens: 4096, messages: [{ role: 'user', content: prompt }] }
  : { model, reasoning: { effort }, store: false, max_output_tokens: 4096, input: prompt };
const result = await fetch(url, {
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(165000),
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
if (!result.ok) process.exit(1);
let size = 0;
const bytes = [];
for await (const chunk of result.body) {
  size += chunk.length;
  if (size > 1048576) process.exit(1);
  bytes.push(chunk);
}
const payload = JSON.parse(Buffer.concat(bytes).toString('utf8'));
if (claude ? payload.stop_reason !== 'end_turn' : payload.status !== 'completed') process.exit(1);
const blocks = claude ? payload.content : payload.output.flatMap((row) => row.content ?? []);
const text = blocks
  .filter((b) => b.type === (claude ? 'text' : 'output_text'))
  .map((b) => b.text)
  .join('\n');
if (!text || text.includes(key)) process.exit(1);
process.stdout.write(text);
