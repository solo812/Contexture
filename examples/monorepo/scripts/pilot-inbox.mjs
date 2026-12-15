// Read-only Playwright journey against the running Fieldwork app and portal.
// Both accounts start with fresh storage. Do not collect page text or tokens.
import { usePilotRole } from './pilot-role.mjs';
import assert from 'node:assert/strict';
import { products } from './products.mjs';

const scope = { repo: 'fieldwork', worktree: 'example', product: 'dispatch' };
const operation = 'operation:save-visit';
const rule = 'business-rule:contact';
const work = 'todo:recipient';
const feature = 'feature:visits';
const check = 'test:delivery';
const params = (page) => new URLSearchParams(new URL(page.url()).hash.split('?')[1]);
const elapsed = (start) => Math.round(performance.now() - start);

export async function pilotInbox({ origin, owner, reporter, browser, app, caseId }) {
  const started = performance.now();
  const endpoint = origin + '/api/v1/workspaces/fieldwork/example/dispatch/context/cases';
  async function current() {
    const response = await fetch(endpoint + '?id=' + encodeURIComponent(caseId), {
      headers: { Authorization: 'Bearer ' + owner },
      redirect: 'error',
    });
    assert.ok(response.ok, 'Dispatch case must be readable');
    const { case: item, investigation, evidence } = await response.json();
    assert.deepEqual(
      [item.id, item.record, item.placement, item.rule, item.work],
      [caseId, operation, 'delivery', rule, work]
    );
    assert.equal(investigation.actors, products.dispatch.role);
    assert.ok(investigation.owner && investigation.scope);
    assert.ok(evidence.some((e) => e.id === check && e.criterion === 'recipient'));
    assert.ok(
      evidence.some(
        (e) =>
          e.id === 'test:worker' && e.criterion === 'result' && e.status === 'failed' && e.last_failure === '8241'
      )
    );
    return {
      version: item.version,
      events: item.events.length,
      state: item.state,
      outcomes: investigation.total,
      failed: investigation.failed,
      unverified: investigation.unverified,
    };
  }
  const before = await current();
  const errors = [];
  const observe = (page) => {
    page.on('pageerror', () => errors.push('browser error'));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === origin && url.pathname.endsWith('/context/cases') && request.method() !== 'GET')
        errors.push('unexpected write');
    });
  };
  const reader = await browser.newPage();
  const manager = await browser.newPage();
  reader.setDefaultTimeout(10000);
  // Allow Playwright to target the inspector's closed shadow root in this page only.
  await reader.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      return attach.call(this, { ...options, mode: 'open' });
    };
  });
  observe(reader);
  observe(manager);
  let placement;
  try {
    const inboxStart = performance.now();
    await usePilotRole(manager, origin, owner);
    await manager.goto(origin + '/#atlas?' + new URLSearchParams({ ...scope, section: 'cases' }));
    const inbox = manager.locator('.cs-shell');
    const row = inbox.locator('button[data-case-id="' + caseId + '"]');
    await row.waitFor();
    const inboxMs = elapsed(inboxStart);
    const context = await row.locator('.cs-context').innerText();
    for (const field of ['Owner', 'Affected actors', products.dispatch.role, 'Consequence', 'Needs verification'])
      assert.ok(context.includes(field), 'Missing inbox field ' + field);
    const group = inbox.locator('.cs-group').filter({ has: manager.locator('[data-case-id="' + caseId + '"]') });
    await group.getByText(products.dispatch.rule, { exact: true }).waitFor();
    await group.getByText(/Scope · Dispatch/).waitFor();
    await row.click();
    await inbox.getByRole('heading', { name: 'Owner review' }).waitFor();
    await inbox.getByRole('button', { name: 'Propose new wording' }).waitFor();
    await inbox
      .getByText(/Prior failure #8241/)
      .first()
      .waitFor();
    await inbox.locator('.cs-source pre').first().waitFor({ state: 'attached' });
    const sourceCount = await inbox.locator('.cs-source pre').count();
    assert.ok(sourceCount > 0);
    const pathStart = performance.now();
    await usePilotRole(reader.context(), origin, reporter);
    await reader.goto(app + '/dispatch');
    await reader.waitForSelector('[data-contexture-blade]', { state: 'attached' });
    await reader.getByRole('button', { name: products.dispatch.action, exact: true }).focus();
    await reader.keyboard.press('Alt+Shift+C');
    [placement] = await Promise.all([
      reader.waitForEvent('popup'),
      reader.getByRole('link', { name: /Report & investigate/ }).click(),
    ]);
    observe(placement);
    assert.equal(new URL(placement.url()).origin, new URL(origin).origin);
    placement.setDefaultTimeout(10000);
    const panel = placement.locator('.cs-shell');
    await panel
      .getByText(/placement delivery/)
      .first()
      .waitFor();
    await panel.getByRole('combobox', { name: /^Decision/ }).selectOption(rule);
    await panel.getByRole('combobox', { name: /^Work item/ }).selectOption(work);
    const choices = panel.getByRole('combobox', { name: /^Which/ });
    if (await choices.count()) await choices.selectOption(caseId);
    await panel.getByRole('button', { name: 'Open match' }).click();
    const back = async () => {
      await panel.getByRole('heading', { name: 'Discuss this case' }).waitFor();
      const query = params(placement);
      for (const [key, value] of Object.entries({ ...scope, edge: caseId, section: 'cases' }))
        assert.equal(query.get(key), value, 'Unexpected case destination ' + key);
      assert.equal(await panel.getByRole('button', { name: 'Propose new wording' }).count(), 0);
      assert.equal(await panel.getByRole('button', { name: 'Pause for review' }).count(), 0);
    };
    await back();
    const placementMs = elapsed(pathStart);
    const reply = await panel.locator('.cs-reply').innerText();
    assert.ok(reply.length > 15 && reply.length < 250);
    assert.doesNotMatch(reply, /https?:|[@_/#]|\d|case-|worker|reporter|release|commit|internal|[{}]/i);
    assert.equal(reply, await inbox.locator('.cs-reply').innerText());
    await panel.getByText('Review before use. Nothing has been sent.', { exact: true }).waitFor();
    const paths = [];
    for (const [target, button, studio] of [
      [operation, 'Trace the record', false],
      [feature, feature, false],
      [rule, rule, false],
      [work, work, true],
      [check, /test:delivery · recipient/, true],
      ['test:worker', /test:worker · result/, true],
    ]) {
      const start = performance.now();
      await panel
        .getByRole('button', { name: button, exact: typeof button === 'string' })
        .first()
        .click();
      const link = placement.getByRole('button', {
        name: studio ? new RegExp('Investigation · ' + caseId) : /^Case · /,
      });
      await link
        .first()
        .waitFor()
        .catch(() => {
          throw Error('Missing return link for ' + target);
        });
      assert.equal(params(placement).get('id'), target);
      await link.first().click();
      await back();
      paths.push({ target, roundTripMs: elapsed(start) });
    }
    assert.deepEqual(await current(), before, 'Reading an incident must preserve its journal');
    assert.deepEqual(errors, []);
    return {
      ...before,
      inboxMs,
      placementMs,
      sourceCount,
      paths,
      roles: ['owner', 'reporter'],
      supportDraftChecked: true,
      unchanged: true,
      elapsedMs: elapsed(started),
    };
  } finally {
    await Promise.all([placement?.close(), reader.close(), manager.close()]);
  }
}
