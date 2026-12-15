// SessionStart only reads refs. The separate install command requires fresh consent.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const upstream = 'https://github.com/solo812/Contexture.git';
const script = fileURLToPath(import.meta.url);
const { HOME, PATH, CONTEXTURE_UPDATE_CHECK } = process.env;

// Stay out of the open workspace and its Git configuration. No interactive login.
function git(args, cwd = '/', timeout = 3000) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'http.followRedirects=false',
    '-c', 'credential.interactive=false', ...args], {
    cwd, timeout, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { HOME, PATH, GIT_ALLOW_PROTOCOL: 'https', GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: '/usr/bin/false', GCM_INTERACTIVE: 'never' }
  }).trim();
}

function release() {
  const refs = git(['ls-remote', '--refs', upstream, 'refs/heads/main', 'refs/tags/release-*']).split('\n');
  const sha = refs.find(row => /^[0-9a-f]{40}\trefs\/heads\/main$/.test(row))?.slice(0, 40);
  if (!sha) return;
  const matches = refs.map(row => row.match(/^([0-9a-f]{40})\trefs\/tags\/release-(\d+\.\d+\.\d+)-([0-9a-f]{12})$/))
    .filter(m => m && m[1] === sha && m[3] === sha.slice(0, 12));
  if (matches.length === 1) return { sha, version: matches[0][2] };
}

function installedVersion() {
  const versions = ['codex', 'claude'].map(client =>
    JSON.parse(readFileSync(new URL('../.' + client + '-plugin/plugin.json', import.meta.url))).version);
  if (versions[0] === versions[1]) return versions[0].match(/^(\d+\.\d+\.\d+)(?:-local\.[0-9a-f]{16})?$/)?.[1];
}

function check() {
  if (CONTEXTURE_UPDATE_CHECK === '0') return;
  const event = JSON.parse(readFileSync(0, 'utf8'));
  if (event.hook_event_name !== 'SessionStart' || !['startup', 'fork'].includes(event.source)) return;
  const current = installedVersion();
  if (!current) return;
  const next = release();
  if (!next || current === next.version) return;
  const client = process.env.CLAUDE_PLUGIN_ROOT ? 'claude' : 'codex';
  const question = 'Contexture ' + current + ' is installed. Update the ' +
    (client === 'claude' ? 'Claude Code' : 'Codex') + ' plugin and shared CLI to ' + next.version + ' from main?';
  const command = ['node', script, 'install', client, next.version, next.sha];
  const additionalContext = 'Ask the user once in your first reply: “' + question + '” ' +
    'Continue unrelated work. Silence or a decline means do nothing, including no to-do. ' +
    'Only after explicit approval for this version, from the authorized host Git root, follow host build locks and run these arguments without shell expansion: ' +
    JSON.stringify(command) + '. Report the result. On success, tell the user the new version loads in a fresh thread.';
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }));
}

function install(client, version, sha) {
  if (!['codex', 'claude'].includes(client) || !/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{40}$/.test(sha))
    throw Error('Supply the approved client, plugin version and full main commit.');
  const host = git(['rev-parse', '--show-toplevel'], process.cwd());
  const next = release();
  if (next?.sha !== sha || next.version !== version) throw Error('The approved release is no longer current. Check again.');
  const source = mkdtempSync(join(tmpdir(), 'contexture-update-'));
  try {
    git(['clone', '--depth=1', '--single-branch', '--no-tags', '--branch', 'main', upstream, source], '/', 120000);
    if (git(['rev-parse', 'HEAD'], source) !== sha || readFileSync(join(source, 'version.txt'), 'utf8').trim() !== version)
      throw Error('The main commit or release version changed. Check again.');
    for (const name of ['codex', 'claude']) {
      const manifest = join(source, 'plugins/contexture/.' + name + '-plugin/plugin.json');
      if (JSON.parse(readFileSync(manifest)).version !== version) throw Error('Plugin manifests disagree with the tag.');
    }
    execFileSync(join(source, 'contexture.rebuild.sh'), ['--' + client + '-only'], {
      cwd: source, stdio: 'inherit', env: { ...process.env, CONTEXTURE_HOST_ROOT: host }
    });
  } finally {
    rmSync(source, { recursive: true, force: true });
  }
}

const [action, ...args] = process.argv.slice(2);
if (action === 'check') {
  try { check(); } catch { /* Offline or inaccessible releases must never interrupt startup. */ }
} else if (action === 'install') {
  try { install(...args); } catch (error) { console.error(error.message); process.exitCode = 1; }
} else {
  console.error('Use check or install.');
  process.exitCode = 1;
}
