// Read the same Fieldwork journal after acceptance and again after rollback.
// The pilot producer owns every write. This module only inspects the result.
import { usePilotRole } from './pilot-role.mjs';
import assert from 'node:assert/strict';

const scope = { repo: 'fieldwork', worktree: 'example', product: 'dispatch' };
const operation = 'operation:save-visit';
const rule = 'business-rule:contact';
const feature = 'feature:visits';
const work = 'todo:recipient';
const guide = 'document:dispatch';
const checks = ['delivery', 'worker', 'valid', 'disabled', 'duplicate', 'billing'].map((key) => 'test:' + key);
const witnesses = ['note:separate', 'test:warning', 'component:delivery', 'decision:recipient'];
const rollback = 'Rolled back. Recheck behavior';

export async function pilotReleaseStatus({ origin, owner, agent, browser, caseId, rolledBack }) {
  const start = performance.now();
  const endpoint = origin + '/api/v1/workspaces/fieldwork/example/dispatch/context';
  async function read(token, path, body) {
    const response = await fetch(endpoint + path, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
    });
    assert.ok(response.ok, 'Unable to read ' + path);
    return response.json();
  }
  const route = '/cases?id=' + encodeURIComponent(caseId);
  const snapshot = await read(owner, route);
  const { case: item, effects, investigation, linked, evidence } = snapshot;
  assert.equal(item.id, caseId);
  assert.equal(item.state, rolledBack ? 'reopened' : 'accepted');
  assert.equal(item.attempts.length, 2);
  const [failed, accepted] = item.attempts;
  assert.equal(failed.post_merge.results.find((r) => r.id === 'test:worker#result').status, 'failed');
  assert.equal(accepted.post_merge.results.length, checks.length);
  assert.ok(accepted.post_merge.results.every((r) => r.status === 'passed'));
  assert.equal(accepted.verified, true);
  assert.equal(accepted.rolled_back, rolledBack);
  const releases = item.events.filter((e) => e.detail.affected_versions);
  assert.deepEqual(
    releases.map((e) => e.action),
    rolledBack ? ['post-merge', 'accept', 'rollback'] : ['post-merge', 'accept']
  );
  assert.equal(releases[0].detail.revision, failed.merged);
  assert.equal(releases[1].detail.revision, accepted.merged);
  assert.notEqual(failed.merged, accepted.merged);
  assert.equal(releases.at(-1).detail.revision, accepted.merged);
  const expected = {
    [operation]: 'Release accepted',
    [rule]: 'Release accepted',
    [work]: 'Work complete',
    [feature]: 'Linked record review needed',
    [guide]: 'Guide review needed',
    'note:clock': 'Guidance review needed',
    ...Object.fromEntries(checks.map((id) => [id, 'Merged run linked'])),
  };
  const reconciled = releases[1].detail.reconciled;
  const reviewed = Object.keys(expected).filter((id) => id !== operation && id !== rule);
  assert.deepEqual(Object.keys(reconciled).sort(), reviewed.sort());
  for (const id of reviewed) assert.equal(reconciled[id].effect, expected[id]);
  if (rolledBack) for (const id of Object.keys(expected)) expected[id] = rollback;
  assert.deepEqual(effects, expected);
  assert.equal(investigation.release.effect, expected[operation]);
  assert.equal(investigation.release.revision, accepted.merged);
  assert.equal(investigation.gap, 'Worker timeout recovery remains unverified.');
  assert.equal(linked.find((r) => r.id === 'note:clock').stale_note, true);
  assert.equal(evidence.find((e) => e.id === 'test:worker').last_failure, '8241');
  assert.deepEqual((await read(agent, route)).effects, effects);
  for (const id of [work, guide, 'test:worker']) {
    const { detail } = await read(agent, '/studio?id=' + encodeURIComponent(id));
    const summary = detail.cases.find((c) => c.id === caseId);
    assert.equal(summary.effect, expected[id]);
    assert.equal(summary.revision, accepted.merged);
    if (id === work) assert.equal(detail.record.fields.Status, rolledBack ? 'Open' : 'Done');
  }
  const { detail } = await read(agent, '/explore', { id: operation });
  for (const id of [operation, rule, feature]) assert.equal(detail.releases[id].effect, expected[id]);
  for (const id of witnesses) {
    const result = await read(agent, '/explore', { id });
    assert.equal(result.detail.releases[id], undefined, 'An unaffected record acquired a release');
  }
  const search = await read(agent, '/explore', { section: 'search', q: 'Schedule a visit' });
  assert.equal(search.list.cards.find((c) => c.id === operation).release, expected[operation]);

  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', () => errors.push('browser error'));
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/context/cases') && request.method() !== 'GET')
      errors.push('unexpected case write');
  });
  try {
    await usePilotRole(page, origin, agent);
    await page.goto(
      origin + '/#atlas?' + new URLSearchParams({ ...scope, section: 'cases', id: operation, edge: caseId })
    );
    const panel = page.locator('.cs-shell');
    const changed = panel
      .locator('.cs-box')
      .filter({ has: page.getByRole('heading', { name: 'Updated context' }) });
    await changed.waitFor();
    assert.equal(await changed.locator('button.cs-item').count(), Object.keys(expected).length);
    for (const [id, effect] of Object.entries(expected)) {
      const link = changed.locator('button.cs-item').filter({ hasText: id });
      assert.equal(await link.locator('small').innerText(), effect);
    }
    await panel
      .getByText(/Prior failure #8241/)
      .first()
      .waitFor();
    await panel.getByText('Linked guidance and decisions', { exact: true }).click();
    await panel.getByText(/note:clock · Stale note/).waitFor();
    assert.equal(
      await panel
        .locator('.cs-history summary')
        .filter({ hasText: /Release scope/ })
        .count(),
      releases.length
    );
    assert.equal(await panel.locator('.cs-approach').count(), 2);
    const draft = await panel.locator('.cs-reply').innerText();
    assert.equal(
      draft,
      rolledBack
        ? 'We reopened your report. We’ll check the behavior again and follow up.'
        : 'We verified a correction for the reported behavior. Please let us know if the problem happens again.'
    );
    await panel.getByRole('button', { name: 'Trace the record', exact: true }).click();
    const path = page.locator('.ax-path');
    await path
      .getByText('Release · ' + expected[operation] + ' · ' + accepted.merged.slice(0, 12), { exact: true })
      .waitFor();
    await page.goBack();
    await changed.waitFor();
    await panel.getByRole('button', { name: 'Reported discrepancies', exact: true }).click();
    const row = panel.locator('button[data-case-id="' + caseId + '"]');
    await row.waitFor();
    assert.ok((await row.innerText()).includes(expected[operation]));
    assert.ok((await row.innerText()).includes(investigation.gap));
    assert.equal((await read(owner, route)).case.version, item.version);
    assert.deepEqual(errors, []);
    return {
      state: item.state,
      observedReleases: releases.map((e) => e.action),
      reconciled: reviewed.length,
      unaffected: witnesses.length,
      priorFailure: '8241',
      staleNote: true,
      timeoutGapPreserved: true,
      checked: ['work', 'guide', 'test', 'usage', 'search', 'diagram', 'history', 'reply', 'inbox'],
      elapsedMs: Math.round(performance.now() - start),
    };
  } finally {
    await page.close();
  }
}
