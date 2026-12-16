// Read the live roadmap on demand. Never edit the ledger, run a phase or contact a host.
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const source = read('../../contexture_redesign.md');
const { screens } = JSON.parse(read('snapshot/inventory.json'));
const [request, flag, ...rest] = process.argv.slice(2);
const ledger = source.split('## Delivery ledger\n')[1].split('\n## ')[0];
const entries = [...ledger.matchAll(/^\| \[(P\d\d)\]\(#p\d\d\) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(
  ([, id, goal, requires, status]) => ({ id, goal, requires, status }),
);
const entry = entries.find((row) => row.id === request?.toUpperCase());
if (!entry || (flag && flag !== '--json') || rest.length) {
  console.error(
    'Usage  node design/atlas/phase.mjs P01 [--json]\nAvailable phases  ' +
      entries.map((e) => e.id).join(', '),
  );
  process.exit(1);
}
const { id, goal, requires, status } = entry;
const phase = source
  .split('\n### ' + id + '\n')[1]
  ?.split(/\n##+ /)[0]
  .trim();
if (!phase) throw Error('Missing phase body for ' + id);
const acceptance = Object.fromEntries(
  [...phase.matchAll(/^- \*\*(P\d\d\.\d+)\*\* (.+)$/gm)].map(([, key, value]) => [key, value]),
);
const range = requires.match(/^(P\d\d)[–-](P\d\d)$/);
const dependencies = entries
  .filter((row) =>
    range ? row.id >= range[1] && row.id <= range[2] : requires.split(/,\s*/).includes(row.id),
  )
  .map(({ id, status }) => ({ id, status }));
const views = screens
  .filter((screen) => screen.phase === id)
  .map((screen) => ({
    ...screen,
    image: 'design/atlas/snapshot/screens/' + screen.id + '.png',
    start: 'design/atlas/snapshot/Contexture.html#' + screen.route,
  }));
const history = source
  .split('\n## Handoff log\n')[1]
  .split(/\n(?=### )/)
  .filter((s) => s.startsWith('### ' + id + ' '));
const last = history.at(-1)?.trim();
const gates = source.split('\n## Shared exit gates\n')[1].split('\n### ')[0].trim();
if (!views.length || !Object.keys(acceptance).length) throw Error('Incomplete design handoff for ' + id);
const prompt =
  '$contexture:deliver-redesign Implement ' +
  id +
  ' from contexture_redesign.md in the Contexture software checkout. Check AGENTS.md, dependencies and previous evidence. Deliver the full journey, verify each acceptance ID and update the guide and handoff.';
if (flag === '--json') {
  console.log(
    JSON.stringify(
      { ...entry, dependencies, phase, acceptance, screens: views, last, gates, prompt },
      null,
      2,
    ),
  );
} else {
  console.log('# ' + id + ' · ' + goal + ' · ' + status);
  console.log('Requires ' + (dependencies.map((d) => d.id + ' (' + d.status + ')').join(', ') || requires));
  console.log('\n' + phase + '\n\n## Design examples\n');
  for (const { title, image, start, actions, caption } of views) {
    console.log('- [' + title + '](' + image + ') · [Open starting view](' + start + ')');
    if (caption || actions)
      console.log(
        '  ' +
          (caption ||
            actions.map((a) => (a === '@#first' ? 'First record' : a.replace(/^@/, ''))).join(' → ')),
      );
  }
  if (last) console.log('\n' + last);
  console.log('\n## Shared exit gates\n\n' + gates + '\n\n## Implementation prompt\n\n' + prompt);
}
