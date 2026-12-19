# Contributing to Contexture

Start with [Fieldwork](examples/monorepo/README.md) or [ask a question](https://github.com/solo812/Contexture/discussions). For bugs, include a minimal reproduction with fictional data. For an idea, describe the user, action, current outcome and desired change. Follow [SECURITY.md](SECURITY.md) for private reports.

## Make a change

Start from current `main` on a topic branch. External contributors should work in a fork. Submit a PR to `main` and keep it current. The [merge requirements](docs/releases.md#protect-main) include a fresh review by `@solo812`, resolved discussions and green `verify` and `rust` checks. Never include host records, local configuration or credentials. Review your commit email before publishing.

1. Read the [contributor instructions](AGENTS.md) and [developer guide](contexture-developer-guide.md). Keep the software repository separate from any application that uses it. Use fixtures for tests.
2. Update the relevant guide, example and focused tests with the change. Keep the skills index and both client manifests consistent. Preserve application records and owner decisions.
3. Run the focused checks below from the Contexture root with Node.js 22.14+ and Git. Building the documentation uses the portal’s locked dependencies. See [development checks](contexture-developer-guide.md#developing-contexture) for the Rust and browser prerequisites.
4. Describe the behavior, its verification and remaining limitations in the pull request. Coordinate the release version and bidirectional migration profile with the maintainer before merging.

```sh
npm ci --prefix web
node --test tests/rebuild.test.mjs tests/documentation.test.mjs tests/project.test.mjs
npm run docs --prefix web
```

## Write or translate documentation

Choose a version on [contexture.tools](https://contexture.tools/) and follow **Edit this page**. Propose the change in a branch or fork and open a pull request to `main`. Edit the selected version’s Markdown. Earlier versions live under `web/docs/versions/`. Preserve their source revisions. For interactive guides, follow the [version and regeneration instructions](contexture-developer-guide.md#read-and-contribute-to-a-specific-version). Check the same topic in the current and previous versions.

Keep [the English setup guide](docs/get-started/README.md) and the translated setup guides in `docs/get-started/` usable on GitHub. Each language also has a README under `docs/readme/` or at the root for English. Update all language links, the [guide index](docs/README.md) and the language names in [the renderer](web/docs/build.mjs). Keep commands, environment variables and actual UI labels intact. Test the sample and review the translation in context.

Open the generated `target/docs/get-started/index.html` locally. Check navigation, copy buttons, small screens and long lines. The output is disposable. Never publish an application’s handbook, working tree, credentials or private screenshots with these files.

## Refresh the screenshots

Use a built portal, a matching Contexture binary, Chrome and the absolute path to an installed Playwright module. Run only against the bundled synthetic fixtures.

```sh
export CONTEXTURE_TEST_BIN="$PWD/target/release/contexture"
export CONTEXTURE_CAPTURE_DIR="$PWD/target/readme-screens"
mkdir -p "$CONTEXTURE_CAPTURE_DIR"
node --test --test-name-pattern='authenticated desktop' tests/explorer.test.mjs
node --test tests/monorepo.test.mjs
node --test tests/oceanside-real-estate-screens.mjs
node --test --test-name-pattern='showing simulator' tests/project.test.mjs
CONTEXTURE_SCREENSHOT_DIR="$CONTEXTURE_CAPTURE_DIR" node --test tests/consumer-journey.test.mjs
```

Set `CONTEXTURE_PLAYWRIGHT_MODULE` before running these commands. Check for skipped tests. Review the captures for the READMEs and guides in `$CONTEXTURE_CAPTURE_DIR` at their displayed width. Check that all text fits and no private data is visible. Copy only the reviewed files to `assets/screenshots/`.

| Example | Files to review |
| --- | --- |
| Refund and shared notification policy | `explorer-desktop.png`, `explorer-impact.png`, `explorer-callers.png` |
| Fieldwork inspectors, test and report | `fieldwork-dispatch.png`, `fieldwork-billing.png`, `fieldwork-test.png`, `fieldwork-review.png` |
| Oceanside Real Estate booking illustration and portal | The five portal captures and the backend diagram use `oceanside-real-estate-*.png` names. The simulator test captures the diagram at 24 hours. Keep `oceanside-real-estate-inspector.png` separate. It illustrates all eight Facet markers on the original grayscale listings and uses the violet outline for the selected group. |
| Oceanside Realty | Keep the `oceanside-realty-` prefix. Use `map` and `rule` as captured. Rename `node-inspector` to `blade`, `proposal` to `review` and `approvals` to `protected`. Use `node-generated.png`, `node-protect.png` and `node-question.png` with the same prefix in place of `node-`. |

Use the [blue Facet C with the cyan fold](plugins/contexture/skills/setup/inspector/contexture-inspect.svg) everywhere. The portal and documentation share [one color theme](web/src/theme.css). Run `node tools/self.mjs refresh` to synchronize the portal logo and standalone guides. Run `node tools/self.mjs check` and `npm run docs --prefix web` before handoff. Use the developer guide’s capture workflow for changes to the visual examples.

Read the [AGPL-3.0-only](LICENSE) before contributing. Only submit work you have the right to license. By submitting a contribution, you grant the maintainer a perpetual, worldwide, irrevocable, royalty-free, nonexclusive right to use, modify, distribute and sublicense it as part of Contexture under these or other terms. You retain ownership of your contribution.
