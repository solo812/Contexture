### Check manual edits between sessions

Contexture compares the bytes saved on disk with the last source inventory. A timestamp helps decide when to read a file. A SHA-256 fingerprint tells you whether its contents still match.

#### What gets a fingerprint

Contexture reads eligible source, test and documentation files under each product’s registered roots. It hashes the exact bytes, including whitespace and line endings. The resulting 64 hexadecimal characters identify that version of the contents. Identical bytes produce the same fingerprint, even after a rename. The inventory tracks the path separately.

The four layer files under `contexture/products/PRODUCT/` pair paths with their SHA-256 digests. They are `frontend.json`, `backend.json`, `tests.json` and `documentation.json`. One fingerprint covers all four serialized layers. A refresh of the working tree does not save it, because a digest and a time that differ on every branch would conflict in every merge. The plugin and the service work it out from the layer files. A refresh of a commit or of staged files still saves it in `index.json` with the revision. Source files stay untouched. An authored evidence hash describes the version someone reviewed. Updating the inventory leaves that claim open if the evidence no longer matches.

#### Generated files stay small

A refresh saves the generated records and evidence in small files, so that two branches rarely touch the same one. `reference.json` keeps the summary of the product. The rest is in `contexture/reference/PRODUCT/`, with one file for each test file, source folder or feature, and up to sixteen `index-<digit>.json` files for links and rule evidence. The same source always gives the same bytes, and a file that would not change is not written.

Commit `contexture/reference/` and `contexture/diagrams/` together with `contexture/products/`. A reader reports an error if the parts are missing. It never shows half of a product as the whole. The four layer files and `trace-work.json` are still one file each per product, so an ordinary change still rewrites those in full on disk. Their Git difference is a few lines. Two branches can still conflict in `trace-work.json` when they change files of the same work item. `merged` combines the queue and keeps its claims and history.

Everyone who works on the guide needs release 1.10. An older plugin reports `reference.json` as malformed, cannot list other places that mention a file, and its refresh puts the large files back.

A guide from an earlier release is still read. The upgrade to 1.10, or the first refresh after it, writes the small files and removes the large ones. A downgrade puts the single `reference.json` back. Diagrams follow from the source, so the next session or refresh draws them again in either direction.

#### When files are read

The prompt hook, `impact` and ordinary `drift` enumerate Git paths and check device, inode, size, modification time and change time. A cache hit reuses a digest. A miss reads the contents. A shared path is hashed once per scan. Touching a file can cause a read without changing the result.

The private cache at `$(git rev-parse --absolute-git-dir)/contexture-file-hashes-v1.json` stores paths, metadata and hashes. It can be deleted between runs. A missing or corrupt cache costs a fresh read. The enabled prompt hook flags earlier differences separately. Stop reads the bytes again and pauses automatic refresh when it would absorb pre-existing changes in that product. Staged validation reads the Git index independently.

The session hooks also check the generated solution diagrams across all registered products. A missing diagram is rebuilt even when no file fingerprint changed. Use `node "$AGENT" diagrams` in the applied checkout for a full read and the output location.

#### Check a manual save

Use Node 20 or newer at the root of an applied checkout. Set `AGENT` to the absolute installed path of `skills/contexture-maintain/scripts/agent.mjs`. The first command checks all products. The second reads every eligible file in the example product. Neither requires a running service or edits source or guide files.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/handbook.mjs" drift --root .
node "$SCRIPTS/handbook.mjs" drift --root . --full --product bookings
```

`node "$SCRIPTS/drift.mjs" --root .` gives the same report and exit code.

Check `stats.hashed` and `stats.reused` for the amount of work. Each entry in `changes` shows an added, modified or removed path and candidate record IDs. Inspect the diff even if no ID is listed. The report keeps `staleEvidence` and `stalePages` separate. Exit 2 means differences remain, 1 means validation could not finish and 0 means the mapped checks passed.

Each `staleEvidence` entry says what to compare. `id` and `path` name the record and the file it cites. `reason` is `changed` or `missing`. `reviewed` gives the commit and date whose bytes match the saved fingerprint. `changedBy` lists the commits that changed the file since then, and `uncommitted` marks edits not yet committed. `lines` counts the lines added and removed.

Run `git diff REVIEWED_COMMIT -- PATH`, compare the change with the record, correct the record if needed and then confirm the evidence. If `reviewed` is `null`, the reviewed bytes were not found in this file's last 200 commits, so review the whole file. The report omits commit subjects and source text. An older fingerprint does not mean the rule is wrong, and a new one does not mean someone checked it.

For a written rule without a page, the last refresh supplies code and test citations from `reference.json`. Removing a citation can still flag the rule in a drift check before the next refresh. Check the original rule and the diff before dropping a link.

To verify, edit a mapped file outside an agent session and run both commands. Restore the original bytes and repeat. Expect the path to disappear from `changes`. Review older evidence separately. Inspect any inconsistent index before refreshing it. Retry if a file changed during the read.

#### What the check can miss

Fast checks can miss a change when every metadata field stays identical. Use `--full` for an independent read. Set `CONTEXTURE_FULL_SCAN=1` in the client environment to do this on prompts and impact checks too. A scan observes the saved state at read time. It cannot identify the editor, see unsaved buffers or reconstruct an edit reverted between scans.

The working tree includes tracked files and eligible non-ignored new files. Each product supports up to 20,000 eligible paths. The scanner skips files over 512 KiB, binary content with null bytes, links and excluded paths such as generated, hidden, vendor and credential-like files. Inspect the extension and path filters in `apply.mjs` before assuming coverage. Use the staged check for delivery.
