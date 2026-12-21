//! A versioned editing surface over the same native handbook records.
//! No client-supplied status, reviewer identity or run is an approval.
mod evidence;
pub(crate) mod guide;
use crate::{
    model::{Scope, hash},
    store::{
        Data, Result, Store,
        StoreError::{Conflict, Invalid},
        now,
    },
};
pub use evidence::{Run, evidence, for_reader as reader_evidence, ingest};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

const TYPES: &[&str] = &[
    "business-rule",
    "architecture-rule",
    "decision",
    "todo",
    "idea",
    "note",
    "agent-skill",
    "job",
    "agent-rule",
    "feature",
    "test",
    "document",
    "term",
];
const COMMON: &[&str] = &[
    "Title",
    "Owner",
    "Scope",
    "Tags",
    "Related records",
    "Relations",
    "Lifecycle",
];
fn body(kind: &str) -> &'static str {
    if matches!(kind, "business-rule" | "architecture-rule") {
        "Canonical text"
    } else if kind == "term" {
        "Definition"
    } else {
        "Description"
    }
}
fn fields(kind: &str) -> Vec<&'static str> {
    let typed: &[&str] = match kind {
        "business-rule" | "architecture-rule" => &[
            "Condition",
            "Rationale",
            "Authority",
            "Exception",
            "Affected paths",
            "Audience",
            "Implementation",
        ],
        "decision" => &[
            "Question",
            "Alternatives",
            "Rationale",
            "Date",
            "Rule version",
            "Successor",
        ],
        "todo" => &[
            "Type",
            "Impact",
            "Priority",
            "Answer",
            "Status",
            "Branch",
            "Verification",
            "Completion reason",
            "Checkpoints",
            "Next action",
        ],
        "idea" => &[
            "Problem",
            "Audience",
            "Category",
            "Effort",
            "Priority",
            "Parked reason",
        ],
        "note" => &[
            "Type",
            "Origin",
            "Revision",
            "Last verified",
            "Freshness",
            "Review action",
        ],
        "job" => &[
            "Schedule",
            "Time zone",
            "Enabled",
            "Provider",
            "External ID",
            "Model",
            "Effort",
            "Trigger",
            "Environment",
        ],
        "agent-skill" => &["Source path", "Trigger", "Revision", "Provider"],
        "agent-rule" => &[
            "Why",
            "Applies when",
            "Applies to",
            "Authority",
            "Load timing",
            "Exception",
            "Origin",
        ],
        "feature" => &["Business area", "Audience", "Risk", "Implementation"],
        "test" => &["Given", "When", "Criteria", "Audience", "Negative case"],
        "document" => &["Audience", "Blocks"],
        "term" => &["Aliases", "Avoid", "Code names", "Business area"],
        _ => &[],
    };
    COMMON
        .iter()
        .chain(typed)
        .copied()
        .chain([body(kind)])
        .collect()
}
fn key(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}
fn text(v: &Value) -> &str {
    v.as_str().unwrap_or_default()
}
fn field<'a>(row: &'a Value, k: &str) -> &'a str {
    text(&row["fields"][k])
}
fn links(row: &Value) -> impl Iterator<Item = &str> {
    row["links"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
}
// A guide scoped to one feature makes a claim about that feature even when
// the author did not repeat it in the list of related records.
fn reference_ids(row: &Value) -> impl Iterator<Item = &str> {
    let scope = field(row, "Scope");
    links(row).chain(
        (row["kind"] == "document"
            && scope.starts_with("feature:")
            && !links(row).any(|id| id == scope))
        .then_some(scope),
    )
}
pub fn active(r: &Value) -> bool {
    !matches!(field(r, "Lifecycle"), "Retired" | "Deleted")
}
fn is_rule(r: &Value) -> bool {
    matches!(
        r["kind"].as_str(),
        Some("business-rule" | "architecture-rule")
    )
}
pub(crate) fn current(r: &Value) -> bool {
    active(r) && field(r, "Lifecycle") != "Draft"
}
fn required(r: &Value, names: &[&str]) -> Result<()> {
    for name in names {
        if field(r, name).trim().is_empty() {
            return Err(Invalid(format!("{name} is required.")));
        }
    }
    Ok(())
}
fn area(r: &Value) -> &str {
    field(r, "Business area")
}
pub fn applies(r: &Value, target: &Value) -> bool {
    links(r).any(|i| target["id"] == i)
        || links(target).any(|i| r["id"] == i)
        || target["kind"] == "feature"
            && match field(r, "Scope") {
                "@product" => true,
                scope if scope.starts_with("@area:") => scope[6..] == *area(target),
                scope => target["id"] == scope,
            }
}
fn dependencies(d: &Data, r: &Value) -> BTreeMap<String, String> {
    reference_ids(r)
        .filter_map(|i| {
            d.records
                .get(i)
                .map(|t| (i.to_string(), hash(serde_json::to_vec(t).unwrap())))
        })
        .collect()
}
fn stale(d: &Data, r: &Value) -> bool {
    let stored = field(r, "Reference snapshot");
    let required = field(r, "Studio schema") == "1"
        && matches!(text(&r["kind"]), "test" | "document" | "decision");
    (required || !stored.is_empty())
        && serde_json::from_str::<BTreeMap<String, String>>(stored).ok() != Some(dependencies(d, r))
}
pub fn note_stale(d: &Data, r: &Value) -> bool {
    r["kind"] == "note"
        && (!active(r)
            || field(r, "Lifecycle") == "Draft"
            || !matches!(field(r, "Freshness"), "Current" | "current")
            || field(r, "Revision").is_empty()
            || d.meta["revision"] != field(r, "Revision"))
}

#[derive(Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Query {
    id: Option<String>,
    kind: String,
    q: String,
    offset: usize,
    target: Option<String>,
    status: String,
    level: String,
    archive: bool,
    options: bool,
}
fn summary(d: &Data, r: &Value) -> Value {
    json!({"id":r["id"],"kind":r["kind"],"title":r["title"],"owner":field(r,"Owner"),"scope":field(r,"Scope"),
        "audience":field(r,"Audience"),"state":field(r,"Lifecycle"),"status":field(r,"Status"),"version":r["version"],
        "stale":note_stale(d,r)||stale(d,r),"published":d.private["studio"]["guides"][text(&r["id"])]["enabled"]==true})
}
fn editable(r: &Value) -> bool {
    let kind = text(&r["kind"]);
    if !TYPES.contains(&kind)
        || r["title_field"] != "Title"
        || r["summary_field"] != body(kind)
        || !matches!(r["source"].as_str(), Some("Contexture" | "Repository"))
    {
        return false;
    }
    // Studio owns a typed record. A source record must expressly permit
    // editing all three shared fields before Studio can manage it.
    match r["fields"].get("Studio schema") {
        Some(schema) => schema == "1",
        None => ["Title", body(kind), "Related records"].iter().all(|f| {
            r["editable"]
                .as_array()
                .is_some_and(|a| a.iter().any(|v| v == *f))
        }),
    }
}

/// Studio displays excerpts inline. When a source has narrower permissions
/// than its record the whole detail is unavailable on this surface.
pub fn readable(r: &Value) -> bool {
    !["Access", "Source access"]
        .iter()
        .any(|k| field(r, k).trim().eq_ignore_ascii_case("owner"))
}

fn permitted(d: &Data, r: &Value, owner: bool) -> bool {
    owner
        || readable(r)
            && links(r)
                .chain([field(r, "Scope")])
                .all(|id| d.records.get(id).is_none_or(readable))
}

fn linked_details(d: &Data, record: &Value, owner: bool) -> Vec<Value> {
    links(record)
        .filter_map(|i| {
            d.records
                .get(i)
                .filter(|r| permitted(d, r, owner))
                .map(|r| {
                    let mut row = summary(d, r);
                    row["summary"] = r["summary"].clone();
                    if is_rule(r) || r["kind"] == "test" || r["kind"] == "feature" {
                        row["evidence"] = json!(evidence::for_reader(d, i, owner))
                    }
                    row
                })
        })
        .collect()
}

fn detail(d: &Data, id: &str, owner: bool) -> Result<Value> {
    let record = d.record(id)?;
    if !permitted(d, record, owner) {
        return Err(crate::store::StoreError::Missing("record not found"));
    }
    let linked = linked_details(d, record, owner);
    let runs = if record["kind"] == "test" {
        evidence::runs(d, record)
    } else {
        vec![]
    };
    let children: Vec<_> = d
        .records
        .values()
        .filter(|r| {
            permitted(d, r, owner)
                && r["id"] != id
                && active(r)
                && (links(r).any(|s| s == id) || r["kind"] == "feature" && applies(record, r))
        })
        .map(|r| summary(d, r))
        .collect();
    let notes = if record["kind"] == "note" {
        d.records
            .values()
            .filter(|r| {
                permitted(d, r, owner)
                    && r["kind"] == "note"
                    && active(r)
                    && field(r, "Scope") == field(record, "Scope")
            })
            .count()
    } else {
        0
    };
    let history = &d.private["studio"]["versions"][id];
    let restore:Vec<_>=history.as_object().into_iter().flatten().map(|(v,row)|json!({"version":v,"actor":row["actor"],"at":row["at"],"reason":row["reason"]})).collect();
    let reviews: Vec<_> = d.private["studio"]["reviews"][id]
        .as_array()
        .into_iter()
        .flatten()
        .map(|r| json!({"state":r["state"],"at":r["at"],"reason":r["reason"]}))
        .collect();
    let mut result = json!({"record":record,"editable":owner&&editable(record),"stale":note_stale(d,record)||stale(d,record),"note_count":notes,
        "linked":linked,"children":children,"evidence":evidence::for_reader(d,id,owner),"runs":runs,"restore":restore,"reviews":reviews,
        "cases":crate::cases::visible_related(d,id,owner),
        "publication":guide::published(d,id)});
    if !owner {
        // Previous revisions and private reviews can contain now restricted IDs.
        // Case summaries already carry a separate reader projection in visible_related.
        for name in ["restore", "reviews"] {
            result[name] = json!([])
        }
        result["record"]["history"] = json!([]);
        result["publication"] = Value::Null;
    }
    Ok(result)
}

pub async fn read(pool: &Store, scope: Scope, query: Query, owner: bool) -> Result<Value> {
    pool.with(&scope, |d| {
        if query.q.len() > 500 {
            return Err(Invalid("Shorten the search phrase.".into()));
        }
        let q = query.q.trim().to_lowercase();
        let mut output =
            json!({"revision":d.meta["revision"],"fingerprint":d.status.fingerprint,"scope":scope});
        if owner {
            output["base"] = d.handbook()["capture"].clone()
        }
        if let Some(id) = query.id {
            output["detail"] = detail(d, &id, owner)?;
            return Ok(output);
        }
        let target = query.target.as_deref().map(|id| d.record(id)).transpose()?;
        if target.is_some_and(|r| !permitted(d, r, owner)) {
            return Err(crate::store::StoreError::Missing("record not found"));
        }
        let coverage = query.kind == "test" && !query.options && !query.archive;
        let mut rows = Vec::new();
        let mut total = 0;
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        let mut rules = BTreeSet::new();
        let mut mapped = BTreeSet::new();
        let mut areas = BTreeSet::new();
        let mut overflow = BTreeMap::new();
        let mut add = |r: &Value, item: Option<&Value>| {
            if total >= query.offset && rows.len() < 40 {
                let mut row = summary(d, r);
                if let Some(c) = item {
                    row["outcome"] = c.clone()
                }
                rows.push(row)
            }
            total += 1;
        };
        for r in d.records.values() {
            if !permitted(d, r, owner) {
                continue;
            }
            if r["kind"] == "feature" && active(r) && !area(r).is_empty() {
                areas.insert(area(r));
            }
            if r["kind"] == "note" && active(r) {
                *overflow.entry(field(r, "Scope")).or_insert(0) += 1;
            }
            let related = target.is_none_or(|t| r["id"] == t["id"] || applies(r, t));
            if coverage && is_rule(r) && current(r) && related {
                rules.insert(text(&r["id"]).to_string());
            }
            if active(r) == query.archive
                || coverage && (!current(r) || target.is_some_and(|t| !current(t)))
                || !query.options && !TYPES.contains(&text(&r["kind"]))
                || !query.kind.is_empty() && r["kind"] != query.kind
                || !related
                    && !(coverage
                        && target.is_some_and(|t| {
                            t["kind"] == "feature"
                                && links(r)
                                    .filter_map(|id| d.records.get(id))
                                    .any(|rule| is_rule(rule) && current(rule) && applies(rule, t))
                        }))
            {
                continue;
            }
            let matches = q.is_empty()
                || ["id", "title"]
                    .iter()
                    .any(|k| text(&r[*k]).to_lowercase().contains(&q))
                || ["Owner", "Audience", "Scope", "Tags"]
                    .iter()
                    .any(|k| field(r, k).to_lowercase().contains(&q));
            if coverage {
                for c in evidence::scoped_outcomes(d, r, target) {
                    if !query.level.is_empty() && c["level"] != query.level {
                        continue;
                    }
                    if !matches && !text(&c["then"]).to_lowercase().contains(&q) {
                        continue;
                    }
                    if c["mapped"] == true
                        && c["status"] != "stale"
                        && let Some(rule) = c["rule"].as_str()
                    {
                        mapped.insert(rule.to_string());
                    }
                    *counts.entry(text(&c["status"]).to_string()).or_default() += 1;
                    if query.status.is_empty() || c["status"] == query.status {
                        add(r, Some(&c))
                    }
                }
            } else if matches {
                add(r, None)
            }
        }
        overflow.retain(|_, v| *v > 7);
        output["rows"] = json!(rows);
        output["total"] = json!(total);
        output["counts"] = json!(counts);
        output["rules"] = json!({"total":rules.len(),"mapped":rules.intersection(&mapped).count()});
        output["areas"] = json!(areas);
        output["overflow"] = json!(overflow);
        Ok(output)
    })
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    id: String,
    version: i64,
    base: String,
    request_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    case_id: Option<String>,
    action: String,
    reason: String,
    #[serde(default)]
    fields: BTreeMap<String, String>,
    restore: Option<i64>,
    release: Option<guide::Release>,
    confirm: Option<String>,
    decision: Option<String>,
    review_reason: Option<String>,
}

fn note_count(d: &Data, scope: &str) -> usize {
    d.records
        .values()
        .filter(|r| r["kind"] == "note" && active(r) && field(r, "Scope") == scope)
        .count()
}
pub(crate) fn validate(d: &Data, r: &Value, old: &Value) -> Result<()> {
    let kind = text(&r["kind"]);
    let scope = field(r, "Scope");
    required(r, &["Title", body(kind)])?;
    if field(r, "Title").len() > 300 || !matches!(field(r, "Lifecycle"), "Draft" | "Active") {
        return Err(Invalid(
            "Use a title under 300 characters and an active or draft lifecycle.".into(),
        ));
    }
    if !scope.is_empty()
        && scope != "@product"
        && field(old, "Scope") != scope
        && !(scope.starts_with("@area:")
            && d.records.values().any(|v| {
                v["kind"] == "feature" && active(v) && !area(v).is_empty() && area(v) == &scope[6..]
            }))
        && !d
            .records
            .get(scope)
            .is_some_and(|v| active(v) && v["kind"] == "feature" && v["id"] != r["id"])
    {
        return Err(Invalid(
            "Choose an existing area or feature for the scope.".into(),
        ));
    }
    let ids = links(r).collect::<Vec<_>>();
    if ids.len() > 100
        || ids.iter().collect::<BTreeSet<_>>().len() != ids.len()
        || ids
            .iter()
            .any(|i| r["id"] == **i || !d.records.get(*i).is_some_and(active))
    {
        return Err(Invalid(
            "Choose up to 100 distinct active links in this workspace.".into(),
        ));
    }
    let relations = crate::ontology::check_record(r, |i| d.records.get(i).is_some_and(active));
    if !relations.is_empty() {
        return Err(Invalid(format!("Check the relations: {}.", relations.join("; "))));
    }
    match kind {
        "note" => {
            required(
                r,
                &[
                    "Type",
                    "Origin",
                    "Revision",
                    "Last verified",
                    "Freshness",
                    "Scope",
                ],
            )?;
            if (old.is_null() || !active(old) || field(old, "Scope") != scope)
                && note_count(d, scope) >= 7
            {
                return Err(Conflict(
                    "Seven active notes already use this scope. Retire or consolidate one first.",
                ));
            }
        }
        "job" => {
            required(r, &["Schedule", "Time zone", "Enabled"])?;
            if !matches!(field(r, "Enabled"), "Yes" | "No")
                || field(r, "Provider").is_empty() != field(r, "External ID").is_empty()
                || ["Provider", "External ID"].iter().any(|k| {
                    let value = field(r, k);
                    !value.is_empty() && !crate::tasks::observations::valid(value)
                })
            {
                return Err(Invalid("Choose Yes or No and provide both provider and external ID, or leave both empty.".into()));
            }
        }
        "agent-skill" => {
            if !crate::model::safe_path(field(r, "Source path")) {
                return Err(Invalid("Enter a relative, non-secret source path.".into()));
            }
        }
        "decision" => required(
            r,
            &["Question", "Rationale", "Owner", "Date", "Alternatives"],
        )?,
        "business-rule" | "architecture-rule" => required(r, &["Rationale", "Authority"])?,
        "todo" if field(r, "Status") == "Done" => {
            required(r, &["Completion reason", "Verification"])?;
            if field(r, "Type") == "Question" {
                required(r, &["Answer"])?
            }
        }
        "test" => evidence::validate(d, r)?,
        "document" => guide::validate(d, r)?,
        _ => (),
    }
    Ok(())
}

fn blank(id: &str, kind: &str, key: &str) -> Value {
    json!({"id":id,"kind":kind,"key":key,"title":"","summary":"","fields":{},"source":"Contexture","row":0,"links":[],"editable":[],
        "title_field":"Title","summary_field":body(kind),"version":0,"history":[]})
}

fn prepare(d: &Data, c: &Change, old: &Value) -> Result<(Value, Option<Value>)> {
    let (kind, name) =
        c.id.split_once(':')
            .ok_or_else(|| Invalid("Choose a kind and stable key.".into()))?;
    if !TYPES.contains(&kind) || !key(name) {
        return Err(Invalid(
            "Use a valid type and a stable key of letters, digits, underscores or dashes.".into(),
        ));
    }
    if old.is_null()
        && (c.action != "save" || d.records.keys().any(|id| id.eq_ignore_ascii_case(&c.id)))
    {
        return Err(Conflict("Choose an unused record key."));
    }
    if !old.is_null() && !editable(old) {
        return Err(Conflict(
            "This record is managed by its original source. Edit it there.",
        ));
    }
    if c.action != "save" && !c.fields.is_empty()
        || c.action != "publish" && c.release.is_some()
        || c.action != "restore" && c.restore.is_some()
    {
        return Err(Invalid("Check the fields for this action.".into()));
    }
    let mut next = if old.is_null() {
        blank(&c.id, kind, name)
    } else {
        old.clone()
    };
    let mut promoted = None;
    if !active(old) && c.action != "restore" {
        return Err(Conflict("Restore this record first."));
    }
    match c.action.as_str() {
        "save" => {
            let allowed = fields(kind);
            for (k, v) in &c.fields {
                if !allowed.contains(&k.as_str()) || v.len() > 65536 {
                    return Err(Invalid(format!("Check the field or length of {k}.")));
                }
                next["fields"][k] = json!(v);
            }
            if !old.is_null()
                && field(old, "Lifecycle") != "Draft"
                && field(&next, "Lifecycle") == "Draft"
                && kind != "document"
            {
                return Err(Conflict(
                    "Retire an active record instead of deleting it as a draft.",
                ));
            }
        }
        "restore" => {
            let v = c
                .restore
                .ok_or_else(|| Invalid("Select a prior version.".into()))?;
            let saved = &d.private["studio"]["versions"][&c.id][v.to_string()];
            let book = d.captured(text(&saved["capture"]), true)?;
            let row = book["records"]
                .as_array()
                .into_iter()
                .flatten()
                .find(|r| r["id"] == c.id && r["version"] == v)
                .ok_or(Conflict("Previous version unavailable."))?;
            if !active(row) {
                return Err(Conflict("Choose a version before retirement."));
            }
            for name in fields(kind) {
                if let Some(value) = row["fields"].get(name) {
                    next["fields"][name] = value.clone();
                } else {
                    next["fields"].as_object_mut().unwrap().remove(name);
                }
            }
            if matches!(kind, "test" | "document" | "decision") {
                // Restore only the exact dependency versions reviewed by the author.
                let snapshot = field(row, "Reference snapshot");
                let references: BTreeMap<String, String> =
                    serde_json::from_str(snapshot).map_err(|_| {
                        Conflict("The selected version has no valid reference snapshot.")
                    })?;
                if reference_ids(row).count() != references.len()
                    || !reference_ids(row).all(|id| {
                        references.get(id).is_some_and(|v| {
                            v.len() == 64 && v.bytes().all(|b| b.is_ascii_hexdigit())
                        })
                    })
                {
                    return Err(Conflict(
                        "The selected version has an incomplete reference snapshot.",
                    ));
                }
                next["fields"]["Reference snapshot"] = json!(snapshot);
            }
        }
        "retire" => next["fields"]["Lifecycle"] = json!("Retired"),
        "delete" if field(old, "Lifecycle") == "Draft" => {
            next["fields"]["Lifecycle"] = json!("Deleted")
        }
        "promote" if kind == "idea" => {
            let todo = format!("todo:{name}");
            if !field(old, "Resulting work").is_empty()
                || d.records.keys().any(|k| k.eq_ignore_ascii_case(&todo))
            {
                return Err(Conflict(
                    "This enhancement has been promoted or its to-do key is already in use.",
                ));
            }
            next["fields"]["Resulting work"] = json!(todo);
            next["fields"]["Related records"] = json!(
                links(old)
                    .chain([todo.as_str()])
                    .collect::<Vec<_>>()
                    .join("\n")
            );
            let mut work = blank(&todo, "todo", name);
            work["title"] = old["title"].clone();
            work["summary"] = old["summary"].clone();
            work["fields"] = json!({"Title":work["title"],"Description":work["summary"],"Lifecycle":"Active","Studio schema":"1",
                "Owner":field(old,"Owner"),"Scope":field(old,"Scope"),"Priority":field(old,"Priority"),"Status":"Requested","Type":"Task","Related records":c.id});
            work["links"] = json!([c.id]);
            promoted = Some(work);
        }
        "publish" if kind == "document" => {
            guide::validate_publication(d, old, c.release.as_ref())?;
            return Ok((next, None));
        }
        "withdraw"
            if kind == "document" && d.private["studio"]["guides"][&c.id]["enabled"] == true =>
        {
            return Ok((next, None));
        }
        _ => {
            return Err(Invalid(
                "Choose an available action. Only a draft can be deleted.".into(),
            ));
        }
    }
    next["fields"]["Studio schema"] = json!("1");
    // Single-field edits must not bypass Studio's typed review.
    next["editable"] = json!([]);
    next["title"] = next["fields"]["Title"].clone();
    next["summary"] = next["fields"][body(kind)].clone();
    if is_rule(&next) && old.is_null() {
        next["fields"]["Canonical source"] = json!(format!("Contexture / {}", c.id))
    }
    let mut ids: Vec<_> = field(&next, "Related records")
        .lines()
        .map(str::trim)
        .filter(|i| !i.is_empty())
        .map(str::to_string)
        .collect();
    if kind == "idea"
        && !field(&next, "Resulting work").is_empty()
        && !ids.iter().any(|id| id == field(&next, "Resulting work"))
    {
        ids.push(field(&next, "Resulting work").into());
    }
    // Every typed relation is also a link, so untyped readers still see it.
    for row in crate::ontology::parse(field(&next, "Relations")).0 {
        if !ids.contains(&row.target) {
            ids.push(row.target);
        }
    }
    next["fields"]["Related records"] = json!(ids.join("\n"));
    next["links"] = json!(ids);
    if matches!(c.action.as_str(), "save" | "restore") {
        if next["fields"].get("Lifecycle").is_none() {
            next["fields"]["Lifecycle"] = json!("Active");
        }
        validate(d, &next, old)?;
        if c.action == "save" && matches!(kind, "test" | "document" | "decision") {
            let snapshot = serde_json::to_string(&dependencies(d, &next))?;
            next["fields"]["Reference snapshot"] = json!(snapshot)
        }
    }
    if old == &next {
        return Err(Invalid("Change a field before reviewing.".into()));
    }
    Ok((next, promoted))
}

fn revision(d: &mut Data, c: &Change, mut next: Value, at: &str, actor: &str) {
    let id = text(&next["id"]).to_owned();
    let old = &d.records.get(&id).cloned().unwrap_or_default();
    let version = old["version"].as_i64().unwrap_or_default();
    if version > 0 && active(old) {
        d.private["studio"]["versions"][&id][version.to_string()] = json!({"capture":c.base,"at":old["history"][0]["at"],"actor":old["history"][0]["actor"],"reason":old["history"][0]["reason"]});
    }
    next["version"] = json!(version + 1);
    let mut history = old["history"].as_array().cloned().unwrap_or_default();
    let changes = diff(old, &next);
    for change in changes.iter().rev() {
        history.insert(0,json!({"field":change["field"],"previous":change["before"],"value":change["after"],"version":version+1,"actor":actor,"at":at,"reason":c.reason,"action":c.action}));
    }
    next["history"] = json!(history);
    d.records.insert(id, next);
}
fn diff(old: &Value, next: &Value) -> Vec<Value> {
    let keys = |r: &Value| {
        r["fields"]
            .as_object()
            .into_iter()
            .flat_map(|o| o.keys().cloned())
            .collect::<BTreeSet<_>>()
    };
    keys(old)
        .union(&keys(next))
        .filter_map(|k| {
            let (before, after) = (field(old, k), field(next, k));
            (before != after).then(|| json!({"field":k,"before":before,"after":after}))
        })
        .collect()
}

pub async fn write(pool: &Store, scope: Scope, mut c: Change) -> Result<Value> {
    pool.with(&scope,|d|{
        if !key(&c.request_id) || c.reason.trim().is_empty() || c.reason.len()>2000 || c.id.len()>150{
            return Err(Invalid("Provide a record, unique request key and reason under 2000 characters.".into()))
        }
        let request=hash(serde_json::to_vec(&(&scope,&c))?);
        let prior=&d.private["studio"]["receipts"][&c.request_id];
        if !prior.is_null(){
            if prior["request"]!=request{return Err(Conflict("Request key was used for another decision."))}
            return Ok(prior["response"].clone())
        }
        if let Some(id) = &c.case_id {
            if c.action != "save" || id.trim().is_empty() {
                return Err(Invalid("Link a wording review to a saved rule change.".into()));
            }
            crate::cases::validate_wording(d,id,&c.id)?;
        }
        let old=d.records.get(&c.id).cloned().unwrap_or_default();
        if old["version"].as_i64().unwrap_or_default()!=c.version || d.handbook()["capture"]!=c.base{
            return Err(Conflict("The product guide changed. Compare your edits with the latest version."))
        }
        let decision=c.decision.take().unwrap_or_default();
        let review_reason=c.review_reason.take().unwrap_or_default();
        let confirm=c.confirm.take();
        let (next,work)=prepare(d,&c,&old)?;
        // The preview binds the source, the entire authorized snapshot (including
        // backlinks), run receipts, case version and current guide generation.
        let case_version=c.case_id.as_ref().map(|id| &d.private["cases"][id]["version"]);
        let digest=hash(serde_json::to_vec(&(&scope,&c,&next,&work,&d.status.fingerprint,&d.private["studio"]["runs"],&d.private["studio"]["guides"][&c.id],case_version))?);
        let clock=jiff::Timestamp::now();
        let Some(confirmation)=confirm else {
            if !decision.is_empty(){return Err(Invalid("Review this exact change first.".into()))}
            let affected:Vec<_>=d.records.values().filter(|r|r["id"]!=c.id && (applies(&next,r)||applies(&old,r))).map(|r|summary(d,r)).collect();
            let expires=clock.as_second()+900;
            let previews=&mut d.private["studio"]["previews"];
            if let Some(entries)=previews.as_object_mut(){
                entries.retain(|_,v|v["expires"].as_i64().is_some_and(|t|t>clock.as_second()));
                if entries.len()>500{return Err(Conflict("Finish a review or wait for an earlier preview to expire."))}
            }
            if !previews[&c.request_id].is_null() && previews[&c.request_id]["digest"]!=digest{
                return Err(Conflict("Create a fresh request for this changed preview."))
            }
            previews[&c.request_id]=json!({"expires":expires,"digest":digest});
            return Ok(json!({"id":c.id,"preview":digest,"expires":expires,"changes":diff(&old,&next),
                "affected":affected,"work":work,"release":c.release,"reason":c.reason,
                "evidence":evidence(d,&c.id),"publication":guide::published(d,&c.id)}))
        };
        let preview=&d.private["studio"]["previews"][&c.request_id];
        if confirmation!=digest || preview["digest"]!=digest ||
            preview["expires"].as_i64().is_none_or(|v|v<=clock.as_second()){
            return Err(Conflict("Preview expired or its evidence changed. Review the updated change."))
        }
        if !matches!(decision.as_str(),"accept"|"reject"|"defer") || review_reason.len()>2000 ||
            (decision!="accept" && review_reason.trim().is_empty()){
            return Err(Invalid("Confirm this change, or provide a reason to reject or defer it.".into()))
        }
        let at=clock.to_string();
        let actor="Local owner";
        if decision=="accept"{
            match c.action.as_str(){
                "publish"|"withdraw"=>guide::record(d,&old,&c),
                _=>{
                    d.archive()?;
                    if c.action=="restore"{d.suppress_triggers=true;}
                    if next["kind"]=="document" && !active(&next) && d.private["studio"]["guides"][&c.id]["enabled"]==true{
                        guide::record(d,&old,&c)
                    }
                    revision(d,&c,next,&at,actor);
                    if let Some(todo)=work{revision(d,&c,todo,&at,actor)}
                    guide::suspend_changed(d);
                }
            }
        }
        let mut reviews=d.private["studio"]["reviews"][&c.id].as_array().cloned().unwrap_or_default();
        reviews.push(json!({"actor":actor,"at":at,"digest":digest,"state":decision,"reason":if review_reason.is_empty(){&c.reason}else{&review_reason},"change":c}));
        if let Some(id) = &c.case_id {
            crate::cases::record_wording(d,id,&c.id,c.version,&decision,&digest,&at)?;
        }
        d.private["studio"]["reviews"][&c.id]=json!(reviews);
        let result=json!({"id":c.id,"version":d.records.get(&c.id).map(|r|&r["version"]),"decision":decision,"at":at});
        d.private["studio"]["receipts"][&c.request_id]=json!({"request":request,"response":result});
        if let Some(entries)=d.private["studio"]["previews"].as_object_mut(){entries.remove(&c.request_id);}
        Ok(result)
    })
}
