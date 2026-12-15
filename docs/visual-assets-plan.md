# Visual references and portal assets

[Redesign contract](../contexture_redesign.md#interaction-and-visual-contract) · [Portal plan](knowledge-portal-plan.md) · [Verification](verification-plan.md)

## Design archive

Open the [gallery](../design/atlas/snapshot/index.html) locally. Its phase filters link to the original images, standalone HTML and [design review](../design/atlas/snapshot/Design-review.html). The [inventory](../design/atlas/snapshot/inventory.json) identifies the saved artifacts and their digests. The [screen definitions](../design/atlas/screens.json) and [phase map](../design/atlas/phase.mjs) explain which views to compare. The 77 captures use fictional data. They document the design, including interactions still awaiting implementation or field verification.

Use [Contexture](../design/atlas/snapshot/Contexture.html) to try an operation, [FD Maintain](../design/atlas/snapshot/FD-Maintain.html) to compare callers and the [guided incident](../design/atlas/snapshot/FD-Maintain-tour.html) to follow a failure through review. Prototype hash routes and role switches apply only to these demonstrations. For authenticated links use the [explorer route format](explorer-delivery.md).

| Journey | Design references | Working surface |
|---|---|---|
| P01 · Understand a discrepancy | [Overview](../design/atlas/snapshot/screens/overview.png), [impact](../design/atlas/snapshot/screens/impact.png), [Mermaid](../design/atlas/snapshot/screens/mermaid.png) | [Operation reader](../web/src/atlas-detail.tsx). The impact table requires a current mapped comparison. |
| P02 · Find a caller | [Feature list](../design/atlas/snapshot/screens/fd.png), [shared policy](../design/atlas/snapshot/screens/shared.png), [phone](../design/atlas/snapshot/screens/mobile-fd.png) | [Directory, search and saved views](../web/src/atlas.tsx) |
| P03–P05 · Author and review | [Rule](../design/atlas/snapshot/screens/edit-rule.png), [criteria](../design/atlas/snapshot/screens/criteria.png), [guide](../design/atlas/snapshot/screens/edit-doc.png), [preview](../design/atlas/snapshot/screens/preview-doc.png) | [Record studio](../web/src/studio.tsx) and [typed fields](../web/src/studio-fields.tsx) |
| P06 · Inspect a control | [Blade](../design/atlas/snapshot/screens/blade.png), [phone blade](../design/atlas/snapshot/screens/mobile-blade.png) | [Development inspector](host-embedding-plan.md) |
| P07–P10 · Review a case | [Inbox](../design/atlas/snapshot/screens/fdinbox.png), [proposal](../design/atlas/snapshot/screens/05-patch.png), [blocked replay](../design/atlas/snapshot/screens/06-blocked.png), [release](../design/atlas/snapshot/screens/10-release.png) | [Case UI](../web/src/cases.tsx). External reviews, runs and release events need authorized producers. |
| P08 and P11 · Inspect a brief or job | [Brief](../design/atlas/snapshot/screens/04-brief.png), [index](../design/atlas/snapshot/screens/fdindex.png) | [Agent tasks and indexing](../web/src/workspace-tools.tsx) |

## Runtime asset inventory

- The portal uses the [Contexture mark](../web/src/contexture-mark.svg). The Product explorer shell renders its [mark and path illustrations](../web/src/atlas-art.tsx) as SVG. The [inspection icon](../plugins/contexture/skills/setup/inspector/contexture-inspect.svg) belongs beside the local loader and its stylesheet.
- The portal bundles React, Lucide icons, Mermaid and its other [declared dependencies](../web/package.json). The [shell](../web/src/atlas.css), [Studio](../web/src/studio.css), [cases](../web/src/cases.css) and [workspace tools](../web/src/workspace-tools.css) have local styles. Host inspection must preserve the consuming application's controls, theme and keyboard behavior.
- The [diagram reader](../web/src/diagram-reader.tsx) provides zoom, text and failure handling. Keep ordered alternatives, accessible names and readable uncertainty labels. Arbitrary imported HTML, rich offline asset packs, a complete dark theme and a diagnostic waterfall remain design requirements.

## Compare an implementation

Run `node --test design/atlas/archive.test.mjs design/atlas/model.test.mjs design/atlas/cycle.test.mjs` to check the reference pack. The [developer guide](../contexture-developer-guide.md#saved-design-and-phase-handoff) describes intentional archive refreshes. Keep implementation screenshots in a separate private phase directory. See [reader checks](explorer-delivery.md#verification), [Studio checks](studio-delivery.md#verification-and-open-gates) and [case checks](cases-delivery.md#recovery-and-evidence) for browser fixtures. The reader uses `CONTEXTURE_CAPTURE_DIR`, cases use `CONTEXTURE_SCREENSHOT_DIR` and the Studio smoke test checks interactions without writing screenshots.

Compare the same outcome at 1440 × 960 and 390 × 844. Verify keyboard entry, Escape, focus return, Back, scroll restoration, reduced motion, contrast, browser zoom at 200% and screen-reader access. Include loading, empty, missing evidence, denial, stale state and failed request with retry. Record untested states explicitly. Never bundle the archive, private evidence or test captures into host or portal releases.
