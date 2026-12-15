// This is a deterministic workload for exploring navigation, not an FD Maintain import.
const pad = (n) => String(n).padStart(3, '0');
export const titleCase = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const short = (text) => text.charAt(0).toLowerCase() + text.slice(1);
export const number = (value) => value.toLocaleString('en-US');
export const isFD = (key) => /^F\d{3}$/.test(key) || key === 'fd' || key?.startsWith('fd:');
export const kinds = ['To-do', 'Enhancement', 'Agent note', 'Decision', 'Rule', 'Test', 'Document'];
export const active = (r) => r && !r.deleted;
export const areasFor = (f) => [isFD(f.id) ? 'fd' : 'north', (isFD(f.id) ? 'fd:' : 'north:') + f.area, f.id];
export const applies = (r, f) => areasFor(f).includes(r.scope) || r.also?.includes(f.id);
export const dateCT = () =>
  new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Chicago' }) +
  ' CT';

export function buildLibrary(d) {
  const cfg = d.scale;
  const features = [],
    rows = [];
  const parts = cfg.shared.map(([title, kind, summary, path, source], i) => ({
    id: 'part' + i,
    title,
    kind,
    summary,
    path,
    source,
  }));
  for (const [group, area] of cfg.areas.entries()) {
    for (const [idx, title] of area.features.entries()) {
      const n = features.length + 1,
        id = 'F' + pad(n),
        example = cfg.examples[n] || {};
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const linked = [2, 4];
      if ((group === 0 && idx < 10) || group === 10 || n === 144 || (n % 13 === 0 && n !== 143)) linked.push(0);
      if ((group === 0 && idx < 8) || (group === 3 && idx === 1)) linked.push(1);
      if (n % 3 === 0 || n === 1 || group === 3) linked.push(3);
      if (group === 3 || n % 19 === 0) linked.push(5);
      if (group === 8 || n % 11 === 0) linked.push(6);
      const f = {
        id,
        title,
        area: area.name,
        group,
        team: area.team,
        role: area.role,
        parts: [...new Set(linked)],
        slug,
        summary:
          example.summary ||
          area.role + 's can ' + short(title) + ' from ' + area.name + '. ' + area.team + ' owns the workflow.',
        endpoint: 'POST /api/' + slug,
        control: example.control || title,
        policy: example.policy || 'Validate request',
        event: example.event || 'ChangeSaved',
        job: example.job || 'Update activity',
        rules: [],
      };
      features.push(f);
      cfg.rules.slice(0, cfg.ruleCounts[idx]).forEach(([name, spec, why], i) => {
        const key = (n === 1 ? 'SV' : id) + '-' + pad(i + 1);
        const body = spec
          .replace('a {role}', /^[aeiou]/i.test(area.role) ? 'an {role}' : 'a {role}')
          .replace('{role}', area.role.toLowerCase())
          .replace('{action}', short(title))
          .replace('{area}', area.name)
          .replace('{team}', area.team);
        const notification = i === 6 && linked.includes(0);
        const [rule, text, reason] = example.rules?.[i] || [
          i === 6 && example.rule ? 'Expected outcome' : notification ? 'Notification recipients' : name,
          i === 6 && example.rule
            ? example.rule
            : notification
              ? 'After users ' +
                short(title) +
                ', notify only subscribed recipients who have access to this record.'
              : body,
          notification ? 'Respect each recipient’s delivery preferences.' : why,
        ];
        rows.push({
          id: key,
          scope: id,
          kind: 'Rule',
          title: rule,
          body: text,
          why: reason,
          status: 'Approved',
          owner: f.team,
          audience: f.role,
          source: f.area + ' · Sample policy',
          commit: cfg.revision,
          version: 1,
        });
        f.rules.push(key);
      });
      if (n === 1) continue;
      const rule = f.rules[6];
      const activity = (kind, prefix, details) =>
        rows.push({ kind, id: prefix + '-' + id, scope: id, owner: f.team, rule, status: 'Open', ...details });
      const level = ['Unit', 'Browser', 'Integration'][n % 3],
        isGap = n % 7 === 0;
      activity('Test', 'CASE', {
        title: title + ' · ' + (linked.includes(0) ? 'Notification behavior' : 'Saved result'),
        level,
        given:
          (/^[aeiou]/i.test(f.role) ? 'An ' : 'A ') + short(f.role) + ' with an eligible record in ' + f.area,
        when: 'They ' + short(title),
        body:
          example.rule ||
          (linked.includes(0)
            ? 'Only eligible recipients receive a notification.'
            : 'The saved change appears in the activity view for this record.'),
        status: isGap ? 'Gap' : n % 9 === 0 ? 'Stale' : 'Passed',
        ...(!isGap
          ? {
              commit: n % 9 === 0 ? '2d760fa' : cfg.revision,
              run: n % 9 === 0 ? '#8192' : '#8241',
              source: 'tests/' + slug + '.spec.ts:48',
              assertion: example.rule
                ? example.assertion
                : linked.includes(0)
                  ? 'expect(recipients).toEqual(subscribedWithAccess)'
                  : 'expect(activity.recordId).toEqual(saved.id)',
            }
          : {}),
      });
      if (n % 3 === 0 || isGap)
        activity('To-do', 'TASK', {
          title: (isGap ? 'Add an assertion for ' : 'Review ') + short(title),
          category: isGap ? 'Test' : 'Task',
          priority: isGap ? 'P1' : 'P2',
          body: isGap
            ? 'Exercise the saved result from the ' + f.role.toLowerCase() + ' view.'
            : 'Check the latest change with ' + f.team + ' before the next release.',
        });
      if (n % 4 === 0 || n === 2)
        activity('Enhancement', 'NEXT', {
          title: 'Preview changes before saving',
          category: 'Idea',
          size: 'M',
          priority: 'P3',
          body: 'Show ' + f.role.toLowerCase() + 's the downstream effects when they ' + short(title) + '.',
        });
      if (n % 5 === 0 || n === 2)
        activity('Agent note', 'TIP', {
          title: 'Check shared callers',
          body:
            'Trace ' +
            f.endpoint +
            ' back to ' +
            f.control +
            '. Recheck the shared organization filter before editing.',
          commit: cfg.revision,
          source: parts[2].path,
          category: 'Finding',
        });
      if (n % 6 === 0 || n === 2)
        activity('Document', 'GUIDE', {
          title: title + ' · operator guide',
          audience: 'Stakeholders',
          status: 'Draft',
          body: f.summary,
          blocks: [
            ['Rule', rule],
            ['Test', 'CASE-' + id],
          ],
        });
    }
  }
  // Adapt the compact Northstar fixture without duplicating its canonical text.
  for (const r of d.rules) {
    const [scope, ...also] = d.operations.filter((o) => o.rules.includes(r.id)).map((o) => o.id);
    rows.push({
      id: r.id,
      kind: 'Rule',
      scope,
      also,
      title: r.title,
      body: r.text,
      owner: r.by,
      why: r.why,
      source: r.source,
      status: 'Approved',
      version: r.version,
      node: r.node,
    });
  }
  for (const t of d.tests) {
    const [scope, ...also] = d.operations
      .filter((o) => (o.tests ? o.tests.includes(t.id) : o.rules.includes(t.rule)))
      .map((o) => o.id);
    rows.push({
      id: t.id,
      kind: 'Test',
      title: t.title,
      scope,
      also,
      body: t.title,
      rule: t.rule,
      node: t.node,
      status: t.status,
      level: t.level,
      given: t.given,
      when: t.when,
      source: t.file ? t.file + ':' + t.line : '',
      commit: t.run?.revision,
      run: t.run ? '#' + t.run.id : '',
      assertion: t.assertion,
      actual: t.detail,
    });
  }
  for (const o of d.operations.slice(1)) {
    rows.push({
      scope: o.id,
      kind: 'Document',
      id: 'GUIDE-' + o.id,
      title: o.title + ' · workflow',
      body: o.summary,
      audience: 'Developers',
      status: 'Draft',
      blocks: [
        ['Diagram', ''],
        ['Rule', o.rules[0]],
      ],
    });
  }
  const seed = [...d.library, ...rows].map((r) => ({ ...r, version: r.version || 1 })),
    byId = new Map(seed.map((r) => [r.id, r]));
  const history = cfg.history.map(({ id, before, actor, reason, at }) => {
    const after = byId.get(id);
    const previous = { ...after, ...before };
    after.version++;
    return {
      before: previous,
      after,
      actor,
      reason,
      at,
      action: before.status === 'Proposed' ? 'Approved' : 'Edited',
      sample: true,
    };
  });
  return { features, parts, seed, history, all: [...features, ...d.operations], byId };
}
export function resolveLibrary(model, state) {
  const changes = { ...state.cycle?.updates, ...state.edits };
  for (const [id, d] of Object.entries(state.decisions)) {
    const source = changes[id] || model.byId.get(id);
    if (source && d.version > (source.version || 0))
      changes[id] = { ...source, body: d.text, why: d.reason, version: d.version };
  }
  const rows = model.seed
    .map((r) => changes[r.id] || r)
    .concat(Object.values(changes).filter((r) => !model.byId.has(r.id)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Keep the run immutable while marking its link to changed requirements for review.
  for (const row of rows) {
    if (!active(row) || !row.rule) continue;
    const rule = byId.get(row.rule);
    const base = model.byId.get(row.rule);
    const issue = !active(rule)
      ? 'Linked rule removed'
      : rule.status !== 'Approved'
        ? 'Rule is ' + rule.status.toLowerCase()
        : base && rule.body !== base.body
          ? 'Rule wording changed'
          : null;
    if (issue) byId.set(row.id, { ...row, needsReview: issue });
  }
  const current = rows.filter(active).map((r) => byId.get(r.id));
  const perFeature = new Map(model.all.map((f) => [f.id, []]));
  for (const r of current) {
    if (perFeature.has(r.scope)) perFeature.get(r.scope).push(r);
    else for (const f of model.all) if (applies(r, f)) perFeature.get(f.id).push(r);
    for (const id of r.also || []) perFeature.get(id)?.push(r);
  }
  const testsByRule = new Map();
  for (const t of current.filter((r) => r.kind === 'Test' && r.rule)) {
    if (!testsByRule.has(t.rule)) testsByRule.set(t.rule, []);
    testsByRule.get(t.rule).push(t);
  }
  return { rows, current, byId, perFeature, testsByRule };
}
export function northProjection(d, library) {
  const live = library.current.filter((r) => !isFD(r.scope));
  const ops = d.operations.map((o) => {
    const records = library.perFeature.get(o.id);
    return {
      ...o,
      rules: records.filter((r) => r.kind === 'Rule').map((r) => r.id),
      tests: records.filter((r) => r.kind === 'Test').map((r) => r.id),
    };
  });
  const rules = live
    .filter((r) => r.kind === 'Rule')
    .map((r) => ({
      ...r,
      by: r.owner,
      text: r.body,
      node: r.node || ops.find((o) => o.rules.includes(r.id))?.path[2],
      date: r.date || d.rules.find((x) => x.id === r.id)?.date || 'Demo',
    }));
  const tests = live
    .filter((r) => r.kind === 'Test')
    .map((r) => {
      const original = d.tests.find((t) => t.id === r.id);
      const [file, line] = r.source?.split(':') || [];
      return {
        ...original,
        ...r,
        rule: rules.some((rule) => rule.id === r.rule) ? r.rule : null,
        node:
          r.node ||
          rules.find((rule) => rule.id === r.rule)?.node ||
          ops.find((o) => o.tests.includes(r.id))?.path[2],
        file: file || 'Sample assertion',
        line: Number(line) || 1,
        run: r.run ? { id: r.run.replace('#', ''), revision: r.commit } : null,
      };
    });
  return { ops, rules, tests, issues: d.issues.filter((i) => tests.some((t) => t.id === i.test)) };
}

export function ruleEvidence(library, id) {
  const rule = library.byId.get(id);
  if (!active(rule)) return { label: 'Removed', tone: 'red' };
  const cases = library.testsByRule.get(id) || [];
  const failing = cases.find((r) => r.status === 'Failed');
  if (failing) return { label: 'Failing', tone: 'red', test: failing.id };
  if (cases.some((t) => t.status === 'Stale' || t.needsReview)) return { label: 'Recheck', tone: 'amber' };
  if (!cases.some((t) => t.assertion)) return { label: 'Untested', tone: 'amber' };
  if (cases.some((t) => t.status === 'Not run')) return { label: 'Not run', tone: 'amber' };
  if (cases.some((t) => t.status === 'Gap' || t.checks?.some((c) => c[1] === 'Unchecked')))
    return { label: 'Partial', tone: 'amber' };
  return { label: 'Tests passed', tone: 'green' };
}
export function documentWarnings(library, r) {
  const links = new Set(
    [r.rule, ...(r.blocks || []).filter(([k]) => k === 'Rule' || k === 'Test').map(([, v]) => v)].filter(
      Boolean,
    ),
  );
  const warnings = [];
  for (const id of links) {
    const item = library.byId.get(id);
    if (!active(item)) warnings.push({ label: 'Link unavailable', id });
    else if (item.kind === 'Test') {
      if (item.status !== 'Passed' || item.needsReview)
        warnings.push({
          id,
          label: item.status === 'Failed' ? 'Failing' : item.needsReview ? 'Recheck' : item.status,
          test: id,
        });
    } else if (item.kind === 'Rule') {
      const evidence = ruleEvidence(library, id);
      if (evidence.tone !== 'green') warnings.push({ id, ...evidence });
      if (item.status !== 'Approved') warnings.push({ id, label: item.status });
    }
  }
  return warnings.filter((w, i, list) => list.findIndex((a) => (a.test || a.id) === (w.test || w.id)) === i);
}
