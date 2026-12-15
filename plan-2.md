# Generate and maintain the handbook

For the new product experience use the [redesign phases and acceptance criteria](contexture_redesign.md) and [saved screen library](design/atlas/snapshot/index.html). The material below retains its original scope and numbering.

[Product vision](docs/product-vision.md) · [Run locally](docs/onboarding.md) · [Skill modes](plugins/contexture/skills/contexture/references/assessment.md)

The plugin reads the selected checkout, traces user operations and rules to source, examines test assertions and generates records for Contexture. The application supplies all product names, areas, behavior and evidence. The [Fieldwork monorepo](examples/monorepo/README.md) includes two applications, one shared package and a generated handbook. Always select the consuming application explicitly.

1. Run `/contexture assess` using the [Contexture skill](plugins/contexture/skills/contexture/SKILL.md) on the selected checkout. For MCP clients, retrieve `get_handbook_authoring_contract`.
2. Generate the [authoring document](plugins/contexture/skills/contexture/references/handbook-authoring.md). Link operations to features and rules. Every rule needs an asserted business outcome with source evidence or a written coverage gap.
3. Check canonical wording, quoted evidence, source ranges and stable links against the selected checkout. Apply the product scope and review the versioned JSON in `contexture/products/<product>/`. Use a disposable copy to verify a candidate import before owner review.
4. Test the reader and agent interfaces. Open Product explorer and select Operations. Follow a rule, read its outcomes and open a numbered source excerpt. Retrieve the same stable record through MCP. Keep raw fields and full revision IDs in the AI/source view.
5. Reconcile route, layout, placement and state with the implementation. Preview [an allowlisted local map](docs/host-embedding-plan.md). Report unsupported templates and unresolved transitions. Review proposed edits to the host separately.
6. Start a correction in the portal or copy an inspector request to `/contexture change`. Read the current version. Submit a proposal for an existing editable field and keep the receipt. Owner approval, a change to the host, a passing test run and customer publication each need separate evidence. Reassess after implementation and regenerate the display map.

The original workbook, planning documents and mockups are design references. Product-specific facts belong in generated records for the selected workspace.
