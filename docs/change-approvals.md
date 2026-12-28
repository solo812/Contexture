# Lock a business rule or review a change

Open **Business rules** and select a rule. You can read it, protect it from accidental edits, review a proposed change and see earlier decisions without leaving the rule.

Select the **Contexture** name or logo to return home. A single product opens automatically. With several products, choose one from the list. The **Documentation** link in the left navigation opens the guides for your installed release in a new tab. On a phone, open **Menu** first.

## Who can approve a change?

The person who runs the coding agent. Contexture reads their email from Git and records it with the decision. When you open a rule without an agent, the page asks for your Git email once and remembers it. There is no account to set up.

Earlier versions asked for an approval passcode. It is no longer used, and the upgrade to 1.10 deletes the file that belonged to it. Older Git commits still contain that file, so if you used the same passcode anywhere else, change it there.

The recorded email shows whose computer the decision was made on. It is not proof of who was at the keyboard. If your team needs a second pair of eyes, review the pull request, where the decision is visible in the rule’s history.

## Prevent accidental edits

- A light amber **Unlocked** control means you can edit directly. Choose **Lock** to protect the rule from accidental changes.
- A green **Locked** control means changes require approval. Choose **Unlock** when the rule may evolve as needed.

The owner can do either with one click. The choice applies to this written rule in the current workspace and is saved with the guide. Look under **History** to see when the rule was locked or unlocked. A saved copy, a generated rule or a read-only view has no lock button.

**Only locked rules need approval.** An unlocked rule has an **Edit rule** action. Save the change directly. If you follow an old review link, you’ll see **No approval needed**. Unlocking retires an outstanding request without accepting it. Locking again starts with a clean slate.

A rule that already protected files before the lock button was introduced starts locked. The owner can unlock it on the same page. A file shared with another locked rule still needs that other rule’s approval.

## Find the requests that need you

Under **Business rules**, select **Change approvals needed**. The number on the right counts locked rules waiting for a decision. Selecting a request opens **Review** on that rule. A revised request replaces the previous one in this list. Completed decisions are in **History**.

## Decide a change

Read what will change, who it affects and what should stay the same. **Before** opens the previous version on GitHub when Contexture can match it. For the exact old and new wording, affected files and related work, choose **View exact changes and evidence**.

For example, a showing desk might ask to reduce the minimum notice from 24 hours to 12. Buyers could book more same-day visits. Staff would need both calendars to accept exactly 12 hours of notice, reject shorter notice and keep existing appointments.

- **Approve change** confirms this proposal. Type the sentence the page shows, for example: rule TOUR-01 protection overwritten. A note is optional. The approval lasts until the rule change is committed. Nothing needs to be kept afterwards.
- **Deny change** keeps the current rule. Add a note that says why.
- **Revise proposal** lets you correct the request before anyone decides.

If approval is unavailable, read the message beside the proposal. Reload when a newer request is available. If the work changed, review the new circumstances and submit a revision. Keep the rule locked to approve or deny a request. An unlocked rule has no approval controls.

## Require sign-off for file changes

Lock the rule. Open **Review → Protect files** on the rule. Choose the files, explain the business impact and submit the request. The request appears on the rule and in **Change approvals needed**. Approving protection leaves the files unchanged. A later request must cover the actual change.

## When nobody is at the screen

An agent in a pipeline cannot wait for an answer. The person or pipeline that starts it names the rules it may change and gives a reason. Contexture records that as the decision. Any other protected rule stays closed, and the agent leaves a proposal for you. See [how to start such a run](../contexture-developer-guide.md#change-a-protected-rule-with-nobody-at-the-screen).

Use **AI & source data** for implementation details. See the [developer guide](../contexture-developer-guide.md#protect-a-rule-before-editing) for setup and the [deployment audit](deployment.md) for automated checks.
