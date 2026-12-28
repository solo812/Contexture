# Block a deployment when the guide is out of date

A consuming application can run the Contexture 1.4 audit in its own pipeline. The application team chooses whether to require it. A failing audit stops that pipeline’s deployment job. Installing Contexture leaves CI settings alone.

## Choose the two commits

- **Checker revision** is a reviewed commit of the Contexture software containing this script. Pin it outside the application checkout. Replace `CONTEXTURE_COMMIT` in the examples with its full SHA. For an installed plugin, keep the whole trusted plugin directory together.
- **Application baseline** is a previously reviewed application commit with a current guide. Store its full SHA in a protected pipeline variable named `CONTEXTURE_BASE_SHA`. It must be an earlier first-parent ancestor of the candidate. Use the last approved deployment to cover every intervening change. Never derive it from the proposed patch or automatically select the previous commit.

For the first baseline, have an owner review the included products, roots, rules and expected outcomes. Establish that baseline before using this check. Verify the pipeline definition independently and require its successful result before granting deployment credentials. Use full history and deploy only the artifact built from the checked SHA.

## Run the shipped script

Use Git and Node 20 or newer on a clean Linux or macOS worker. Set `CONTEXTURE_PLUGIN` to the installed plugin directory or `plugins/contexture` in a separate trusted Contexture checkout. In the application checkout run:

```sh
set -eu
AUDIT="$CONTEXTURE_PLUGIN/skills/contexture-maintain/scripts/deployment.mjs"
node "$AUDIT" --root . --base "$CONTEXTURE_BASE_SHA" --head "$(git rev-parse HEAD)"
```

The result is one JSON object with the baseline (`from`), candidate (`to`), per-product counts, number of outcomes, whether a runner report was supplied, and blocking issues. The `decisions` list names who is recorded as deciding each protected change. No portal, Docker service or model is required. The audit uses Git objects and does not execute application code or change the guide.

| Exit | Meaning | Deployment |
| --- | --- | --- |
| 0 | All mapped checks passed | Continue only if other required checks also passed |
| 2 | A review, correction or required result is missing | Hold the deployment and investigate the listed issues |
| 1 | The checker could not validate the inputs | Check the baseline, history, file format, permissions and installed version |

## GitHub Actions

Use this job in a trusted workflow in the consuming repository. The [composite action](../ci/action.yml) checks the SHA that triggered the workflow. Keep the checkout at the workspace root. Replace `CONTEXTURE_COMMIT` before use.

```yaml
name: Application deployment
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  audit:
    runs-on: ubuntu-latest
    outputs:
      revision: ${{ steps.check.outputs.revision }}
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803
        with:
          fetch-depth: 0
          persist-credentials: false
      - id: check
        uses: solo812/Contexture/ci@CONTEXTURE_COMMIT
        with:
          base: ${{ vars.CONTEXTURE_BASE_SHA }}
  deploy:
    needs: audit
    if: success() && needs.audit.outputs.revision == github.sha
    runs-on: ubuntu-latest
    steps:
      - run: echo "Insert the existing deployment step for this revision here"
```

The last step is a demonstration. Preserve the application’s existing build, test, environment and approval dependencies. For a pull request, select a trusted base that is an ancestor of the checked merge commit. Run the audit again on the actual deployment commit after squash or rebase.

## Azure DevOps

Add this repository resource to the consuming pipeline and use the [step template](../ci/azure-pipelines.yml) in a separate job. Replace `ContextureGitHub` with the name of a read-only GitHub service connection and `CONTEXTURE_COMMIT` with the reviewed SHA. Define `CONTEXTURE_BASE_SHA` as a protected pipeline variable. The template checks out the application and the checker side by side under the agent workspace.

```yaml
resources:
  repositories:
    - repository: contexture
      type: github
      endpoint: ContextureGitHub
      name: solo812/Contexture
      ref: CONTEXTURE_COMMIT
pool:
  vmImage: ubuntu-latest
jobs:
  - job: ContextureAudit
    steps:
      - template: ci/azure-pipelines.yml@contexture
        parameters:
          base: $(CONTEXTURE_BASE_SHA)
  - job: Deploy
    dependsOn: ContextureAudit
    condition: succeeded()
    steps:
      - bash: echo "Insert the deployment for $(Build.SourceVersion) here"
```

## What gets checked

Only locked rules require approval. When an unlocked rule carries an earlier file list, that list does not create a new approval requirement. Each product retains the locked record’s SHA-256 digest and lock history in `index.json`. The gate holds a mismatched record, deleted history, an unlock or a replacement lock on a rule locked in the trusted baseline. Review an intentional unlock independently before adopting a new baseline. Unlocking never removes file protections. The audit also checks changes to rules that were locked in each preceding commit. Local edits reverted before a commit leave no Git evidence.

Every product in `contexture/manifest.json` is checked together. The audit rebuilds eligible source inventories from the candidate in memory. It compares all four layers, the combined SHA-256, reference and trace data, canonical wording, evidence hashes, screen reviews and quoted assertions. It flags missing products, narrower roots, deleted rules, missing protected files and overlapping merge edits. A working tree with tracked edits or untracked eligible files fails the clean checkout check.

For each first-parent transition it verifies locked rules and covered paths against the decisions recorded in each rule’s history. A decision must match the exact change and start from the previous version of the rule. The audit reports the recorded email and adds a note when it differs from the author of the commit. The note never holds the deployment, and the audit does not prove who decided. Later approvals cannot erase an earlier change that had none. When two branches changed the same mapped source or authored record, follow [Merge review](merge-review.html) before accepting a new baseline.

The audit compares each authored test criterion with its baseline using product, test ID and criterion key. It detects removed or changed expectations and mappings even after refreshing hashes. Moving an unchanged assertion is fine when its recorded range matches the new source. Generated test explanations supply no execution evidence.

Coverage follows the guide’s registered roots and [file eligibility rules](file-fingerprints.html). Use the repository root `.` for a product that covers the whole application. Check shared libraries in every product that uses them. Review omitted files and behavior without a mapping separately.

## Require observed outcomes

The default audit verifies the written contract and its source evidence. To also require passing tests, have a separate trusted runner produce a report for the exact application SHA. Use a protected artifact channel and an absolute path outside the application checkout. The tool validates the report’s contents. The pipeline must authenticate its origin. Never accept a report supplied by the candidate.

```json
{
  "format": "contexture-outcomes/1",
  "revision": "REPLACE_WITH_FULL_APPLICATION_SHA",
  "results": [
    {"product": "billing", "test": "test:refund", "criterion": "fee", "status": "passed"}
  ]
}
```

Supply the path with `--results "$REPORT"` or the `results` input of either integration. Use a fixed, nonempty path when results are required. Download the artifact there before the audit step. Missing, duplicate, unexpected, failed, skipped or wrong-revision results block deployment. Include exactly one passing result for every authored criterion across all products. Keep existing test jobs required as well.

## Resolve a hold

Check the issue code and affected scope. For stale evidence, inspect the change, correct the authored records and regenerate affected product indexes in development. Commit the reviewed source and guide together. For an unauthorized edit, restore the protected version and use the owner review process before submitting the intended change. A refreshed digest cannot approve it.

For an intentional contract change or overlapping merge, have the owner compare both branches, inspect the affected rules and rerun the relevant tests. Establish a new baseline through the independent review process only after resolving every finding. Never advance the trusted variable just to turn a failed job green. Keep CI definitions protected and keep publication separate from the audit.
