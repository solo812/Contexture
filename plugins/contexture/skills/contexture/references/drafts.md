# Documentation drafts

Run `contexture records` before drafting so updates reuse existing IDs. Refresh and run `contexture plan` to obtain the active inventory ID. Write one JSON file per proposed record.

```json
{
  "kind": "business-operation",
  "key": "create-booking",
  "title": "Create booking",
  "summary": "A successful booking request saves a confirmed booking. Verify the alternate path when the time is unavailable.",
  "evidence": [
    {"path": "controllers/bookings.py", "anchor": "create_booking", "line": 12},
    {"path": "tests/test_bookings.py", "anchor": "test_rejects_unavailable_time"}
  ]
}
```

Supported kinds are `document`, `business-operation`, `feature`, `business-rule`, `screen`, `endpoint`, and `test`. Each draft needs at least one path in the inventory. Anchor and line are optional locator hints. The service checks the paths. The reviewer confirms the cited lines and wording.

Run `contexture propose --inventory <id> --file <draft.json>`. A repeat of the same draft for the same inventory returns its existing proposal. If the inventory changes, recheck the evidence before submitting against the new ID. Use `contexture proposals` for pending work and `contexture records` for accepted records.


If an actual Git commit created or updated this record, a draft or catalog node can optionally include `change_commit` with `sha` (full commit hash), `url` (HTTPS link to that hash), `author`, and `committed_at` (ISO 8601 with time zone). Supply it only for a verified change to the rule itself. Ordinary evidence provenance does not establish Git history for a Contexture rule. The accepted revision is recorded locally when no Git commit is supplied.

## Private handbook changes

A [change request](assessment.md#contexture-change) copied from an embedded control is input for review. Resolve its current record in the active workspace and compare the requested outcome against the source. Only a confirmed versioned proposal has a persistence receipt.

Read the current version with `contexture context --id KIND:KEY`. Submit a scoped field proposal with `contexture propose-context --root APP --file CHANGE.json`. The JSON contains `id`, `version`, `field`, `value`, and `reason`. The handbook lists eligible fields in `editable`. The owner resolves proposals in **Review changes**. Owner answers, attributed rationale and approval fields require the local owner. Exact source wording and written-test references from the checkout refresh through capture.

Authenticated owners can create a handbook record with `contexture create-context --root APP --file RECORD.json`. Supply kind, key, title, summary, optional links (stable existing record IDs) and reason. Operations also require business_area. Use kinds business-rule, architecture-rule, agent-rule, tag, note, job, screen, document, operation, feature, start, idea, gap, todo, work or design. To change an existing record, read its current version and editable field names. Use `contexture edit-context --root APP --file CHANGE.json` with id, version, field, value and reason. The Related records field takes one scoped ID per line. Agent credentials submit the same change through propose-context. Owner edits and approved proposals retain history and stale writes require a fresh diff.
