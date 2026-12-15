import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('main tags are repeatable per commit and never replace an existing tag', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'contexture-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_REF: 'refs/heads/main'
  };
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const run = (sha, overrides) => spawnSync('bash', [resolve('tools/tag-main.sh')], {
    cwd, env: { ...env, GITHUB_SHA: sha, ...overrides }, encoding: 'utf8'
  });
  const commit = message => {
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-q', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const tag = sha => 'refs/tags/release-1.2.3-' + sha.slice(0, 12);
  const target = sha => git('--git-dir=remote.git', 'rev-parse', tag(sha));
  git('init', '-q', '-b', 'main');
  git('init', '-q', '--bare', 'remote.git');
  git('remote', 'add', 'origin', join(cwd, 'remote.git'));
  writeFileSync(join(cwd, 'version.txt'), '1.2.3\n');
  git('add', 'version.txt');
  const first = commit('first');
  assert.equal(run(first, { GITHUB_REF: 'refs/heads/topic' }).status, 1);
  assert.equal(run(first, { GITHUB_EVENT_NAME: 'pull_request' }).status, 1);
  assert.equal(git('ls-remote', 'origin'), '');
  assert.equal(run(first).status, 0);
  assert.equal(run(first).status, 0);
  assert.equal(target(first), first);
  const second = commit('second');
  assert.equal(run(first).status, 1);
  assert.equal(run(second).status, 0);
  assert.equal(target(second), second);
  const third = commit('third');
  git('--git-dir=remote.git', 'update-ref', tag(third), first);
  assert.equal(run(third).status, 1);
  assert.equal(target(third), first);
  writeFileSync(join(cwd, 'version.txt'), '1.2.3/extra\n');
  git('add', 'version.txt');
  assert.equal(run(commit('malformed version')).status, 1);
});
