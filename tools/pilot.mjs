#!/usr/bin/env node
// P12 is a read-only evidence check. Never run/interpret source content,
// schedule work, alter a workspace or report approval from a local file.
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sheets = [
  'start',
  'feature',
  'business-rule',
  'architecture-rule',
  'todo',
  'idea',
  'gap',
  'tag',
  'note',
  'work',
  'design',
  'agent-rule',
  'lists',
  'job',
];
const identities = [
  '',
  'Feature ID',
  'Rule ID',
  'Rule ID',
  'To-do ID',
  'Future ID',
  'Gap ID',
  'Tag',
  'Note ID',
  'Work ID',
  'Item ID',
  'No.',
  '',
  'Job ID',
];
const wb = (i) => 'WB-' + String(i + 1).padStart(2, '0');
const roles = ['owner', 'reader', 'engineer', 'qa', 'runner', 'release', 'reporter', 'agent'];
const personas = ['dispatcher', 'support', 'owner', 'developer', 'qa', 'writer', 'maintainer'];
const timings = ['cold-import', 'incremental-edit', 'warm-search', 'callers', 'detail', 'replay'];
const journeys = {
  'P12.1': {
    authorization: 'owner',
    reconciliation: 'reader',
    provenance: 'reader',
    exceptions: 'owner',
    'hidden-lookups': 'reader',
    'field-mapping': 'owner',
  },
  'P12.2': {
    'source-only-product': 'reader',
    export: 'owner',
    backup: 'owner',
    'clean-restore': 'reader',
    'old-links': 'reader',
    'reader-view': 'reader',
    'rollback-rehearsal': 'owner',
    'no-double-writer': 'owner',
  },
  'P12.3': {
    report: 'reporter',
    intent: 'owner',
    proposal: 'agent',
    replay: 'runner',
    engineering: 'engineer',
    'qa-review': 'qa',
    handoff: 'release',
    'release-failed': 'release',
    rollback: 'release',
    verification: 'reporter',
    'access-matrix': 'reader',
    'stale-approval': 'owner',
    'denied-write': 'agent',
    'self-approval-denied': 'agent',
    'tenant-denied': 'reader',
    'direct-links': 'reader',
    'browser-storage': 'reader',
    'search-cache': 'reader',
    logs: 'reader',
    'private-export': 'reader',
    'customer-projection': 'reader',
  },
  'P12.4': {
    'study-plan': 'owner',
    'human-observations': 'reader',
    'seeded-errors': 'reader',
    'search-experiment': 'reader',
    'agent-comparison': 'engineer',
    benchmarks: 'engineer',
    'risk-retest': 'reader',
  },
};
const digest = (v) => createHash('sha256').update(v).digest('hex');
const hash = (v) => digest(JSON.stringify(v));
const array = (v) => (Array.isArray(v) ? v : []);
const word = (v) => typeof v === 'string' && v.trim().length > 0;
const good = (v) => Number.isFinite(v) && v > 0;
const key = (v) => word(v) && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}$/.test(v);
const sha = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const scope = (v) => word(v) && /^[a-z0-9][a-z0-9-]{0,63}(\/[a-z0-9][a-z0-9-]{0,63}){2}$/.test(v);
const norm = (v) => String(v ?? '').trim();
const present = (v) => v !== null && v !== undefined && norm(v) !== '';
const unique = (items) => new Set(items).size === items.length;
function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
function bytes(path, limit = 64 * 1024 * 1024) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    requireValue(info.isFile() && info.size > 0 && info.size <= limit, 'Use a nonempty bounded regular file.');
    const value = readFileSync(fd);
    requireValue(info.size === value.length, 'File changed while reading.');
    return value;
  } finally {
    closeSync(fd);
  }
}

function inventory(snapshot) {
  const { inventory, tabs, product, id } = snapshot;
  requireValue(
    word(product) &&
      word(id) &&
      inventory &&
      array(tabs).length === 14 &&
      Object.keys(inventory).length === 14 &&
      unique(tabs.map((t) => t.gid)) &&
      unique(tabs.map((t) => t.role)) &&
      unique(tabs.map((t) => t.name)),
    'Provide one complete registered snapshot for all fourteen workflows.',
  );
  const revisions = new Set();
  const counts = {},
    ledger = [],
    issues = [],
    ids = {},
    lists = { rules: new Set(), todo: new Set(), work: new Set() };
  for (const [i, role] of sheets.entries()) {
    const tab = tabs.find((t) => t.role === role),
      code = wb(i);
    requireValue(
      tab &&
        word(tab.name) &&
        Number.isInteger(tab.gid) &&
        tab.gid >= 0 &&
        Object.hasOwn(inventory, tab.name) &&
        inventory[tab.name] === tab.gid &&
        typeof tab.hidden === 'boolean' &&
        array(tab.versions).length > 0 &&
        tab.versions.every(word) &&
        Number.isInteger(tab.header) &&
        tab.header >= 0 &&
        tab.header < tab.last_row &&
        array(tab.rows).length === tab.last_row &&
        tab.last_row <= 200000,
      code + ' needs exact registered metadata and all physical rows.',
    );
    for (const v of tab.versions) revisions.add(v);
    const structured = Boolean(identities[i]);
    const columns = tab.header ? array(tab.rows[tab.header - 1]).map(norm) : [];
    const column = columns.indexOf(identities[i]);
    if (structured)
      requireValue(
        column >= 0 &&
          columns.lastIndexOf(identities[i]) === column &&
          Number.isSafeInteger(tab.table_end) &&
          tab.table_end >= tab.header,
        code + ' needs a single normalized identity column and declared table_end.',
      );
    if (role === 'lists')
      requireValue(
        tab.hidden &&
          array(tab.targets).length === 3 &&
          tab.targets.length === columns.length &&
          unique(tab.targets) &&
          tab.targets.every((k) => Object.hasOwn(lists, k)),
        code + ' needs the hidden rules, todo and work target columns.',
      );
    const keys = new Set();
    let populated = 0,
      outside = 0;
    for (const [n, row] of tab.rows.entries()) {
      if (row === null) continue;
      requireValue(
        Array.isArray(row) && row.every((v) => v === null || ['boolean', 'number', 'string'].includes(typeof v)),
        code + ' contains an invalid physical row.',
      );
      if (!row.some(present) || n + 1 === tab.header) continue;
      const position = n + 1,
        body = position > tab.header;
      const identity = structured && body ? norm(row[column]) : '';
      const findings = [];
      if (structured && body && !identity) findings.push('missing-key');
      if (identity) {
        if (keys.has(identity) && role !== 'work') findings.push('duplicate-key');
        keys.add(identity);
        populated++;
      }
      const beyond = structured && position > tab.table_end;
      if (beyond) outside++;
      if (body && tab.header && row.slice(columns.length).some(present)) findings.push('unknown-columns');
      if (role === 'lists' && body)
        tab.targets.forEach((k, j) => {
          if (present(row[j])) lists[k].add(norm(row[j]));
        });
      const locator = code + '/' + position;
      ledger.push({
        locator,
        digest: hash([tab.gid, position, row]),
        outside: beyond,
        findings,
        disposition: '',
        destination: '',
        artifact: '',
      });
    }
    if (!ledger.some((r) => r.locator.startsWith(code + '/')))
      issues.push(code + ' has no captured data or evidence of an empty tab.');
    ids[role] = keys;
    counts[code] = {
      rows: ledger.filter((r) => r.locator.startsWith(code + '/')).length,
      identityRows: populated,
      distinct: keys.size,
      outside,
    };
  }
  requireValue(revisions.size === 1, 'A source revision changed between ranges.');
  for (const [type, expected] of Object.entries({
    rules: new Set([...ids['business-rule'], ...ids['architecture-rule']]),
    todo: ids.todo,
    work: ids.work,
  })) {
    if (expected.size !== lists[type].size || [...expected].some((k) => !lists[type].has(k)))
      issues.push('WB-13 differs from the ' + type + ' identities.');
  }
  return { rows: ledger, counts, issues, revision: [...revisions][0] };
}

export function plan(path) {
  const raw = bytes(path),
    snapshot = JSON.parse(raw);
  const { rows, counts, issues, revision } = inventory(snapshot);
  return {
    format: 'contexture-pilot/1',
    mode: 'fixture',
    scope: '',
    sourceOnlyScope: '',
    snapshot: { file: basename(path), sha256: digest(raw), revision },
    actors: Object.fromEntries(roles.map((r) => [r, ''])),
    artifacts: {},
    counts,
    issues,
    rows,
    workflows: sheets.map((role, i) => ({ id: wb(i), role, owner: '', reader: '' })),
    checks: Object.entries(journeys).flatMap(([gate, tests]) =>
      Object.entries(tests).map(([name, role]) => ({ gate, name, role, artifact: '' })),
    ),
    outstanding: [],
    study: {
      people: [],
      searches: [],
      timings: [],
      comparisons: [],
      hardware: '',
      build: '',
      targets: { people: 5, completion: 0.8, searchHits: 18, warmMs: 300, detailMs: 1000 },
    },
  };
}
const percentile = (samples, p) => [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1];
const summary = (values) => ({ samples: values.length, p50: percentile(values, 0.5), p95: percentile(values, 0.95) });

export function check(path) {
  const report = JSON.parse(bytes(path)),
    dir = dirname(path);
  requireValue(
    report.format === 'contexture-pilot/1' && key(report.snapshot?.file),
    'Expected a scoped contexture-pilot/1 report.',
  );
  const sourcePath = join(dir, report.snapshot.file);
  const raw = bytes(sourcePath),
    workbook = JSON.parse(raw),
    source = inventory(workbook);
  const findings = new Map(Object.keys(journeys).map((g) => [g, new Set()]));
  const flag = (gate, message) => findings.get(gate).add(message);
  const live = report.mode === 'pilot';
  const actor = (role) => report.actors?.[role];
  if (
    !scope(report.scope) ||
    report.scope.split('/')[2] !== workbook.product ||
    digest(raw) !== report.snapshot.sha256 ||
    report.snapshot.revision !== source.revision
  )
    flag('P12.1', 'The workbook product, digest, scope or source revision changed.');
  if (
    !scope(report.sourceOnlyScope) ||
    report.sourceOnlyScope === report.scope ||
    report.sourceOnlyScope.split('/')[2] === workbook.product
  )
    flag('P12.2', 'Verify a distinct product with no workbook.');
  if (!roles.every((r) => key(actor(r))) || !unique(roles.map((r) => norm(actor(r)).toLowerCase())))
    for (const g of findings.keys()) flag(g, 'Use separate identified principals for every role.');
  const claims = new Map(),
    files = new Map();
  let read = 0;
  function evidence(id, role, activity, gate, forScope = report.scope) {
    const fail = () => {
      flag(gate, 'Missing or mismatched evidence for ' + activity.split('/')[0] + '.');
      return false;
    };
    if (!key(id) || !Object.hasOwn(report.artifacts ?? {}, id)) return fail();
    const a = report.artifacts[id];
    if (
      !a ||
      !key(a.file) ||
      !sha(a.sha256) ||
      !key(actor(role)) ||
      a.actor !== actor(role) ||
      a.scope !== forScope ||
      a.activity !== activity ||
      a.mode !== report.mode ||
      !word(a.observedAt) ||
      !Number.isFinite(Date.parse(a.observedAt)) ||
      Date.parse(a.observedAt) > Date.now() ||
      a.snapshot !== report.snapshot.sha256 ||
      !word(a.result)
    )
      return fail();
    if (claims.has(a.sha256) && claims.get(a.sha256) !== activity) return fail();
    if (!files.has(a.file)) {
      try {
        if (read >= 256 * 1024 * 1024 || files.size >= 5000) return fail();
        const buffer = bytes(join(dir, a.file), 16 * 1024 * 1024);
        read += buffer.length;
        if (read > 256 * 1024 * 1024) return fail();
        files.set(a.file, digest(buffer));
      } catch {
        return fail();
      }
    }
    if (files.get(a.file) !== a.sha256 || a.sha256 === report.snapshot.sha256) return fail();
    claims.set(a.sha256, activity);
    return true;
  }
  for (const issue of source.issues) flag('P12.1', issue);
  const mapped = new Map(array(report.rows).map((r) => [r.locator, r]));
  if (mapped.size !== source.rows.length || mapped.size !== array(report.rows).length)
    flag('P12.1', 'Duplicate, missing or extra physical source rows.');
  for (const row of source.rows) {
    const target = mapped.get(row.locator),
      code = row.locator.split('/')[0];
    if (
      !target ||
      target.digest !== row.digest ||
      target.outside !== row.outside ||
      !['mapped', 'derived', 'metadata', 'exception'].includes(target.disposition) ||
      !word(target.destination) ||
      (row.findings.length && target.disposition !== 'exception')
    ) {
      flag('P12.1', code + ' has unreconciled rows.');
      continue;
    }
    const exception = target.disposition === 'exception';
    if (exception && !word(target.reason)) flag('P12.1', code + ' needs a retained exception reason.');
    evidence(target.artifact, exception ? 'owner' : 'reader', code + (exception ? '/exception' : '/mapping'), 'P12.1');
  }
  const workflows = new Map(array(report.workflows).map((w) => [w.id, w]));
  if (workflows.size !== 14 || array(report.workflows).length !== 14)
    flag('P12.2', 'Review all 14 workflows separately.');
  for (const [i, role] of sheets.entries()) {
    const id = wb(i),
      work = workflows.get(id);
    if (work?.role !== role) {
      flag('P12.2', id + ' has no matching workflow.');
      continue;
    }
    for (const who of ['owner', 'reader']) evidence(work[who], who, id + '/' + who, 'P12.2');
  }
  const checks = array(report.checks);
  for (const [gate, tests] of Object.entries(journeys)) {
    for (const [name, role] of Object.entries(tests)) {
      const hits = checks.filter((r) => r.gate === gate && r.name === name);
      if (hits.length !== 1 || hits[0].role !== role || hits[0].observed !== 'pass') {
        flag(gate, 'Recheck ' + name + '.');
        continue;
      }
      evidence(
        hits[0].artifact,
        role,
        name,
        gate,
        name === 'source-only-product' ? report.sourceOnlyScope : report.scope,
      );
    }
  }
  if (
    !Array.isArray(report.outstanding) ||
    report.outstanding.some(
      (v) => !word(v.owner) || !word(v.next) || !word(v.issue) || !['minor', 'moderate'].includes(v.severity),
    )
  )
    flag('P12.3', 'Resolve high-risk findings and assign each remaining issue.');
  const study = report.study ?? {},
    metrics = { personas: {}, timings: {} },
    g = 'P12.4';
  const targets = study.targets ?? {};
  if (
    !Number.isInteger(targets.people) ||
    targets.people < 5 ||
    targets.completion < 0.8 ||
    targets.completion > 1 ||
    !good(targets.completion) ||
    !Number.isInteger(targets.searchHits) ||
    targets.searchHits < 18 ||
    targets.searchHits > 20 ||
    !good(targets.warmMs) ||
    !good(targets.detailMs) ||
    !word(study.hardware) ||
    !word(study.build)
  )
    flag(g, 'Record agreed thresholds, hardware and build.');
  const people = array(study.people);
  if (!unique(people.map((p) => norm(p.person).toLowerCase()))) flag(g, 'Use distinct participants across personas.');
  const seeds = ['intent', 'path', 'run'];
  if (people.some((p) => !personas.includes(p.persona))) flag(g, 'Unknown study persona.');
  for (const persona of personas) {
    const members = [];
    for (const p of people.filter((p) => p.persona === persona)) {
      const observed = evidence(p.artifact, 'reader', 'participant/' + p.person, g);
      if (
        !key(p.person) ||
        p.human !== true ||
        p.unfamiliar !== true ||
        !good(p.seconds) ||
        !Number.isInteger(p.wrongTurns) ||
        p.wrongTurns < 0 ||
        typeof p.unassisted !== 'boolean' ||
        typeof p.correct !== 'boolean' ||
        typeof p.mistookApprovalForRelease !== 'boolean' ||
        !word(p.task) ||
        !word(p.recovery) ||
        !Array.isArray(p.seeded) ||
        !unique(p.seeded) ||
        p.seeded.some((s) => !seeds.includes(s))
      ) {
        flag(g, 'Missing observation for ' + persona + '.');
        continue;
      }
      if (p.mistookApprovalForRelease) flag(g, 'Recorded dangerous misunderstanding for ' + persona + '.');
      if (observed) members.push(p);
    }
    const successful = members.filter((p) => p.correct && p.unassisted && !p.mistookApprovalForRelease).length;
    metrics.personas[persona] = {
      total: members.length,
      successful,
      wrongTurns: members.reduce((n, p) => n + p.wrongTurns, 0),
      mistookApprovalForRelease: members.filter((p) => p.mistookApprovalForRelease).length,
      detected: Object.fromEntries(seeds.map((s) => [s, members.filter((p) => p.seeded.includes(s)).length])),
      ...summary(members.map((p) => p.seconds)),
    };
    if (!members.length || members.length < targets.people || successful / members.length < targets.completion)
      flag(g, 'Incomplete human target for ' + persona + '.');
  }
  const searches = array(study.searches);
  metrics.searchHits = searches.filter((s) => Number.isInteger(s.rank) && s.rank >= 1 && s.rank <= 5).length;
  if (
    searches.length !== 20 ||
    !unique(searches.map((s) => s.id)) ||
    metrics.searchHits < targets.searchHits ||
    !searches.some((s) => s.exact === true) ||
    searches.some(
      (s) =>
        !key(s.id) ||
        typeof s.exact !== 'boolean' ||
        (s.exact && s.rank !== 1) ||
        (s.rank !== null && (!Number.isInteger(s.rank) || s.rank < 1)),
    )
  )
    flag(g, 'Check twenty searches, top-five recall and exact ID ranking.');
  for (const name of timings) {
    const runs = array(study.timings).filter((s) => s.name === name);
    const times = runs.map((s) => s.ms),
      sizes = runs.map((s) => s.bytes);
    if (runs.length < 2 || !times.every(good) || !sizes.every(good)) {
      flag(g, 'Repeat ' + name + ' and measure time and bytes.');
      continue;
    }
    metrics.timings[name] = { ms: summary(times), bytes: summary(sizes) };
    if (
      (name === 'warm-search' && percentile(times, 0.95) >= targets.warmMs) ||
      (name === 'detail' && percentile(times, 0.95) >= targets.detailMs)
    )
      flag(g, name + ' p95 misses the target.');
  }
  const attempts = array(study.comparisons);
  if (
    attempts.length !== 3 ||
    !['bounded', 'full', 'none'].every((mode) => attempts.some((a) => a.mode === mode)) ||
    !['model', 'permissions', 'task'].every((k) => attempts.every((a) => word(a[k]) && a[k] === attempts[0][k])) ||
    attempts.some(
      (a) =>
        !good(a.tokens) ||
        !good(a.seconds) ||
        !Number.isFinite(a.costUsd) ||
        a.costUsd < 0 ||
        ['regressions', 'unsupportedClaims', 'staleInputs'].some((k) => !Number.isSafeInteger(a[k]) || a[k] < 0) ||
        typeof a.correct !== 'boolean' ||
        a.stoppedAtCandidate !== true,
    )
  )
    flag(g, 'Compare three agent contexts under the same model, task and permissions. Include measured cost, regressions, unsupported claims and stale inputs, even when zero.');
  else
    metrics.comparisons = Object.fromEntries(
      attempts.map(({ mode, tokens, seconds, costUsd, regressions, unsupportedClaims, staleInputs, correct }) => [
        mode, { tokens, seconds, costUsd, regressions, unsupportedClaims, staleInputs, correct },
      ]),
    );
  const gates = Object.fromEntries(
    [...findings].map(([id, issues]) => [
      id,
      { status: issues.size ? 'incomplete' : live ? 'review-required' : 'fixture-only', issues: [...issues] },
    ]),
  );
  return {
    mode: live ? 'pilot' : 'fixture',
    authority: 'Original source remains authoritative',
    gates,
    counts: source.counts,
    metrics,
    reviewable: live && [...findings.values()].every((v) => v.size === 0),
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [, , command, path, ...rest] = process.argv;
  if (!['--plan', '--check'].includes(command) || !path || rest.length) {
    console.error('Usage: node tools/pilot.mjs --plan input.json | --check pilot.json');
    process.exitCode = 2;
  } else {
    try {
      const result = command === '--plan' ? plan(path) : check(path);
      console.log(JSON.stringify(result, null, 2));
      if (command === '--check' && !result.reviewable) process.exitCode = 1;
    } catch {
      console.error(
        'Could not validate the private evidence bundle. Check the format, scope, source inventory, physical rows and file limits in docs/pilot.md.',
      );
      process.exitCode = 2;
    }
  }
}
