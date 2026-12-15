# Release Contexture

Contexture uses [Release Please](https://github.com/googleapis/release-please-action) to turn Conventional Commits into a changelog, a reviewable pull request and a GitHub release. The [workflow](../.github/workflows/release.yml) follows the repository’s current default branch, including a name with a slash. It never merges a PR or approves one.

## Configure the release credential

A repository administrator sets this up once. Leave **Allow GitHub Actions to create and approve pull requests** off. The built-in token has read-only contents permission in this workflow.

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for a trusted release identity with access to **only** `solo812/Contexture`. Give **Contents**, **Issues** and **Pull requests** read and write for the release branch, tags, labels, release and PR. Set an expiry and plan rotation. See [GitHub permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens).
2. Store it as `RELEASE_PLEASE_TOKEN` under [Settings → Secrets and variables → Actions](https://github.com/solo812/Contexture/settings/secrets/actions). Use GitHub’s [repository secret instructions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets). Never put it in a commit, chat, log or command argument. Restrict who can push workflows and review changes to their code.
3. On the default branch, use **Actions → Release → Run workflow** or let the next push trigger it. This is a live run. It can publish a previously merged release PR. With no credential, a push warns and skips release creation. A manual run reports a setup error.

## Write the notes as you work

Use a descriptive Conventional Commit subject for the commit that lands on the default branch. With squash merging, check the final subject. Here are examples.

```text
feat(inspector): show the caller behind a shared rule
fix(portal): keep the selected product when reopening a record
docs: add translated setup guides and Fieldwork examples
```

[Configuration](../release-please-config.json) groups features, fixes, performance, refactoring, documentation, tests and CI changes. Maintenance chores are hidden. Subjects such as `WIP` do not describe a releasable change. Use a `BREAKING CHANGE:` footer to explain migrations and review the version separately.

## Review and publish

1. On a qualifying push the action creates or updates one release PR. Review its notes and [changelog](../CHANGELOG.md), add highlights or upgrade instructions to both if needed, and check the linked commits. Automation can regenerate the PR on later pushes.
2. Before merging, verify [the manifest](../.release-please-manifest.json), [version.txt](../version.txt), Cargo manifest and lockfile, portal package and lockfile and both plugin manifests. The first release brings the original CLI and portal version 0.1.0 and plugin version 0.14.1 together at **0.15.0**. The starting manifest value `0.0.0` means no prior release. It creates no historical tag.
3. Preserve the generated title, notes structure and pending label. **Merging the release PR authorizes publication.** The resulting push creates a Git tag such as `contexture-0.15.0` and a GitHub release titled **contexture: v0.15.0** with the PR notes. This publishes source releases only. It does not deploy a site, publish a registry package or update an installed host.
4. Check [tags](https://github.com/solo812/Contexture/tags) and [releases](https://github.com/solo812/Contexture/releases). The release commit should match the merged PR, with the same notes and version. Later entries link to the previous tag for comparison.

The default strategy advances the minor version on each release, including fix-only batches. To deliberately select a patch or major version, include an explicit footer such as `Release-As: 0.15.1` on a qualifying commit. Confirm the proposed version is greater than the last release before merging. Version numbers here are examples, not a release announcement.

## Verify and recover

Run the checks in the software checkout before merging. The GitHub CLI command requires an authenticated reader. The local preview uses the same Release Please library as the pinned action with two fictional batches of commits. It generates PR data, tags, comparison links and notes in memory, checks every updated version and never contacts GitHub. Installation needs npm registry access.

```sh
npm ci --prefix web
node --test tests/project.test.mjs tests/documentation.test.mjs tests/rebuild.test.mjs
npm install --prefix target/release-check --ignore-scripts --no-audit --no-fund release-please@17.6.0
node tools/preview-release.mjs
gh release list --repo solo812/Contexture --limit 5
```

If no PR appears, inspect the [Release runs](https://github.com/solo812/Contexture/actions/workflows/release.yml), default branch, commit subjects and token expiry. A permissions error can also indicate branch or tag rules. Respect those rules. If publication fails after merge, check for an existing tag and release before retrying on the default branch. Never move a published tag to another commit. Ship a correction with a new version.
