# Release Contexture

Each squash merge to `main` creates a [commit tag](../.github/workflows/tag-main.yml). Separately, [Release Please](https://github.com/googleapis/release-please-action) can turn Conventional Commits into a changelog, a reviewable pull request and a GitHub source release. Neither workflow approves or merges pull requests.

## Protect main

The [active rulesets](https://github.com/solo812/Contexture/settings/rules) apply together. The JSON files are copies for review and recovery. Editing them in Git does not change GitHub settings.

- [Main](../.github/rulesets/main.json) requires an up-to-date PR, resolved conversations and passing [verify and rust jobs](../.github/workflows/docs.yml) from GitHub Actions. It permits only squash merges and blocks force pushes and deletion. The bypass list is empty.
- [Owner review](../.github/rulesets/owner-review.json) requires one current approval from [the code owner](../.github/CODEOWNERS) for all files, including workflows and the ownership file. GitHub reads ownership from the base branch. Changed diffs dismiss stale approvals. Only `@solo812` can use the review bypass on a PR, including a self-authored PR. Choose **Squash and merge** and the review bypass when GitHub offers it. This exception also allows the owner to merge another author's PR personally. It never grants direct push or a CI exception.
- [Tag protection](../.github/rulesets/release-tags.json) blocks edits and deletion of `release-*` and `contexture-*` tags. Only trusted identities should have write access to the upstream repository. Outside contributors should fork it.

Run these read-only checks as an administrator. Compare the live conditions, rules and bypass actors with the files before restoring any settings. An admin can restore a missing ruleset using `gh api -X POST repos/solo812/Contexture/rulesets --input .github/rulesets/main.json` with the corresponding file. Update existing rulesets by ID instead of creating duplicates.

```sh
gh api repos/solo812/Contexture/rules/branches/main
gh api repos/solo812/Contexture/rulesets
gh api repos/solo812/Contexture/actions/permissions
gh api repos/solo812/Contexture/actions/permissions/workflow
```

## When opening the project to the public

Before changing visibility, review the full history, commit emails, assets, examples, past workflow logs and artifacts for private data. Rotate exposed credentials. Keep Actions pinned to full commit SHAs, PR jobs read-only and credentials out of fork runs. Never check out untrusted PR code in a privileged workflow. Verify Dependabot alerts and leave Actions PR approvals disabled.

GitHub exposes the public fork approval policy after publication. As repository admin, require approval for every outside contributor's workflow runs and enable private security reports. Inspect workflow changes before approving a run. Run approval is separate from PR review.

```sh
gh api -X PUT repos/solo812/Contexture/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors
gh api -X PUT repos/solo812/Contexture/private-vulnerability-reporting
gh api repos/solo812/Contexture/actions/permissions/fork-pr-contributor-approval
gh api repos/solo812/Contexture/private-vulnerability-reporting
```

Expect `all_external_contributors` and `enabled: true`. Confirm secret scanning and push protection under **Settings → Code security**. Check the three rulesets again after changing visibility.

## Verify a commit tag

[Tag main commit](../tools/tag-main.sh) pushes a lightweight tag such as `release-0.14.2-0123456789ab` to the exact pushed commit. It uses the built-in token with Contents write permission, independently of the release credential below. Each push runs separately. Another commit with the same plugin version gets its own tag. A retry with the same target succeeds. If a name is already bound to a different target, investigate the conflict and ship a correction through a new PR.

```sh
git ls-remote --refs origin refs/heads/main 'refs/tags/release-*'
node --test tests/release-tag.test.mjs tests/plugin-update.test.mjs
```

Check that the full hash on the newest main commit matches one tag and its 12-character suffix. [Plugin update checks](../contexture-developer-guide.md#update-the-plugin-from-main) compare the numeric version with the installed client. Keep `version.txt` and both client manifests aligned. Existing installations that predate the update hook need a one-time manual plugin refresh.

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
2. Before merging, verify [the manifest](../.release-please-manifest.json), [version.txt](../version.txt), Cargo manifest and lockfile, portal package and lockfile and both plugin manifests. The first source release brings the CLI, portal and plugin together at **0.15.0**. The starting manifest value `0.0.0` means no prior source release.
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
