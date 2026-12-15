// A single fictional incident. A candidate run never replaces release evidence.
export const workerCode = (w) => [...w.changes[0].add, ...w.changes[0].keep].join('\n');
export const initialCycle = () => ({ stage: 0, events: [], runs: [], patch: 'worker', attempt: 0 });
export const buildOf = (w, c) => (c.moved ? w.moved : w.baseline);
export const suiteFor = (w, c) =>
  w.suite
    .filter((t) => !t.extra || c.extra)
    .map((t) => ({ ...t, failed: c.patch === 'shared' && !!t.globalFail }));
export const patchFiles = (w, c) => [
  w.changes[c.patch === 'shared' ? 2 : 0],
  w.changes[1],
  ...(c.extra ? [w.changes[3]] : []),
];
export const ready = (c) => c.run?.passed && c.attempt === c.run.attempt && !c.stale && c.patch === 'worker';
export function transition(w, c, type, at, detail = '') {
  const { owner, engineer, qa, reporter, ai } = w.people;
  const update = (actor, text, props) => ({
    ...c,
    ...props,
    events: [{ actor, text, at, detail }, ...c.events],
  });
  const fresh = { run: null, engineer: false, qa: false, proposal: false };
  switch (type) {
    case 'report':
      if (!c.stage) return update(reporter, 'Linked the delivery to ' + w.work, { stage: 1 });
      break;
    case 'hold':
      if (c.stage === 1) return update(owner, 'Paused for policy review', { hold: true });
      break;
    case 'confirm':
      if (c.stage === 1)
        return update(owner, 'Confirmed ' + w.rule + ' and authorized a narrow fix', {
          stage: 2,
          hold: false,
          reason: detail,
        });
      break;
    case 'expire':
      if (c.stage >= 2 && c.stage <= 5 && !c.moved)
        return update('Repository', 'Base revision advanced to ' + w.moved, {
          ...fresh,
          stage: 2,
          moved: true,
          stale: true,
        });
      break;
    case 'refresh':
      if (c.stage === 2 && c.stale)
        return update(ai, 'Rebuilt the brief and checked the source delta', { stale: false });
      break;
    case 'generate':
      if (c.stage === 2 && !c.stale && !c.proposal)
        return update(ai, 'Proposed a visit worker fix · v' + (c.attempt + 1), {
          ...fresh,
          attempt: c.attempt + 1,
          proposal: true,
          patch: 'worker',
        });
      break;
    case 'switch':
      if ((c.stage === 2 || c.stage === 3) && c.proposal && !c.stale) {
        const patch = c.patch === 'worker' ? 'shared' : 'worker';
        return update(
          engineer,
          patch === 'shared' ? 'Selected shared policy experiment' : 'Restored the narrow fix',
          { ...fresh, proposal: true, patch, attempt: c.attempt + 1, stage: 2 },
        );
      }
      break;
    case 'test':
      if (c.stage === 2 && c.proposal && !c.stale) return { ...c, stage: 3 };
      break;
    case 'replay':
      if (c.stage === 3 && !c.stale && c.proposal) {
        const checks = suiteFor(w, c),
          failures = checks.filter((t) => t.failed).map((t) => t.id);
        const run = {
          id: 'R-' + (101 + c.runs.length),
          attempt: c.attempt,
          base: buildOf(w, c),
          passed: !failures.length,
          failures,
          total: checks.length,
          at,
        };
        return update(
          'Test runner',
          run.id + ' · ' + (run.passed ? 'All checks passed' : failures.length + ' checks failed'),
          { run, runs: [run, ...c.runs] },
        );
      }
      break;
    case 'review':
      if (c.stage === 3 && ready(c)) return { ...c, stage: 4 };
      break;
    case 'revise':
      if (c.stage === 4 && !c.extra)
        return update(engineer, 'Requested a duplicate-event regression check', {
          ...fresh,
          extra: true,
          stage: 2,
          feedback: detail,
        });
      break;
    case 'engineer':
      if (c.stage === 4 && ready(c) && !c.engineer)
        return update(engineer, 'Approved patch v' + c.attempt, { engineer: true });
      break;
    case 'qa':
      if (c.stage === 4 && ready(c) && !c.qa) return update(qa, 'Accepted replay ' + c.run.id, { qa: true });
      break;
    case 'release':
      if (c.stage === 4 && ready(c) && c.engineer && c.qa) return { ...c, stage: 5 };
      break;
    case 'ship':
      if (c.stage === 5 && ready(c) && c.engineer && c.qa)
        return update('Release bot', 'Merged ' + w.revision + ' and verified ' + w.finalRun, {
          stage: 6,
          released: true,
          at,
        });
      break;
    case 'verify':
      if (c.stage === 6 && !c.verified)
        return update(reporter, 'Verified the warning in FD Maintain', { verified: true });
      break;
  }
  return c;
}
export function releaseChanges(w, c, model, edits) {
  const events = [];
  const update = (id, values, reason) => {
    if (edits[id]) return;
    const before = model.byId.get(id);
    const after = {
      ...before,
      ...values,
      id,
      version: (before?.version || 0) + 1,
      commit: w.revision,
      modified: c.at,
    };
    events.push({
      before,
      after,
      action: before ? 'Updated' : 'Created',
      actor: 'Contexture · ' + w.id,
      at: c.at,
      reason,
    });
  };
  for (const t of suiteFor(w, c)) {
    const prior = model.byId.get(t.id);
    const values = prior
      ? {}
      : {
          kind: 'Test',
          scope: w.feature,
          owner: w.people.qa,
          rule: w.rule,
          body: t.expected,
          title: t.title,
          given: 'A site has no primary contact and has a billing contact',
          when: t.extra
            ? 'The worker receives the same visit event twice'
            : 'A dispatcher saves with Send confirmation on',
          source: t.extra ? 'tests/VisitConfirmationTests.cs:96' : 'e2e/visit.spec.ts:87',
          level: t.type,
          assertion: t.code,
        };
    if (t.id === w.test)
      Object.assign(values, {
        body: 'Save the visit and leave the email queue empty.',
        checks: [
          ['The visit is saved', 'Passed'],
          ['The email queue stays empty', 'Passed'],
        ],
        actual: 'The visit was saved. No outgoing email was queued. See CASE-005 for the warning.',
      });
    if (t.id === 'CASE-005')
      Object.assign(values, {
        actual: 'A follow-up warning appeared in the activity feed.',
        checks: [['The dispatcher sees a follow-up warning', 'Passed']],
      });
    update(
      t.id,
      { ...values, run: w.finalRun, status: 'Passed' },
      'Verified on the merged demo build ' + w.revision + ' · ' + w.finalRun,
    );
  }
  update(
    w.work,
    {
      status: 'Done',
      answer:
        'Worker fallback removed. Visit saved with no email and a visible follow-up warning. Verified by ' +
        w.finalRun +
        '.',
    },
    'Owner intent, engineering approval and replay verified.',
  );
  update(
    'NOTE-002',
    {
      body: 'Visit confirmations require the primary site contact. If missing, flag the visit and stop before NotificationPolicy. Billing receipts still use the verified billing contact. Check CASE-003 and CASE-005.',
      source: 'Jobs/VisitConfirmation.cs:54',
      rule: w.rule,
      category: 'Finding',
    },
    'Refresh the next agent brief with verified behavior.',
  );
  // Keep authored prose intact. Linked assertions and the published warning are projections.
  const guide = model.byId.get(w.document);
  update(
    w.document,
    { blocks: [...guide.blocks, ['Test', 'CASE-005']] },
    'Link the new warning assertion. Preserve the author’s wording.',
  );
  const plan = model.byId.get('DOC-006');
  update(
    plan.id,
    { blocks: [...plan.blocks, ['Test', 'CASE-005'], ...(c.extra ? [['Test', 'CASE-006']] : [])] },
    'Include the new regression checks in the QA plan.',
  );
  return events;
}
