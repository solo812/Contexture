# Fieldwork CLI comparison

On 13 December 2026 in Chicago, six advisory tasks ran through the Contexture background queue using signed-in Claude Code and Codex CLIs. The [measurements](fieldwork-models.json) use UTC. Both models deferred without evidence. With the bounded brief or both full records, each proposed the same correct visit guard and predicted that a payment receipt still queues. This is one observation per condition on one synthetic task. It cannot establish a general quality, speed or price advantage.

| Provider | Evidence | Result | Total tokens | CLI seconds | Reported USD |
|---|---|---|---:|---:|---:|
| Claude | None | Deferred | 2,263 | 1.863 | 0.007225 |
| Claude | Bounded | Correct | 3,195 | 2.041 | 0.011211 |
| Claude | Full | Correct | 4,329 | 5.461 | 0.0152448 |
| Codex | None | Deferred | 9,503 | 3.785 | Unreported |
| Codex | Bounded | Correct | 10,124 | 4.262 | Unreported |
| Codex | Full | Correct | 10,357 | 4.211 | Unreported |

Claude Code 2.1.285 reported `claude-sonnet-5-5` for the `sonnet` selection. Codex CLI 0.177.4 was asked for `gpt-6.3-astra`. Both used medium effort. Each provider ran none, bounded and full in that order, in separate invocations. The service, task, allowed actions and prompt bytes per condition matched between providers. The bounded prompt contained 3,355 bytes. Provider totals include CLI overhead, cached input and output. Claude's count includes cache creation. Codex already includes cached tokens in its input count. Time measures the CLI subprocess. Claude's cost is a CLI estimate. Codex provided no dollar figure with this login. An unreported cost stays null.

## What was tested

The [driver](../examples/monorepo/scripts/pilot-models.mjs) initialized a fresh native Fieldwork handbook and private queue for each provider run. The owner queued the jobs. The agent was denied access to the queue. Each invocation ran with tool use disabled in an empty working directory. The [observer](../examples/monorepo/scripts/pilot-cli.mjs) requested structured CLI output to capture usage and passed only the answer back to the worker. No API key was supplied. The sample Compose deployment has no provider profiles.

The task was to correct the line that sends a visit confirmation to Billing when no site contact exists. The bounded condition used the service's `understand` brief for `operation:save-visit`, pinned to its digest. Full supplied the complete authorized `business-rule:contact` and `decision:recipient` records. None supplied just the task and proposed line. Every job ended at advice. The service rechecked the input digest and the driver compared the full records after each response.

The scorer matches a finite set of statements and tests their predefined behavior against the worker for all four combinations of site and billing contact availability. It also checks the predicted visit and payment outcomes when only the verified billing contact exists. All four recognized fixes had zero guard mismatches, unsupported claims or stale inputs. Both deferrals explicitly predicted unknown outcomes. They have no proposed guard to measure, so their regression count stays null. The scorer never executes model code. The [Compose replay](fieldwork-pilot.md) independently tested a known patch and the Billing caller.

A first scoring pass omitted the brief's target ID from allowed citations. The corrected scorer includes the target, related records and checks. The stored structured answers reproduce all six original answer hashes. Local replay verified each original prompt hash and score, including the Codex citation to `operation:save-visit`. A change in the task, source or prompt can invalidate replay. Investigate the mismatch before collecting a new run.

## Replay compatibility

The recorded bounded prompt predates the current brief digest. Both the unmodified 1.3 checkout and 1.4 produce the same new fingerprint. The offline replay pins the exact new 3,355-byte prompt hash, then checks the original prompt hash with only its embedded digest set to the historical value. The other four prompts still match byte for byte. Unrecognized hashes fail. This verifies the saved answers against the same visible evidence. It gives no new model measurements. Live jobs still require the current service digest.

## Repeat safely

From the software checkout, build the release service and run the local replay. This path ignores live provider settings. It starts a temporary loopback service, binds saved answers to exact prompts and checks the scores. Expect six replayed jobs and zero provider calls.

```sh
cargo build --locked --release
node examples/monorepo/scripts/pilot-models.mjs --verify
```

For a **new billable run** use authorized CLI logins with working model selections. Check each executable with `--version` first. Set absolute executable paths directly when a shell wrapper cannot locate its binary. The values below identify the study configuration. Choose models available to the accounts.

```sh
export CONTEXTURE_CLAUDE_BIN="$(command -v claude)"
export CONTEXTURE_CODEX_BIN="$(command -v codex)"
export FIELDWORK_CLAUDE_MODEL=sonnet
export FIELDWORK_CODEX_MODEL=gpt-6.3-astra
node examples/monorepo/scripts/pilot-models.mjs --live
```

Use `--live claude` or `--live codex` for just three requests. Only the chosen provider's variables are then required. Live runs transmit synthetic evidence to the selected provider, consume account quota and may incur charges. Expect progress on standard error and aggregate JSON on standard output. Live summaries omit raw answers. The checked-in six answers were separately restricted to the known synthetic fields and verified against their hashes. Do not save raw CLI logs in Git. Failure of login, model access, usage parsing or the input check stops the run. The driver removes its temporary data on exit. A retry makes new requests.

For [adoption review](pilot.md), keep the providers separate. The strict checker expects measured regression counts and costs in all three conditions. These partial measurements cannot fill missing values. The [human study and cost accounting](../issues.md#to-dos-carried-over) are deferred.
