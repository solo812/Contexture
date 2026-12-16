//! Private, scoped incident journal. A candidate is data, never an instruction
//! to run a process. Only separate, authenticated observers can supply receipts.
use crate::{
    model::{Scope, hash, safe_path},
    store::{
        Data, Result, Store,
        StoreError::{Conflict, Invalid, Missing},
        now,
    },
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use subtle::ConstantTimeEq;

#[derive(Debug, Copy, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Actor {
    Owner,
    Agent,
    Reader,
    Reporter,
    Runner,
    Engineering,
    Qa,
    Release,
}

const OBSERVERS: [Actor; 4] = [Actor::Runner, Actor::Engineering, Actor::Qa, Actor::Release];

impl Actor {
    fn credential(self) -> Option<String> {
        let var = format!(
            "CONTEXTURE_{}_TOKEN",
            format!("{self:?}").to_ascii_uppercase()
        );
        let token = std::env::var(var).ok()?;
        crate::api::validate_token(&token).then(|| hash(token))
    }

    fn stamp(self, binding: &str) -> Option<String> {
        let key = self.credential()?;
        if OBSERVERS
            .into_iter()
            .chain([Actor::Owner, Actor::Agent, Actor::Reader, Actor::Reporter])
            .filter(|role| *role != self)
            .any(|role| role.credential().as_ref() == Some(&key))
            || std::env::var("CONTEXTURE_CUSTOMER_TOKEN")
                .ok()
                .map(hash)
                .as_ref()
                == Some(&key)
        {
            return None;
        }
        Some(hash(format!("case-receipt/1|{self:?}|{binding}|{key}")))
    }
}

pub fn authenticate(token: &str) -> Option<Actor> {
    if !crate::api::validate_token(token) {
        return None;
    }
    let digest = hash(token);
    OBSERVERS.into_iter().find(|role| {
        role.credential()
            .is_some_and(|key| bool::from(key.as_bytes().ct_eq(digest.as_bytes())))
            && role.stamp("check").is_some()
    })
}

#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Query {
    id: Option<String>,
    record: Option<String>,
    placement: Option<String>,
    q: String,
    offset: usize,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    request: String,
    #[serde(default)]
    id: String,
    version: u64,
    change: Action,
}

impl Change {
    pub(crate) fn permits(&self, actor: Actor) -> bool {
        authorized(&self.change, actor)
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct PriorCase {
    id: String,
    version: u64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "kebab-case", tag = "action", deny_unknown_fields)]
enum Action {
    Report {
        record: String,
        capture: String,
        observation: Observation,
        #[serde(default)]
        placement: String,
        #[serde(default)]
        rule: String,
        #[serde(default)]
        work: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        after: Option<PriorCase>,
    },
    Comment {
        reason: String,
    },
    Hold {
        reason: String,
    },
    Reject {
        reason: String,
    },
    Reopen {
        reason: String,
    },
    Confirm {
        capture: String,
        reason: String,
        paths: Vec<String>,
        checks: Vec<String>,
        #[serde(default)]
        affected: Vec<String>,
    },
    Candidate {
        intent: String,
        diff: String,
        reason: String,
    },
    Cancel {
        candidate: String,
        reason: String,
    },
    Replay {
        candidate: String,
        run: Run,
    },
    Approve {
        candidate: String,
        replay: String,
        reason: String,
    },
    Revise {
        candidate: String,
        check: String,
        reason: String,
    },
    Handoff {
        candidate: String,
        replay: String,
        reason: String,
    },
    Merge {
        candidate: String,
        base: String,
        revision: String,
        evidence: String,
    },
    PostMerge {
        candidate: String,
        revision: String,
        run: Run,
    },
    Deploy {
        candidate: String,
        revision: String,
        environment: String,
        evidence: String,
    },
    Verify {
        candidate: String,
        revision: String,
        placement: String,
        passed: bool,
        reason: String,
    },
    Accept {
        candidate: String,
        capture: String,
        reason: String,
        #[serde(default)]
        acknowledge: Vec<String>,
    },
    Rollback {
        candidate: String,
        revision: String,
        evidence: String,
    },
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Observation {
    UnexpectedResult,
    MissingWarning,
    WrongRecipient,
    MissingAction,
    WrongDecision,
    FailedAssertion,
    UnexpectedSideEffect,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Run {
    id: String,
    environment: String,
    input: String,
    evidence: String,
    isolated: bool,
    results: Vec<Check>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Check {
    id: String,
    status: Verdict,
    assertion: String,
    actual: String,
    duration_ms: u64,
}
#[derive(Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Verdict {
    Passed,
    Failed,
    Skipped,
    Timeout,
    Inconclusive,
}

#[derive(Deserialize, Serialize, Clone)]
struct Intent {
    digest: String,
    base: String,
    fingerprint: String,
    brief: String,
    paths: Vec<String>,
    intended: String,
    checks: BTreeMap<String, String>,
    suite: BTreeMap<String, String>,
    versions: BTreeMap<String, String>,
    evidence: String,
}

#[derive(Deserialize, Serialize, Default)]
struct Attempt {
    digest: String,
    patch: String,
    diff: String,
    paths: Vec<String>,
    intent: String,
    author: Option<Actor>,
    replay: Option<Run>,
    replay_digest: String,
    approvals: BTreeSet<String>,
    merged: String,
    post_merge: Option<Run>,
    environment: String,
    verified: Option<bool>,
    rolled_back: bool,
}

#[derive(Deserialize, Serialize)]
struct Event {
    at: String,
    actor: Actor,
    action: String,
    detail: Value,
}

#[derive(Deserialize, Serialize, Default)]
struct Case {
    id: String,
    version: u64,
    record: String,
    rule: String,
    work: String,
    placement: String,
    reporter: Option<Actor>,
    initial: Option<Observation>,
    reports: usize,
    state: String,
    updated_at: String,
    extra: BTreeSet<String>,
    intent: Option<Intent>,
    attempts: Vec<Attempt>,
    events: Vec<Event>,
}

impl Case {
    fn load(row: &Value) -> Result<Self> {
        Ok(serde_json::from_value(row.clone())?)
    }

    fn missing_regressions(&self) -> bool {
        self.intent
            .as_ref()
            .is_some_and(|i| self.extra.iter().any(|id| !i.checks.contains_key(id)))
    }
}

fn digest(value: impl Serialize) -> Result<String> {
    Ok(hash(serde_json::to_vec(&value)?))
}

fn valid_key(s: &str) -> bool {
    (1..=96).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

fn note(s: &str) -> Result<()> {
    let lower = s.to_ascii_lowercase();
    if s.trim().is_empty()
        || s.len() > 1200
        || s.chars().any(char::is_control)
        || [
            "@", "://", "bearer ", "password", "api_key", "api-key", "sk-", "token=", "cookie:",
        ]
        .iter()
        .any(|k| lower.contains(k))
    {
        return Err(Invalid("Use a short, sanitized description without credentials, personal information, URLs or logs.".into()));
    }
    Ok(())
}

fn reporting() -> bool {
    std::env::var("CONTEXTURE_CASE_REPORTING").as_deref() != Ok("off")
}

fn active(d: &Data, id: &str) -> Result<()> {
    let record = d.record(id)?;
    if matches!(
        record["fields"]["Lifecycle"].as_str(),
        Some("Retired" | "Deleted")
    ) {
        return Err(Conflict("record is no longer active"));
    }
    Ok(())
}

// A case includes private discussion, source paths and the full proposed
// diff. Restrict the whole case if any dependent input is owner-only.
fn visible(d: &Data, id: &str, owner: bool) -> bool {
    d.records
        .get(id)
        .is_some_and(|row| owner || crate::studio::readable(row))
}

fn visible_case(d: &Data, c: &Value, owner: bool) -> bool {
    owner
        || (["record", "rule", "work"]
            .iter()
            .filter_map(|k| c[*k].as_str())
            .filter(|id| !id.is_empty())
            .all(|id| visible(d, id, false))
            && c["extra"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .all(|id| visible(d, id, false))
            && c["events"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|e| e["detail"]["intent"]["versions"].as_object())
                .all(|m| m.keys().all(|id| visible(d, id, false))))
}

fn linked(d: &Data, id: &str) -> BTreeSet<String> {
    d.records
        .iter()
        .filter(|(k, v)| {
            *k == id
                || v["links"]
                    .as_array()
                    .is_some_and(|rows| rows.iter().any(|r| r == id))
                || d.records
                    .get(id)
                    .and_then(|r| r["links"].as_array())
                    .is_some_and(|rows| rows.iter().any(|r| r == k.as_str()))
        })
        .map(|(k, _)| k.clone())
        .collect()
}

fn capture_key(d: &Data) -> Result<String> {
    digest((
        &d.status.scope,
        &d.status.fingerprint,
        &d.handbook()["capture"],
        &d.private["studio"]["runs"],
    ))
}

fn check_capture(d: &Data, capture: &str) -> Result<()> {
    if capture_key(d)? != capture {
        return Err(Conflict(
            "The product guide or source changed. Reload and review the exact differences.",
        ));
    }
    Ok(())
}

fn report(d: &Data, actor: Actor, input: &Change) -> Result<Case> {
    let Action::Report {
        record,
        capture,
        placement,
        rule,
        work,
        observation,
        after,
    } = &input.change
    else {
        unreachable!()
    };
    if !reporting() {
        return Err(Conflict("Reporting is disabled."));
    }
    check_capture(d, capture)?;
    active(d, record)?;
    if !placement.is_empty()
        && (placement.len() > 64
            || !placement
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'))
    {
        return Err(Invalid("Invalid placement key.".into()));
    }
    let links = linked(d, record);
    if !rule.is_empty()
        && (!links.contains(rule)
            || !matches!(
                d.record(rule)?["kind"].as_str(),
                Some("business-rule" | "architecture-rule" | "decision")
            ))
    {
        return Err(Invalid("Select a linked rule or decision.".into()));
    }
    if !work.is_empty()
        && (!links.contains(work)
            || !matches!(d.record(work)?["kind"].as_str(), Some("todo" | "work")))
    {
        return Err(Invalid("Select a linked work item.".into()));
    }
    for id in [rule, work].into_iter().filter(|id| !id.is_empty()) {
        active(d, id)?;
    }
    // Retries were resolved by request key before this point. A fresh report
    // can join one open case, never overwrite an earlier disposition.
    let matches = rows(d)
        .filter(|r| {
            r["record"] == *record
                && r["placement"] == *placement
                && r["rule"] == *rule
                && r["work"] == *work
        })
        .collect::<Vec<_>>();
    let allowed = |r: &Value| visible_case(d, r, actor == Actor::Owner);
    let open = matches
        .iter()
        .copied()
        .filter(|r| !matches!(r["state"].as_str(), Some("accepted" | "rejected")))
        .collect::<Vec<_>>();
    let mut c = if !input.id.is_empty() {
        let row = open
            .iter()
            .find(|r| r["id"] == input.id && allowed(r))
            .ok_or(Conflict(
                "Select a matching open case or start a new report after closure.",
            ))?;
        if after.is_some() || row["version"] != input.version {
            return Err(Conflict("Case changed. Review it again."));
        }
        Case::load(row)?
    } else if !open.is_empty() {
        if !open.iter().any(|r| allowed(r)) {
            return Err(Missing("Case unavailable."));
        }
        if after.is_some() || open.len() != 1 {
            return Err(Conflict(
                "Select a matching open case before adding an observation.",
            ));
        }
        Case::load(open[0])?
    } else {
        let key = if let Some(prior) = after {
            if !matches
                .iter()
                .any(|r| r["id"] == prior.id && r["version"] == prior.version && allowed(r))
            {
                return Err(Conflict("Select the matching closed case again."));
            }
            // The same historical case may be selected again after a later
            // follow-up closes. Retries keep the original request identity.
            digest((
                &d.status.scope,
                record,
                placement,
                rule,
                work,
                prior,
                &input.request,
            ))?
        } else {
            if !matches.is_empty() {
                if !matches.iter().any(|r| allowed(r)) {
                    return Err(Missing("Case unavailable."));
                }
                return Err(Conflict(
                    "The matching case is closed. Reopen it or start a new incident.",
                ));
            }
            digest((&d.status.scope, record, placement, rule, work))?
        };
        let id = format!("case-{}", &key[..24]);
        if d.private["cases"].get(&id).is_some() {
            return Err(Conflict(
                "A follow-up already exists. Refresh to select it.",
            ));
        }
        Case {
            id,
            record: record.clone(),
            rule: rule.clone(),
            work: work.clone(),
            placement: placement.clone(),
            reporter: Some(actor),
            initial: Some(*observation),
            state: "reported".into(),
            ..Default::default()
        }
    };
    if input.version != 0 && input.version != c.version {
        return Err(Conflict("Case changed. Review it again."));
    }
    c.reports += 1;
    Ok(c)
}

fn evidence_digest(d: &Data, c: &Case, checks: &BTreeMap<String, String>) -> Result<String> {
    let outcomes = crate::studio::evidence(d, &c.record);
    let ids = outcomes
        .iter()
        .filter_map(|r| r["id"].as_str())
        .chain(checks.keys().map(String::as_str))
        .collect::<BTreeSet<_>>();
    let reports = d.private["studio"]["runs"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, r)| {
            r["report"]["test"]
                .as_str()
                .is_some_and(|id| ids.contains(id))
        })
        .collect::<Vec<_>>();
    digest((&outcomes, reports))
}

fn brief_digest(d: &Data, record: &str) -> Result<String> {
    // Bind the same release observations seen by the provider. Exclude this
    // case's packet here because it contains the intent we are constructing.
    crate::tasks::scoped_brief(d, record, "plan", None)?["digest"]
        .as_str()
        .filter(|v| !v.is_empty())
        .map(str::to_owned)
        .ok_or(Conflict("No current brief."))
}

fn base(d: &Data) -> String {
    d.meta["revision"]
        .as_str()
        .filter(|r| !r.is_empty())
        .unwrap_or(&d.status.fingerprint)
        .to_owned()
}

fn make_intent(
    d: &Data,
    c: &Case,
    paths: &[String],
    checks: &[String],
    affected: &[String],
) -> Result<Intent> {
    if paths.is_empty()
        || paths.len() > 24
        || paths.iter().collect::<BTreeSet<_>>().len() != paths.len()
        || paths
            .iter()
            .any(|p| !safe_path(p) || !d.inventory.files.iter().any(|f| f.path == *p))
    {
        return Err(Invalid(
            "Choose 1–24 distinct files from this source inventory.".into(),
        ));
    }
    if checks.is_empty()
        || checks.len() > 40
        || checks.iter().collect::<BTreeSet<_>>().len() != checks.len()
        || c.extra.iter().any(|x| !checks.contains(x))
        || affected.len() > 32
    {
        return Err(Invalid("Include 1–40 distinct required tests, including every requested regression, and up to 32 affected records.".into()));
    }
    let mut definitions = BTreeMap::new();
    let mut suite = BTreeMap::new();
    for id in checks {
        let row = d.record(id)?;
        if row["kind"] != "test"
            || row["summary"]
                .as_str()
                .is_none_or(|v| v.trim().is_empty() || v.len() > 4096)
        {
            return Err(Invalid(
                "Each required test needs a written expectation.".into(),
            ));
        }
        let summary = row["summary"].as_str().unwrap().to_owned();
        definitions.insert(id.clone(), summary.clone());
        // A single scenario can require multiple independently observed effects.
        // Use stable criterion keys when the record has an authored definition.
        if let Some(raw) = row["fields"]["Criteria"].as_str().filter(|s| !s.is_empty()) {
            let missing = || Invalid("Recheck the test criteria before binding this suite.".into());
            let items: Vec<Value> = serde_json::from_str(raw).map_err(|_| missing())?;
            if items.is_empty() {
                return Err(missing());
            }
            for item in items {
                let key = item["key"]
                    .as_str()
                    .filter(|s| valid_key(s))
                    .ok_or_else(missing)?;
                let expected = item["then"]
                    .as_str()
                    .filter(|s| !s.trim().is_empty() && s.len() <= 4096)
                    .ok_or_else(missing)?;
                if suite
                    .insert(format!("{id}#{key}"), expected.into())
                    .is_some()
                {
                    return Err(missing());
                }
            }
        } else {
            suite.insert(id.clone(), summary);
        }
        if suite.len() > 100 {
            return Err(Invalid("Limit a replay to 100 outcomes.".into()));
        }
    }
    let mut versions = BTreeMap::new();
    for id in [&c.record, &c.rule, &c.work]
        .into_iter()
        .filter(|s| !s.is_empty())
        .chain(checks)
        .chain(affected)
    {
        active(d, id)?;
        versions.insert(id.clone(), digest(d.record(id)?)?);
    }
    let mut intent = Intent {
        digest: String::new(),
        base: base(d),
        fingerprint: d.status.fingerprint.clone(),
        brief: brief_digest(d, &c.record)?,
        paths: paths.to_vec(),
        intended: safe(
            &d.record(if c.rule.is_empty() {
                &c.record
            } else {
                &c.rule
            })?["summary"],
            &crate::library::hidden_ids(d),
        ),
        evidence: evidence_digest(d, c, &definitions)?,
        checks: definitions,
        suite,
        versions,
    };
    intent.digest = digest((&d.status.scope, &c.id, c.version, &intent))?;
    Ok(intent)
}

fn conflicts(d: &Data, i: &Intent) -> Vec<String> {
    i.versions
        .iter()
        .filter(|(id, old)| d.records.get(*id).and_then(|r| digest(r).ok()).as_ref() != Some(old))
        .map(|(id, _)| id.clone())
        .collect()
}

fn stale(d: &Data, c: &Case) -> Vec<String> {
    let Some(i) = c.intent.as_ref() else {
        return vec![];
    };
    let mut changes = conflicts(d, i);
    if c.missing_regressions() {
        changes.push("Required regressions".into());
    }
    if i.base != base(d) || i.fingerprint != d.status.fingerprint {
        changes.push("Source inventory".into());
    }
    if evidence_digest(d, c, &i.checks).as_ref().ok() != Some(&i.evidence) {
        changes.push("Evidence".into());
    }
    if brief_digest(d, &c.record).as_ref().ok() != Some(&i.brief) {
        changes.push("Agent brief".into());
    }
    if !valid_stamp(d, Actor::Owner, &i.digest) {
        changes.push("Owner authority".into());
    }
    changes
}

/// Provider-visible constraints exclude report details, customer observations
/// and private discussion. The task digest also binds the exact owner intent.
pub fn packet(d: &Data, id: &str) -> Option<Value> {
    let row = d.private["cases"].get(id)?;
    if !visible_case(d, row, false) {
        return None;
    }
    let c = Case::load(row).ok()?;
    if !matches!(c.state.as_str(), "confirmed" | "candidate" | "blocked")
        || !stale(d, &c).is_empty()
    {
        return None;
    }
    let i = c.intent?;
    Some(
        json!({"intent":i.digest,"record":c.record,"paths":i.paths,"checks":i.checks.keys().collect::<Vec<_>>() }),
    )
}

// Scope-bound approval and authority checks never leave private storage.
fn stamp(d: &mut Data, role: Actor, binding: &str) -> Result<()> {
    d.private["case_authority"][binding][format!("{role:?}")] = json!(
        role.stamp(binding)
            .ok_or(Conflict("Credential unavailable or reused."))?
    );
    Ok(())
}
fn valid_stamp(d: &Data, role: Actor, binding: &str) -> bool {
    role.stamp(binding)
        .is_some_and(|s| d.private["case_authority"][binding][format!("{role:?}")] == s)
}

// Accept a deliberately small unified-diff grammar. No path changes, binary
// patches, unframed text, mode changes, arbitrary git options or new files.
fn check_diff(text: &str, paths: &[String]) -> Result<Vec<String>> {
    let err = || {
        Invalid("Use unified diff headers --- a/path and +++ b/path, valid hunks and only the confirmed files.".into())
    };
    if text.is_empty()
        || text.len() > 65536
        || text
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\t'))
    {
        return Err(err());
    }
    let mut lines = text.lines().peekable();
    let mut files = BTreeSet::new();
    while let Some(header) = lines.next() {
        let file = header.strip_prefix("--- a/").ok_or_else(err)?;
        if !paths.iter().any(|path| path == file)
            || !files.insert(file)
            || lines.next() != Some(format!("+++ b/{file}").as_str())
        {
            return Err(err());
        }
        let mut edited = false;
        while lines.peek().is_some_and(|line| line.starts_with("@@ ")) {
            let header = lines
                .next()
                .unwrap()
                .strip_prefix("@@ ")
                .and_then(|line| line.split_once(" @@"))
                .ok_or_else(err)?
                .0;
            let (a, b) = header.split_once(' ').ok_or_else(err)?;
            let count = |s: &str, sign| -> Option<usize> {
                let raw = s.strip_prefix(sign)?;
                let (n, len) = raw.split_once(',').unwrap_or((raw, "1"));
                n.parse::<usize>().ok()?;
                len.parse().ok()
            };
            let mut old = count(a, '-').ok_or_else(err)?;
            let mut new = count(b, '+').ok_or_else(err)?;
            while old > 0 || new > 0 {
                let line = lines.next().ok_or_else(err)?;
                match line.as_bytes().first() {
                    Some(b'-') if old > 0 => {
                        edited = true;
                        old -= 1;
                    }
                    Some(b'+') if new > 0 => {
                        edited = true;
                        new -= 1;
                    }
                    Some(b' ') if old > 0 && new > 0 => {
                        old -= 1;
                        new -= 1;
                    }
                    _ => return Err(err()),
                }
            }
        }
        if !edited {
            return Err(err());
        }
    }
    Ok(files.into_iter().map(str::to_owned).collect())
}

fn authorized(action: &Action, actor: Actor) -> bool {
    use Action::*;
    match action {
        Report { .. } | Comment { .. } | Verify { .. } | Reopen { .. } => {
            matches!(actor, Actor::Owner | Actor::Agent | Actor::Reporter)
        }
        Candidate { .. } => matches!(actor, Actor::Owner | Actor::Agent),
        Confirm { .. }
        | Hold { .. }
        | Reject { .. }
        | Cancel { .. }
        | Handoff { .. }
        | Accept { .. } => actor == Actor::Owner,
        Approve { .. } | Revise { .. } => matches!(actor, Actor::Engineering | Actor::Qa),
        Replay { .. } | PostMerge { .. } => actor == Actor::Runner,
        Merge { .. } | Deploy { .. } | Rollback { .. } => actor == Actor::Release,
    }
}

fn record_run(d: &mut Data, run: &Run, intent: &Intent) -> Result<bool> {
    if !run.isolated
        || !valid_key(&run.id)
        || !valid_key(&run.environment)
        || !valid_key(&run.input)
        || !valid_key(&run.evidence)
        || run.results.len() != intent.suite.len()
    {
        return Err(Invalid("Supply all required results, run, environment, synthetic input and evidence keys from an isolated runner.".into()));
    }
    let mut found = BTreeSet::new();
    for r in &run.results {
        if !found.insert(&r.id) || !intent.suite.contains_key(&r.id) || r.duration_ms > 86_400_000 {
            return Err(Invalid(
                "A check is duplicated, outside the suite or has an invalid duration.".into(),
            ));
        }
        note(&r.assertion)?;
        note(&r.actual)?;
    }
    if !d.private["case_runs"][&run.id].is_null() {
        return Err(Conflict(
            "This runner ID is already bound to an earlier attempt.",
        ));
    }
    d.private["case_runs"][&run.id] = json!(digest((&intent.digest, run))?);
    Ok(run.results.iter().all(|r| r.status == Verdict::Passed))
}

fn approvals_valid(d: &Data, a: &Attempt) -> bool {
    [Actor::Runner, Actor::Engineering, Actor::Qa]
        .into_iter()
        .all(|role| valid_stamp(d, role, &a.replay_digest))
        && a.approvals.len() == 2
}

fn expected(c: &Case, states: &[&str]) -> Result<()> {
    if !states.contains(&c.state.as_str()) {
        return Err(Conflict(
            "This transition is blocked. Reload the current case and check its evidence.",
        ));
    }
    Ok(())
}

fn current<'a>(c: &'a Case, key: &str) -> Result<&'a Attempt> {
    c.attempts
        .last()
        .filter(|a| a.digest == key)
        .ok_or(Conflict("Candidate changed. Recheck the exact patch."))
}

fn current_replay<'a>(d: &Data, c: &'a Case, candidate: &str, replay: &str) -> Result<&'a Attempt> {
    expected(c, &["review"])?;
    let a = current(c, candidate)?;
    if a.replay_digest != replay || !valid_stamp(d, Actor::Runner, replay) {
        return Err(Conflict("Replay missing, stale or no longer trusted."));
    }
    Ok(a)
}

fn check_release(d: &Data, c: &Case, key: &str, revision: &str) -> Result<()> {
    let a = current(c, key)?;
    if revision != a.merged
        || revision.is_empty()
        || c.missing_regressions()
        || !valid_stamp(d, Actor::Release, key)
        || !approvals_valid(d, a)
        || !valid_stamp(d, Actor::Owner, &a.intent)
    {
        return Err(Conflict(
            "Release revision or authority changed. Reopen for review.",
        ));
    }
    Ok(())
}

fn mutate_work(d: &mut Data, c: &Case, closing: bool) -> Result<()> {
    if c.work.is_empty() {
        return Ok(());
    }
    let Some(row) = d.records.get(&c.work) else {
        return if closing {
            Err(Conflict("Work item unavailable."))
        } else {
            Ok(())
        };
    };
    // Only Studio owns the status of a Studio to-do. Preserve external work
    // and later author edits when reconciling a release or rollback.
    if row["kind"] != "todo" || row["fields"]["Studio schema"] != "1" {
        return Ok(());
    }
    if !closing && d.private["case_closed"][&c.id] != digest(row)? {
        return Ok(());
    }
    if closing
        && row["fields"]["Type"] == "Question"
        && row["fields"]["Answer"]
            .as_str()
            .is_none_or(|v| v.trim().is_empty())
    {
        return Err(Conflict("Answer the linked question before closing work."));
    }
    if closing && row["fields"]["Status"] == "Done" {
        return Ok(());
    }
    let mut row = row.clone();
    let last = c
        .attempts
        .last()
        .ok_or(Conflict("Missing release evidence."))?;
    let version = row["version"]
        .as_i64()
        .ok_or(Conflict("Invalid work version."))?;
    let next = version
        .checked_add(1)
        .ok_or(Conflict("Invalid work version."))?;
    let capture = d.handbook()["capture"].clone();
    d.archive()?;
    d.private["studio"]["versions"][&c.work][version.to_string()] = json!({
        "capture":capture,"actor":row["history"][0]["actor"],"reason":row["history"][0]["reason"],"at":row["history"][0]["at"]
    });
    // Private case comments, credentials and receipt identifiers stay out of
    // the handbook. Retain the versioned build and owner decision only.
    let reason = if closing {
        "Owner accepted the verified build."
    } else {
        "Release requires verification again."
    };
    let status = if closing { "Done" } else { "Open" };
    let verification = format!("Reporter verified build {}.", last.merged);
    let mut history = row["history"].as_array().cloned().unwrap_or_default();
    for (field, value) in [
        ("Status", status),
        ("Completion reason", if closing { reason } else { "" }),
        (
            "Verification",
            if closing { verification.as_str() } else { "" },
        ),
    ] {
        let previous = &row["fields"][field];
        if previous == value {
            continue;
        }
        history.insert(
            0,
            json!({"at":now(),"actor":if closing {"Local owner"}else{"Contexture"},
            "version":next,"reason":reason,"field":field,"previous":previous,"value":value}),
        );
        row["fields"][field] = json!(value);
    }
    row["version"] = json!(next);
    row["history"] = json!(history);
    d.private["case_closed"][&c.id] = if closing {
        json!(digest(&row)?)
    } else {
        Value::Null
    };
    d.records.insert(c.work.clone(), row);
    Ok(())
}

fn advance(d: &mut Data, c: &mut Case, actor: Actor, op: &Action) -> Result<Value> {
    use Action::*;
    let mut detail = serde_json::to_value(op)?;
    detail.as_object_mut().unwrap().remove("action");
    if matches!(
        op,
        Candidate { .. }
            | Replay { .. }
            | Approve { .. }
            | Handoff { .. }
            | Merge { .. }
            | Revise { .. }
    ) && (c.intent.is_none() || !stale(d, c).is_empty())
    {
        return Err(Conflict(
            "Intent, base, evidence or authority changed. Confirm a fresh scope and replay.",
        ));
    }
    match op {
        Report { .. } => {}
        Comment { reason } => note(reason)?,
        Hold { reason } | Reject { reason } => {
            expected(
                c,
                &[
                    "reported",
                    "held",
                    "confirmed",
                    "candidate",
                    "blocked",
                    "review",
                    "handoff",
                    "reopened",
                    "changes",
                ],
            )?;
            note(reason)?;
            c.intent = None;
            c.state = if matches!(op, Hold { .. }) {
                "held"
            } else {
                "rejected"
            }
            .into();
        }
        Reopen { reason } => {
            expected(
                c,
                &[
                    "accepted", "verified", "rejected", "deployed", "tested", "merged", "handoff",
                ],
            )?;
            if actor != Actor::Owner && (c.reporter != Some(actor) || !valid_stamp(d, actor, &c.id))
            {
                return Err(Conflict("Only the reporter or owner can reopen this case."));
            }
            note(reason)?;
            if c.state == "accepted" {
                mutate_work(d, c, false)?;
            }
            if matches!(c.state.as_str(), "verified" | "accepted" | "deployed") {
                record_release(&mut detail, c)?;
            }
            c.intent = None;
            c.state = "reopened".into();
        }
        Confirm {
            capture,
            reason,
            paths,
            checks,
            affected,
        } => {
            expected(
                c,
                &[
                    "reported",
                    "held",
                    "confirmed",
                    "candidate",
                    "blocked",
                    "review",
                    "handoff",
                    "reopened",
                    "changes",
                ],
            )?;
            check_capture(d, capture)?;
            note(reason)?;
            let intent = make_intent(d, c, paths, checks, affected)?;
            stamp(d, actor, &intent.digest)?;
            detail["intent"] = json!(intent);
            c.intent = Some(intent);
            c.state = "confirmed".into();
        }
        Candidate {
            intent,
            diff,
            reason,
        } => {
            expected(c, &["confirmed", "candidate", "blocked", "review"])?;
            note(reason)?;
            let scope = c.intent.as_ref().ok_or(Conflict("Confirm intent first."))?;
            if &scope.digest != intent {
                return Err(Conflict("Scope changed."));
            }
            let paths = check_diff(diff, &scope.paths)?;
            let patch = hash(diff);
            let key = digest((&d.status.scope, &c.id, c.version, intent, &patch, actor))?;
            detail = json!({"candidate":key,"patch":patch,"reason":reason,"intent":intent});
            c.attempts.push(Attempt {
                digest: key,
                diff: diff.clone(),
                paths,
                patch,
                author: Some(actor),
                intent: intent.clone(),
                ..Default::default()
            });
            c.state = "candidate".into();
        }
        Cancel { candidate, reason } => {
            expected(c, &["candidate", "blocked", "review", "handoff"])?;
            current(c, candidate)?;
            note(reason)?;
            c.state = "confirmed".into();
        }
        Replay { candidate, run } => {
            expected(c, &["candidate"])?;
            current(c, candidate)?;
            let passed = record_run(d, run, c.intent.as_ref().unwrap())?;
            let binding = digest((candidate, run))?;
            stamp(d, actor, &binding)?;
            let a = c.attempts.last_mut().unwrap();
            a.replay_digest = binding;
            a.replay = Some(run.clone());
            detail = json!({"candidate":candidate,"run":run.id,"passed":passed});
            c.state = if passed { "review" } else { "blocked" }.into();
        }
        Revise {
            candidate,
            check,
            reason,
        } => {
            expected(c, &["review", "handoff"])?;
            current(c, candidate)?;
            note(reason)?;
            let checks = &c.intent.as_ref().unwrap().checks;
            if d.record(check)?["kind"] != "test"
                || checks.contains_key(check)
                || checks.len() >= 40
            {
                return Err(Invalid("Select a new required test.".into()));
            }
            c.extra.extend(checks.keys().cloned());
            c.extra.insert(check.clone());
            c.intent = None;
            c.state = "changes".into();
        }
        Approve {
            candidate,
            replay,
            reason,
        } => {
            let a = current_replay(d, c, candidate, replay)?;
            note(reason)?;
            let role = format!("{actor:?}");
            if a.author == Some(actor) || a.approvals.contains(&role) {
                return Err(Conflict("An independent review is required."));
            }
            stamp(d, actor, replay)?;
            c.attempts.last_mut().unwrap().approvals.insert(role);
        }
        Handoff {
            candidate,
            replay,
            reason,
        } => {
            let a = current_replay(d, c, candidate, replay)?;
            if !approvals_valid(d, a) {
                return Err(Conflict(
                    "Engineering and QA must approve the current replay independently.",
                ));
            }
            note(reason)?;
            c.state = "handoff".into();
        }
        Merge {
            candidate,
            base,
            revision,
            evidence,
        } => {
            expected(c, &["handoff"])?;
            let a = current(c, candidate)?;
            if !approvals_valid(d, a)
                || &c.intent.as_ref().unwrap().base != base
                || revision == base
                || !matches!(revision.len(), 40 | 64)
                || !revision.bytes().all(|b| b.is_ascii_hexdigit())
                || !valid_key(evidence)
            {
                return Err(Conflict(
                    "Verify the base, technical approvals, full merged revision and evidence key.",
                ));
            }
            stamp(d, actor, candidate)?;
            c.attempts.last_mut().unwrap().merged = revision.clone();
            c.state = "merged".into();
        }
        PostMerge {
            candidate,
            revision,
            run,
        } => {
            expected(c, &["merged"])?;
            check_release(d, c, candidate, revision)?;
            if c.attempts
                .last()
                .unwrap()
                .replay
                .as_ref()
                .is_some_and(|r| r.id == run.id || r.evidence == run.evidence)
            {
                return Err(Conflict("The merged build requires a new, separate run."));
            }
            let passed = record_run(
                d,
                run,
                c.intent.as_ref().ok_or(Conflict("Missing intent."))?,
            )?;
            detail =
                json!({"candidate":candidate,"revision":revision,"run":run.id,"passed":passed});
            c.attempts.last_mut().unwrap().post_merge = Some(run.clone());
            if !passed {
                record_release(&mut detail, c)?;
                c.intent = None;
            }
            c.state = if passed { "tested" } else { "reopened" }.into();
        }
        Deploy {
            candidate,
            revision,
            environment,
            evidence,
        } => {
            expected(c, &["tested"])?;
            check_release(d, c, candidate, revision)?;
            if !valid_key(environment) || !valid_key(evidence) {
                return Err(Invalid("Provide environment and evidence keys.".into()));
            }
            let i = c.intent.as_ref().ok_or(Conflict("Missing intent."))?;
            if conflicts(d, i).iter().any(|id| {
                id == &c.rule
                    || i.checks.contains_key(id)
                    || !matches!(
                        d.records.get(id).and_then(|r| r["kind"].as_str()),
                        Some("document" | "note")
                    )
            }) {
                return Err(Conflict(
                    "Rule or required test changed. Review the new intent.",
                ));
            }
            c.attempts.last_mut().unwrap().environment = environment.clone();
            c.state = "deployed".into();
        }
        Verify {
            candidate,
            revision,
            placement,
            passed,
            reason,
        } => {
            expected(c, &["deployed"])?;
            check_release(d, c, candidate, revision)?;
            if Some(actor) != c.reporter
                || placement != &c.placement
                || !valid_stamp(d, actor, &c.id)
            {
                return Err(Conflict(
                    "Use the original reporting account and placement.",
                ));
            }
            note(reason)?;
            c.attempts.last_mut().unwrap().verified = Some(*passed);
            if !passed {
                record_release(&mut detail, c)?;
                c.intent = None;
            }
            c.state = if *passed { "verified" } else { "reopened" }.into();
        }
        Accept {
            candidate,
            capture,
            reason,
            acknowledge,
        } => {
            expected(c, &["verified"])?;
            let revision = &current(c, candidate)?.merged;
            check_release(d, c, candidate, revision)?;
            check_capture(d, capture)?;
            note(reason)?;
            let i = c.intent.as_ref().ok_or(Conflict("Missing intent."))?;
            let conflicts = conflicts(d, i);
            if conflicts.iter().any(|id| {
                id == &c.rule
                    || id == &c.record
                    || id == &c.work
                    || i.checks.contains_key(id)
                    || !matches!(
                        d.records.get(id).and_then(|r| r["kind"].as_str()),
                        Some("document" | "note")
                    )
            }) || &conflicts != acknowledge
            {
                return Err(Conflict(
                    "An affected record changed. Review exact conflicts before accepting or reopen to revalidate.",
                ));
            }
            mutate_work(d, c, true)?;
            // Reconcile reviewed records with private references, never rewrite
            // authored claims or manufacture Studio assertion results.
            let mut effects = BTreeMap::new();
            for id in i.versions.keys() {
                let row = d.record(id)?;
                let effect = if i.checks.contains_key(id) {
                    "Merged run linked"
                } else if id == &c.work && row["fields"]["Status"] == "Done" {
                    "Work complete"
                } else if id == &c.work {
                    "Source review needed"
                } else if row["kind"] == "document" {
                    "Guide review needed"
                } else if row["kind"] == "note" {
                    "Guidance review needed"
                } else if id == &c.record || id == &c.rule {
                    // The primary record and rule already link to the case.
                    continue;
                } else {
                    "Linked record review needed"
                };
                effects.insert(
                    id,
                    json!({"effect":effect,"version":row["version"],"digest":digest(row)?}),
                );
            }
            detail["reconciled"] = json!(effects);
            record_release(&mut detail, c)?;
            c.state = "accepted".into();
        }
        Rollback {
            candidate,
            revision,
            evidence,
        } => {
            expected(c, &["deployed", "verified", "accepted"])?;
            let a = current(c, candidate)?;
            if &a.merged != revision || !valid_key(evidence) {
                return Err(Conflict(
                    "Verify the deployment revision and rollback evidence.",
                ));
            }
            if c.state == "accepted" {
                mutate_work(d, c, false)?;
            }
            c.attempts.last_mut().unwrap().rolled_back = true;
            record_release(&mut detail, c)?;
            c.intent = None;
            c.state = "reopened".into();
        }
    }
    Ok(detail)
}

pub(crate) fn validate_wording(d: &Data, id: &str, rule: &str) -> Result<()> {
    let row = d.private["cases"]
        .get(id)
        .ok_or(Missing("Case unavailable."))?;
    if row["rule"] != rule || rule.is_empty() {
        return Err(Conflict("Review the decision linked to this case."));
    }
    Ok(())
}

// Only the owner-authorized Studio review can write this event. The private
// journal and the versioned wording decision share one storage transaction.
pub(crate) fn record_wording(
    d: &mut Data,
    id: &str,
    rule: &str,
    version: i64,
    decision: &str,
    review: &str,
    at: &str,
) -> Result<()> {
    validate_wording(d, id, rule)?;
    let mut c = Case::load(&d.private["cases"][id])?;
    c.events.push(Event {
        actor: Actor::Owner,
        at: at.to_owned(),
        action: "wording".into(),
        detail: json!({"rule":rule,"version":version,"decision":decision,
            "review":review,"result_version":d.record(rule)?["version"]}),
    });
    c.version += 1;
    c.updated_at = at.to_owned();
    d.private["cases"][id] = serde_json::to_value(c)?;
    Ok(())
}

pub fn write(pool: &Store, scope: Scope, actor: Actor, input: Change) -> Result<Value> {
    if !authorized(&input.change, actor) {
        return Err(Conflict(
            "This action needs a different authenticated role.",
        ));
    }
    if !valid_key(&input.request) || input.request.len() < 8 {
        return Err(Invalid("Supply a unique request key.".into()));
    }
    let identity = actor
        .stamp(&input.request)
        .ok_or(Conflict("Credential unavailable or reused."))?;
    let payload = digest((&scope, actor, &identity, &input))?;
    pool.with(&scope, |d| {
        if matches!(actor, Actor::Agent | Actor::Reporter) {
            if let Action::Report {
                record, rule, work, ..
            } = &input.change
            {
                if [record, rule, work]
                    .iter()
                    .any(|id| !id.is_empty() && !visible(d, id, false))
                {
                    return Err(Missing("Case unavailable."));
                }
            }
            if d.private["cases"]
                .get(&input.id)
                .is_some_and(|row| !visible_case(d, row, false))
            {
                return Err(Missing("Case unavailable."));
            }
        }
        if let Some(prev) = d.private["case_requests"].get(&input.request) {
            if prev["digest"] != payload {
                return Err(Conflict(
                    "Request key already used. Use a fresh key for different content.",
                ));
            }
            return Ok(prev["response"].clone());
        }
        let mut c = if matches!(input.change, Action::Report { .. }) {
            report(d, actor, &input)?
        } else {
            let row = d.private["cases"]
                .get(&input.id)
                .ok_or(Missing("Case unavailable."))?;
            let c = Case::load(row)?;
            if c.version != input.version {
                return Err(Conflict("Case changed. Reload before acting on it."));
            }
            c
        };
        if matches!(actor, Actor::Agent | Actor::Reporter)
            && !visible_case(d, &serde_json::to_value(&c)?, false)
        {
            return Err(Missing("Case unavailable."));
        }
        if c.version == 0 {
            stamp(d, actor, &c.id)?;
        }
        let detail = advance(d, &mut c, actor, &input.change)?;
        c.version += 1;
        c.updated_at = now();
        let action = serde_json::to_value(&input.change)?["action"]
            .as_str()
            .unwrap()
            .to_owned();
        c.events.push(Event {
            actor,
            at: c.updated_at.clone(),
            action,
            detail,
        });
        let response = json!({"id":c.id,"version":c.version,"state":c.state});
        d.private["cases"][&c.id] = serde_json::to_value(&c)?;
        d.private["case_requests"][&input.request] = json!({"digest":payload,"response":response});
        Ok(response)
    })
}

fn rows(d: &Data) -> impl Iterator<Item = &Value> {
    d.private["cases"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(_, v)| v)
}
// A path back to a case is distinct from permission to apply its release.
// A directly linked feature or criterion can lead to an untriaged report.
fn touches(d: &Data, c: &Value, id: &str) -> bool {
    if ["record", "rule", "work"].iter().any(|key| c[*key] == id)
        || c["events"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|e| e["detail"]["intent"]["versions"].get(id).is_some())
    {
        return true;
    }
    let Some(row) = d.records.get(id) else {
        return false;
    };
    if !crate::studio::current(row) || !matches!(row["kind"].as_str(), Some("feature" | "test")) {
        return false;
    }
    let applies = |key: &str| {
        c[key]
            .as_str()
            .and_then(|k| d.records.get(k))
            .is_some_and(|target| crate::studio::applies(row, target))
    };
    applies("record") || row["kind"] == "test" && applies("rule")
}

// Freeze the specific release scope before clearing the intent. An earlier
// candidate's superseded records must never acquire a rollback or a pass.
fn record_release(detail: &mut Value, c: &Case) -> Result<()> {
    let i = c
        .intent
        .as_ref()
        .ok_or(Conflict("Missing release scope."))?;
    let a = c
        .attempts
        .last()
        .filter(|a| a.intent == i.digest && !a.merged.is_empty())
        .ok_or(Conflict("No matching release evidence."))?;
    detail["revision"] = json!(a.merged);
    detail["affected_versions"] = json!(i.versions);
    Ok(())
}

fn latest_release<'a>(c: &'a Value, id: &str) -> Option<&'a Value> {
    c["events"]
        .as_array()?
        .iter()
        .rev()
        .find(|e| e["detail"]["affected_versions"].get(id).is_some())
}

fn release_effect(d: &Data, event: &Value, id: &str) -> Value {
    match event["action"].as_str() {
        Some("rollback") => json!("Rolled back. Recheck behavior"),
        Some("verify") => json!("Verification failed. Recheck behavior"),
        Some("post-merge") => json!("Merged checks failed. Recheck behavior"),
        Some("accept") => {
            let effect = &event["detail"]["reconciled"][id];
            let expected = effect["digest"]
                .as_str()
                .or_else(|| event["detail"]["affected_versions"][id].as_str());
            if d.records
                .get(id)
                .and_then(|row| digest(row).ok())
                .as_deref()
                != expected
            {
                json!("Changed since acceptance. Review again")
            } else {
                json!(effect["effect"].as_str().unwrap_or("Release accepted"))
            }
        }
        _ => json!("Reopened. Recheck behavior"),
    }
}

// Project release facts on read. Never persist receipt text or run details
// into authored records, diagram sources, customer copy or provider prompts.
pub fn visible_related(d: &Data, id: &str, owner: bool) -> Vec<Value> {
    if !visible(d, id, owner) {
        return vec![];
    }
    let hidden = std::cell::LazyCell::new(|| crate::library::hidden_ids(d));
    let mut matches = rows(d)
        .filter(|c| touches(d, c, id) && visible_case(d, c, owner))
        .filter(|c| owner || !crate::library::mentions_hidden(c, &hidden))
        .map(|c| (c, latest_release(c, id)))
        .collect::<Vec<_>>();
    // Only an actual release observation can reorder the release facts in a brief.
    matches.sort_by_key(|(c, release)| {
        std::cmp::Reverse(
            release.unwrap_or(c)["at"]
                .as_str()
                .or_else(|| c["updated_at"].as_str())
                .unwrap_or_default(),
        )
    });
    matches
        .into_iter()
        .map(|(c, release)| {
            let mut row = json!({"id":c["id"],"state":c["state"],"version":c["version"]});
            if let Some(e) = release {
                row["revision"] = e["detail"]["revision"].clone();
                row["effect"] = release_effect(d, e, id);
            }
            row
        })
        .collect()
}

fn short(value: &Value) -> String {
    value.as_str().unwrap_or("").chars().take(500).collect()
}

fn safe(value: &Value, hidden: &BTreeSet<String>) -> String {
    if crate::library::mentions_hidden(value, hidden) {
        String::new()
    } else {
        short(value)
    }
}

fn first(rows: &[&Value], keys: &[&str], hidden: &BTreeSet<String>) -> String {
    rows.iter()
        .flat_map(|row| {
            keys.iter()
                .map(move |key| safe(&row["fields"][*key], hidden))
        })
        .find(|v| !v.trim().is_empty())
        .unwrap_or_default()
}

fn card(d: &Data, r: &Value, hidden: &BTreeSet<String>) -> Value {
    json!({"id":r["id"],"title":safe(&r["title"],hidden),"kind":r["kind"],"version":r["version"],
        "stale_note":crate::studio::note_stale(d,r),
        "summary":safe(&r["summary"],hidden),"owner":safe(&r["fields"]["Owner"],hidden),
        "audience":first(&[r],&["Roles","Audience"],hidden),"implementation":safe(&r["fields"]["Implementation"],hidden)})
}

fn source<'a>(d: &'a Data, c: &Value, key: &str) -> &'a Value {
    c[key]
        .as_str()
        .and_then(|id| d.records.get(id))
        .unwrap_or(&Value::Null)
}

fn group_key(d: &Data, c: &Value, hidden: &BTreeSet<String>) -> (String, String) {
    let decision = c["rule"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| c["record"].as_str().unwrap_or_default());
    let scope = first(
        &[source(d, c, "record"), source(d, c, "rule")],
        &["Scope", "Business area", "Route"],
        hidden,
    );
    (
        decision.to_owned(),
        if scope.is_empty() {
            d.status.scope.product.clone()
        } else {
            scope
        },
    )
}

fn evidence(d: &Data, id: &str, owner: bool, hidden: &BTreeSet<String>) -> Vec<Value> {
    let mut rows = crate::studio::reader_evidence(d, id, owner);
    rows.retain(|r| !crate::library::mentions_hidden(r, hidden));
    rows.sort_by_key(|r| match r["status"].as_str() {
        Some("failed" | "conflict") => 0,
        Some("passed") => 2,
        _ => 1,
    });
    rows
}

// A source match identifies a potential caller. Resolve it at read time to
// honor subsequent permission and source changes, even on old attempts.
fn callers(d: &Data, c: &Case, hidden: &BTreeSet<String>) -> Value {
    let changed = c
        .attempts
        .iter()
        .flat_map(|a| a.paths.iter().map(String::as_str))
        .collect::<BTreeSet<_>>();
    if changed.is_empty() {
        return json!({});
    }
    let inventory = d
        .inventory
        .files
        .iter()
        .filter(|f| changed.contains(f.path.as_str()))
        .map(|f| (f.path.as_str(), f.digest.as_str()))
        .collect::<BTreeMap<_, _>>();
    let mut callers: BTreeMap<String, (usize, Vec<Value>)> = BTreeMap::new();
    for (id, row) in &d.records {
        if !matches!(
            row["kind"].as_str(),
            Some("operation" | "feature" | "job" | "screen" | "endpoint")
        ) || hidden.contains(id)
            || !crate::studio::current(row)
        {
            continue;
        }
        let spans = row["fields"]["Source excerpts"]
            .as_str()
            .and_then(|s| serde_json::from_str::<Vec<Value>>(s).ok())
            .unwrap_or_default();
        let mut matches = BTreeMap::<&str, bool>::new();
        for span in spans
            .iter()
            .chain(row["evidence"].as_array().into_iter().flatten())
        {
            let Some(path) = span["path"].as_str().filter(|p| changed.contains(*p)) else {
                continue;
            };
            if crate::library::mentions_hidden(span, hidden) {
                continue;
            }
            let hash = span["sha256"].as_str().or_else(|| span["digest"].as_str());
            let current = hash.is_some() && hash == inventory.get(path).copied();
            *matches.entry(path).or_default() |= current;
        }
        for (path, current) in matches {
            let (total, rows) = callers.entry(path.to_owned()).or_default();
            *total += 1;
            if rows.len() < 24 {
                rows.push(json!({"id":id,"title":safe(&row["title"],hidden),"current":current}));
            }
        }
    }
    json!(
        callers
            .into_iter()
            .map(|(path, (total, rows))| (path, json!({"total":total,"items":rows})))
            .collect::<BTreeMap<_, _>>()
    )
}

fn investigation(d: &Data, c: &Value, hidden: &BTreeSet<String>, evidence: &[Value]) -> Value {
    let record = source(d, c, "record");
    let rule = source(d, c, "rule");
    let work = source(d, c, "work");
    let id = c["record"].as_str().unwrap_or_default();
    let owner = first(&[work, rule, record], &["Owner", "Assignee"], hidden);
    let actors = first(
        &[record, rule, work],
        &["Roles", "Affected actors", "Audience", "Actor"],
        hidden,
    );
    let impact = first(&[work, record, rule], &["Consequence", "Impact"], hidden);
    let gap = first(
        &[record, rule, work],
        &["Coverage gap", "Next verification", "Unknowns"],
        hidden,
    );
    let hold = if c["state"] == "held" {
        c["events"]
            .as_array()
            .into_iter()
            .flatten()
            .rev()
            .find(|e| e["action"] == "hold")
            .map(|e| safe(&e["detail"]["reason"], hidden))
    } else {
        None
    };
    let release = latest_release(c, id).map(|e| {
        json!({
            "effect":release_effect(d,e,id),"revision":e["detail"]["revision"],"action":e["action"]
        })
    });
    json!({"owner":owner,"actors":actors,"impact":impact,"gap":gap,"hold":hold,
        "scope":group_key(d,c,hidden).1,"release":release,
        "unverified":evidence.iter().filter(|r|r["status"]!="passed").count(),"total":evidence.len(),
        "failed":evidence.iter().filter(|r|r["status"]=="failed"||r["status"]=="conflict").count()})
}

// Readers and reporters can follow the outcome without receiving the
// proposed patch, scope, checks, replay payload or review credentials.
fn reader_case(c: &Case) -> Value {
    let events = c
        .events
        .iter()
        .map(|event| {
            let mut detail = json!({});
            for key in ["observation", "after", "revision", "passed", "placement"] {
                if let Some(value) = event.detail.get(key) {
                    detail[key] = value.clone();
                }
            }
            if matches!(
                event.action.as_str(),
                "comment" | "hold" | "reject" | "reopen" | "verify" | "accept"
            ) {
                detail["reason"] = event.detail["reason"].clone();
            }
            if event.action == "wording" {
                for key in ["rule", "decision", "version", "result_version"] {
                    detail[key] = event.detail[key].clone();
                }
            }
            json!({"actor":event.actor,"action":event.action,"at":event.at,"detail":detail})
        })
        .collect::<Vec<_>>();
    json!({"id":c.id,"version":c.version,"record":c.record,"rule":c.rule,"work":c.work,
        "placement":c.placement,"reports":c.reports,"reporter":c.reporter,"initial":c.initial,
        "updated_at":c.updated_at,"state":c.state,"events":events,"attempts":[],"intent":null,"extra":[]})
}

pub fn read(pool: &Store, scope: Scope, actor: Actor, q: Query) -> Result<Value> {
    pool.with(&scope, |d| {
        let owner=actor==Actor::Owner;
        let scoped=matches!(actor,Actor::Reader|Actor::Reporter);
        let hidden = if owner {BTreeSet::new()} else {crate::library::hidden_ids(d)};
        let show = |r:&Value| card(d,r,&hidden);
        let permitted = |r:&Value| visible_case(d,r,owner) && !crate::library::mentions_hidden(r,&hidden);
        let mut out=json!({"owner":owner,"reporting":reporting()&&actor!=Actor::Reader,"base":base(d),"inventory":d.status.fingerprint,
            "capture":capture_key(d)?,"scope":scope,"role":actor});
        if q.record.as_deref().is_some_and(|id| !visible(d,id,owner)||hidden.contains(id)) {
            return Err(Missing("Case unavailable."));
        }
        let mut filtered=rows(d).filter(|r|permitted(r)&&q.record.as_ref().is_none_or(|id| touches(d,r,id))).collect::<Vec<_>>();
        filtered.sort_by(|a,b|b["updated_at"].as_str().cmp(&a["updated_at"].as_str()));
        out["total"]=json!(filtered.len());
        if let (Some(record),Some(placement))=(&q.record,&q.placement) {
            // Duplicate selection must also cover matches beyond this page.
            out["matches"]=json!(filtered.iter()
                .filter(|r| r["record"]==*record && r["placement"]==*placement)
                .map(|r|json!({"id":r["id"],"version":r["version"],"state":r["state"],
                    "rule":r["rule"],"work":r["work"],"initial":r["initial"],"reports":r["reports"]}))
                .collect::<Vec<_>>());
        }
        // Group across the complete result before paging, keeping the most
        // recently active decision and the newest case in each group first.
        let mut indices=BTreeMap::new();
        let mut groups:Vec<Vec<&Value>>=vec![];
        for row in filtered {
            let pos=*indices.entry(group_key(d,row,&hidden)).or_insert_with(||{
                groups.push(vec![]);
                groups.len()-1
            });
            groups[pos].push(row);
        }
        let mut proofs=BTreeMap::new();
        let list=groups.iter().flat_map(|g|g.iter().map(move |r|(*r,g.len())))
            .skip(q.offset).take(24).map(|(r,count)|{
            let id=r["record"].as_str().unwrap_or_default();
            let record=d.records.get(id).map(show);
            let rule=d.records.get(r["rule"].as_str().unwrap_or_default()).map(show);
            let outcomes=proofs.entry(id).or_insert_with(||evidence(d,id,owner,&hidden));
            json!({"id":r["id"],"record":record,"rule":rule,"work":r["work"],"initial":r["initial"],
                "placement":r["placement"],"reports":r["reports"],"state":r["state"],"updated_at":r["updated_at"],
                "group_count":count,"investigation":investigation(d,r,&hidden,outcomes)})
        }).collect::<Vec<_>>();
        out["cases"]=json!(list);
        let related=q.record.as_deref().map(|id|linked(d,id));
        out["differences"]=json!(differences(d,&hidden).into_iter()
            .filter(|row|related.as_ref().is_none_or(|ids|row["record"].as_str().is_some_and(|id|ids.contains(id))))
            .collect::<Vec<_>>());
        let mut record=q.record.as_deref();
        if let Some(id)=&q.id {
            let row=d.private["cases"].get(id).filter(|r|permitted(r)).ok_or(Missing("Case unavailable."))?;
            if record.is_some_and(|s|!touches(d,row,s)) {return Err(Missing("Case unavailable."));}
            let c=Case::load(row)?;
            record=row["record"].as_str();
            let latest=c.attempts.last();
            let can_verify=c.reporter==Some(actor) && valid_stamp(d,actor,&c.id);
            out["can_verify"]=json!(can_verify);
            if can_verify && c.state=="deployed" && let Some(a)=latest {
                out["verification"]=json!({"candidate":a.digest,"revision":a.merged,"placement":c.placement});
            }
            out["approved"]=json!(!scoped&&latest.is_some_and(|a|approvals_valid(d,a)));
            out["changed"]=if scoped{json!([])}else{json!(c.intent.as_ref().map(|i|conflicts(d,i)).unwrap_or_default())};
            out["stale"]=if !scoped&&matches!(c.state.as_str(),"confirmed"|"candidate"|"blocked"|"review"|"handoff"){json!(stale(d,&c))}else{json!([])};
            if owner && matches!(c.state.as_str(),"confirmed"|"candidate"|"blocked") && out["stale"]==json!([]) {
                out["drafts"]=json!(crate::tasks::case_drafts(d,id));
            }
            out["policy"]=json!(d.records.get(&c.rule).map(show));
            out["work"]=json!(d.records.get(&c.work).map(show));
            if !scoped {out["callers"]=callers(d,&c,&hidden);}
            if let Some(event)=latest_release(row,&c.record){
                let effects=event["detail"]["affected_versions"].as_object().into_iter().flatten()
                    .map(|(id,_)|(id,release_effect(d,event,id))).collect::<BTreeMap<_,_>>();
                out["effects"]=json!(effects);
            }
            out["case"]=if scoped {reader_case(&c)}else{row.clone()};
        }
        if let Some(id)=record {
            let record=d.record(id)?;
            let links=linked(d,id);
            out["record"]=show(record);
            let mut options=links.iter().filter(|k|visible(d,k,owner)&&!hidden.contains(*k)).filter_map(|k|d.records.get(k))
                .filter(|r|crate::studio::active(r)).collect::<Vec<_>>();
            options.sort_by_key(|r|match r["kind"].as_str() {
                Some("todo"|"work")=>0,Some("business-rule"|"architecture-rule"|"decision")=>1,Some("test")=>2,_=>3
            });
            out["linked_total"]=json!(options.len());
            out["linked"]=json!(options.into_iter().take(150).map(show).collect::<Vec<_>>());
            let outcomes=proofs.entry(id).or_insert_with(||evidence(d,id,owner,&hidden));
            if let Some(cid)=&q.id {
                out["investigation"]=investigation(d,&d.private["cases"][cid],&hidden,outcomes);
                out["features"]=json!(links.iter().filter(|k|*k!=id&&visible(d,k,owner))
                    .filter(|k|d.records.get(*k).is_some_and(|v|v["kind"]=="feature"&&crate::studio::current(v)))
                    .collect::<Vec<_>>());
            }
            out["evidence"]=json!(outcomes.iter().take(80).collect::<Vec<_>>());
            if owner {
                let needle=q.q.to_lowercase();
                out["paths"]=json!(d.inventory.files.iter().filter(|f|f.path.to_lowercase().contains(&needle)).take(50).map(|f|&f.path).collect::<Vec<_>>());
                out["options"]=json!(d.records.iter().filter(|(key,r)|matches!(r["kind"].as_str(),Some("test"|"note"|"document"|"decision"|"business-rule"|"architecture-rule"|"component"|"feature"|"operation"|"diagram"|"shared-code"|"symbol"))
                    && (key.to_lowercase().contains(&needle)||short(&r["title"]).to_lowercase().contains(&needle))
                    && crate::studio::active(r)).take(50).map(|(_,r)|show(r)).collect::<Vec<_>>());
            }
        }
        Ok(out)
    })
}

/// Review items derived on every read, never stored: rules whose record says the
/// product differs from the rule page, and rules whose page wording has changed.
/// Each one leaves the inbox when its record or the rule page is corrected.
pub fn differences(d: &Data, hidden: &BTreeSet<String>) -> Vec<Value> {
    let updated = |r: &Value| r["history"][0]["at"].as_str().unwrap_or_default().to_owned();
    let mut rows = vec![];
    for (id, r) in &d.records {
        if r["kind"] != "business-rule" || hidden.contains(id) || !crate::studio::current(r) {
            continue;
        }
        let detail = r["fields"]["Where the product differs"].as_str().map(str::trim).filter(|s| !s.is_empty());
        let flagged = r["fields"]["Verification status"].as_str()
            .is_some_and(|s| s.to_lowercase().contains("product differs"));
        if detail.is_none() && !flagged {
            continue;
        }
        rows.push(json!({"id":format!("differs/{id}"),"kind":"differs","record":id,"title":r["title"],
            "rule":r["fields"]["Rule ID"],"source":r["fields"]["Canonical source"],"updated_at":updated(r),
            "sentence":match detail {
                Some(text) => format!("The product differs from the rule page. {text}"),
                None => "The product differs from the rule page. The record does not say where.".into(),
            }}));
    }
    for row in d.reference.iter().flat_map(|r| &r.drift) {
        let Some(r) = row["id"].as_str().and_then(|id| d.records.get(id)).filter(|_| !hidden.contains(row["id"].as_str().unwrap_or_default())) else {
            continue;
        };
        rows.push(json!({"id":format!("drift/{}",row["id"].as_str().unwrap_or_default()),"kind":"drift","record":row["id"],
            "title":r["title"],"rule":row["rule"],"source":row["source"],"updated_at":updated(r),
            "sentence":"The rule page has different wording from this rule. Choose which one is right.",
            "page_text":row["text"],"record_text":r["fields"]["Canonical text"]}));
    }
    rows.sort_by(|a, b| b["updated_at"].as_str().cmp(&a["updated_at"].as_str())
        .then_with(|| a["title"].as_str().cmp(&b["title"].as_str())));
    rows
}
