import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const plugin = resolve('plugins/contexture');
const { hooks } = JSON.parse(readFileSync(join(plugin, 'hooks/hooks.json')));
const startup = hooks.SessionStart.find(rule => rule.hooks.some(h => h.command.includes('/hooks/update.mjs')));
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'contexture update ')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const host = join(dir, 'host');
  const source = join(dir, 'source');
  const installed = join(dir, 'plugin');
  const script = join(installed, 'hooks/update.mjs');
  const log = join(dir, 'calls');
  const env = { HOME: dir, PATH: dir + ':' + process.env.PATH, CONTEXTURE_NODE: process.execPath };
  for (const cwd of [host, source, join(installed, 'hooks')]) mkdirSync(cwd, { recursive: true });
  copyFileSync(join(plugin, 'hooks/update.mjs'), script);
  const git = (...args) => execFileSync(realGit, args, { cwd: source, env, encoding: 'utf8', stdio: 'pipe' }).trim();
  const manifest = (root, client, version) => {
    const path = join(root, '.' + client + '-plugin');
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'plugin.json'), JSON.stringify({ version }));
  };
  for (const client of ['codex', 'claude']) {
    manifest(installed, client, '1.2.3-local.0123456789abcdef');
    manifest(join(source, 'plugins/contexture'), client, '1.2.4');
  }
  writeFileSync(join(source, 'version.txt'), '1.2.4\n');
  writeFileSync(join(source, 'contexture.rebuild.sh'), '#!/bin/sh\necho "$1|$CONTEXTURE_HOST_ROOT|$PWD"\n', { mode: 0o755 });
  git('init', '-q', '-b', 'main');
  git('init', '-q', host);
  git('add', 'plugins', 'version.txt', 'contexture.rebuild.sh');
  const commit = () => {
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'test');
    return git('rev-parse', 'HEAD');
  };
  const sha = commit();
  // Redirect only the official upstream to the fixture. Never contact a network.
  writeFileSync(join(dir, 'git'), `#!/bin/bash
set -eu
echo "$*" >> "$HOME/calls"
args=()
for arg in "$@"; do
  case "$arg" in
    https://github.com/solo812/Contexture.git) arg="$HOME/source" ;;
    *://*) exit 2 ;;
  esac
  args+=("$arg")
done
export GIT_ALLOW_PROTOCOL=file
exec "${realGit}" "\${args[@]}"
`, { mode: 0o755 });
  const check = (source, overrides = {}, hook_event_name = 'SessionStart') => {
    const output = execFileSync('sh', ['-c', startup.hooks[0].command], {
      cwd: host, encoding: 'utf8', input: JSON.stringify({ hook_event_name, source }),
      env: { ...env, CODEX_PLUGIN_ROOT: installed, ...overrides }
    });
    return output && JSON.parse(output).hookSpecificOutput.additionalContext;
  };
  const install = (client, version = '1.2.4') =>
    spawnSync(process.execPath, [script, 'install', client, version, sha], { env, cwd: host, encoding: 'utf8' });
  return { check, git, sha, log, commit, install, installed, host, source };
}

test('only new and forked threads check for updates, independently of guide hooks', t => {
  const { check, log, git, sha, installed } = fixture(t);
  assert.equal(startup.matcher, 'startup|fork');
  for (const source of ['compact', 'resume', 'clear', undefined]) assert.equal(check(source), '');
  assert.equal(check('startup', {}, 'UserPromptSubmit'), '');
  assert.equal(check('startup', { CONTEXTURE_UPDATE_CHECK: '0' }), '');
  assert.ok(!existsSync(log));
  git('tag', 'release-1.2.4-' + sha.slice(0, 12));
  for (const [source, client] of [['startup', 'codex'], ['fork', 'claude']]) {
    const message = check(source, client === 'claude' ? { CLAUDE_PLUGIN_ROOT: installed, CODEX_PLUGIN_ROOT: '' } : {});
    assert.match(message, /1\.2\.3 is installed.+1\.2\.4 from main\?/);
    assert.match(message, /Only after explicit approval/);
    assert.ok(message.includes(JSON.stringify(['node', join(installed, 'hooks/update.mjs'), 'install', client, '1.2.4', sha])));
  }
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').map(line => line.includes('ls-remote')), [true, true]);
});

test('same version, untagged main, ambiguous, forged and unavailable tags stay silent', t => {
  const { check, git, sha, commit, source } = fixture(t);
  assert.equal(check('startup'), '');
  git('tag', 'release-1.2.3-' + sha.slice(0, 12));
  assert.equal(check('startup'), '');
  git('tag', 'release-1.2.4-' + sha.slice(0, 12));
  assert.equal(check('startup'), '');
  const later = commit();
  git('tag', 'release-1.2.5-' + later.slice(0, 12), sha);
  git('tag', 'release-1.2.6-' + sha.slice(0, 12));
  assert.equal(check('startup'), '');
  rmSync(source, { recursive: true });
  assert.equal(check('startup'), '');
});

test('consented updates pin main, verify both manifests, refresh one client and clean up', t => {
  const { git, sha, install, host, commit } = fixture(t);
  git('tag', 'release-1.2.4-' + sha.slice(0, 12));
  assert.notEqual(install('codex', '9.9.9').status, 0);
  assert.notEqual(install('invalid').status, 0);
  for (const client of ['codex', 'claude']) {
    const result = install(client);
    assert.equal(result.status, 0, result.stderr);
    const [mode, root, clone] = result.stdout.trim().split('|');
    assert.equal(mode, '--' + client + '-only');
    assert.equal(root, host);
    assert.ok(!existsSync(clone));
  }
  commit();
  assert.notEqual(install('codex').status, 0);
});

test('a tag cannot authorize installing a different plugin version', t => {
  const { git, sha, install } = fixture(t);
  git('tag', 'release-1.9.9-' + sha.slice(0, 12));
  const result = install('codex', '1.9.9');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /release version changed/);
});
