import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const origin = process.env.FIELDWORK_URL || 'http://127.0.0.1:4780';
const credential = (role) =>
  process.env['FIELDWORK_' + role.toUpperCase()] || readFileSync('/keys/' + role, 'utf8').trim();
const token = credential('agent');
for (const role of ['reader', 'reporter']) {
  const response = await fetch(origin + '/api/v1/workspaces', {
    headers: { Authorization: 'Bearer ' + credential(role) },
    redirect: 'error',
  });
  if (response.status === 409)
    throw Error(
      'The sample service does not accept the version of its saved guide. Run docker compose logs prepare for both versions and the next step.'
    );
  assert.equal(response.status, 200);
  const directory = await response.json();
  assert.equal(directory.role, role);
  assert.deepEqual(
    directory.workspaces.map((workspace) => workspace.scope),
    [{ repo: 'fieldwork', worktree: 'example', product: 'dispatch' }]
  );
  console.log(role + ' verified · Dispatch only');
}
for (const [product, operation, role] of [
  ['dispatch', 'save-visit', 'site contact'],
  ['billing', 'send-receipt', 'verified billing contact'],
]) {
  const endpoint = origin + '/api/v1/workspaces/fieldwork/example/' + product + '/context';
  const call = async (route, body) => {
    const res = await fetch(endpoint + route, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 200, route);
    return res.json();
  };
  const { detail } = await call('/explore', { id: 'operation:' + operation });
  assert.equal(detail.branches.length, 3);
  assert.ok(detail.spans.length >= 3 && detail.spans.every((s) => s.status === 'Current'));
  const brief = await call('/lookup', { id: 'business-rule:contact', objective: 'plan' });
  assert.ok(brief.target.outcome.includes(role));
  assert.equal(brief.scope.product, product);
  assert.equal((await call('/indexing')).layers.find((l) => l.name === 'backend').states.traced, 1);
  console.log(product + ' verified · ' + role + ' · 3 paths · current source');
}
