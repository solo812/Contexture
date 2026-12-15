// Exercise the pinned action's manifest parser and updaters without a token or a real Git remote.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../target/release-check/package.json', import.meta.url));
const { Manifest } = require('release-please');
const files = new Map([['.release-please-manifest.json', '{".":"0.0.0"}']]);
const read = path => files.get(path) ?? readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const releases = [];
const github = {
  repository: { owner: 'solo812', repo: 'Contexture', defaultBranch: 'feature/design' },
  getFileJson: json,
  async *releaseIterator() { yield* releases; },
  async *tagIterator() {},
  async *mergeCommitIterator() {
    const subjects = releases.length ? ['fix: restore the filter'] :
      ['feat: show the caller', 'fix: keep the product selected', 'docs: explain setup', 'chore: internal cleanup'];
    for (const [index, message] of subjects.entries()) {
      yield { message, sha: String(index + 1 + releases.length * 5).repeat(40), files: ['README.md'] };
    }
    for (const { sha } of releases) yield { sha, message: 'chore: release', files: ['CHANGELOG.md'] };
  },
};

const first = json('release-please-config.json').packages['.']['initial-version'];
const [major, minor] = first.split('.').map(Number);
for (const version of [first, [major, minor + 1, 0].join('.')]) {
  const manifest = await Manifest.fromManifest(github, github.repository.defaultBranch);
  const [pr] = await manifest.buildPullRequests();
  assert.equal(pr.version.toString(), version);
  for (const { path, updater } of pr.updates) files.set(path, updater.updateContent(read(path)));
  for (const value of [
    json('.release-please-manifest.json')['.'], read('version.txt').trim(),
    json('plugins/contexture/.codex-plugin/plugin.json').version,
    json('plugins/contexture/.claude-plugin/plugin.json').version,
    json('web/package.json').version, json('web/package-lock.json').version,
    json('web/package-lock.json').packages[''].version,
    read('Cargo.toml').match(/^version = "([^"]+)"/m)[1],
    read('Cargo.lock').match(/name = "contexture"\nversion = "([^"]+)"/)[1],
  ]) assert.equal(value, version);

  const strategy = (await manifest.getStrategiesByPath())['.'];
  const release = await strategy.buildRelease({
    sha: 'a'.repeat(40), title: pr.title.toString(), body: pr.body.toString(), headBranchName: pr.headRefName,
  });
  const tagName = release.tag.toString();
  assert.equal(tagName, 'contexture-' + version);
  assert.equal(release.name, 'contexture: v' + version);
  assert.ok(read('CHANGELOG.md').includes(release.notes.trim()));
  assert.doesNotMatch(release.notes, /internal cleanup/);
  if (releases.length) {
    assert.ok(release.notes.includes('/compare/' + releases[0].tagName + '...' + tagName));
    assert.match(release.notes, /restore the filter/);
  } else {
    assert.match(release.notes, /Features[\s\S]+Bug fixes[\s\S]+Documentation/);
    assert.doesNotMatch(release.notes, /\/compare\//);
  }
  console.log('\nPreview only ·', tagName, '\n', release.name, '\n', release.notes);
  releases.unshift({ ...release, tagName });
}
