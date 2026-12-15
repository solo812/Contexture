# Admin context exports plan

See the [owner download inventory](owner-workflow.md#engineering-evidence-and-downloads) for the reports, file types and access requirements.

**Separate outputs.** A handbook export is for a reader. A [host display map](host-embedding-plan.md) contains only selected display fields, and an assessment report contains private paths. Neither is a restorable backup of owner edits and pending decisions. Test restore separately before treating a format as portable storage.

[Build roadmap](../initial-build-md.md) · Phase 5 · [Customer publication](customer-publication-plan.md)

## Current downloads

The [handbook](../web/src/handbook-export.tsx) creates a single Markdown or HTML file from the loaded records. It may include internal fields, code and captured images. The [explorer](explorer-delivery.md#interpret-a-path) offers the selected Mermaid path and captured excerpt as individual text downloads. Keep these files under the same access restrictions as the source. Browser downloads cannot be recalled. Use the [backup procedure](data-stores-plan.md#recovery-and-tests) for recovery and a [separately reviewed projection](customer-publication-plan.md) for customers.

## Planned formats and invariants

| Format | Required content |
|---|---|
| Markdown ZIP | Start Here, stable file/key mapping, one record per note, selected metadata, relative related links, local assets and approved Mermaid source. |
| Offline HTML ZIP | Static landing index, product navigation, readable pages, local search and traversable graph or list. Load packaged assets offline from extracted files, with no external requests required. |
| JSON and JSON Lines | Versioned typed engineering records, relationships and evidence references per scope, or the separate safe customer DTOs. Include manifest and documented machine schema. |

Use a shared preview and job builder. Choose repo, worktree, explicit product, ref, record set, field options and preset. Pin one authorized snapshot and scope. Default to internal docs without excerpts or diagnostic payloads. Explicitly allowed internal source links can be included. Sanitize links and asset paths, omit secrets/absolute paths/raw logs, and sanitize dynamic HTML and local search. The customer preset uses the same safe generator and effective visibility controls as customer MCP. Filter entities before related links, counts, snippets and indexes. Recheck applicable suppression on customer downloads. Invalidate and regenerate a stale safe artifact. An already downloaded file describes the recorded export time.

Preview included counts, excluded kinds/reasons, variants and exact revision. Asynchronously write bounded, deterministically ordered artifacts with a manifest carrying format/schema version, snapshot or customer delivery revision, coverage and counts. Customer manifests contain only safe public metadata and aggregate results that do not expose withheld items. Support cancellation with cleanup, authorized time-limited downloads and audit trail. Export creates a downloadable local artifact.

## Completion checks

Compare preview to a generated file and extract into an empty folder. Walk Markdown relative links and diagram assets. Open HTML with networking disabled and navigate, search and pivot. Validate JSON and JSON Lines against schema and requested commit. Cancel midway and test expiry. Confirm suppressed, hidden and wrong-product customer items are absent across files, downloads and link indexes. [Export requirements, CTX-111–114](acceptance-catalog.md)
