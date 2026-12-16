# Release Contexture

The [release workflow](../.github/workflows/release.yml) publishes the exact tested main revision. The software [manifest](../manifest.json) owns its major.minor version.

## Protect main

The [active rulesets](https://github.com/solo812/Contexture/settings/rules) apply together. The JSON files are copies for review and recovery. Editing them in Git does not change GitHub settings.

- [Main](../.github/rulesets/main.json) requires an up-to-date PR, resolved conversations and passing [verify and rust jobs](../.github/workflows/docs.yml) from GitHub Actions. Only `solo812` can bypass these checks and push directly. Every main push still runs the release checks before publication.
- [History](../.github/rulesets/history.json) requires linear history and blocks force pushes and deletion for everyone.
- [Owner review](../.github/rulesets/owner-review.json) requires one current approval from [the code owner](../.github/CODEOWNERS) for all files, including workflows and the ownership file. GitHub reads ownership from the base branch. Changed diffs dismiss stale approvals. Only `@solo812` can bypass review for a merge or direct push.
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

Expect `all_external_contributors` and `enabled: true`. Confirm secret scanning and push protection under **Settings → Code security**. Check the four rulesets again after changing visibility.

## License checks

Confirm the Contexture Internal Use License names solo812 and that the historical MIT notice accompanies each package. The packager compares the notices in the plugin, web and npm trees to the root. The API and Atlas images include both under `/usr/share/doc/contexture/`. Review rights to each contribution and third-party notices before publishing.

## Publish a coordinated release

Use the [developer checklist](../contexture-developer-guide.md#prepare-a-software-release). Change only `manifest.json` for a version-only release. CI runs `node distribution/version.mjs --write` before tests and packaging. The verify job checks numeric ordering against the base commit and release tags. Before publication, `distribution/published.mjs` checks all pages of GitHub tags, releases and both GHCR package histories, plus npm package versions. If even one registry has the candidate pair or a higher pair, choose a newer release. The SHA-tagged test images do not count as releases. Numeric tags such as `1.0` must also be protected on GitHub. The checked-in ruleset is a proposal until applied by the repository owner.

Use the GitHub [release environment](https://github.com/solo812/Contexture/settings/environments) with a deployment branch rule for `main` only. The publish job requests package, content and OIDC write permissions. GitHub provides the job token for GHCR and releases. Keep the repository default read-only. No GitHub personal access token is needed. After the first push, set the two container packages to public and verify anonymous pulls.

Confirm your npm account can publish `@solo812/contexture` under the `@solo812` scope. For the first publish, create a short-lived [granular npm token](https://docs.npmjs.com/creating-and-viewing-access-tokens/) with publish and stage access restricted to the scope, publishing 2FA bypass enabled for unattended CI and no organization administration privileges. Save it as the `NPM_TOKEN` environment secret under `release`. Never paste credentials into Git or workflow logs.

After the first publish, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for GitHub owner `solo812`, repository `Contexture`, workflow `release.yml` and environment `release`. Allow both publish and dist-tag actions. Remove the bootstrap secret, revoke the token and verify the next main release using OIDC. The workflow uses npm 11.21.0 for tokenless dist-tag updates.

Local and pull request checks validate only. Fixture tests remove their temporary unpacked trees. Release assembly requires an upstream GitHub Actions push to main with the checked-out commit matching the event SHA.

After merge the release workflow runs the PR checks, tests both deployment paths in temporary Compose applications, packs the npm CLI and generates SHA-256 checksums. With the bootstrap secret present, the workflow runs `npm stage publish` on the tested tarball under the `candidate` tag. Check the workflow summary and approve the exact scoped name and version in [Staged Packages](https://www.npmjs.com/settings/solo812/staged-packages) with 2FA within one hour. A placeholder is insufficient. After switching to trusted publishing and removing the secret, CI submits the candidate directly. Both paths wait for the public registry to report the same SHA-512 integrity, then publish both architectures under the version tag, create the numeric GitHub release and promote image and npm latest tags. Installation fetches the plugins from that release archive of main. It verifies the archive against the release checksums. No session hook contacts GitHub.

Registries do not share a transaction. On failure compare the Git commit, release checksums, npm dist-tags and both image digests before resuming. Never overwrite an immutable version with different content. If a partial release cannot be verified, keep consumers pinned to the last good version and publish a higher correction. Restore any prematurely advanced latest pointers to the last verified release.
