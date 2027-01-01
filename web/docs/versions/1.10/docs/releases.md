# Release Contexture

The [Release and Pages workflow](../.github/workflows/release.yml) runs once per push to `main`. Both `verify` and `rust` must pass before deployment. Pages receives the tested site. Software and mixed pushes also start the native image builds and package release. Documentation-only pushes and manual runs on `main` publish just the site. The software [manifest](../manifest.json) owns its major.minor version.

Run `contexture --version` to check the CLI release. Both CLIs print the major.minor pair from the software manifest. The Git tag, container images, documentation and guide use the same pair. Package metadata and the inspector append a zero patch. The release checks verify these generated versions before publication.

## Protect main

The [active rulesets](https://github.com/solo812/Contexture/settings/rules) apply together. The JSON files are copies for review and recovery. Editing them in Git does not change GitHub settings.

- [Main](../.github/rulesets/main.json) requires an up-to-date PR, resolved conversations and passing [verify and rust jobs](../.github/workflows/docs.yml) from GitHub Actions. Only `solo812` can bypass these checks and push directly. A documentation-only push updates [the site](https://contexture.tools/). Software changes still require release checks and a new version.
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

Confirm LICENSE contains the complete GNU AGPL version 3 text and that the historical MIT notice accompanies each package. The packager compares the notices in the plugin, web and npm trees to the root. The API and Atlas images include both under `/usr/share/doc/contexture/`. Review rights to each contribution and third-party notices before publishing.

## Publish a coordinated release

Use the [developer checklist](../contexture-developer-guide.md#prepare-a-software-release). When increasing the software version, include the [previous documentation archive](../contexture-developer-guide.md#read-and-contribute-to-a-specific-version). CI checks the committed versions before testing and synchronizes version files during packaging. The verify job checks numeric ordering against the base commit and release tags. Before publication, `distribution/published.mjs` checks all pages of GitHub tags, releases and both GHCR package histories, plus npm package versions. If even one registry has the candidate pair or a higher pair, choose a newer release. The SHA-tagged test images do not count as releases. Numeric tags such as `1.0` must also be protected on GitHub. The checked-in ruleset is a proposal until applied by the repository owner.

Use the GitHub [release environment](https://github.com/solo812/Contexture/settings/environments) with a deployment branch rule for `main` only. The publish job requests package, content and OIDC write permissions. GitHub provides the job token for GHCR and releases. Keep the repository default read-only. No GitHub personal access token is needed. After the first push, set the two container packages to public and verify anonymous pulls.

The [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/) for `@solo812/contexture` accepts GitHub Actions from `solo812/Contexture`, workflow filename `release.yml`, environment `release`. Enable both **Allow npm publish** and **Allow npm dist-tag**. The publish job uses Node 24, npm 11.21.0 and `id-token: write`. No npm secret or staged approval is needed. A new trust must publish successfully within two days. For an authentication failure, check the exact case of the owner, repository, workflow filename and environment in npm settings, the allowed actions and the validation status.

Local and pull request checks validate only. Fixture tests remove their temporary unpacked trees. Release assembly requires an upstream GitHub Actions push to main with the checked-out commit matching the event SHA.

When a push includes software changes, the release workflow runs the PR checks, tests both deployment paths in temporary Compose applications, packs the npm CLI and generates SHA-256 checksums. GitHub Actions publishes the tested tarball directly with provenance under the `candidate` tag. The job verifies its public SHA-512 integrity before publishing the versioned images and GitHub release. Promotion to `latest` also uses OIDC for npm. Installation fetches the plugins from that release archive of main. It verifies the archive against the release checksums. No session hook contacts GitHub.

Registries do not share a transaction. On failure compare the Git commit, release checksums, npm dist-tags and both image digests before resuming. Never overwrite an immutable version with different content. If a partial release cannot be verified, keep consumers pinned to the last good version and publish a higher correction. Restore any prematurely advanced latest pointers to the last verified release.
