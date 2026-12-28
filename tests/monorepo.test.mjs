import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { prepare } from '../examples/monorepo/scripts/prepare.mjs';
import { guideIssue } from '../examples/monorepo/scripts/lab.mjs';
import { products } from '../examples/monorepo/scripts/products.mjs';

const demo = resolve('examples/monorepo');
function checkout(t) {
  const dir = mkdtempSync(join(tmpdir(), 'contexture-fieldwork-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('a saved sample guide from another version is refused with both versions and the next step', (t) => {
  const saved = checkout(t);
  const current = join(demo, 'contexture');
  assert.equal(guideIssue(saved, current), '');
  const { schemaVersion } = JSON.parse(readFileSync(join(current, 'manifest.json')));
  writeFileSync(join(saved, 'manifest.json'), JSON.stringify({ schemaVersion }));
  assert.equal(guideIssue(saved, current), '');
  writeFileSync(join(saved, 'manifest.json'), JSON.stringify({ schemaVersion: '1.4' }));
  const issue = guideIssue(saved, current);
  assert.ok(issue.includes('on Contexture 1.4 and the software is now ' + schemaVersion));
  assert.match(issue, /docker compose down --volumes.*deletes/);
});
test('the plugin can recreate and refresh both product handbooks before the first commit', (t) => {
  const source = checkout(t);
  const reports = prepare(source, join(demo, 'contexture'));
  assert.deepEqual(
    reports.map((p) => [p.product, p.changed, p.review]),
    [
      ['dispatch', 0, []],
      ['billing', 0, []],
    ]
  );
  const generated = checkout(t);
  prepare(generated, null, true);
  for (const [product, p] of Object.entries(products)) {
    for (const file of [
      'business-rules/contact',
      'operations/' + p.operation,
      'tests/delivery',
      'components/delivery',
      'features/' + p.feature.toLowerCase(),
      ...(product === 'dispatch'
        ? [
            'decisions/recipient',
            'todos/recipient',
            'notes/clock',
            'notes/separate',
            'documents/dispatch',
            ...['worker', 'valid', 'disabled', 'duplicate', 'billing', 'warning'].map((id) => 'tests/' + id),
          ]
        : []),
    ]) {
      const path = 'contexture/products/' + product + '/' + file + '.json';
      const data = readFileSync(join(generated, path), 'utf8');
      assert.equal(data, readFileSync(join(demo, path), 'utf8'), path);
      if (file.startsWith('tests/')) {
        for (const criterion of JSON.parse(JSON.parse(data).fields.Criteria)) {
          const lines = readFileSync(join(generated, criterion.path), 'utf8').split('\n');
          assert.equal(
            lines
              .slice(criterion.line - 1, criterion.end)
              .join('\n')
              .trim(),
            criterion.assertion,
            path
          );
        }
      }
    }
  }
});

async function serve(t, cmd, args, env, route) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  await once(probe, 'close');
  const origin = 'http://127.0.0.1:' + port;
  const proc = spawn(cmd, args(port), {
    env: { ...env, FIELDWORK_APP_PORT: String(port) },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  t.after(async () => {
    if (proc.exitCode === null && !proc.signalCode) {
      proc.kill();
      await once(proc, 'exit');
    }
  });
  for (let i = 0; i < 100 && proc.exitCode === null; i++) {
    if (
      await fetch(origin + route).then(
        (r) => r.ok,
        () => false
      )
    )
      return origin;
    await delay(50);
  }
  assert.fail('No response on ' + origin + route);
}

test(
  'sample UI, scoped inspector links and authenticated service agree for both recipients',
  { skip: !process.env.CONTEXTURE_TEST_BIN },
  async (t) => {
    const tmp = checkout(t);
    const root = join(tmp, 'repo');
    prepare(root, join(demo, 'contexture'));
    const agent = randomBytes(32).toString('hex');
    const owner = randomBytes(32).toString('hex');
    const reader = randomBytes(32).toString('hex');
    const reporter = randomBytes(32).toString('hex');
    const portal = await serve(
      t,
      resolve(process.env.CONTEXTURE_TEST_BIN),
      (port) => ['serve', '--bind', '127.0.0.1:' + port],
      {
        CONTEXTURE_DATA_DIR: join(root, 'contexture'),
        CONTEXTURE_STATE_DIR: join(tmp, 'private'),
        CONTEXTURE_WORKTREE: 'example',
        CONTEXTURE_UI_DIR: resolve('web/dist'),
        CONTEXTURE_AGENT_TOKEN: agent,
        CONTEXTURE_OWNER_TOKEN: owner,
        CONTEXTURE_READER_TOKEN: reader,
        CONTEXTURE_REPORTER_TOKEN: reporter,
        CONTEXTURE_CASE_SCOPE: 'fieldwork/example/dispatch',
      },
      '/health/ready'
    );
    execFileSync(process.execPath, [join(demo, 'scripts/verify.mjs')], {
      env: {
        FIELDWORK_URL: portal,
        FIELDWORK_AGENT: agent,
        FIELDWORK_READER: reader,
        FIELDWORK_REPORTER: reporter,
      },
    });
    const app = await serve(
      t,
      process.execPath,
      () => [join(demo, 'scripts/app.mjs')],
      { FIELDWORK_PORT: new URL(portal).port },
      '/dispatch'
    );
    for (const [key, expected] of [
      ['dispatch', 'missing-contact'],
      ['billing', 'queued'],
    ]) {
      const reply = await fetch(app + '/api/' + key + '?enabled=1&billing=1');
      assert.equal((await reply.json()).status, expected);
    }
    if (!process.env.CONTEXTURE_PLAYWRIGHT_MODULE) return;
    const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const captures = process.env.CONTEXTURE_CAPTURE_DIR;
    // Leave room for both the sample form and the inspector in the screenshots.
    const page = await browser.newPage({ viewport: { width: captures ? 1600 : 1300, height: 900 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) {
        return attach.call(this, { ...options, mode: 'open' });
      };
    });
    const desktop = await browser.newPage();
    desktop.setDefaultTimeout(5000);
    await desktop.goto(portal);
    await desktop.getByRole('heading', { name: 'Choose a product' }).waitFor();
    assert.equal(new URL(desktop.url()).hash, '');
    await desktop.close();
    await page.goto(portal);
    await page.getByRole('heading', { name: 'Choose a product' }).waitFor();
    await page.getByRole('button', { name: /Billing.*fieldwork/i }).click();
    await page.getByRole('combobox', { name: 'Workspace', exact: true }).waitFor();
    assert.match(page.url(), /#guide.*product=billing/);
    for (const [key, p] of Object.entries(products)) {
      await page.goto(app + '/' + key);
      await page.waitForSelector('[data-contexture-blade]', { state: 'attached' });
      const action = page.getByRole('button', { name: p.action, exact: true });
      await action.click();
      await page
        .locator('output')
        .filter({
          hasText: key === 'dispatch' ? 'missing site contact' : 'queued for the verified billing contact',
        })
        .waitFor();
      await page.keyboard.press('Alt+Shift+C');
      const url = await page.getByRole('link', { name: /Open in product guide/ }).getAttribute('href');
      assert.ok(url.startsWith(portal + '/#guide?'));
      const scope = new URLSearchParams(url.split('?')[1]);
      assert.deepEqual(
        [scope.get('repo'), scope.get('worktree'), scope.get('product'), scope.get('id')],
        ['fieldwork', 'example', key, 'operation:' + p.operation]
      );
      if (captures) {
        await page.getByText(p.rule, { exact: true }).first().waitFor();
        await page.screenshot({
          path: join(captures, 'fieldwork-' + key + '.png'),
          animations: 'disabled',
          clip: { x: 430, y: 0, width: 1170, height: 900 },
        });
      }
      if (key === 'dispatch') {
        const [report] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('link', { name: /Report & investigate/ }).click(),
        ]);
        report.setDefaultTimeout(5000);
        const panel = report.locator('.cs-shell');
        await panel
          .getByText(/placement delivery/)
          .first()
          .waitFor();
        assert.equal(
          await panel.getByRole('combobox', { name: /^Decision/ }).inputValue(),
          'business-rule:contact'
        );
        await panel.getByRole('button', { name: 'Submit report' }).click();
        await panel.getByText('Decision needed', { exact: true }).first().waitFor();
        if (captures) {
          await report.setViewportSize({ width: 1280, height: 900 });
          await report.mouse.move(0, 0);
          await report.screenshot({
            path: join(captures, 'fieldwork-review.png'),
            clip: { x: 240, y: 80, width: 1040, height: 494 },
          });
        }
        const caseUrl = report.url();
        assert.match(caseUrl, /edge=case-/);
        await panel.getByRole('button', { name: 'Trace the record' }).click();
        await report.getByText(p.rule, { exact: true }).first().waitFor();
        assert.match(report.url(), /section=operations/);
        assert.equal(await report.getByText(/The selected path is unavailable/).count(), 0);
        await report.goBack();
        await panel.getByText('Decision needed', { exact: true }).first().waitFor();
        assert.equal(report.url(), caseUrl);
        if (captures) {
          await report.setViewportSize({ width: 1180, height: 772 });
          await report.getByRole('button', { name: 'Trace the record' }).click();
          await report.getByRole('button', { name: /^Tests\b/ }).click();
          await report.getByRole('button', { name: /missing-contact.*recipient/ }).click();
          const testRecord = report.getByRole('dialog', { name: 'Record' });
          await testRecord.getByText(p.test, { exact: true }).waitFor();
          await testRecord.screenshot({ path: join(captures, 'fieldwork-test.png') });
        }
        await report.close();
      }
      await page.keyboard.press('Escape');
      await page.locator('#enabled').uncheck();
      await action.click();
      await page.locator('output').filter({ hasText: 'Notifications disabled' }).waitFor();
      await page.getByRole('link', { name: 'Inspect ' + p.name + ' in Contexture →' }).click();
      await page.getByText(p.rule, { exact: true }).first().waitFor();
    }
    // A portal outage or a missing map must not change the host action.
    const privateRequests = [];
    await page.route(portal + '/**', (route) => {
      privateRequests.push(route.request().url());
      return route.abort();
    });
    await page.goto(app + '/dispatch');
    await page.waitForSelector('[data-contexture-blade]', { state: 'attached' });
    const save = page.getByRole('button', { name: 'Save visit', exact: true });
    await save.click();
    await page.keyboard.press('Alt+Shift+C');
    await page.getByRole('link', { name: /Open in product guide/ }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#site').check();
    await save.click();
    await page.locator('output').filter({ hasText: 'queued for the site contact' }).waitFor();
    await page.route(app + '/map/dispatch', (route) => route.fulfill({ status: 403, body: 'denied' }));
    await page.reload();
    await save.click();
    await page.locator('output').filter({ hasText: 'missing site contact' }).waitFor();
    assert.equal(await page.locator('[data-contexture-blade]').count(), 0);
    assert.deepEqual(privateRequests, []);
    assert.deepEqual(errors, []);
  }
);
