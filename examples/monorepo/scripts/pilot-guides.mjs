// Exercise the served Fieldwork portal and customer projection in isolated browser sessions.
// No sample keys, receipt data, downloads or unpublished wording enter the returned report.
import { usePilotRole } from './pilot-role.mjs';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { text } from 'node:stream/consumers';

const scope = { repo: 'fieldwork', worktree: 'example', product: 'dispatch' };
const context = '/api/v1/workspaces/fieldwork/example/dispatch/context';
const studio = context + '/studio';
const knowledge = '/api/v1/customer/knowledge';
const feature = 'feature:visits';
const rule = 'business-rule:contact';
const test = 'test:delivery';
const audiences = ['Stakeholders', 'Developers', 'QA'];
const diagram = 'flowchart TD\n A["Visit saved"] --> B["Check the warning"]';
const heading = 'Confirm the site contact';
const checklist = 'Review the visit\nCheck the warning';
const privateCode = "assert.equal(status, 'missing-contact')";
const safeTitle = 'Saving a visit without a contact';
const safeSummary =
  'The visit is saved. When the site has no contact, a warning appears and no confirmation is sent.';
const button = (view, name) => view.getByRole('button', { name, exact: true });
const field = (view, name) => view.getByLabel(name, { exact: true });

async function download(page, action) {
  const [file] = await Promise.all([page.waitForEvent('download'), action()]);
  try {
    const content = await text(await file.createReadStream());
    return { filename: file.suggestedFilename(), content, bytes: Buffer.byteLength(content) };
  } finally {
    await file.delete();
  }
}

async function inspectGuide(dialog, technical, note) {
  const article = dialog.locator('article.st-guide');
  await article.locator('img.hb-diagram').waitFor();
  await article.getByText('Passed', { exact: true }).nth(1).waitFor();
  assert.equal(await article.locator('img:not(.hb-diagram), script, iframe').count(), 0);
  assert.equal(await article.getByRole('checkbox').count(), 2);
  const content = await article.innerText();
  assert.ok(content.includes(note));
  assert.equal(content.includes('assert.deepEqual'), technical);
  assert.equal(content.includes('test:delivery'), technical);
  assert.equal(content.includes(privateCode), technical);
  const order = await article.evaluate((node) =>
    Array.from(node.children)
      .filter((el) => !el.matches('.st-between, .st-alert'))
      .map((el) => {
        if (el.matches('.cx-diagram')) return 'diagram';
        if (el.matches('.st-block')) return el.querySelector('button,strong')?.textContent?.replace(' ↗', '');
        return el.tagName;
      })
  );
  assert.deepEqual(order, [
    'P',
    'H2',
    'P',
    'DIV',
    'Choose the site contact',
    'A billing contact alone cannot receive a visit confirmation',
    ...(technical ? ['PRE'] : []),
    'diagram',
  ]);
  return order;
}

export async function pilotGuides({ origin, owner, agent, customer, browser }) {
  const url = new URL(origin);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  assert.equal(url.protocol, 'http:');
  assert.ok(!url.username && !url.password && !url.search && !url.hash && url.pathname === '/');
  const keys = [owner, agent, customer];
  assert.ok(keys.every((k) => typeof k === 'string' && /^[\w-]{32,128}$/.test(k)));
  assert.equal(new Set(keys).size, 3);
  const base = url.origin;
  const pageUrl = (id) =>
    base + '/#atlas?' + new URLSearchParams({ ...scope, section: 'guides', ...(id ? { id } : {}) });
  const tag = Array.from(randomBytes(9), (b) => String.fromCharCode(97 + (b % 26))).join('');
  const publicKey = 'visit-help-' + tag;
  const publicPath = knowledge + '/' + publicKey;
  const expected = { key: publicKey, title: safeTitle, summary: safeSummary, product: scope.product, related: [] };
  const records = [];
  const sessions = [];
  const started = performance.now();
  const counts = {
    denials: 0,
    unsafeRejected: 0,
    externalRequests: 0,
    pageErrors: 0,
    internalSearches: 0,
    hiddenSearches: 0,
  };
  let step = 'start browser sessions';
  async function session(credential, viewport = { width: 1440, height: 960 }) {
    const ctx = await browser.newContext({
      acceptDownloads: true,
      viewport,
      serviceWorkers: 'block',
      ...(credential === customer ? { extraHTTPHeaders: { Authorization: 'Bearer ' + credential } } : {}),
    });
    sessions.push(ctx);
    await ctx.route('**/*', (route) => {
      const to = new URL(route.request().url());
      if (!['http:', 'https:'].includes(to.protocol) || to.origin === base) return route.continue();
      counts.externalRequests++;
      return route.abort();
    });
    await usePilotRole(ctx, base, credential);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', () => counts.pageErrors++);
    const call = async (path, body, status = 200) => {
      const response = await ctx.request.fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: 'Bearer ' + credential },
        maxRedirects: 0,
        ...(body === undefined ? {} : { data: body }),
      });
      assert.equal(response.status(), status, path + ' expected HTTP ' + status);
      assert.equal(response.headers()['cache-control'], 'no-store');
      if ([401, 403, 404].includes(status)) counts.denials++;
      if (status === 422) counts.unsafeRejected++;
      return response;
    };
    const json = async (path, body) => (await call(path, body)).json();
    const login = async (id) => {
      await page.goto(pageUrl(id));
      if (id) await page.getByRole('dialog').waitFor();
      else await page.getByRole('heading', { name: 'Documents', exact: true }).waitFor();
    };
    return { page, dialog: page.getByRole('dialog'), call, json, login };
  }

  try {
    const editor = await session(owner);
    const reader = await session(agent, { width: 390, height: 844 });
    const external = await session(customer);
    const { page, dialog } = editor;
    const pick = async (label, id) => {
      await dialog.getByRole('searchbox', { name: label }).fill(id);
      await dialog.locator('.st-picks').getByText(id, { exact: true }).click();
    };
    const add = async (kind) => {
      await field(dialog, 'Section type').selectOption(kind);
      await button(dialog, 'Add section').click();
    };
    const reason = () =>
      dialog.getByRole('textbox', { name: 'Reason for this change' }).fill('Fieldwork guide pilot');
    const confirm = async () => {
      await reason();
      await button(dialog, 'Review change').click();
      await dialog.getByRole('heading', { name: 'Review this exact change' }).waitFor();
      await button(dialog, 'Confirm this exact change').click();
      await button(dialog, 'Edit').waitFor();
    };
    const detailPath = (id) => studio + '?id=' + encodeURIComponent(id);
    const detail = async (id) => (await editor.json(detailPath(id))).detail;
    step = 'verify dispatch scope and current runner results';
    const before = [];
    for (const id of [feature, rule, test]) before.push((await detail(id)).record);
    const outcomes = (await detail(test)).evidence;
    assert.ok(outcomes.length > 0 && outcomes.every((r) => r.status === 'passed' && r.mapped));
    await editor.login();
    for (const audience of audiences) {
      step = 'author ' + audience;
      const technical = audience !== 'Stakeholders';
      const key = 'pilot' + audience.toLowerCase() + tag;
      const id = 'document:' + key;
      const title = audience + ' visit guide ' + tag;
      const note = 'Dispatch desk only ' + tag;
      const paragraph = note + (audience === 'Developers' ? ' <img src="https://example.invalid/inert">' : '');
      await button(page, 'New guide').click();
      await field(dialog, 'Stable key').fill(key);
      await pick('Find a specific feature', feature);
      await field(dialog, 'Title').fill(title);
      await field(dialog, 'Owner').fill('Fieldwork writer');
      await field(dialog, 'Summary').fill('Review the recipient before sending a confirmation.');
      await dialog.getByRole('combobox', { name: 'Audience', exact: true }).selectOption(audience);
      assert.equal(await field(dialog, 'Section type').locator('option[value=code]').isDisabled(), !technical);
      await field(dialog, 'Text section 1').fill('Replace this introduction.');
      await field(dialog, 'Text section 1').fill(paragraph);
      await add('heading');
      await field(dialog, 'Heading section 2').fill(heading);
      await button(dialog, 'Move section up').nth(1).click();
      assert.equal(await field(dialog, 'Heading section 1').inputValue(), heading);
      await add('text');
      await field(dialog, 'Text section 3').fill('Remove this temporary section');
      await button(dialog, 'Remove section').last().click();
      await add('checklist');
      await field(dialog, 'Checklist section 3').fill(checklist);
      await add('rule');
      await pick('Select rule', rule);
      await add('test');
      await pick('Select test', test);
      if (technical) {
        await add('code');
        await field(dialog, 'Code section 6').fill(privateCode);
      }
      await add('mermaid');
      const source = field(dialog, 'Mermaid section ' + (technical ? 7 : 6));
      if (audience === 'Stakeholders') {
        step = 'reject invalid diagram and keep unsaved text';
        await source.fill('flowchart TD\n A[Incomplete --> B');
        await button(dialog, 'Preview').click();
        await dialog.getByText(/Use a flowchart or sequence diagram/).waitFor();
        await button(dialog, 'Edit sections').click();
        await reason();
        await button(dialog, 'Review change').click();
        await dialog.getByRole('alert').filter({ hasText: 'Check guide section' }).waitFor();
        assert.equal(await field(dialog, 'Text section 2').inputValue(), paragraph);
        await editor.call(detailPath(id), undefined, 404);
      }
      step = 'preview and save ' + audience;
      await source.fill(diagram);
      await button(dialog, 'Preview').click();
      const preview = await inspectGuide(dialog, technical, note);
      await button(dialog, 'Edit sections').click();
      await confirm();
      assert.deepEqual(await inspectGuide(dialog, technical, note), preview);
      const stored = (await detail(id)).record;
      assert.equal(stored.fields.Scope, feature);
      assert.equal(stored.fields.Audience, audience);
      assert.equal(stored.fields.Lifecycle, 'Draft');
      assert.deepEqual(
        JSON.parse(stored.fields.Blocks).map((b) => b.text),
        [heading, paragraph, checklist, rule, test, ...(technical ? [privateCode] : []), diagram]
      );
      step = 'cancel and reopen ' + audience;
      await button(dialog, 'Edit').click();
      await field(dialog, 'Text section 2').fill('Unsaved change');
      await button(dialog, 'Cancel').click();
      await button(dialog, 'Edit').click();
      assert.equal(await field(dialog, 'Text section 2').inputValue(), paragraph);
      await button(dialog, 'Cancel').click();
      assert.deepEqual((await detail(id)).record, stored);
      const file = await download(page, () => button(dialog, 'Download guide').click());
      assert.equal(file.filename, 'internal-guide-v1.txt');
      assert.ok(file.content.includes(paragraph) && file.content.includes(diagram));
      assert.equal(file.content.includes('assert.deepEqual'), technical);
      assert.equal(file.content.includes(privateCode), technical);
      records.push({ audience, id, title, technical, note, file, blocks: preview.length - 1 });
      await button(dialog, 'Close record').click();
      await dialog.waitFor({ state: 'hidden' });
    }

    const selected = records[0];
    const record = (await detail(selected.id)).record;
    step = 'deny cross-product access and forgery';
    await editor.call(detailPath(selected.id).replace('/dispatch/', '/billing/'), undefined, 404);
    await reader.call(studio, {}, 403);
    await external.call(detailPath(selected.id), undefined, 401);
    await external.call(context + '/search?q=' + tag, undefined, 401);
    await external.call(context + '/lookup', { id: selected.id }, 401);
    await external.call(context, undefined, 401);
    await editor.call(publicPath, undefined, 401);
    await reader.call(publicPath + '/export', undefined, 401);
    await external.call(publicPath, undefined, 404);
    await external.call(publicPath + '/export', undefined, 404);
    const baseCapture = (await editor.json(studio)).base;
    const release = {
      key: publicKey,
      title: safeTitle,
      summary: safeSummary,
      production_evidence: 'Fieldwork delivery runner receipt',
    };
    const change = (action, payload) => ({
      id: selected.id,
      version: record.version,
      base: baseCapture,
      reason: 'Fieldwork safety test',
      request_id: randomUUID(),
      action,
      ...payload,
    });
    step = 'reject code, diagram actions and unsafe customer wording';
    for (const block of [
      { kind: 'code', text: privateCode },
      { kind: 'mermaid', text: 'flowchart TD\n A --> B\n click\tA "alert"' },
      { kind: 'mermaid', text: 'sequenceDiagram\n A->>B: <img src=x>' },
      { kind: 'mermaid', text: 'flowchart TD\n %%{init: {}}%%\n A --> B' },
    ])
      await editor.call(studio, change('save', { fields: { Blocks: JSON.stringify([block]) } }), 422);
    for (const bad of [
      '<script>alert(1)</script>',
      'TODO-003',
      'save.mjs',
      'apps/dispatch/api',
      'https://example.invalid',
    ]) {
      await editor.call(studio, change('publish', { release: { ...release, summary: bad } }), 422);
    }
    assert.deepEqual((await detail(selected.id)).record, record);
    step = 'review and publish customer wording';
    await page.goto(pageUrl(selected.id));
    await button(dialog, 'Publish guide').click();
    await dialog.getByRole('checkbox', { name: 'Include separately reviewed customer wording' }).check();
    for (const [label, value] of [
      ['Public key', publicKey],
      ['Customer title', safeTitle],
      ['Customer explanation', safeSummary],
      ['Production evidence', release.production_evidence],
    ]) {
      await field(dialog, label).fill(value);
    }
    await confirm();
    await dialog.getByText('Separate customer copy is visible.').waitFor();
    await button(dialog, 'Read published edition').click();
    await inspectGuide(dialog, false, selected.note);
    const issued = await download(page, () => button(dialog, 'Download guide').click());
    assert.equal(issued.content, selected.file.content.replace('Working copy', 'Published'));
    await button(dialog, 'Read current draft').click();

    step = 'verify independent agent sessions, direct URLs and downloads';
    await reader.login(selected.id);
    for (const item of records) {
      step = 'agent opens ' + item.audience;
      if (item !== selected) await reader.page.goto(pageUrl(item.id));
      await reader.dialog.getByRole('heading', { name: item.title, exact: true }).waitFor();
      await inspectGuide(reader.dialog, item.technical, item.note);
      assert.equal(await button(reader.dialog, 'Edit').count(), 0);
      assert.equal(await button(reader.dialog, 'Publish guide').count(), 0);
      const file = await download(reader.page, () => button(reader.dialog, 'Download guide').click());
      assert.equal(file.content, item.file.content);
      const list = await reader.json(studio + '?kind=document&q=' + encodeURIComponent(item.title));
      assert.deepEqual(
        list.rows.map((r) => r.id),
        [item.id]
      );
      counts.internalSearches++;
    }

    step = 'verify public search, direct URL and downloaded JSON';
    const direct = await external.page.goto(base + publicPath);
    assert.equal(direct.status(), 200);
    assert.equal(direct.headers()['cache-control'], 'no-store');
    assert.deepEqual(await direct.json(), expected);
    assert.deepEqual(await external.json(knowledge, { query: safeTitle, key: publicKey }), {
      records: [expected],
    });
    assert.deepEqual(await external.json(knowledge, { key: publicKey }), { records: [expected] });
    for (const value of [
      tag,
      selected.id,
      rule,
      test,
      'save.mjs',
      'assert.deepEqual',
      'flowchart',
      'Dispatch desk only',
      'runner receipt',
      'billing',
    ]) {
      assert.deepEqual(await external.json(knowledge, { query: value }), { records: [] });
      counts.hiddenSearches++;
    }
    await external.call(knowledge + '/' + encodeURIComponent(selected.id), undefined, 404);
    const artifact = await external.call(publicPath + '/export');
    assert.equal(artifact.headers()['content-disposition'], 'attachment; filename="customer-knowledge.json"');
    assert.equal(artifact.headers()['x-content-type-options'], 'nosniff');
    assert.deepEqual(await artifact.json(), expected);
    const downloaded = await download(external.page, () =>
      external.page.evaluate((path) => location.assign(path), publicPath + '/export')
    );
    assert.equal(downloaded.filename, 'customer-knowledge.json');
    assert.deepEqual(JSON.parse(downloaded.content), expected);

    step = 'withdraw and recheck the same URLs and search';
    await button(dialog, 'Withdraw').click();
    await confirm();
    await button(dialog, 'Withdraw').waitFor({ state: 'hidden' });
    assert.deepEqual(await external.json(knowledge, { key: publicKey }), { records: [] });
    assert.deepEqual(await external.json(knowledge, { query: safeTitle, key: publicKey }), { records: [] });
    await external.call(publicPath, undefined, 404);
    await external.call(publicPath + '/export', undefined, 404);
    for (const row of before) assert.deepEqual((await detail(row.id)).record, row);
    for (const view of [editor, reader, external]) {
      const saved = await view.page.evaluate(async () => ({
        local: Object.entries(localStorage),
        session: Object.entries(sessionStorage),
        caches: await caches.keys(),
        databases: await indexedDB.databases(),
      }));
      for (const key of [...keys, tag, selected.id, 'Dispatch desk only', 'assert.deepEqual']) {
        assert.ok(!JSON.stringify(saved).includes(key), 'Protected content persisted in the browser');
      }
      assert.deepEqual(saved.caches, []);
      assert.deepEqual(saved.databases, []);
    }
    assert.equal(counts.externalRequests, 0);
    assert.equal(counts.pageErrors, 0);
    return {
      product: scope.product,
      contexts: sessions.length,
      guides: records.map(({ audience, blocks, file }) => ({ audience, blocks, textBytes: file.bytes })),
      currentCriteria: outcomes.length,
      customerBytes: downloaded.bytes,
      ...counts,
      storageChecked: sessions.length,
      previewMatchedReader: true,
      cancelPreservedDraft: true,
      invalidDiagramRecovered: true,
      withdrawalBlockedDownload: true,
      unchangedSourceRecords: before.length,
      elapsedMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    let message = String(error?.message || 'check failed');
    for (const value of keys) message = message.replaceAll(value, '[credential]');
    throw new Error('Fieldwork guide check · ' + step + ' · ' + message.slice(0, 450));
  } finally {
    await Promise.all(sessions.map((session) => session.close()));
  }
}
