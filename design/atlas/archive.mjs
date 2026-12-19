// Assemble the offline reference pack from reviewed captures and the demo's own pure model.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildLibrary } from './model.mjs';
import { initialCycle, transition, releaseChanges } from './cycle.mjs';

const here = fileURLToPath(new URL('./', import.meta.url));
const dir = resolve(here, 'snapshot');
const read = (name) => readFileSync(resolve(here, name), 'utf8');
const json = (name) => JSON.parse(read(name + '.json'));
const write = (name, value) => writeFileSync(resolve(dir, name), value);
const pretty = (value) => JSON.stringify(value, null, 2) + '\n';
const model = buildLibrary({ ...json('workspace'), scale: json('scale'), library: json('library') });
const workflow = json('workflow');
const steps =
  'report hold confirm generate switch test replay switch test replay review engineer revise generate expire refresh generate test replay review qa engineer release ship verify'.split(
    ' ',
  );
let cycle = initialCycle();
const timeline = steps.map((action, i) => {
  const at = new Date(Date.UTC(2026, 11, 13, 16, i)).toISOString();
  const next = transition(workflow, cycle, action, at);
  if (next === cycle) throw Error('Invalid demonstration step ' + action);
  cycle = next;
  const { stage, attempt, patch, engineer, qa, stale, run } = cycle;
  return { at, action, stage, attempt, patch, engineer, qa, stale, run: run?.id };
});
const changes = releaseChanges(workflow, cycle, model, {});
write(
  'FD-218.json',
  pretty({
    synthetic: true,
    clock: 'Illustrative UTC timestamps. No real execution or approval.',
    incident: workflow.id,
    timeline,
    runs: cycle.runs.slice().reverse(),
    unchanged: ['SV-011', 'DEC-002', 'CASE-004', 'NOTE-003'].map((id) => model.byId.get(id)),
    changes,
    verified: cycle.verified,
  }),
);
// Expand every generated record once. A second full copy would hide which records changed.
write(
  'records.json',
  JSON.stringify({
    synthetic: true,
    parts: model.parts,
    features: model.features,
    operations: json('workspace').operations,
    history: model.history,
    records: model.seed,
  }) + '\n',
);
const screens = [...json('tour').map((t) => ({ ...t, group: 'FD-218', route: 'visit' })), ...json('screens')];
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const card = ({ group, id, phase, title, role, actions, route, caption, mobile }) => {
  const detail =
    caption ||
    (actions?.length
      ? actions.map((a) => (a === '@#first' ? 'First record' : a.replace(/^@/, ''))).join(' → ')
      : '');
  const label = role || group;
  return `<article id="${id}" data-phase="${phase}" data-group="${group}" data-route="${escape(route)}">
    <a class="frame${mobile ? ' narrow' : ''}" href="screens/${id}.png" aria-label="Full image · ${escape(title)}"><img loading="lazy" alt="" src="screens/${id}.png"></a>
    <div><small>${phase} <b>·</b> ${label}</small><h2>${escape(title)}</h2>
    ${detail ? '<p>' + escape(detail) + '</p>' : ''}</div>
    <footer><a href="Contexture.html#${escape(route)}">${role ? 'Start case' : actions ? 'Open starting view' : 'Open demo'} ↗</a>
    <a href="screens/${id}.png">PNG</a></footer></article>`;
};
const options = (field) =>
  [...new Set(screens.map((s) => s[field]))]
    .sort()
    .map((v) => '<option>' + v + '</option>')
    .join('');
write(
  'index.html',
  read('gallery.template')
    .replace('/*theme*/', read('../../web/src/theme.css'))
    .replace('<!--mark-->', read('../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg'))
    .replace('<!--scenes-->', () => screens.map(card).join('\n'))
    .replace('<!--groups-->', options('group'))
    .replace('<!--phases-->', options('phase'))
    .replaceAll('COUNT', screens.length),
);
const sources = [
  'main.jsx',
  'art.jsx',
  'studio.jsx',
  'workflow.jsx',
  'diagrams.jsx',
  'atlas.css',
  'studio.css',
  'workflow.css',
  'data.mjs',
  'model.mjs',
  'cycle.mjs',
  'build.mjs',
  'workspace.json',
  'library.json',
  'scale.json',
  'research.json',
  'workflow.json',
  'tour.html',
  'tour.mjs',
  'tour.json',
  'screens.json',
  'gallery.template',
  'archive.mjs',
  'capture.mjs',
  'workflow-smoke.mjs',
];
const outputs = [
  'index.html',
  'Contexture.html',
  'FD-Maintain.html',
  'FD-Maintain-tour.html',
  'Design-review.html',
  'FD-218.json',
  'records.json',
  ...screens.map((s) => 'screens/' + s.id + '.png'),
];
const hashes = (base, names) =>
  Object.fromEntries(
    names.map((file) => [
      file,
      createHash('sha256')
        .update(readFileSync(resolve(base, file)))
        .digest('hex'),
    ]),
  );
write(
  'inventory.json',
  pretty({
    format: 'contexture-design/1',
    synthetic: true,
    screens,
    sourceSHA256: hashes(here, sources),
    sha256: hashes(dir, outputs),
  }),
);
console.log(
  screens.length,
  'captures,',
  model.seed.length,
  'synthetic records,',
  changes.length,
  'release updates',
);
