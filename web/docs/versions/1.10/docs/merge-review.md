### Reconcile a guide changed on both branches

Neither branch can predict the merged file’s hash. Contexture hashes the staged result and flags the rules and tests to recheck against both branches’ requirements.

#### The agent writes the record again

When two branches or worktrees change the same feature, neither branch's record describes the merged code. The agent reads the merged source and writes the record again. Nobody has to compare versions of a guide file.

A record needs this when each branch changed the record itself or a file it cites, even if they changed different files and Git merged everything cleanly. The hooks act on the merge itself, on the commit and at the end of the turn.

When a merge, rebase, pull or squash runs in an agent session, the agent is told at once which records to write again. It resolves conflicts in the application code first. For conflicts in guide records, `merged` replaces the markers with a valid draft and lists the source to read. Generated files need no decision. Once the source has no conflicts, `merged` writes all of them again from the merged source and records, whatever each branch had. A commit of an unfinished merge or squash is refused until those records are written, and the agent is held at the end of its turn as for any record its changes left out of date. If someone merges in a terminal, or pulls a server merge of a branch that is also on this computer, the next agent session in that checkout picks it up.

```sh
node "$AGENT" merged
node "$AGENT" merged --product bookings --id feature:refunds --reason "Refunds are allowed for 14 days and cost two dollars."
```

The first command lists each record with the merged source to read. The second accepts one record after the agent has written it. It refuses text that still matches either branch, Git's combination of the two or the draft, when both branches had changed the wording. It also refuses a cited file that still has a conflict and a quote that is gone. The record's `history` keeps what each branch said, the new text, the reason, the reviewed hashes and the merge. After the last record the generated files are rebuilt once more, so stage everything with `git add -A contexture`. That also records the parts that no longer exist. Once every record is written, the hooks ask for no further review of those files. A linked worktree leaves the index to the checkout that merges it.

A protected or locked rule keeps the current branch's wording. The agent tells the owner in plain words what each branch wanted and asks which applies.

A squash or rebase merge done on the server leaves no link to the other branch. If both branches changed the same file, session start still lists its records as out of date. If they changed different files, nothing reports it. Merge the main branch into the worktree before opening the pull request, and the check runs there.

A pulled merge of a branch that was never on this computer is left to the people who made it. A merge with several common bases uses the one Git selects.

#### Find the overlap

Contexture finds the common base and compares it with each branch tip. It flags a path changed differently on both sides, even when Git merged it cleanly or someone chose one entire parent. A one-sided edit or identical final entries on the two branches do not create this extra review.

In an applied product, `merge.sources` lists overlapping source, test and documentation paths under its roots. Each entry names the product, staged SHA-256 and candidate records. A shared path gets a separate review for each product. Git object IDs identify the branch versions. Contexture computes its own digest from the staged contents independently of the working-tree cache.

Read `resolution` as a comparison with the original versions. A value of `combined` means the candidate differs from both parents and the base. It can still omit a requirement. The other values are `left`, `right`, `base`, `deleted` and `excluded`. A missing or excluded file has no current source hash. Check the removal or coverage gap explicitly.

#### Validate the behavior

Start with the reported files, direct mappings, linked business rules and tests. Inspect the callers and any unmapped code too. Contexture rechecks evidence hashes and quoted assertions against the staged files and flags affected rule wording that differs from its canonical page. A fresh inventory alone cannot establish that the implementation satisfies a rule.

For a rule without a page, the checker rebuilds citations from the staged source and compares them with `ruleEvidence` in the staged reference. If the two disagree, check the Rule ID and refresh the staged product. Review deleted citations against both branches.

For example, branch A extends the refund window from 7 to 14 days. Branch B raises the fee from $1 to $2. Check that a refund on day 10 is allowed and costs $2. Also test the last eligible day and the first ineligible day. Execute the tests against the candidate and record the results separately. If the two requirements disagree, ask the owner to decide.

For guide JSON, `merge.records` shows the changes on each side and the fields that differ from the result. If A moves the denial assertion from line 270 to 284 and B changes its expected outcome in `tests/verify-stakeholder.json`, preserve both changes and verify the actual assertion. The checker compares criteria by key. A changed assertion or range still blocks after acknowledgement.

#### Run the staged check

Use Node 20 or newer from the applied checkout root. Set `AGENT` to the absolute installed path of `skills/contexture-maintain/scripts/agent.mjs`. During a two-parent merge or while the merge commit is HEAD, run the first check. The other commands show alternative ways to select the original tips.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/handbook.mjs" check --root .
# Before a squash commit with the combined result staged
node "$SCRIPTS/handbook.mjs" check --root . --against "$OTHER_TIP"
# After later commits, check the current index against an earlier merge
node "$SCRIPTS/handbook.mjs" check --root . --merge "$MERGE_SHA"
```

Resolve any `conflicts` and inspect `overlaps`. When the candidate is staged, compare both `merge.parents` with `merge.base`. For each affected record inspect `changed` and `differentInResult`. Preserve stable IDs, history and owner decisions. Never splice approval signatures.

#### Rebuild and recheck

The checker rebuilds expected layers, reference data and trace inputs in memory. The list in `merge.regenerate` identifies overlapping generated paths, including those in `contexture/reference/` and `contexture/diagrams/`. They need a rebuild and no review. Resolve invalid JSON first. Preserve claims, findings and history in `trace-work.json`. Changed work there also appears by task ID. For stale indexes run staged apply for each affected product, inspect the output and include the reviewed result in the candidate.

```sh
node "$SCRIPTS/apply.mjs" --root . --product bookings --staged
# Once the reviewed files are staged, obtain the current review keys
node "$SCRIPTS/handbook.mjs" check --root .
# After reconciling this example's single affected entry
node "$SCRIPTS/handbook.mjs" check --root . --reviewed "$REVIEW_KEY"
```

Repeat the same branch selector when needed. Supply `--reviewed` once per individually reconciled source or record using its returned `reviewKey`. A key binds the path, base, parents and exact index, plus the product for shared sources. Any staged edit invalidates the key. The acknowledgement lasts for that invocation only. It cannot approve a rule or clear stale evidence, missing owner decisions or protected changes without a recorded decision.

Exit 2 means review remains, 1 means the check could not finish and 0 means the mapped checks passed. After a merge commit inspect `merge.unsigned` and rule confirmations against the first parent. The enabled Stop hook reports an active merge or new merge at HEAD during the turn and pauses automatic refresh on an overlap. The hooks cannot prevent a commit made outside an agent session.

#### Limits and verification

Use full Git history and a single common base. Review merges with more than two parents in pairs. Detection follows the same path on each branch. Check renames and related changes across different paths separately. Inspect both tips before a squash or rebase erases their relationship.

In the software checkout run `node --test tests/merged.test.mjs tests/generated-files.test.mjs` for records written again after a merge, rebase or squash, and for generated files that join or are rebuilt. Run `node --test tests/maintenance.test.mjs` for clean and conflicted merges, dropped changes, stale indexes, moved assertions, missing decisions and shared-product reviews in disposable repositories.
