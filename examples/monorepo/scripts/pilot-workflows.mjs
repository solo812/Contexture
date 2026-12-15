// P12.2 uses the generated Dispatch sheet rows, a live disposable Fieldwork service,
// and separate credentials. Workbook import and human review remain separate.
import { usePilotRole } from './pilot-role.mjs';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { products, shared } from './products.mjs';

const roles = [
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
const digestText = (text) => createHash('sha256').update(text).digest('hex');
const hash = (value) => digestText(JSON.stringify(value));
const ordered = (values) => [...values].sort();
const dispatch = { repo: 'fieldwork', worktree: 'example', product: 'dispatch' };
const path = (product) => '/api/v1/workspaces/fieldwork/example/' + product + '/context';
const byId = (rows, id) => {
  const result = rows.find((r) => r.id === id);
  assert.ok(result, 'Missing ' + id);
  return result;
};
const ids = (rows) => ordered(rows.map((r) => r.id));
const button = (view, name) => view.getByRole('button', { name, exact: true });
const reason = 'Fieldwork synthetic workflow rehearsal';

// Bind every action to the physical worksheet rows verified by the trace pilot.
// Never evaluate formulas, follow cell links or send a workbook to the server.
function source(workbook) {
  assert.match(workbook.xlsx, /^[a-f0-9]{64}$/);
  assert.deepEqual(ordered(Object.keys(workbook.tabs)), ordered(roles));
  const rows = {},
    journeys = {};
  for (const [i, role] of roles.entries()) {
    const tab = workbook.tabs[role];
    assert.deepEqual(tab.versions, [workbook.xlsx]);
    const id = 'WB-' + String(i + 1).padStart(2, '0');
    const cells = tab.rows
      .map((row, n) => ({ row, number: n + 1 }))
      .filter((r) => r.number > tab.header && r.row?.length);
    assert.equal(cells.length, ['work', 'lists'].includes(role) ? 2 : 1, role);
    assert.equal(tab.hidden, role === 'lists');
    rows[role] = cells.map((r) => r.row);
    journeys[id] = {
      role,
      source: cells.map(({ row, number }) => {
        const digest = hash([tab.gid, number, row]);
        if (workbook.ledger) assert.equal(workbook.ledger.find((r) => r.locator === id + '/' + number)?.digest, digest);
        return { row: number, digest };
      }),
    };
  }
  assert.deepEqual(
    rows.work.map((r) => r[1]),
    [1, 2],
  );
  assert.equal(rows.work[0][0], rows.work[1][0]);
  assert.equal(rows.design[0][2], rows.work.length);
  assert.equal(rows.job[0][1], false);
  assert.equal(rows.job[0][3], 'None');
  assert.deepEqual(
    rows.lists.map((r) => r[0]),
    [rows['business-rule'][0][0], rows['architecture-rule'][0][0]],
  );
  assert.equal(rows.lists[0][1], rows.todo[0][0]);
  assert.equal(rows.lists[0][2], rows.work[0][0]);
  assert.equal(rows.todo[0][2], rows['business-rule'][0][0]);
  assert.equal(rows.note[0][2], rows.tag[0][0]);
  for (const row of rows.work) assert.equal(row[3], rows.todo[0][0]);
  for (const kind of ['business-rule', 'architecture-rule']) {
    const rule = rows[kind][0];
    assert.equal(rule[1], rows.feature[0][0]);
    assert.equal(rule.at(-1), digestText(rule[3]).slice(0, 12), 'Unexpected canonical text hash');
  }
  return { rows, journeys };
}

export async function pilotWorkflows({ origin, owner, reader, agent, customer, browser, workbook }) {
  const base = new URL(origin);
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) && base.protocol === 'http:' && origin === base.origin,
  );
  const keys = { owner, reader, agent, customer };
  assert.ok(Object.values(keys).every((k) => typeof k === 'string' && /^[\w-]{32,128}$/.test(k)));
  assert.equal(new Set(Object.values(keys)).size, 4);
  const { rows, journeys } = source(workbook);
  const prefix = 'wb' + randomBytes(5).toString('hex') + '-';
  const fixture = (kind, key = rows[kind][0][0]) => {
    assert.match(String(key), /^[a-zA-Z0-9-]{1,50}$/);
    return kind + ':' + prefix + key;
  };
  const feature = fixture('feature'),
    business = fixture('business-rule'),
    architecture = fixture('architecture-rule');
  const todo = fixture('todo'),
    idea = fixture('idea'),
    gap = fixture('gap'),
    tag = fixture('tag'),
    note = fixture('note');
  const work = fixture('work'),
    design = fixture('design'),
    policy = fixture('agent-rule'),
    job = fixture('job');
  const start = fixture('start', 'orientation'),
    test = fixture('test', 'recipient'),
    bug = fixture('todo', 'incident');
  const access = { owner: 0, reader: 0, agent: 0, customer: 0 };
  const count = {
    created: 0,
    changes: 0,
    reviews: 0,
    denied: 0,
    invalid: 0,
    conflicts: 0,
    readerLinks: 0,
    pageErrors: 0,
    externalRequests: 0,
  };
  const contexts = [];
  const begin = performance.now();
  let step = 'scope preflight';
  async function api(who, endpoint, body, status = 200) {
    const result = await fetch(origin + endpoint, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + keys[who], 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    const value = await result.json();
    assert.equal(
      result.status,
      status,
      who +
        ' ' +
        endpoint.split('?')[0] +
        ' HTTP ' +
        result.status +
        ' instead of ' +
        status +
        ' ' +
        (value.message || ''),
    );
    assert.equal(result.headers.get('cache-control'), 'no-store');
    access[who]++;
    if (status === 403 || status === 401) count.denied++;
    if (status === 409) count.conflicts++;
    if (status === 422) count.invalid++;
    return value;
  }
  const call = (who, suffix = '', body, status, product = 'dispatch') => api(who, path(product) + suffix, body, status);
  const details = async (who, id, product) =>
    (await call(who, '/studio?id=' + encodeURIComponent(id), undefined, 200, product)).detail;
  const lookup = (body, product) => call('agent', '/lookup', body, 200, product);
  const explore = (body, product = 'dispatch') =>
    call(product === 'billing' ? 'agent' : 'reader', '/explore', body, 200, product);
  const owned = (id) => assert.ok(id.split(':')[1].startsWith(prefix), 'Only write the isolated rehearsal records');
  const link = (id, product = 'dispatch') =>
    origin + '/#atlas?' + new URLSearchParams({ ...dispatch, product, section: 'studio', id });
  const versions = new Map();
  async function create(id, title, summary, links = []) {
    owned(id);
    const [kind, key] = id.split(':');
    const saved = await call('owner', '/create', { kind, key, title, summary, links, reason });
    assert.deepEqual(saved, { id, version: 1 });
    versions.set(id, 1);
    count.created++;
  }
  async function edit(id, field, value, status = 200) {
    owned(id);
    const version = versions.get(id);
    const request = { id, version, field, value, reason };
    const saved = await call('owner', '/edit', request, status);
    if (status === 200) {
      assert.equal(saved.version, version + 1);
      versions.set(id, saved.version);
      count.changes++;
    }
    return request;
  }
  async function change(id, fields = {}, options = {}) {
    owned(id);
    const { base } = await call('owner', '/studio');
    const version = versions.get(id) ?? 0;
    const { action = 'save', restore, decision = 'accept', status = 200 } = options;
    const request = { id, version, base, fields, action, restore, reason, request_id: randomUUID() };
    const review = await call('owner', '/studio', request, status);
    if (status !== 200) return;
    assert.equal(review.id, id);
    assert.ok(review.changes.length > 0);
    const confirm = {
      ...request,
      confirm: review.preview,
      decision,
      review_reason: decision === 'accept' ? '' : 'Retain the reviewed text',
    };
    const saved = await call('owner', '/studio', confirm);
    assert.equal(saved.decision, decision);
    count.reviews++;
    if (decision === 'accept') {
      assert.equal(saved.version, version + 1);
      versions.set(id, saved.version);
      if (version === 0) count.created++;
      else count.changes++;
      if (action === 'promote') {
        owned(review.work.id);
        versions.set(review.work.id, 1);
        count.created++;
      }
    }
    return review;
  }
  async function portal(who, id, product = 'dispatch') {
    const ctx = await browser.newContext({
      serviceWorkers: 'block',
      viewport: who === 'reader' ? { width: 390, height: 844 } : { width: 1320, height: 900 },
    });
    contexts.push(ctx);
    await ctx.route('**/*', (route) => {
      const next = new URL(route.request().url());
      if (!['http:', 'https:'].includes(next.protocol) || next.origin === origin) return route.continue();
      count.externalRequests++;
      return route.abort();
    });
    await usePilotRole(ctx, origin, keys[who]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', () => count.pageErrors++);
    await page.goto(link(id, product));
    await page.getByRole('dialog').waitFor();
    return { page, dialog: page.getByRole('dialog') };
  }
  async function open(view, id, product = 'dispatch') {
    const { page, dialog } = view;
    const row = (await details(product === 'billing' ? 'agent' : 'reader', id, product)).record;
    const url = link(id, product);
    if (page.url() === url) {
      await button(dialog, 'Close record').click();
      await dialog.waitFor({ state: 'hidden' });
    }
    await page.goto(url);
    await dialog.getByRole('heading', { name: row.title, exact: true }).waitFor();
    await dialog.getByText(id + ' · v' + row.version + ' · ' + row.source, { exact: true }).waitFor();
    assert.equal(await button(dialog, 'Edit').count(), 0);
    if (product === 'dispatch') count.readerLinks++;
    return dialog.innerText();
  }

  try {
    for (const who of ['owner', 'reader', 'agent']) {
      const result = await api(who, '/api/v1/workspaces');
      assert.equal(result.role, who);
      if (who === 'reader')
        assert.deepEqual(
          result.workspaces.map((w) => w.scope),
          [dispatch],
        );
      else assert.deepEqual(ordered(result.workspaces.map((w) => w.scope.product)), ['billing', 'dispatch']);
    }
    const board = await call('owner', '/tasks');
    assert.equal(board.trigger, null);
    assert.deepEqual(board.jobs, []);
    const before = await call('owner');
    const billing = await call('agent', '', undefined, 200, 'billing');
    const native = byId(before.records, 'feature:visits');
    const delivery = byId(before.records, 'test:delivery');
    assert.equal(native.summary, rows.feature[0][2]);
    assert.equal(native.title, rows.feature[0][1]);
    assert.equal(byId(before.records, 'business-rule:contact').summary, rows['business-rule'][0][3]);
    assert.equal(byId(before.records, 'component:delivery').summary, rows['architecture-rule'][0][3]);
    assert.equal(delivery.title, rows.todo[0][1]);
    assert.equal(delivery.summary, rows.note[0][1]);
    assert.equal(byId(before.records, 'operation:save-visit').title, rows.work[0][2]);
    assert.equal(delivery.title, rows.work[1][2]);
    assert.ok(!before.records.some((r) => r.key.startsWith(prefix)));
    await call('reader', '/studio', {}, 403);
    await call('reader', '/create', {}, 403);
    await call('reader', '/edit', {}, 403);
    await call('reader', '/tasks', undefined, 403);
    await call('reader', '/studio', undefined, 404, 'billing');
    await call('customer', '/studio', undefined, 401);
    const writer = 'Fieldwork workflow fixture';
    const area = 'Dispatch workflow ' + prefix;
    const branch = 'fixture/' + prefix + 'visit';
    const businessFields = {
      Scope: feature,
      Owner: writer,
      Authority: 'Fieldwork synthetic source',
      Rationale: 'The visit and receipt use separate recipients.',
    };
    const snapshot = async (who, id) => {
      const info = await details(who, id);
      if (who === 'reader') {
        assert.equal(info.editable, false);
        assert.deepEqual(info.record.history, []);
        assert.deepEqual(info.reviews, []);
      }
      const { id: recordId, fields, links, version, title, summary } = info.record;
      assert.equal(version, versions.get(id));
      return { id: recordId, fields, links, version, title, summary };
    };
    let view;
    async function observe(num, id, action, checks = {}) {
      const item = journeys['WB-' + String(num).padStart(2, '0')];
      const saved = await snapshot('owner', id);
      const independent = await snapshot('reader', id);
      assert.deepEqual(independent, saved);
      assert.equal(saved.id, id);
      if (!view) view = await portal('reader', id);
      const rendered = await open(view, id);
      assert.ok(rendered.includes(saved.title));
      Object.assign(item, {
        id,
        action,
        owner: { version: saved.version, digest: hash(saved) },
        reader: { version: independent.version, digest: hash(independent), rendered: hash(rendered) },
        ...checks,
      });
      return independent;
    }

    step = 'WB-01 startup';
    await create(start, 'Dispatch orientation', rows.start[0][0], ['feature:visits']);
    const intro =
      rows.start[0][0] + ' The workbook remains the source. Read feature:visits before a change. Use Central Time.';
    await edit(start, 'Description', intro);
    assert.ok((await lookup({ trigger: 'Every request' })).start.some((r) => r.text === intro));
    assert.deepEqual((await lookup({ trigger: 'Every request' }, 'billing')).start, []);
    await observe(1, start, 'Edit the startup guidance and check product boundaries');

    step = 'WB-02 feature index';
    await change(feature, {
      Title: rows.feature[0][1] + ' · ' + prefix,
      Description: native.summary,
      'Business area': area,
      Owner: writer,
    });
    await change(feature, { Audience: 'Dispatchers', Risk: 'Missing confirmation' });
    const selected = await explore({ section: 'features', filters: { area } });
    assert.deepEqual(ids(selected.list.cards), [feature]);
    const initial = (await explore({ id: feature })).detail.counts;
    assert.equal(initial['business-rule'] ?? 0, 0);
    await observe(2, feature, 'Filter an edited feature by area and recompute its rule totals');

    step = 'WB-03 rule edit and restore';
    const wording = rows['business-rule'][0][3];
    await change(business, {
      ...businessFields,
      Title: rows['business-rule'][0][2],
      'Canonical text': wording,
      'Related records': [feature, 'operation:save-visit'].join('\n'),
      'Affected paths': delivery.evidence[0].path,
    });
    const previous = await call('reader');
    await change(business, { 'Canonical text': 'Discarded proposal' }, { decision: 'reject' });
    assert.equal((await snapshot('reader', business)).summary, wording);
    await change(business, { 'Canonical text': wording + ' Check the site.' });
    assert.notEqual((await snapshot('reader', business)).summary, wording);
    assert.deepEqual(await call('reader', '/captures/' + previous.capture), previous);
    await change(business, {}, { action: 'restore', restore: 1 });
    const history = await details('owner', business);
    assert.ok(
      history.reviews.some((r) => r.state === 'reject') && history.record.history.some((r) => r.action === 'restore'),
    );
    assert.equal(
      (await lookup({ kind: 'business-rule', query: wording })).matches.some((r) => r.id === business),
      true,
    );
    assert.equal(
      (
        await observe(3, business, 'Reject a proposal, review new wording and restore the original', {
          priorReaderCapture: previous.capture,
          wordingDigest: digestText(wording),
        })
      ).summary,
      wording,
    );

    step = 'WB-04 architecture and test references';
    await change(architecture, {
      ...businessFields,
      Title: rows['architecture-rule'][0][2],
      'Canonical text': rows['architecture-rule'][0][3],
      'Related records': [feature, 'component:delivery'].join('\n'),
      'Affected paths': shared,
    });
    const criterion = JSON.parse(delivery.fields.Criteria)[0];
    await change(test, {
      Title: 'Dispatch policy check',
      Description: delivery.summary,
      Given: delivery.fields.Given,
      When: delivery.fields.When,
      'Related records': [architecture, feature].join('\n'),
      Criteria: JSON.stringify([{ ...criterion, rule: architecture }]),
    });
    const outcome = (await details('reader', architecture)).evidence;
    assert.deepEqual(
      outcome.map((r) => [r.id, r.status, r.mapped]),
      [[test, 'not run', true]],
    );
    const totals = (await explore({ id: feature })).detail.counts;
    assert.deepEqual([totals['business-rule'], totals['architecture-rule']], [1, 1]);
    Object.assign(journeys['WB-02'], {
      businessRules: totals['business-rule'],
      architectureRules: totals['architecture-rule'],
    });
    const scopeRule = await observe(4, architecture, 'Check the separate architecture rule and its unrun assertion', {
      evidence: outcome[0].status,
      wordingDigest: digestText(rows['architecture-rule'][0][3]),
    });
    assert.equal(scopeRule.summary, rows['architecture-rule'][0][3]);
    assert.ok(scopeRule.links.includes('component:delivery') && scopeRule.fields['Affected paths'] === shared);

    step = 'WB-05 owner answers a question in the portal';
    await change(todo, {
      Title: rows.todo[0][1],
      Description: 'Can a billing contact receive the visit confirmation?',
      Owner: writer,
      Scope: feature,
      'Related records': [feature, business].join('\n'),
      Type: 'Question',
      Priority: 'High',
      Status: 'Needs input',
      Branch: branch,
    });
    await change(
      todo,
      { Status: 'Done', Verification: 'Check', 'Completion reason': 'Attempt without answer' },
      { status: 422 },
    );
    const editor = await portal('owner', todo);
    const dialog = editor.dialog;
    await button(dialog, 'Edit').click();
    const answer = 'No. Keep the visit and show a warning.';
    await dialog.getByLabel('Answer', { exact: true }).fill(answer);
    await dialog.getByRole('combobox', { name: 'Status', exact: true }).selectOption('Done');
    await dialog.getByLabel('Verification', { exact: true }).fill('Compare the Dispatch site contact policy.');
    await dialog.getByLabel('Completion reason', { exact: true }).fill('Question answered in the fixture.');
    await dialog.getByRole('textbox', { name: 'Reason for this change' }).fill(reason);
    await button(dialog, 'Review change').click();
    await dialog.getByRole('heading', { name: 'Review this exact change' }).waitFor();
    await button(dialog, 'Confirm this exact change').click();
    await dialog.getByText(answer, { exact: true }).waitFor();
    versions.set(todo, 2);
    count.changes++;
    count.reviews++;
    const answered = await observe(
      5,
      todo,
      'Reject incomplete resolution, then answer and verify a question in the portal',
    );
    assert.equal(answered.fields.Answer, answer);
    assert.equal(answered.fields.Status, 'Done');
    assert.equal(answered.fields.Branch, branch);
    await change(bug, {
      Title: 'Check address availability',
      Description: 'Record the unresolved address gap.',
      Type: 'Bug',
      Scope: feature,
      Priority: 'High',
      Owner: writer,
      Status: 'Ready',
      'Related records': business,
    });

    step = 'WB-06 preserve promoted idea';
    await change(idea, {
      Title: rows.idea[0][1],
      Description: 'Remind the dispatcher after a site update.',
      Priority: 'Normal',
      Scope: feature,
      Owner: writer,
      Effort: 'S',
      'Parked reason': 'Await the site update.',
    });
    await change(idea, { 'Parked reason': '' });
    await change(idea, {}, { action: 'promote' });
    await change(idea, {}, { action: 'promote', status: 409 });
    const task = fixture('todo', rows.idea[0][0]);
    const promoted = await observe(6, idea, 'Unpark and promote once, checking the reverse link and effort history');
    assert.equal(promoted.fields.Effort, 'S');
    assert.equal(promoted.fields['Resulting work'], task);
    assert.deepEqual((await snapshot('reader', task)).links, [idea]);
    assert.ok((await details('owner', idea)).record.history.some((h) => h.previous === 'Await the site update.'));

    step = 'WB-07 preserve gaps after closing related work';
    await create(gap, rows.gap[0][1], 'The dispatcher cannot verify the recipient address.', [
      feature,
      business,
      bug,
      test,
    ]);
    await edit(gap, 'Owner', writer);
    await edit(gap, 'Severity', 'High');
    await edit(gap, 'State', 'Open');
    await edit(gap, 'Next verification', 'Check the address before delivery.');
    await change(bug, {
      Status: 'Done',
      Verification: 'Recorded gap',
      'Completion reason': 'Tracking moved to the gap.',
    });
    const unresolved = await observe(7, gap, 'Close the linked bug and keep the unverified gap open');
    assert.equal(unresolved.fields.State, 'Open');
    assert.ok((await lookup({ id: feature, brief: true, include_work: true })).open_issues.some((r) => r.id === gap));
    assert.equal((await details('reader', test)).evidence[0].status, 'not run');

    step = 'WB-08 vocabulary rename and recovery';
    await create(tag, rows.tag[0][0], rows.tag[0][1]);
    await edit(tag, 'Scope', 'surface');
    await edit(tag, 'Origin', 'Fieldwork workbook');
    await change(feature, { Tags: tag, 'Related records': tag });
    const rename = await edit(tag, 'Title', 'Visit scheduling desk');
    assert.ok((await details('reader', feature)).linked.some((r) => r.id === tag && r.title === rename.value));
    await call('owner', '/edit', rename, 409);
    await edit(tag, 'Title', rows.tag[0][0]);
    const restored = await observe(8, tag, 'Rename a linked term, reject a stale edit and restore its title');
    assert.ok((await details('reader', feature)).linked.some((r) => r.id === tag && r.title === restored.title));
    assert.ok((await details('owner', tag)).record.history.some((h) => h.previous === rename.value));

    step = 'WB-09 freshness, inheritance and note limit';
    const scopeFields = {
      Type: 'Observation',
      Scope: feature,
      Origin: delivery.evidence[0].path,
      Revision: before.revision,
      'Last verified': new Date().toISOString().slice(0, 10),
      Freshness: 'Current',
    };
    await change(note, {
      ...scopeFields,
      Title: 'Contact policy',
      Description: rows.note[0][1],
      Tags: tag,
      'Related records': business,
    });
    await change(note, { Revision: 'superseded' });
    assert.equal((await details('reader', note)).stale, true);
    await change(note, {}, { action: 'restore', restore: 1 });
    assert.equal((await details('reader', note)).stale, false);
    const inherited = fixture('note', 'inherited');
    await change(inherited, {
      ...scopeFields,
      Title: 'Review dispatch guidance',
      Description: 'An area note.',
      Scope: '@area:' + area,
    });
    for (let i = 2; i <= 8; i++) {
      await change(
        fixture('note', 'limit-' + i),
        { ...scopeFields, Title: 'Fieldwork note ' + i, Description: 'Limit check ' + i },
        { status: i === 8 ? 409 : 200 },
      );
    }
    const attached = (await call('reader', '/studio?' + new URLSearchParams({ kind: 'note', target: feature }))).rows;
    assert.equal((await details('reader', note)).note_count, 7);
    assert.equal(attached.filter((r) => r.scope === feature).length, 7);
    assert.equal(byId(attached, inherited).scope, '@area:' + area);
    await observe(9, note, 'Recover stale evidence and reject an eighth direct note', { direct: 7, inherited: 1 });

    step = 'WB-10 resume ordered work';
    const plan = rows.work.map((row) => row[1] + '. ' + row[2]).join('\n');
    await create(work, 'Visit review', plan, [todo, business, feature]);
    await edit(work, 'Branch', branch);
    await edit(work, 'Owner', writer);
    await edit(work, 'Status', 'In progress');
    await edit(work, 'Notes', 'Step 1 checked. Resume at step 2.');
    await edit(work, 'Next action', rows.work[1][2]);
    const resume = await open(view, work);
    assert.ok(resume.includes(rows.work[1][2]) && resume.includes('Resume at step 2.'));
    await edit(work, 'Verification evidence', delivery.evidence[0].path + ':' + criterion.line);
    await edit(work, 'Notes', 'Step 1 checked. Step 2 reviewed.');
    await edit(work, 'Next action', 'Request owner handoff.');
    const resumed = await observe(10, work, 'Return to the second ordered checkpoint under one parent ID', {
      steps: rows.work.length,
    });
    assert.equal(resumed.summary, plan);
    assert.equal(resumed.fields.Branch, branch);
    assert.ok(resumed.links.includes(todo));
    assert.ok((await details('owner', work)).record.history.some((r) => r.previous.includes('Resume at step 2.')));

    step = 'WB-11 draft design and feedback';
    const feedback = 'Fixture feedback ' + prefix + ' Keep the warning beside the save result.';
    await create(design, rows.design[0][1], 'Compare a banner with an inline warning.', [work, feature]);
    await edit(design, 'Lifecycle', 'Draft');
    await edit(design, 'Owner', writer);
    await edit(design, 'Detail document', 'Banner or inline warning?');
    await edit(design, 'Detail document', feedback);
    const draft = await observe(
      11,
      design,
      'Read the edited internal draft, preserving feedback and blocking publication',
    );
    assert.equal(draft.fields['Detail document'], feedback);
    assert.equal(draft.fields.Lifecycle, 'Draft');
    assert.ok((await details('owner', design)).record.history.some((h) => h.previous === 'Banner or inline warning?'));
    const publicKey = 'preview' + randomBytes(4).toString('hex');
    await call(
      'owner',
      '/publication',
      {
        id: design,
        version: draft.version,
        revision: 0,
        customer_key: publicKey,
        title: 'Visit draft',
        summary: 'Internal draft',
        production_evidence: 'No production evidence',
        enabled: true,
        reason,
      },
      409,
    );
    const publicApi = '/api/v1/customer/knowledge';
    for (const query of [prefix, design, feedback, draft.title]) {
      assert.deepEqual(await api('customer', publicApi, { query }), { records: [] });
    }
    await api('customer', publicApi + '/' + publicKey, undefined, 404);
    await api('customer', publicApi + '/' + publicKey + '/export', undefined, 404);

    step = 'WB-12 task guidance';
    const [ordinal, instruction, trigger] = rows['agent-rule'][0];
    await change(policy, {
      Title: 'Recipient rule ' + ordinal,
      Description: instruction,
      'Applies when': trigger,
      'Applies to': 'Dispatch',
      Origin: workbook.tabs['agent-rule'].name + ' ' + ordinal,
      Owner: writer,
      Scope: feature,
      'Related records': feature,
      Lifecycle: 'Draft',
      Why: 'Check the right recipient.',
    });
    const appears = (data) => data.guidance.some((r) => r.id === policy && r.rule === instruction);
    assert.ok(!appears(await lookup({ trigger })));
    await change(policy, { Lifecycle: 'Active' });
    assert.ok(appears(await lookup({ trigger })));
    assert.ok(!appears(await lookup({ trigger: 'Every request' })));
    assert.ok(!appears(await lookup({ trigger }, 'billing')));
    assert.ok(
      (await lookup({ id: feature, brief: true })).applicable_instructions.some(
        (r) => r.id === policy && r.instruction === instruction,
      ),
    );
    await observe(12, policy, 'Exclude draft instructions and check the exact trigger and product', { ordinal });

    step = 'WB-13 live typed references';
    const options = async (kind, who = 'reader') => {
      const result = await call(who, '/studio?' + new URLSearchParams({ kind, options: 'true' }));
      assert.equal(result.rows.length, result.total);
      return ids(result.rows);
    };
    const beforeIds = await options('work');
    const extra = fixture('work', 'followup');
    assert.ok(!beforeIds.includes(extra));
    await create(extra, 'Dispatch follow-up', 'Review the next visit.', [work, todo]);
    const book = await call('owner');
    const sizes = {};
    for (const kind of ['business-rule', 'architecture-rule', 'todo', 'work']) {
      const primary = ids(
        book.records.filter((r) => r.kind === kind && !['Retired', 'Deleted'].includes(r.fields.Lifecycle)),
      );
      for (const who of ['owner', 'reader']) assert.deepEqual(await options(kind, who), primary);
      sizes[kind] = primary.length;
    }
    assert.deepEqual(await options('work'), ordered([...beforeIds, extra]));
    const mapped = [business, architecture, todo, work];
    for (const id of mapped) assert.ok((await options(id.split(':')[0])).includes(id));
    await edit(extra, 'Related records', mapped.join('\n') + '\nwork:missing', 422);
    await edit(extra, 'Related records', mapped.join('\n'));
    const links = await observe(
      13,
      extra,
      'Compare live picker sets, add a work ID and reject an unresolved reference',
      { sizes },
    );
    assert.deepEqual(links.links, mapped);
    await button(dialog, 'Close record').click();
    await dialog.waitFor({ state: 'hidden' });
    await button(editor.page, 'New record').click();
    const picker = dialog.getByRole('searchbox', { name: 'Link related records' });
    for (const id of [...mapped, extra]) {
      await picker.fill(id);
      await dialog.locator('.st-picks').getByText(id, { exact: true }).click();
      await button(dialog, 'Remove ' + id).waitFor();
    }
    await button(dialog, 'Cancel').click();

    step = 'WB-14 no scheduled work';
    await change(job, {
      Title: 'Delivery audit',
      Description: 'Review delivery rules when explicitly requested.',
      Scope: feature,
      Owner: writer,
      Schedule: rows.job[0][2],
      'Time zone': 'America/Chicago',
      Enabled: 'No',
    });
    await change(job, { Provider: 'sample' }, { status: 422 });
    await change(job, { Trigger: 'Review only', Environment: 'Isolated Fieldwork' });
    const registered = await observe(14, job, 'Check disabled schedule intent and absence of provider observations');
    for (const who of ['reader', 'owner']) {
      const observed = byId((await call(who, '/indexing')).jobs, job);
      assert.equal(observed.enabled, 'No');
      assert.equal(observed.schedule, rows.job[0][2]);
      assert.equal(observed.timezone, registered.fields['Time zone']);
      assert.equal(observed.sync, null);
      assert.deepEqual(observed.runs, []);
    }
    assert.deepEqual((await call('owner', '/tasks')).jobs, board.jobs);

    step = 'source-only Billing';
    const billingId = 'business-rule:contact';
    const other = await portal('agent', billingId, 'billing');
    assert.ok((await open(other, billingId, 'billing')).includes(products.billing.rule));
    const scoped = (await lookup({ id: billingId }, 'billing')).record;
    assert.equal(scoped.summary, products.billing.rule);
    assert.notEqual(scoped.summary, wording);
    assert.ok(scoped.links.includes('feature:receipts'));
    const receipt = (await explore({ id: 'operation:send-receipt' }, 'billing')).detail;
    assert.ok(receipt.branches.some((b) => b.steps.some((s) => s.rules.includes(billingId))));
    assert.ok(receipt.spans.some((s) => s.path === shared && s.status === 'Current'));
    const billingTest = (await lookup({ tests: true, id: billingId }, 'billing')).cases;
    assert.deepEqual(
      billingTest.map((t) => [t.id, t.then]),
      [['test:delivery', products.billing.expectation]],
    );
    await call('agent', '/studio?id=' + encodeURIComponent(feature), undefined, 404, 'billing');
    const afterBilling = await call('agent', '', undefined, 200, 'billing');
    assert.deepEqual(afterBilling, billing);
    assert.ok(!JSON.stringify(afterBilling).includes(prefix));

    step = 'recheck unmodified source records and all reader links';
    const after = await call('owner');
    assert.deepEqual(
      after.records.filter((r) => !r.key.startsWith(prefix)),
      before.records,
    );
    assert.equal(after.records.length - before.records.length, count.created);
    const finalVersions = Object.fromEntries(
      Object.values(journeys).map(({ id }) => [id, byId(after.records, id).version]),
    );
    for (const [id, version] of Object.entries(finalVersions)) assert.equal(version, versions.get(id));
    assert.equal(count.pageErrors, 0);
    assert.equal(count.externalRequests, 0);
    assert.equal(
      Object.values(journeys).filter((r) => r.owner?.digest && r.owner.digest === r.reader?.digest).length,
      14,
    );
    return {
      scope: 'fieldwork/example/dispatch',
      xlsx: workbook.xlsx,
      automated: true,
      roles: Object.keys(access),
      requests: access,
      workflow: journeys,
      ids: Object.keys(finalVersions),
      idVersions: finalVersions,
      sourceOnly: {
        scope: 'fieldwork/example/billing',
        role: 'agent',
        capture: billing.capture,
        sharedPath: shared,
        branches: receipt.branches.length,
        criteria: billingTest.length,
        unchanged: true,
      },
      ...count,
      originalRecordsUnchanged: before.records.length,
      elapsedMs: Math.round(performance.now() - begin),
      limits: [
        'Role credentials are automated. No human sign-off or cutover.',
        'The fixture exercises prefixed records. The workbook stays authoritative.',
        'Work checkpoints are text under one work ID. Tags are linked records. No vocabulary enforcement is inferred.',
        'The schedule remains disabled. No external provider or job was contacted.',
      ],
    };
  } catch (error) {
    let description = String(error?.message || 'failed check').slice(0, 600);
    for (const value of Object.values(keys)) description = description.replaceAll(value, '[credential]');
    throw new Error('Fieldwork workbook workflow check · ' + step + ' · ' + description);
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
}
