import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildLibrary } from './model.mjs';
import { initialCycle, transition, releaseChanges } from './cycle.mjs';

const path = (file) => new URL(file, import.meta.url);
const read = (file) => readFileSync(path(file), 'utf8');
const json = (file) => JSON.parse(read(file + '.json'));
const saved = (file) => read('snapshot/' + file);
const inventory = json('snapshot/inventory');
const plan = read('../../contexture_redesign.md');
const d = {
  ...json('workspace'),
  scale: json('scale'),
  library: json('library'),
  workflow: json('workflow'),
  research: json('research'),
};

test('Source and outputs match the archived checksums and every saved screen has one gallery entry', () => {
  for (const [prefix, files] of [
    ['', inventory.sourceSHA256],
    ['snapshot/', inventory.sha256],
  ]) {
    for (const [name, digest] of Object.entries(files)) {
      assert.equal(
        createHash('sha256')
          .update(readFileSync(path(prefix + name)))
          .digest('hex'),
        digest,
        name,
      );
    }
  }
  const gallery = saved('index.html');
  const entries = inventory.screens;
  const files = readdirSync(path('snapshot/screens/')).filter((s) => s.endsWith('.png'));
  assert.deepEqual(entries.map((s) => s.id + '.png').sort(), files.sort());
  assert.equal(new Set(entries.map((s) => s.id)).size, entries.length);
  assert.equal(entries.length, json('tour').length + json('screens').length);
  for (const { id, route, mobile } of entries) {
    assert.ok(gallery.includes('id="' + id + '"'), id);
    assert.ok(gallery.includes('href="Contexture.html#' + route.replaceAll('&', '&amp;') + '"'), route);
    const png = readFileSync(path('snapshot/screens/' + id + '.png'));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(png.readUInt32BE(16), mobile ? 390 : 1440, id);
    assert.ok(png.readUInt32BE(20) >= (mobile ? 844 : 960), id);
  }
});

test('Both standalone bundles embed the same fixtures and the tour embeds the actual saved PNGs', () => {
  const north = saved('Contexture.html');
  const fd = saved('FD-Maintain.html');
  assert.ok(fd.includes('data-start="visit"'));
  assert.ok(fd.replace(' data-start="visit"', '') === north);
  const embedded = JSON.parse(north.match(/id="workspace">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(embedded, d);
  const tour = saved('FD-Maintain-tour.html');
  for (const page of [tour, saved('index.html')]) {
    assert.ok(page.includes(read('../../web/src/theme.css')));
    assert.ok(page.includes(read('../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg')));
  }
  const slides = JSON.parse(tour.match(/const slides=(.*);/)[1]);
  assert.equal(slides.length, 13);
  for (const [i, { id, title, role, caption }] of json('tour').entries()) {
    const { image, ...text } = slides[i];
    assert.deepEqual(text, { title, role, caption });
    assert.ok(
      Buffer.from(image.split(',')[1], 'base64').equals(
        readFileSync(path('snapshot/screens/' + id + '.png')),
      ),
      id,
    );
  }
  for (const page of [tour, saved('Design-review.html'), saved('index.html')]) {
    for (const [, target] of page.matchAll(/href="([^"]+)"/g)) {
      const file = target.split('#')[0];
      if (file) assert.ok(existsSync(path('snapshot/' + file)), target);
    }
  }
});

test('The saved incident replays from the expanded catalog and retains the original failure and unresolved gap', () => {
  const base = buildLibrary(d);
  const records = json('snapshot/records');
  assert.equal(records.synthetic, true);
  assert.deepEqual(
    records,
    JSON.parse(
      JSON.stringify({
        synthetic: true,
        parts: base.parts,
        features: base.features,
        operations: d.operations,
        history: base.history,
        records: base.seed,
      }),
    ),
  );
  const incident = json('snapshot/FD-218');
  let state = initialCycle();
  for (const step of incident.timeline) {
    const next = transition(d.workflow, state, step.action, step.at);
    assert.notEqual(next, state, step.action);
    for (const key of ['stage', 'attempt', 'patch', 'engineer', 'qa', 'stale'])
      assert.equal(next[key], step[key]);
    assert.equal(next.run?.id, step.run);
    state = next;
  }
  assert.ok(state.verified && state.released && incident.verified);
  assert.deepEqual(incident.runs, state.runs.slice().reverse());
  assert.deepEqual(incident.runs[0].failures, ['CASE-005', 'CASE-F144']);
  assert.equal(incident.runs.at(-1).total, 6);
  assert.deepEqual(incident.changes, JSON.parse(JSON.stringify(releaseChanges(d.workflow, state, base, {}))));
  assert.equal(incident.changes.length, 10);
  assert.equal(incident.changes.find((x) => x.after.id === 'CASE-003').before.run, '#8241');
  assert.deepEqual(
    incident.unchanged.map((x) => x.id),
    ['SV-011', 'DEC-002', 'CASE-004', 'NOTE-003'],
  );
  for (const r of incident.unchanged) {
    assert.ok(!incident.changes.some((x) => x.after.id === r.id));
    assert.deepEqual(
      r,
      records.records.find((x) => x.id === r.id),
    );
  }
});

test('Each production phase points to verifiable checks, screens and local design resources', () => {
  const phases = [...plan.matchAll(/^### (P\d\d)$/gm)].map((m) => m[1]);
  assert.equal(phases.length, 12);
  assert.deepEqual(new Set(phases), new Set(inventory.screens.map((s) => s.phase)));
  const checks = [...plan.matchAll(/^- \*\*(P\d\d\.\d+)\*\*/gm)].map((m) => m[1]);
  assert.equal(checks.length, new Set(checks).size);
  for (const id of phases) {
    assert.ok(checks.filter((ac) => ac.startsWith(id + '.')).length >= 4, id);
    assert.ok(plan.includes('[' + id + '](#' + id.toLowerCase() + ')'), id);
  }
  for (const [, target] of plan.matchAll(/\]\(([^)]+)\)/g)) {
    const [file, anchor] = target.split('#');
    if (file) assert.ok(existsSync(path('../../' + file)), target);
    if (!file && anchor)
      assert.ok(
        plan
          .split('\n')
          .some(
            (s) => s.startsWith('##') && s.replace(/^#+ /, '').toLowerCase().replaceAll(' ', '-') === anchor,
          ),
        target,
      );
  }
});

test('On-demand briefs provide just the requested checks, dependency status and screen references', () => {
  const run = (...args) =>
    execFileSync(process.execPath, [fileURLToPath(path('phase.mjs')), ...args], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const all = Array.from({ length: 12 }, (_, i) =>
    JSON.parse(run('P' + String(i + 1).padStart(2, '0'), '--json')),
  );
  for (const [index, brief] of all.entries()) {
    assert.ok(
      brief.screens.length &&
        brief.screens.every((s) => s.phase === brief.id && existsSync(path('../../' + s.image))),
    );
    const keys = Object.keys(brief.acceptance);
    assert.ok(keys.length >= 4 && keys.every((k) => k.startsWith(brief.id + '.')));
    assert.ok(
      brief.dependencies.every((dep) =>
        all.slice(0, index).some((d) => d.id === dep.id && d.status === dep.status),
      ),
    );
    assert.ok(brief.prompt.includes(brief.id));
    assert.ok(brief.gates.length > 0);
  }
  assert.equal(all.at(-1).dependencies.length, 11);
  assert.equal(all.flatMap((b) => b.screens).length, inventory.screens.length);
  assert.match(run('P01'), /P01\.1/);
  assert.throws(() => run('P00', '--json'), /Usage/);
});
