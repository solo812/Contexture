# Canonical references, source viewers, and history plan

Use the [commit snapshot](data-stores-plan.md#a-commit-is-a-snapshot) for feature history. The [maintenance skill](../plugins/contexture/skills/contexture-maintain/SKILL.md) reads prior feature and rule versions directly from Git.

**Working links.** The inspector opens `/#guide?repo=…&worktree=…&product=…&section=…&id=…` through the [current router](../web/src/routes.ts). Open saved capture links in **Product guide**. The [current explorer](explorer-delivery.md) uses `#atlas` with all three workspace keys and an optional record ID, branch and one-based step. A mismatched digest marks captured source stale. Conflicting spans leave the step untraced. [Studio restore](studio-delivery.md#author-and-recover-records) retains earlier dependency versions in a new record version. Read owner decisions separately from source history. A Git revision that contains an implementation cannot by itself date the decision. The pinned link grammar and VS Code integration below are targets.

[Build roadmap](../initial-build-md.md) · Phase 2 · [API](api-plan.md)

## References and resolution

- Define browser links as `/r/{repo}/{kind}/{key}?product={product}&worktree={alias}&ref={full_sha}&view={panel}` with optional context. Omit `ref` for the current selected worktree, and include explicit product scope where it affects the result. For the agent protocol use a portable structured ID such as `contexture://helloworld/rule/SM-VISIT-WARNINGS?product=fd-maintain&ref=<sha>`. Accept the documented `fdmaint://` FD reference form as a resolver alias. Never put absolute paths or tokens in references.
- Resolve committed pins using the exact Git object and matching source/mappings snapshot. Open on-demand if necessary under input and execution bounds. Return a distinct reason for missing object, missing mapping, ambiguous alias, stale symbol and expired dirty snapshot. Preserve working-tree labels and provide separate actions to copy current link and pin the committed revision.
- Resolve locators using configured symbol and language adapters. Use qualified names, signatures where needed and verified anchored lines. Diagnose deletion, ambiguity or broken links. Offer a verified historical locator with explicit stale labeling when current resolution fails.

## Viewer and editor integration

| Item | Contract |
|---|---|
| Docs, HTML and diagrams | Render Markdown safely, Mermaid with strict settings, and original visual HTML via a sandboxed isolated origin/frame with blocked scripts and remote asset requests. Serve only authorized local assets. Preserve anchors and explain missing diagrams, files or assets. |
| Browser code | Syntax-highlight bounded excerpts with original line numbers, ref, path, symbol and coverage links. Use registered browser grammars and show unsupported languages as labeled plain text. Show current and historical diffs with explicit revisions. Provide approved pinned remote source link when available. |
| VS Code | Install a local VSIX accepting short-lived opaque open intents. Resolve the registered host worktree and validate realpath containment again. For current documents open at validated lines. For pinned material use a read-only virtual document with original extension and language mode. A separate action opens or compares current source. |
| History | Page changes to exact wording, curated mappings and linked source separately. Use Git author/date/ref and evidence plus authored local revision history where applicable. Preserve clear ordering and avoid combining working-tree drafts with committed events. |

Grammar matrix includes JavaScript, JSX, TypeScript, TSX, C#, MVC Razor with HTML and embedded C#, HTML, CSS, JSON, YAML, SQL, Markdown and unsupported language handling. Test browser and IDE independently.

## Completion checks

Across two worktrees and a source rename, resolve working and historical links to the correct lines. Confirm uncommitted changes stay out of committed results and pinned documents stay read-only. Verify safe HTML/Mermaid rendering with local assets, broken links, blocked external fetch, unsupported grammar and extension absent. Include a real Control Center source jump when the target is available. [Source and IDE requirements, CTX-037–041, 049–052, 075 and 082](acceptance-catalog.md)
