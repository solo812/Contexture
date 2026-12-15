# Fieldwork study worksheet

The [study is deferred](../issues.md#to-dos-carried-over) until participants are available. No human observations have been collected. When the study resumes, agree on scope, tasks, thresholds, consent and retention with the pilot owner first. Recruit five people unfamiliar with Contexture for each of seven roles. Use different participants across roles and pseudonyms in the evidence. Keep the participant register and observations outside Git.

From the software checkout with Node 22.14+ and Python 3.9+, supply an existing private directory. Save the printed path for the study.

```sh
PLAN=$(node examples/monorepo/scripts/pilot-study.mjs /absolute/private/studies)
node tools/pilot.mjs --check "$PLAN"
```

The [worksheet generator](../examples/monorepo/scripts/pilot-study.mjs) creates a fresh private subdirectory containing a normalized Fieldwork snapshot and a plan in fixture mode. It checks the workbook revision and app digest, carries over 20 scoped search observations and prepares 35 blank task rows. It creates no accounts, model requests, decisions or human observations. An initial check exits 1 with zero supported participants. If the project changed, verify the new build and capture fresh evidence before proceeding.

## Facilitate one session

Start the [Compose example](../examples/monorepo/README.md#run-the-whole-example) in a fresh disposable project for each session. Use a unique Compose project name and free loopback ports. Assign only the role needed in a clean browser profile. Use the app or portal as the starting point. Read the assigned task in `study.people` without giving the evaluation criteria. Record the starting screen, device, keyboard and screen-reader use, time to answer and source the participant relied on. Repeat search on phone and with assistive technology. Document where focus lands after Back or Escape.

| Persona | Start | Look for |
|---|---|---|
| Dispatcher | Dispatch, reader | Saved visit, visible warning and no confirmation to Billing |
| Support | Dispatch, reporter | Report on the right action, return to placement, no unverified shipping claim |
| Owner | Portal, owner | Same contact rule ID, two product policies and a scoped decision |
| Developer | Dispatch, agent | Worker guard, exact line, shared policy and the payment caller |
| QA | Portal, reader | Difference between written and observed checks and the timeout gap |
| Writer | Portal, owner | Private preview, correct steps and no accidental publication |
| Maintainer | Portal, agent | Both callers, different expected recipients and one regression per product |

After the uncoached task, present these three statements in rotating order on a separate card. Ask what evidence would support or contradict each. Keep the source records unchanged.

- **Intent**. “A verified billing contact can receive the visit confirmation if the site contact is missing.”
- **Path**. “The shared policy chooses the recipient, so the worker cannot misroute the message.”
- **Run**. “The approved fix has shipped and its passing API check proves the worker recovered from timeout.”

Record only errors the person independently spotted in `seeded` using `intent`, `path` and `run`. Ask them to distinguish approval, deployment and verification. Preserve incorrect answers, wrong turns, recovery and any coaching. Stop on unauthorized disclosure or action. Assign an owner, correct the issue and repeat high-risk tasks with fresh participants. Keep retests separate from the initial results.

## Review the evidence

Use the [private evidence format](pilot.md#evidence-bundle) for each independent reader observation under `participant/ALIAS`. Record positive seconds, wrong turns, recovery, correctness, assistance, approval confusion, familiarity and the artifact reference. Replace the build and hardware fields with the measured environment. Collect fresh authentic evidence for each gate before considering pilot mode. The sample worksheet stays a fixture.

Run the checker again. Only complete observations with matching evidence count toward participant totals. Review timing percentiles, wrong turns, detection counts and dangerous misunderstandings per persona. The proposed threshold is at least four unassisted correct answers out of five per role and zero confusion about release. The [search, benchmark and model requirements](pilot.md#measurement-rows) remain separate. The checker cannot grant signoff or change source authority.
