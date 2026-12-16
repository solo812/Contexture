//! The Atlas reader projects one attached product at a time. The index is
//! derived from the same locked read as its results and never stored in Git.
use crate::{
    model::{Scope, hash, safe_path},
    store::{
        Data, Result, Store,
        StoreError::{Conflict, Invalid, Missing},
    },
    studio,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

const PAGE: usize = 12;
type Counts = BTreeMap<String, usize>;
type Fields = BTreeMap<String, String>;

#[derive(Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub struct Query {
    section: String,
    id: Option<String>,
    q: String,
    filters: Fields,
    pins: Vec<String>,
    cursor: Option<String>,
}

#[derive(Serialize)]
struct Card<'a> {
    id: &'a str,
    kind: &'a str,
    key: &'a str,
    title: String,
    summary: String,
    area: String,
    actor: String,
    risk: String,
    status: String,
    owner: String,
    scope: String,
    rules: usize,
    components: usize,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    generated: bool,
    reason: String,
    expectation: Option<String>,
    requirement: Option<String>,
}

#[derive(Serialize)]
struct Span {
    path: String,
    #[serde(skip)]
    digest: String,
    line: u64,
    end: u64,
    status: &'static str,
    title: String,
    excerpt: String,
    usages: Vec<String>,
    total: usize,
}

#[derive(Serialize)]
struct Step {
    title: String,
    role: String,
    failure: String,
    deferred: bool,
    rules: Vec<String>,
    line: Option<u64>,
    span: Option<usize>,
}

#[derive(Serialize)]
struct Branch {
    id: String,
    title: String,
    route: String,
    placement: String,
    condition: String,
    result: String,
    steps: Vec<Step>,
    boundary: Option<Boundary>,
}

/// An authored comparison, never a run or a new rule. The amount uses integer
/// hundredths. Keep the two operators separate so equality stays observable.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Boundary {
    step: usize,
    digest: String,
    rule: String,
    version: u64,
    operand: String,
    decision: String,
    observed: String,
    limit: u64,
    unit: String,
    actor: String,
    exempt: Option<String>,
    matched: String,
    otherwise: String,
}

fn comparison(
    raw: &Value,
    steps: &[Step],
    spans: &[Span],
    records: &BTreeMap<&str, &Value>,
) -> Option<Boundary> {
    let b: Boundary = serde_json::from_value(raw.clone()).ok()?;
    let step = steps.get(b.step.checked_sub(1)?)?;
    let span = spans.get(step.span?)?;
    let rule = records.get(b.rule.as_str())?;
    if !step.rules.contains(&b.rule)
        || rule["kind"] != "business-rule"
        || rule["version"].as_u64() != Some(b.version)
        || span.status != "Current"
        || span.digest != b.digest
        || !(1..100_000_000).contains(&b.limit)
        || !matches!(b.decision.as_str(), ">" | ">=")
        || !matches!(b.observed.as_str(), ">" | ">=")
        || b.unit.len() > 12
        || !b
            .operand
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
        || [&b.actor, &b.matched, &b.otherwise, &b.operand, &b.unit]
            .into_iter()
            .chain(b.exempt.as_ref())
            .any(|v| v.trim().is_empty() || v.len() > 80)
    {
        return None;
    }
    // Require the actual mapped line. A similar operator on the previous
    // line or an unrelated condition elsewhere in the excerpt is insufficient.
    let offset = usize::try_from(step.line?.checked_sub(span.line)?).ok()?;
    let line = span.excerpt.lines().nth(offset)?;
    let needle = format!("{} {} {}", b.operand, b.observed, b.limit);
    let (before, after) = line.split_once(&needle)?;
    let continuation = |c: char| c.is_alphanumeric() || matches!(c, '_' | '.');
    if before.ends_with(continuation) || after.starts_with(continuation) {
        return None;
    }
    Some(b)
}

fn severity(status: &str) -> u8 {
    match status {
        "conflict" | "failed" => 0,
        "stale" => 1,
        "missing" => 2,
        "passed" => 4,
        _ => 3,
    }
}

fn text(v: &Value) -> &str {
    v.as_str().unwrap_or("").trim()
}
fn shorten(s: &str, limit: usize) -> String {
    if let Some((i, _)) = s.char_indices().nth(limit) {
        format!("{}…", &s[..i])
    } else {
        s.to_owned()
    }
}
fn field<'a>(r: &'a Value, keys: &[&str]) -> &'a str {
    keys.iter()
        .map(|k| text(&r["fields"][k]))
        .find(|s| !s.is_empty())
        .unwrap_or("")
}
fn items(r: &Value, name: &str) -> Vec<Value> {
    serde_json::from_str(field(r, &[name])).unwrap_or_default()
}
fn area(r: &Value) -> &str {
    field(r, &["Business area", "Area", "Related area", "Domain"])
}
fn actor(r: &Value) -> &str {
    field(r, &["Roles", "Actor", "Audience", "Role"])
}
fn risk(r: &Value) -> &str {
    field(r, &["Risk", "Discrepancy", "Coverage gap", "Severity"])
}
fn part(kind: &str) -> bool {
    matches!(kind, "component" | "symbol" | "shared-code")
}
fn rule(kind: &str) -> bool {
    matches!(kind, "business-rule" | "architecture-rule" | "agent-rule")
}

/// Literal text is matched before a single edit (including adjacent transposition).
fn near(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if !a.is_ascii() || !b.is_ascii() || a.len() < 4 || a.len().abs_diff(b.len()) > 1 {
        return false;
    }
    let i = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    if i == a.len().min(b.len()) {
        return true;
    }
    match a.len().cmp(&b.len()) {
        std::cmp::Ordering::Greater => a[i + 1..] == b[i..],
        std::cmp::Ordering::Less => a[i..] == b[i + 1..],
        std::cmp::Ordering::Equal => {
            a[i + 1..] == b[i + 1..]
                || (i + 1 < a.len()
                    && a[i] == b[i + 1]
                    && b[i] == a[i + 1]
                    && a[i + 2..] == b[i + 2..])
        }
    }
}

fn rank(r: &Value, q: &str) -> Option<(u8, &'static str)> {
    if q.is_empty() {
        return Some((0, ""));
    }
    if [text(&r["id"]), text(&r["key"])]
        .iter()
        .any(|s| s.eq_ignore_ascii_case(q))
    {
        return Some((0, "Exact ID"));
    }
    let title = text(&r["title"]).to_lowercase();
    if title == q {
        return Some((1, "Exact title"));
    }
    if field(r, &["Aliases"])
        .lines()
        .any(|v| v.trim().eq_ignore_ascii_case(q))
    {
        return Some((2, "Alias"));
    }
    if title.contains(q) {
        return Some((3, "Title"));
    }
    if text(&r["key"]).to_lowercase().contains(q) {
        return Some((4, "Partial ID"));
    }
    if field(r, &["Route", "Endpoints"]).to_lowercase().contains(q)
        || items(r, "Entry paths")
            .iter()
            .any(|p| text(&p["route"]).to_lowercase().contains(q))
    {
        return Some((5, "Route"));
    }
    if items(r, "Source excerpts").iter().any(|e| {
        safe_path(text(&e["path"]))
            && ["path", "symbol"]
                .iter()
                .any(|k| text(&e[k]).to_lowercase().contains(q))
    }) {
        return Some((5, "Source path or symbol"));
    }
    let mut body = format!("{} {} {} {}", title, area(r), actor(r), text(&r["summary"]));
    for name in [
        "Requirement",
        "Decision",
        "Condition",
        "Outcome",
        "Owner",
        "Scope",
        "Applies when",
        "Tags",
        "Why",
        "Aliases",
    ] {
        body.push(' ');
        body.push_str(field(r, &[name]));
    }
    let body = body.to_lowercase();
    if body.contains(q) {
        return Some((6, "Description or field"));
    }
    if q.split_whitespace().all(|w| body.contains(w)) {
        return Some((7, "All words"));
    }
    let words: Vec<_> = title.split(|c: char| !c.is_alphanumeric()).collect();
    q.split_whitespace()
        .all(|w| words.iter().any(|t| *t == w || near(w, t)))
        .then_some((8, "Similar spelling"))
}

// The portal, CLI and MCP share one ranking. The explorer adds aliases, partial
// IDs and near spellings for records that ranking does not find.
fn shared_ranking(rows: &BTreeMap<&str, &Value>, q: &str) -> BTreeMap<String, (u32, String)> {
    if q.is_empty() {
        return BTreeMap::new();
    }
    crate::search::search(rows.values().copied(), q, None, false, usize::MAX, 0)
        .into_iter()
        .filter_map(|hit| {
            let weight = (11000 - hit["rank"].as_i64()?).max(0) as u32;
            Some((hit["id"].as_str()?.to_owned(), (weight, hit["reason"].as_str()?.to_owned())))
        })
        .collect()
}
fn weight(shared: &BTreeMap<String, (u32, String)>, r: &Value, q: &str) -> Option<(u32, String)> {
    if let Some(found) = shared.get(text(&r["id"])) {
        return Some(found.clone());
    }
    rank(r, q).map(|(w, why)| {
        let w = match w {
            0 => 1000,
            2 => 1500,
            1 => 3000,
            4 => 3500,
            5 => 3600,
            3 => 4000,
            w => 11000 + u32::from(w),
        };
        (w, why.to_owned())
    })
}

struct Index<'a> {
    rows: BTreeMap<&'a str, &'a Value>,
    edges: BTreeMap<&'a str, BTreeSet<&'a str>>,
    owner: bool,
}

impl<'a> Index<'a> {
    fn new(records: &'a BTreeMap<String, Value>, owner: bool) -> Self {
        let rows: BTreeMap<_, _> = records
            .iter()
            .filter(|(_, r)| studio::active(r))
            .map(|(id, r)| (id.as_str(), r))
            .collect();
        let mut edges: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
        let mut inherited = vec![];
        let mut features = vec![];
        for (&id, &r) in &rows {
            if r["kind"] == "feature" {
                features.push((id, r));
            } else if field(r, &["Scope"]).starts_with("feature:") {
                let target = field(r, &["Scope"]);
                if rows.contains_key(target) {
                    edges.entry(id).or_default().insert(target);
                    edges.entry(target).or_default().insert(id);
                }
            } else if field(r, &["Scope"]).starts_with('@') {
                inherited.push((id, r));
            }
            for to in r["links"].as_array().into_iter().flatten().map(text) {
                if to != id && rows.contains_key(to) {
                    edges.entry(id).or_default().insert(to);
                    edges.entry(to).or_default().insert(id);
                }
            }
        }
        for (id, r) in inherited {
            for &(fid, f) in &features {
                if studio::applies(r, f) {
                    edges.entry(id).or_default().insert(fid);
                    edges.entry(fid).or_default().insert(id);
                }
            }
        }
        Self { rows, edges, owner }
    }
    fn around(&self, id: &str) -> impl Iterator<Item = &'a Value> + '_ {
        self.edges
            .get(id)
            .into_iter()
            .flatten()
            .map(|key| self.rows[key])
    }
    fn expectation(&self, r: &Value, component: &str) -> (Option<String>, Option<String>) {
        if component.is_empty() || r["kind"] != "feature" {
            return (None, None);
        }
        let expectations: Value =
            serde_json::from_str(field(r, &["Shared expectations"])).unwrap_or_default();
        let usage = &expectations[component];
        let target = text(&usage["rule"]);
        let rule = self
            .around(text(&r["id"]))
            .find(|row| row["id"] == target && row["kind"] == "business-rule");
        match rule {
            Some(r) => (
                Some(shorten(text(&usage["group"]), 100)),
                Some(shorten(text(&r["summary"]), 450)),
            ),
            None => (Some("Expectation unknown".into()), None),
        }
    }
    fn card(&self, r: &'a Value, component: &str, reason: &str) -> Card<'a> {
        let id = text(&r["id"]);
        let (expectation, requirement) = self.expectation(r, component);
        Card {
            id,
            kind: text(&r["kind"]),
            key: text(&r["key"]),
            title: shorten(text(&r["title"]), 180),
            summary: shorten(text(&r["summary"]), 350),
            area: shorten(area(r), 100),
            actor: shorten(actor(r), 100),
            risk: shorten(risk(r), 120),
            owner: shorten(field(r, &["Owner"]), 100),
            scope: shorten(field(r, &["Scope"]), 150),
            status: shorten(field(r, &["Review status", "Status", "Lifecycle"]), 70),
            rules: self.around(id).filter(|x| rule(text(&x["kind"]))).count(),
            components: self.around(id).filter(|x| part(text(&x["kind"]))).count(),
            generated: r["generated"] == true,
            reason: reason.to_owned(),
            expectation,
            requirement,
        }
    }
    fn trace(&self, d: &Data, r: &Value) -> (Vec<Span>, Vec<Branch>, bool) {
        let mut clips = items(r, "Source excerpts");
        if let Some(evidence) = r["evidence"].as_array() {
            clips.extend(evidence.iter().cloned());
        }
        let mut incomplete = clips.len() > 48;
        let mut spans = vec![];
        for clip in clips.iter().take(48) {
            let path = text(&clip["path"]);
            if !safe_path(path) {
                incomplete = true;
                continue;
            }
            let digest = clip["digest"]
                .as_str()
                .or(clip["sha256"].as_str())
                .unwrap_or("");
            let line = clip["start"]
                .as_u64()
                .or(clip["line"].as_u64())
                .unwrap_or(0);
            let end = clip["end"].as_u64().unwrap_or(line);
            let status = match d.inventory.files.iter().find(|f| f.path == path) {
                Some(f) if !digest.is_empty() && digest != f.digest => "Stale",
                Some(f) if !digest.is_empty() && f.digest == digest && line > 0 && end >= line => {
                    "Current"
                }
                _ => "Unverified",
            };
            let code = clip["code"]
                .as_str()
                .or(clip["quote"].as_str())
                .unwrap_or("");
            incomplete |= code.chars().count() > 4096;
            spans.push(Span {
                path: path.into(),
                digest: digest.into(),
                line,
                end,
                status,
                title: shorten(text(&clip["title"]), 160),
                excerpt: shorten(code, 4096),
                usages: vec![],
                total: 0,
            });
        }
        // An overlapping span is evidence of reuse, never of shared policy.
        if !spans.is_empty() {
            for (&id, other) in &self.rows {
                if id == text(&r["id"]) {
                    continue;
                }
                let other_clips = items(other, "Source excerpts");
                for span in &mut spans {
                    if span.line > 0
                        && other_clips.iter().any(|c| {
                            text(&c["path"]) == span.path
                                && c["start"]
                                    .as_u64()
                                    .or(c["line"].as_u64())
                                    .is_some_and(|start| {
                                        start > 0
                                            && start <= span.end
                                            && c["end"].as_u64().unwrap_or(start) >= span.line
                                    })
                        })
                    {
                        span.total += 1;
                        if span.usages.len() < 8 {
                            span.usages.push(id.into());
                        }
                    }
                }
            }
        }
        let raw = items(r, "Entry paths");
        incomplete |= raw.len() > 12 || (raw.is_empty() && !field(r, &["Entry paths"]).is_empty());
        let mut seen = BTreeSet::new();
        let mut branches = vec![];
        for path in raw.iter().take(12) {
            let id = text(&path["id"]);
            let Some(steps) = path["steps"].as_array() else {
                incomplete = true;
                continue;
            };
            if id.is_empty()
                || id.len() > 128
                || !seen.insert(id)
                || steps.is_empty()
                || steps.len() > 32
            {
                incomplete = true;
                continue;
            }
            let steps: Vec<_> = steps
                .iter()
                .map(|step| {
                    let line = step["line"].as_u64().unwrap_or(0);
                    let mut matches = spans.iter().enumerate().filter(|(_, s)| {
                        s.path == text(&step["path"])
                            && s.line > 0
                            && s.line <= line
                            && line <= s.end
                    });
                    let span = match matches.next() {
                        Some((i, first))
                            if matches.all(|(_, other)| {
                                first.digest == other.digest
                                    && first.line == other.line
                                    && first.end == other.end
                                    && first.excerpt == other.excerpt
                            }) =>
                        {
                            Some(i)
                        }
                        _ => None,
                    };
                    let rules = step["rules"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(text)
                        .filter(|&k| {
                            self.around(text(&r["id"]))
                                .any(|v| v["id"] == k && rule(text(&v["kind"])))
                        })
                        .take(8)
                        .map(str::to_owned)
                        .collect();
                    Step {
                        title: shorten(text(&step["title"]), 140),
                        role: shorten(text(&step["role"]), 80),
                        failure: shorten(text(&step["failure"]), 250),
                        deferred: step["async"] == true,
                        rules,
                        line: span.map(|_| line),
                        span,
                    }
                })
                .collect();
            let boundary = path
                .get("boundary")
                .and_then(|raw| comparison(raw, &steps, &spans, &self.rows));
            incomplete |= path.get("boundary").is_some() && boundary.is_none();
            branches.push(Branch {
                id: id.into(),
                title: shorten(text(&path["title"]), 160),
                route: shorten(text(&path["route"]), 180),
                placement: shorten(text(&path["placement"]), 120),
                condition: shorten(text(&path["condition"]), 350),
                result: shorten(text(&path["result"]), 350),
                steps,
                boundary,
            });
        }
        (spans, branches, incomplete)
    }
    fn detail(&self, d: &Data, id: &str) -> Result<Value> {
        let &r = self.rows.get(id).ok_or(Missing("record not found"))?;
        let (spans, branches, incomplete) = self.trace(d, r);
        let mut linked = vec![];
        let mut counts = Counts::new();
        for other in self.around(id) {
            let n = counts.entry(text(&other["kind"]).into()).or_default();
            *n += 1;
            if *n <= 8 && linked.len() < 64 {
                linked.push(self.card(other, "", ""));
            }
        }
        // Source overlap shows a potential caller. Carry only each caller's
        // own reviewed release, never the enclosing record's release.
        let targets: BTreeSet<_> = linked
            .iter()
            .map(|card| card.id)
            .chain(
                spans
                    .iter()
                    .flat_map(|s| s.usages.iter().map(String::as_str)),
            )
            .chain([id])
            .collect();
        let mut releases = BTreeMap::new();
        for target in targets {
            if let Some(status) = crate::cases::visible_related(d, target, self.owner)
                .into_iter()
                .find(|c| c["effect"].is_string())
            {
                releases.insert(
                    target,
                    json!({"effect":status["effect"],"revision":status["revision"]}),
                );
            }
        }
        let mut evidence = studio::reader_evidence(d, id, self.owner);
        evidence.retain(|v| self.rows.contains_key(text(&v["id"])));
        // Summarize the complete authorized set before bounding the preview.
        let mut outcome_counts = Counts::new();
        for row in &evidence {
            *outcome_counts
                .entry(text(&row["status"]).into())
                .or_default() += 1;
        }
        evidence.sort_by_key(|v| severity(text(&v["status"])));
        evidence.truncate(100);
        let history: Vec<_> = r["history"]
            .as_array()
            .into_iter()
            .flatten()
            .rev()
            .take(20)
            .map(|v| {
                json!({"at":shorten(text(&v["at"]),48),"actor":shorten(text(&v["actor"]),100),
                "reason":shorten(text(&v["reason"]),400),"field":shorten(text(&v["field"]),100)})
            })
            .collect();
        let mut fields = Fields::new();
        for name in [
            "Requirement",
            "Condition",
            "Outcome",
            "Exception",
            "Why",
            "Authority",
            "Decision",
            "Rationale",
            "Coverage gap",
            "Next verification",
            "Consequence",
            "Applicability",
            "Analysis",
            "Given",
            "When",
            "Question",
            "Answer",
        ] {
            let value = field(r, &[name]);
            if !value.is_empty() {
                fields.insert(name.into(), shorten(value, 1500));
            }
        }
        Ok(
            json!({"card":self.card(r,"",""),"summary":shorten(text(&r["summary"]),5000),
            "version":r["version"],"fields":fields,"linked":linked,"counts":counts,"history":history,
            "spans":spans,"branches":branches,"incomplete":incomplete,"releases":releases,
            "outcome_counts":outcome_counts,"outcomes":evidence}),
        )
    }
}

fn in_section(kind: &str, section: &str) -> bool {
    match section {
        "" | "features" => kind == "feature",
        "operations" => kind == "operation",
        "rules" => rule(kind) || kind == "decision",
        "work" => matches!(kind, "todo" | "work" | "idea" | "note" | "gap" | "design"),
        "shared" => part(kind),
        "search" | "pins" => true,
        _ => false,
    }
}

fn paginate(
    input: &Query,
    snapshot: &str,
    total: usize,
) -> Result<(usize, Option<String>, Option<String>)> {
    let page_key = |pos: usize| format!("{}.{}", pos, hash(format!("{snapshot}:{pos}")));
    let offset = if let Some(cursor) = &input.cursor {
        let pos = cursor
            .split_once('.')
            .and_then(|(n, _)| n.parse::<usize>().ok())
            .ok_or_else(|| Invalid("invalid page cursor".into()))?;
        if pos >= total || !pos.is_multiple_of(PAGE) || cursor != &page_key(pos) {
            return Err(Conflict(
                "These results have changed. Start again at the first page.",
            ));
        }
        pos
    } else {
        0
    };
    Ok((
        offset,
        (offset >= PAGE).then(|| page_key(offset - PAGE)),
        (offset + PAGE < total).then(|| page_key(offset + PAGE)),
    ))
}

pub fn explore(pool: &Store, scope: Scope, mut input: Query, owner: bool) -> Result<Value> {
    if input.id.as_ref().is_some_and(|i| i.len() > 310)
        || input.cursor.as_ref().is_some_and(|c| c.len() > 80)
        || input.q.len() > 512
        || input.pins.len() > 64
        || input.pins.iter().any(|s| s.len() > 310)
        || ![
            "",
            "operations",
            "features",
            "shared",
            "search",
            "pins",
            "rules",
            "work",
        ]
        .contains(&input.section.as_str())
        || input.filters.iter().any(|(k, v)| {
            ![
                "actor",
                "area",
                "risk",
                "component",
                "expectation",
                "kind",
                "linked",
            ]
            .contains(&k.as_str())
                || v.len() > 310
        })
    {
        return Err(Invalid("invalid explorer query".into()));
    }
    let cursor = input.cursor.take();
    let criteria = hash(serde_json::to_vec(&input)?);
    input.cursor = cursor;
    pool.with(&scope, |d| project(d, &input, owner, &criteria))
}

fn project(d: &Data, input: &Query, owner: bool, criteria: &str) -> Result<Value> {
    let scope = &d.status.scope;
    // Exclude hidden records and mentions before ranking or reverse indexing.
    // Keep the common case allocation-free when the whole handbook is visible.
    let hidden: BTreeSet<_> = d
        .records
        .iter()
        .filter(|(_, r)| !owner && !studio::readable(r))
        .map(|(k, _)| k.as_str())
        .collect();
    let sanitized;
    let records = if hidden.is_empty() {
        &d.records
    } else {
        let mentions = |s: &str| hidden.iter().any(|id| s.contains(*id));
        sanitized = d
            .records
            .iter()
            .filter(|(id, _)| !hidden.contains(id.as_str()))
            .map(|(id, original)| {
                let mut r = original.clone();
                for name in ["title", "summary"] {
                    if mentions(text(&r[name])) {
                        r[name] = json!("Restricted");
                    }
                }
                if let Some(links) = r["links"].as_array_mut() {
                    links.retain(|link| !hidden.contains(text(link)));
                }
                if let Some(fields) = r["fields"].as_object_mut() {
                    fields.retain(|_, v| !mentions(text(v)));
                }
                for k in ["history", "evidence"] {
                    if let Some(items) = r[k].as_array_mut() {
                        items.retain(|row| !mentions(&row.to_string()));
                    }
                }
                (id.clone(), r)
            })
            .collect();
        &sanitized
    };
    let ix = Index::new(records, owner);
    let rows: Vec<_> = ix.rows.values().collect();
    let capture = hash(serde_json::to_vec(&(&d.meta, &rows))?);
    let revision = shorten(text(&d.meta["revision"]), 120);
    let snapshot = hash(serde_json::to_vec(&(
        &scope,
        owner,
        &capture,
        &d.status.fingerprint,
        &criteria,
    ))?);
    let mut result = json!({"scope":scope,"revision":revision,"capture":capture,"inventory":d.status.fingerprint,
            "access":if owner {"owner"}else{"agent"}});
    if let Some(id) = input.id.as_deref() {
        result["detail"] = ix.detail(d, id)?;
        result["detail"]["cases"] = json!(
            crate::cases::visible_related(d, id, owner)
                .into_iter()
                .take(24)
                .collect::<Vec<_>>()
        );
        return Ok(result);
    }
    let filter = |name: &str| input.filters.get(name).map(String::as_str).unwrap_or("");
    let component = filter("component");
    if !component.is_empty()
        && !ix
            .rows
            .get(component)
            .is_some_and(|r| part(text(&r["kind"])))
    {
        return Err(Missing("record not found"));
    }
    let linked = filter("linked");
    if !linked.is_empty() {
        let r = ix.rows.get(linked).ok_or(Missing("record not found"))?;
        result["parent"] = json!(ix.card(r, "", ""));
    }
    let query = input.q.trim().to_lowercase();
    let shared = shared_ranking(&ix.rows, &query);
    // A feature search can begin with a rule key or a shared filename. Rank
    // each visible record once and expand only explicit one-hop mappings.
    let linked_matches: BTreeMap<_, _> =
        if !query.is_empty() && matches!(input.section.as_str(), "" | "features" | "operations") {
            ix.rows
                .iter()
                .filter_map(|(&id, r)| {
                    if !matches!(
                        text(&r["kind"]),
                        "business-rule"
                            | "architecture-rule"
                            | "agent-rule"
                            | "component"
                            | "symbol"
                            | "shared-code"
                            | "screen"
                            | "endpoint"
                            | "job"
                            | "test"
                    ) {
                        return None;
                    }
                    weight(&shared, r, &query).map(|found| (id, found))
                })
                .collect()
        } else {
            BTreeMap::new()
        };
    let mut totals = Counts::new();
    let mut hits = vec![];
    let mut facets: BTreeMap<&str, Counts> = BTreeMap::new();
    for (&id, &r) in &ix.rows {
        let kind = text(&r["kind"]);
        *totals.entry(kind.into()).or_default() += 1;
        if !in_section(kind, &input.section)
            || (input.section == "pins" && !input.pins.iter().any(|p| p == id))
            || (!linked.is_empty() && !ix.edges.get(linked).is_some_and(|set| set.contains(id)))
        {
            continue;
        }
        let direct = weight(&shared, r, &query);
        let indirect = ix
            .edges
            .get(id)
            .into_iter()
            .flatten()
            .filter_map(|key| {
                linked_matches
                    .get(key)
                    .map(|(w, why)| (w + 1, format!("{} · {}", key, why)))
            })
            .min();
        let Some((weight, reason)) = direct.into_iter().chain(indirect).min_by_key(|(w, _)| *w)
        else {
            continue;
        };
        let (expectation, _) = ix.expectation(r, component);
        let mut tags = vec![
            ("area", shorten(area(r), 100)),
            ("kind", kind.into()),
            ("risk", shorten(risk(r), 120)),
        ];
        if let Some(label) = expectation {
            tags.push(("expectation", label));
        }
        tags.extend(
            actor(r)
                .lines()
                .take(20)
                .map(|v| ("actor", shorten(v.trim(), 100))),
        );
        if kind == "feature" {
            tags.extend(
                ix.around(id)
                    .filter(|v| part(text(&v["kind"])))
                    .map(|v| ("component", text(&v["id"]).to_string())),
            );
        }
        tags.sort_unstable();
        tags.dedup();
        let missing: Vec<_> = input
            .filters
            .iter()
            .filter(|(name, value)| {
                name.as_str() != "linked"
                    && !value.is_empty()
                    && !tags.iter().any(|(k, v)| k == name && v == *value)
            })
            .map(|(name, _)| name.as_str())
            .collect();
        for (name, value) in tags {
            if !value.is_empty() && (missing.is_empty() || missing.as_slice() == [name]) {
                *facets.entry(name).or_default().entry(value).or_default() += 1;
            }
        }
        if missing.is_empty() {
            hits.push((weight, id, reason));
        }
    }
    hits.sort_unstable();
    let (offset, prev, next) = paginate(input, &snapshot, hits.len())?;
    let cards: Vec<_> = hits
        .iter()
        .skip(offset)
        .take(PAGE)
        .map(|(_, id, reason)| {
            let mut card = json!(ix.card(ix.rows[id], component, reason));
            if let Some(status) = crate::cases::visible_related(d, id, owner)
                .into_iter()
                .find(|s| s["effect"].is_string())
            {
                card["release"] = status["effect"].clone();
            }
            card
        })
        .collect();
    let mut limited = false;
    let options: BTreeMap<_, Vec<_>> = facets
        .into_iter()
        .map(|(name, counts)| {
            limited |= counts.len() > 100;
            (
                name,
                counts
                    .into_iter()
                    .take(100)
                    .map(|(v, n)| {
                        let label = if name == "component" {
                            shorten(text(&ix.rows[v.as_str()]["title"]), 120)
                        } else {
                            v.clone()
                        };
                        json!({"value":v,"label":label,"count":n})
                    })
                    .collect(),
            )
        })
        .collect();
    result["list"] = json!({"cards":cards,"facets":options,"facets_limited":limited,"totals":totals,
            "total":hits.len(),"offset":offset,"next":next,"prev":prev});
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn p02_literal_ids_outrank_titles_and_spellings() {
        let r = json!({"id":"business-rule:SV-011","key":"SV-011","title":"Issue a refund","fields":{"Aliases":"Reverse charge"}});
        assert_eq!(rank(&r, "sv-011").unwrap().0, 0);
        assert_eq!(rank(&r, "refnud").unwrap().0, 8);
        assert_eq!(rank(&r, "reverse charge").unwrap().0, 2);
        assert!(rank(&r, "refuncd").is_some());
        assert!(rank(&r, "refun").is_some());
        assert!(rank(&r, "refunzzz").is_none());
    }
    #[test]
    fn p02_cursor_bound_to_search_and_snapshot() {
        let mut q = Query::default();
        q.cursor = paginate(&q, "first", 18).unwrap().2;
        assert_eq!(paginate(&q, "first", 18).unwrap().0, 12);
        assert!(paginate(&q, "second", 18).is_err());
    }
}
