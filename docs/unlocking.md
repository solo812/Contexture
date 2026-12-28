# Get out of any lock

Locked the wrong rule? Forgot why something is locked? You own the code, so you can always get out. Open your own terminal in the project folder and run one of these. There is no passcode and no question to answer.

If the `contexture` command is not found, write `npx @solo812/contexture` in its place, for example `npx @solo812/contexture unlock --all`.

| You want to | Run | Undo |
| --- | --- | --- |
| See what is locked | `contexture locks` | Nothing to undo |
| Free one file | `contexture unlock src/refund.js` | `contexture lock RULE` for each rule it names |
| Free one rule | `contexture unlock SHOP-REFUND` | `contexture lock SHOP-REFUND` |
| Free everything | `contexture unlock --all` | `contexture lock RULE` for each rule it names |
| Stop all agent checks in this project | `contexture checks off` | `contexture checks on` |

These work when the Contexture service is stopped, when Docker is not running and when the release files are gone. The one exception is `contexture checks on`, which needs those files. If they are missing, it tells you to run `contexture up` first.

## Unlock a rule

Use the rule's ID, its short name or its Rule ID. Upper and lower case do not matter.

```console
$ contexture unlock SHOP-REFUND
Unlocked business-rule:refund (SHOP-REFUND). Agents can now edit src/refund.js, src/checkout.js without a review. Undo: contexture lock business-rule:refund
Commit contexture/products/shop/business-rules/refund.json with your work so the pull request shows this.
```

Add `--reason "Locked by mistake."` if you want to leave a note. If two products use the same rule name, the command lists both and you add `--product NAME`.

## Unlock a file

Give the path of the file or folder that is blocked. Every rule that covers it is unlocked, and each one is named.

```console
$ contexture unlock src/refund.js
Unlocked business-rule:refund (SHOP-REFUND). Agents can now edit src/refund.js, src/checkout.js without a review. Undo: contexture lock business-rule:refund
Unlocked business-rule:tax. Agents can now edit src/tax.js, src/refund.js without a review. Undo: contexture lock business-rule:tax
Commit contexture/products/shop/business-rules/refund.json, contexture/products/shop/business-rules/tax.json with your work so the pull request shows this.
```

An unlocked rule opens all of its files, not only the one you named.

## Lock it again

```console
$ contexture lock refund
Locked business-rule:refund (SHOP-REFUND). Agents now need a review before they edit src/refund.js, src/checkout.js. Undo: contexture unlock business-rule:refund
Commit contexture/products/shop/business-rules/refund.json with your work so the pull request shows this.
```

Commit the work you did while the rule was unlocked before you lock it again. Once it is locked, uncommitted changes to its files need a review like any other change.

## Switch the checks off

Use this when nothing else helps, for example when the guide itself is damaged by a merge conflict.

```console
$ contexture checks off
Contexture’s agent checks are off for /work/shop. Agents can edit every file without a review. Undo: contexture checks on
```

This applies to your computer only. It covers this project folder and its other Git worktrees, and it takes away the commit check that Contexture added. `contexture checks on` puts both back. Your locks stay as they were.

The release check on the server still runs. It warns about a change to a locked rule without an approval. Unlock the rule and commit the unlock to show it was your choice.

## Good to know

- **Agents cannot do this.** Inside a coding agent or a build, the commands that change something stop with "Only a person can do this, from their own terminal." An agent can only run `contexture locks` to see the list.
- **Your team can see it.** The unlock sets `"Locked": "no"` in the rule's own file and adds a line to its history with the time, your Git email and your reason. It appears in the pull request, and the release check reports it as your decision.
- **The release check only warns.** A change to a locked rule without an approval is listed as a warning for the pull request's reviewer. It does not stop the merge.
- **Each checkout is separate.** Run `unlock` in the folder or worktree where the work is blocked. Others get the unlock when they receive the commit.
- **An unlock did not help?** If the same file is still blocked, run `contexture locks` in that folder. If the checks come back after `checks off`, an agent session is using an older plugin. Close it and run the command again.
