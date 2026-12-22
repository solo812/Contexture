import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform } from 'node:os';
import { join } from 'node:path';
import { explorerFixture } from './explorer-fixture.mjs';

test('P01.1–3 project a scoped branch and reject stale or unavailable proof', async (t) => {
  const { request, agent, root, owner } = await explorerFixture(t);
  const id = 'operation:refund';
  await request({ id }, 'not-a-credential', 401);
  await request({ id }, owner, 404, 'absent');
  const other = await request({ id }, owner, 200, 'other');
  assert.equal(other.detail.card.title, 'Other product sentinel');
  assert.equal(other.detail.linked.length, 0);
  const result = await request({ id }, agent);
  assert.equal(result.scope.product, 'commerce');
  assert.equal(result.access, 'agent');
  assert.ok(!JSON.stringify(result).includes('sentinel'));
  const { detail } = result;
  assert.deepEqual(
    detail.branches.map((b) => b.steps.length),
    [5, 4, 2]
  );
  assert.equal(detail.branches[2].steps[1].span, null);
  const check = detail.branches[0].steps[2];
  assert.equal(detail.branches[0].boundary.step, 3);
  assert.equal(detail.branches[0].boundary.observed, '>=');
  assert.equal(detail.branches[2].boundary, null);
  assert.deepEqual(check.rules, ['business-rule:threshold']);
  assert.equal(detail.linked.find((r) => r.id === check.rules[0]).status, 'Approved');
  assert.match(detail.fields['Coverage gap'], /No boundary assertion/);
  assert.equal(detail.outcomes.length, 0);
  assert.match(detail.spans[check.span].excerpt, /cents >= 50000/);
  assert.equal(detail.spans[check.span].status, 'Current');
  assert.ok(detail.spans[check.span].usages.includes('operation:return'));
  const blocked = await request({ id: 'feature:locked' }, agent, 404);
  assert.deepEqual(blocked, await request({ id: 'feature:absent' }, agent, 404));
  assert.ok(!JSON.stringify(blocked).includes('internal-only-example'));
  assert.equal((await request({ section: 'search', q: 'HiddenSentinel.cs' }, agent)).list.total, 0);
  assert.equal((await request({ section: 'search', q: 'HiddenSentinel.cs' }, owner)).list.total, 1);
  for (const q of ['refnud', 'Issue a refund', 'RefundPolicy.cs', '/orders/refund']) {
    const hit = await request({ section: 'search', q }, agent);
    assert.ok(hit.list.cards.some((r) => r.id === id && r.reason));
    assert.ok(!JSON.stringify(hit).includes('cents >= 50000'));
  }
  const file = join(root, 'contexture/products/commerce/backend.json');
  const entries = JSON.parse(readFileSync(file, 'utf8'));
  entries[0].digest = '1'.repeat(64);
  writeFileSync(file, JSON.stringify(entries));
  const changed = await request({ id }, agent);
  assert.notEqual(changed.inventory, result.inventory);
  assert.equal(changed.detail.spans[check.span].status, 'Stale');
  assert.equal(changed.detail.branches[0].boundary, null);
  assert.equal(changed.detail.incomplete, true);
  assert.equal(changed.detail.spans[1].status, 'Current');
});

test('P01.2 compare only the mapped rule, version, digest and exact line of the selected branch', async (t) => {
  const { request, root } = await explorerFixture(t);
  const file = join(root, 'contexture/products/commerce/operations/refund.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  const paths = JSON.parse(record.fields['Entry paths']);
  const clips = JSON.parse(record.fields['Source excerpts']);
  const branch = paths[0];
  // An unrelated rule-bearing step and a multi-line excerpt precede this check.
  branch.steps[0].rules = branch.steps[2].rules;
  branch.steps[2].line = 2;
  clips[0].code = 'recordRequest();\n' + clips[0].code;
  clips[0].end = 2;
  clips[0].digest = createHash('sha256').update(clips[0].code).digest('hex');
  const backend = join(root, 'contexture/products/commerce/backend.json');
  const files = JSON.parse(readFileSync(backend, 'utf8'));
  files[0].digest = clips[0].digest;
  writeFileSync(backend, JSON.stringify(files));
  for (const path of paths) if (path.boundary) path.boundary.digest = clips[0].digest;
  async function read() {
    record.fields['Source excerpts'] = JSON.stringify(clips);
    record.fields['Entry paths'] = JSON.stringify(paths);
    writeFileSync(file, JSON.stringify(record));
    return (await request({ id: record.id })).detail;
  }
  const [valid, wrongLine] = (await read()).branches;
  assert.equal(valid.boundary.step, 3);
  assert.equal(valid.steps[2].line, 2);
  assert.equal(wrongLine.boundary, null);
  for (const [key, changed] of Object.entries({
    rule: 'business-rule:unknown', version: 2, digest: '2'.repeat(64), observed: '>', limit: 5000, step: 1,
  })) {
    const original = branch.boundary[key];
    branch.boundary[key] = changed;
    assert.equal((await read()).branches[0].boundary, null, key);
    branch.boundary[key] = original;
  }
  clips.push({ ...clips[0], code: 'Different comparison' });
  const [ambiguous] = (await read()).branches;
  assert.equal(ambiguous.steps[2].span, null);
  assert.equal(ambiguous.boundary, null);
});

test('P01.2 prioritize failures after the first hundred criteria and count the full visible set', async (t) => {
  const runner = randomBytes(32).toString('hex');
  const { request, root, path, base, agent } = await explorerFixture(t, {
    env: { CONTEXTURE_RUNNER_TOKEN: runner, CONTEXTURE_CASE_SCOPE: 'sample/local/commerce' },
  });
  const id = 'operation:refund';
  const directory = join(root, 'contexture/products/commerce/tests');
  mkdirSync(directory, { recursive: true });
  for (const key of ['batch-a', 'batch-b', 'batch-c', 'private']) {
    const criteria = Array.from({ length: 50 }, (_, i) => ({
      key: 'criterion-' + i, then: 'Expected outcome ' + i, level: 'Unit', setup: 'Support refund',
      path: 'src/RefundPolicy.cs', line: 1, end: 1, assertion: 'Check the resulting decision',
    }));
    const record = {
      kind: 'test', key, id: 'test:' + key, title: key, summary: key, version: 1,
      fields: { Criteria: JSON.stringify(criteria), Access: key === 'private' ? 'owner' : 'agent' },
      links: [id], editable: [], history: [],
    };
    writeFileSync(join(directory, key + '.json'), JSON.stringify(record));
  }
  const { revision, inventory } = await request({ id }, agent);
  const run = await fetch(base + path + '/context/studio/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + runner },
    body: JSON.stringify({
      id: 'late-failure', test: 'test:batch-c', version: 1, revision, fingerprint: inventory, suite: 'Boundary',
      input: 'equality', environment: 'fixture', observed_at: new Date(Date.now() - 60_000).toISOString(), evidence: 'synthetic',
      results: [{ criterion: 'criterion-49', status: 'failed', actual: 'Unexpected hold' }],
    }),
  });
  assert.equal(run.status, 200, await run.text());
  const { detail } = await request({ id }, agent);
  assert.deepEqual(detail.outcome_counts, { failed: 1, 'not run': 149 });
  assert.equal(detail.outcomes.length, 100);
  assert.equal(detail.outcomes[0].status, 'failed');
  assert.equal(detail.outcomes[0].criterion, 'criterion-49');
});

test('P02.1–4 bounded search, scope, caller expectations, cursor invalidation and index rebuild', async (t) => {
  const { request, root, owner, agent } = await explorerFixture(t, { scale: true });
  const run = (body) => request(body, owner, 200, 'scale');
  const times = [];
  let first;
  for (let i = 0; i < 6; i++) {
    const start = performance.now();
    const response = await run({ section: 'search', q: 'SV-011' });
    assert.equal(response.list.cards[0].id, 'business-rule:SV-011');
    assert.match(response.list.cards[0].reason, /^Exact/);
    times.push(Math.round(performance.now() - start));
    if (first) assert.deepEqual(response.list, first.list);
    first = response;
  }
  t.diagnostic(
    JSON.stringify({
      platform: platform(),
      arch: arch(),
      cpu: cpus()[0].model,
      bytes: Buffer.byteLength(JSON.stringify(first)),
      coldMs: times[0],
      warmMs: times.slice(1),
    })
  );
  // P12.4 synthetic rehearsal. Real pilot measurements require the agreed workload and participants.
  const queries = [
    ['SV-011', 'business-rule:SV-011', true],
    ['feature:F144', 'feature:F144', true],
    ['F001', 'feature:F001', true],
    ['component:part3', 'component:part3', true],
    ['Missing contact', 'business-rule:SV-011'],
    ['Book an appointment', 'feature:F001'],
    ['Email billing confirmation', 'feature:F144'],
    ['schedule a service visit', 'feature:F001'],
    ['/api/reschedule-a-visit', 'feature:F002'],
    ['cancel a service', 'feature:F003'],
    ['/api/validate-a-field-value', 'feature:F137'],
    ['Track product versions', 'feature:F248'],
    ['payment receipt', 'feature:F144'],
    ['OutboxDispacther', 'component:part3'],
    ['NotificationPolciy', 'component:part0'],
    ['OfflineQueu', 'component:part5'],
    ['VisittEditor', 'component:part1'],
    ['Core/Access/TenantScope.cs', 'component:part2'],
    ['ActivityTimeline.tsx', 'component:part4'],
    ['ReportBuilder.cs', 'component:part6'],
  ];
  const distributions = {};
  async function measure(name, body) {
    const start = performance.now();
    const response = await run(body);
    (distributions[name] ??= []).push({
      ms: Math.round(performance.now() - start),
      bytes: Buffer.byteLength(JSON.stringify(response)),
    });
    return response;
  }
  const misses = [];
  for (const [q, id, exact] of queries) {
    const { list } = await measure('warm-search', { section: 'search', q });
    const rank = list.cards.findIndex((r) => r.id === id) + 1;
    if (exact) assert.equal(rank, 1, q);
    if (!rank || rank > 5) misses.push(q);
  }
  for (let trial = 0; trial < 10; trial++) {
    await measure('detail', { id: trial % 2 ? 'feature:F144' : 'feature:F001' });
    await measure('callers', { section: 'features', filters: { component: 'component:part0' } });
  }
  const measurements = {};
  for (const [name, rows] of Object.entries(distributions)) {
    measurements[name] = { n: rows.length };
    for (const key of ['ms', 'bytes']) {
      const series = rows.map((r) => r[key]).sort((a, b) => a - b);
      measurements[name][key] = [0.5, 0.95].map((p) => series[Math.ceil(series.length * p) - 1]);
    }
  }
  t.diagnostic(JSON.stringify({ topFive: queries.length - misses.length, misses, measurements }));
  assert.ok(misses.length <= 2, JSON.stringify(misses));
  const { list } = await run({ section: 'features' });
  const matched = (await run({ section: 'features', q: 'SV-011' })).list;
  assert.equal(matched.total, 1);
  assert.equal(matched.cards[0].id, 'feature:F001');
  assert.match(matched.cards[0].reason, /SV-011/);
  assert.equal(list.total, 300);
  assert.equal(list.totals['business-rule'], 3300);
  assert.equal(list.facets.area.length, 15);
  assert.equal(list.facets.component.length, 7);
  assert.notEqual(list.cards[0].rules, list.cards[1].rules);
  assert.equal(list.cards.length, 12);
  assert.equal(
    (
      await run({
        section: 'features',
        filters: { area: 'Service scheduling', actor: 'Dispatcher', risk: 'Failing check' },
      })
    ).list.total,
    1
  );
  const component = 'component:part0';
  assert.equal((await run({ id: component })).detail.counts.feature, 52);
  const filters = { component };
  let cursor;
  const callers = [];
  do {
    const page = (await run({ section: 'features', filters, cursor })).list;
    assert.equal(page.total, 52);
    assert.equal(
      page.facets.expectation.reduce((sum, f) => sum + f.count, 0),
      52
    );
    callers.push(...page.cards);
    cursor = page.next;
  } while (cursor);
  const expected = [];
  for (let i = 1; i <= 300; i++)
    if (i <= 10 || (i >= 201 && i <= 220) || i === 144 || (i % 13 === 0 && i !== 143))
      expected.push('feature:F' + String(i).padStart(3, '0'));
  assert.deepEqual(
    callers.map((c) => c.id),
    expected
  );
  assert.equal(callers[0].expectation, 'Site contact');
  assert.match(callers.find((c) => c.key === 'F144').requirement, /verified billing contact/);
  const risk = await run({ section: 'features', filters: { component, risk: 'Recheck' } });
  assert.deepEqual(
    risk.list.cards.map((c) => c.key),
    ['F144']
  );
  await request({ section: 'features', cursor: list.next }, agent, 409, 'scale');
  await request({ section: 'features', cursor: list.next, filters }, owner, 409, 'scale');
  const file = join(root, 'contexture/products/scale/features/F300.json');
  const old = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...old, title: 'A change between pages' }));
  await request({ section: 'features', cursor: list.next }, owner, 409, 'scale');
  assert.equal((await run({ section: 'features' })).list.total, 300);
});

test(
  'Guide pages and workspace tools share one navigation on first load, return and phone',
  { skip: !process.env.CONTEXTURE_PLAYWRIGHT_MODULE },
  async (t) => {
    const { base, scope } = await explorerFixture(t);
    const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const executablePath = process.env.CONTEXTURE_CHROMIUM;
    const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(6000);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const nav = page.getByRole('navigation', { name: 'Product sections' });
    const shell = async () => {
      await page.mouse.move(0, 0);
      await page.locator('main h1').first().waitFor();
      return nav.getByRole('button', { name: 'Product map' }).evaluate((el) => {
        const style = getComputedStyle(el);
        const sidebar = el.closest('aside');
        const heading = getComputedStyle(document.querySelector('main h1'));
        return {
          foreground: style.color, rail: getComputedStyle(sidebar).backgroundColor, logo: sidebar.querySelector('img')?.src,
          font: heading.fontFamily, size: heading.fontSize, primary: heading.getPropertyValue('--primary'),
          entries: [...sidebar.querySelectorAll('nav[aria-label="Product sections"] > button, nav[aria-label="Product sections"] [role=group] > button')].map((b) => b.textContent.replace(/\d+$/, '')),
        };
      });
    };
    // A fresh guide document has never requested the lazy tool stylesheet. Tools open in the same shell and navigation.
    await page.goto(base + '/#guide?' + new URLSearchParams(scope));
    const guide = await shell();
    assert.match(guide.logo, /contexture-mark/);
    assert.equal(guide.foreground, 'rgb(70, 89, 112)');
    assert.equal(await button('Product explorer').count(), 0);
    await nav.getByText('Work and maintenance').click();
    await nav.getByRole('button', { name: 'Record studio' }).click();
    await page.getByRole('heading', { name: 'Record studio' }).waitFor();
    assert.deepEqual(await shell(), guide);
    await page.reload();
    assert.deepEqual(await shell(), guide);
    // An older explorer link to a record opens the record's own page on the matching part.
    await page.goto(base + '/#atlas?' + new URLSearchParams({ ...scope, section: 'features', id: 'feature:payments', only: 'tests' }));
    await page.waitForURL(/#guide\?.*part=verification/);
    await page.getByRole('button', { name: 'Verification', pressed: true }).waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    const menu = button('Menu');
    const drawer = page.getByRole('dialog', { name: 'Product navigation' });
    await menu.waitFor();
    await menu.click();
    await drawer.getByRole('button', { name: /^Features\b/ }).click();
    await drawer.waitFor({ state: 'hidden' });
    await page.getByRole('heading', { name: 'Features', exact: true }).waitFor();
    assert.ok(await page.locator('main').evaluate((el) => el === document.activeElement));
    for (const destination of ['Indexing', 'Product map']) {
      await menu.click();
      await drawer.waitFor();
      assert.ok(await drawer.locator('nav button, nav summary').evaluateAll((all) => {
        const items = all.filter((el) => el.checkVisibility());
        return items.length > 1 && items.every((el, i) => el.scrollWidth <= el.clientWidth && el.offsetHeight >= 44 &&
          (!i || el.getBoundingClientRect().top >= items[i - 1].getBoundingClientRect().bottom));
      }));
      await page.keyboard.press('Escape');
      assert.ok(await menu.evaluate((el) => el === document.activeElement));
      await menu.click();
      if (destination === 'Indexing') await drawer.getByText('Work and maintenance').click();
      await drawer.getByRole('button', { name: destination, exact: true }).click();
      await drawer.waitFor({ state: 'hidden' });
      await page.locator('main h1').first().waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
);

test(
  'P01.1–4 P02.1–4 authenticated desktop, phone, back, recovery, pins and shared caller',
  { skip: !process.env.CONTEXTURE_PLAYWRIGHT_MODULE },
  async (t) => {
    const { base, owner, agent, scope } = await explorerFixture(t, { scale: true });
    const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const executablePath = process.env.CONTEXTURE_CHROMIUM;
    const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base + '/')) errors.push('unexpected network request');
    });
    const captures = process.env.CONTEXTURE_CAPTURE_DIR;
    const capture = async (suffix, options = {}) => {
      if (captures) {
        mkdirSync(captures, { recursive: true });
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: join(captures, 'explorer-' + suffix + '.png'),
          caret: 'hide',
          ...options,
        });
      }
    };
    const url = (params, view = 'atlas') =>
      base + '/#' + view + '?' + new URLSearchParams({ ...scope, ...params });
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
    const visible = (s) => page.getByText(s, { exact: true }).first().waitFor();
    const fits = async () =>
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(url({ section: 'operations', id: 'operation:refund', only: 'implementation' }));
    await visible('Settle and send receipt');
    await fits();
    if (captures) {
      await page.setViewportSize({ width: 1216, height: 860 });
      await capture('desktop');
    }
    assert.equal(new URL(page.url()).hash.includes('ticket='), false);
    await page.getByText('View impact', { exact: true }).click();
    const comparison = page.getByRole('table', { name: 'Boundary comparison' });
    const at = (value) => comparison.getByRole('row').filter({ hasText: value }).locator('td').allTextContents();
    assert.deepEqual(await at('$499.99'), ['Settle', 'Settle', 'Settle']);
    assert.deepEqual(await at('$500.00'), ['Settle', 'HoldMismatch', 'Settle']);
    assert.deepEqual(await at('$500.01'), ['Hold', 'Hold', 'Hold']);
    await page.getByLabel('Proposed limit ($)').fill('750');
    assert.deepEqual(await at('$750.00'), ['Hold', 'Hold', 'SettleChanged']);
    if (captures) {
      await comparison.click();
      await page.locator('.ax-notice').screenshot({ path: join(captures, 'explorer-impact.png') });
      await page.setViewportSize({ width: 1440, height: 960 });
    }
    await page.getByRole('combobox', { name: 'Actor', exact: true }).selectOption('exempt');
    assert.deepEqual(await at('$500.00'), ['Settle', 'Settle', 'Settle']);
    await page.getByLabel('Proposed limit ($)').fill('12.345');
    await page.getByRole('alert').filter({ hasText: 'positive amount' }).waitFor();
    await page.getByLabel('Proposed limit ($)').fill('500');
    await page.getByRole('combobox', { name: 'Actor', exact: true }).selectOption('standard');
    await page.setViewportSize({ width: 720, height: 480 });
    await fits();
    await page.setViewportSize({ width: 390, height: 844 });
    await fits();
    await capture('impact-phone', { fullPage: true });
    await page.setViewportSize({ width: 1440, height: 960 });
    const branch = page.getByRole('combobox', { name: 'Branch' });
    await branch.selectOption('held');
    await visible('Approval requested');
    await click('List');
    const policy = page.getByRole('button', { name: /Approval check/ }).first();
    await policy.focus();
    await page.keyboard.press('Enter');
    await page
      .getByRole('dialog')
      .getByText(/cents >= 50000/)
      .waitFor();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('dialog').getByText('Download captured excerpt').click(),
    ]);
    assert.match(readFileSync(await download.path(), 'utf8'), /cents >= 50000/);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(await policy.evaluate((e) => e === document.activeElement), true);
    const chart = page.locator('.ax-path .cx-diagram');
    const checkDiagram = async () => {
      const labels = await chart.locator('img.hb-diagram').evaluate(async (image) => {
        await image.decode();
        const svg = decodeURIComponent(image.src.slice(image.src.indexOf(',') + 1));
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        return Array.from(doc.querySelectorAll('text'), (el) => {
          // Mermaid wraps a flowchart label across SVG rows without a separating space.
          const rows = el.querySelectorAll('.text-outer-tspan');
          return rows.length ? Array.from(rows, (row) => row.textContent.trim()).join(' ') : el.textContent;
        });
      });
      for (const step of ['1. Refund panel', '2. Refund API', '3. Approval check', '4. Approval task']) {
        assert.ok(labels.some((label) => label.includes(step)), 'Missing diagram label: ' + step);
      }
    };
    await click('Mermaid');
    await checkDiagram();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    assert.equal(await chart.locator('output').textContent(), '125%');
    assert.equal(await chart.locator('.cx-diagram-hotspot').count(), 4);
    await chart.getByRole('button', { name: '3. Approval check', exact: true }).click();
    await page.getByRole('dialog').getByText(/cents >= 50000/).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    const [diagram] = await Promise.all([page.waitForEvent('download'), click('Download Mermaid')]);
    const text = readFileSync(await diagram.path(), 'utf8');
    assert.match(text, /Approval task/);
    assert.doesNotMatch(text, /Send receipt/);
    await click('View sequence');
    await page.getByRole('heading', { name: 'Step sequence' }).waitFor();
    await checkDiagram();
    await page.setViewportSize({ width: 390, height: 844 });
    await click('Fit');
    assert.ok(await chart.locator('.cx-diagram-viewport').evaluate((el) =>
      el.scrollWidth <= el.clientWidth + 2 && el.scrollHeight <= el.clientHeight + 2
    ));
    await fits();
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByText('Mermaid source', { exact: true }).click();
    assert.match(await page.locator('.ax-path details pre').last().innerText(), /S2-->>S3: 4. Approval task/);
    await click('Map');
    await page.reload();
    await visible('Approval requested');
    assert.equal(await branch.inputValue(), 'held');
    await page.setViewportSize({ width: 390, height: 844 });
    await branch.selectOption('unknown');
    await visible('Untraced');
    assert.equal(await page.locator('.ax-comparison').count(), 0);
    assert.equal(await page.locator('.ax-map img').count(), 0);
    await branch.selectOption('settle');
    await visible('Settle and send receipt');
    await fits();
    await capture('phone', { fullPage: true });
    await page.goBack();
    await visible('Untraced');
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(url({ section: 'operations', id: 'operation:refund' }, 'handbook'));
    await page.getByRole('article', { name: 'Issue a refund' }).waitFor();
    // Implementation is a part of the same record page, not a second view.
    await click('Implementation');
    await visible('Settle and send receipt');
    await page.getByRole('heading', { name: 'Issue a refund' }).first().waitFor();
    const choose = (product) =>
      page.getByLabel('Workspace', { exact: true }).selectOption('/api/v1/workspaces/sample/local/' + product);
    await page.goto(url({ product: 'scale', section: 'features' }));
    await page.locator('.ax-areas button').filter({ hasText: 'Service scheduling' }).click();
    await page.getByRole('button', { name: 'Clear area filter Service scheduling' }).waitFor();
    await click('Pin Schedule a service visit');
    const savePosition = page.getByRole('button', { name: 'Save current position' });
    await savePosition.scrollIntoViewIfNeeded();
    const scroll = await page.evaluate(() => window.scrollY);
    assert.ok(scroll > 0);
    await savePosition.click();
    await page.getByRole('status').filter({ hasText: 'Saved in this browser' }).waitFor();
    await page.reload();
    await visible('Schedule a service visit');
    assert.ok(
      !JSON.stringify(await page.evaluate(() => Object.entries(localStorage))).includes('Service scheduling')
    );
    await page.goto(url({ product: 'commerce', section: 'features' }));
    await visible('Process refunds');
    assert.equal(await page.getByRole('button', { name: 'Restore saved view' }).count(), 0);
    await choose('scale');
    await click('Restore saved view');
    await page.getByRole('button', { name: 'Clear area filter Service scheduling' }).waitFor();
    await page.getByRole('button', { name: 'Unpin Schedule a service visit' }).waitFor();
    await page.waitForFunction((y) => Math.abs(scrollY - y) <= 2, scroll);
    const search = page.getByLabel('Search results', { exact: true });
    await search.fill('F144');
    await search.press('Enter');
    await visible('No matching records');
    await click('Clear area filter Service scheduling');
    await visible('Send a payment receipt');
    assert.equal(await search.inputValue(), 'F144');
    await click('Restore saved view');
    await page.getByRole('button', { name: 'Clear area filter Service scheduling' }).waitFor();
    await capture('features', { fullPage: true });
    await page.locator('.ax-result').filter({ hasText: 'Schedule a service visit' }).first().click();
    await click('Related');
    await page.locator('.ax-related').filter({ hasText: 'NotificationPolicy' }).first().click();
    await click('Compare 52 callers');
    if (captures) {
      await visible('Cancel a service visit');
      await click('Filters');
      const { x, y, width } = await page.locator('.ax-heading').boundingBox();
      const last = await page.locator('.ax-row').filter({ hasText: 'Cancel a service visit' }).boundingBox();
      await capture('callers', {
        clip: { x: x - 20, y: y - 20, width: width + 40, height: last.y + last.height - y + 20 },
      });
      await click('Filters');
    }
    await page.getByRole('combobox', { name: 'Risk' }).selectOption('Recheck');
    await page.locator('.ax-result').filter({ hasText: 'verified billing contact' }).click();
    await page.getByRole('heading', { name: /Send a payment receipt/ }).waitFor();
    await page.goBack();
    await page.locator('.ax-result').filter({ hasText: 'verified billing contact' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.dataset.atlasId === 'feature:F144');
    assert.equal(await page.getByRole('combobox', { name: 'Risk' }).inputValue(), 'Recheck');
    // A separate browser context cannot gain the owner's private record by
    // appending presentation or role parameters to a copied link.
    const limited = await browser.newPage();
    limited.setDefaultTimeout(12000);
    const forgery = { section: 'features', role: 'owner', as: 'Product owner' };
    await limited.route(base + '/api/**', route => route.continue({headers:{...route.request().headers(),authorization:'Bearer '+agent}}));
    const denied = limited.waitForResponse((r) => r.url().endsWith('/context/explore') && r.status() === 404);
    await limited.goto(url({ ...forgery, id: 'feature:locked' }));
    assert.doesNotMatch(await (await denied).text(), /internal-only-example|HiddenSentinel/);
    await limited.getByRole('alert').filter({ hasText: 'current access' }).waitFor();
    await limited.goto(url({ ...forgery, id: 'feature:payments', only: 'history' }));
    await limited.getByRole('heading', { name: /Process refunds/ }).first().waitFor();
    assert.match(await limited.locator('.ax-footer small').innerText(), /agent/);
    assert.equal(await limited.getByRole('button', { name: 'Edit in Record studio', exact: true }).count(), 0);
    await limited.close();
    // Fail only the diagram renderer in a fresh document. The ordered steps
    // and source must stay usable even when that optional chunk is broken.
    await page.route('**/assets/mermaid.core-*.js', (r) =>
      r.fulfill({ contentType: 'text/javascript', body: 'export default {}' })
    );
    await page.goto(url({ section: 'operations', id: 'operation:refund', path: 'held', diagram: 'mermaid' }));
    await page.reload();
    await page.getByText(/Diagram could not be rendered/).waitFor();
    await page.getByText('Text steps', { exact: true }).click();
    await page
      .locator('.cx-diagram-text ol')
      .getByText(/Approval task/)
      .waitFor();
    await click('List');
    await page.locator('.ax-list').getByText('Approval task', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
  }
);
