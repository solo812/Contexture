use rmcp::schemars;

use std::collections::{BTreeMap, BTreeSet};

use crate::store::{Data, Store, now};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    model::{Scope, hash},
    store::{Result, StoreError},
};

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    id: String,
    kind: String,
    key: String,
    title: String,
    summary: String,
    fields: BTreeMap<String, String>,
    source: String,
    row: u32,
    links: Vec<String>,
    editable: Vec<String>,
    title_field: Option<String>,
    summary_field: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Import {
    source: String,
    revision: String,
    records: Vec<Entry>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Edit {
    id: String,
    version: i64,
    field: String,
    value: String,
    reason: String,
}

use StoreError::{Conflict, Invalid, Missing};
pub async fn import(pool: &Store, scope: Scope, input: Import) -> Result<Value> {
    let ids: BTreeSet<_> = input.records.iter().map(|r| &r.id).collect();
    if ids.len() != input.records.len()
        || ids.is_empty()
        || ids.len() > 20000
        || input.records.iter().any(|r| {
            r.id.is_empty()
                || r.title.is_empty()
                || r.links.iter().any(|id| !ids.contains(id))
                || r.editable.iter().any(|f| !r.fields.contains_key(f))
        })
    {
        return Err(StoreError::Invalid(
            "invalid record identity, field or relation in import".into(),
        ));
    }

    pool.with(&scope, |d| {
        let digest = hash(serde_json::to_vec(&input)?);
        if d.meta["import"] == digest {
            return Ok(json!({"records":ids.len(),"unchanged":true}));
        }
        let mut updates = vec![];
        for r in &input.records {
            let mut next = serde_json::to_value(r)?;
            if let Some(old) = d.records.get(&r.id) {
                let mut prior = old.clone();
                for k in ["version", "history"] {
                    prior.as_object_mut().unwrap().remove(k);
                }
                if prior == next {
                    continue;
                }
                if r.kind == "business-rule"
                    || old["history"].as_array().is_some_and(|v| !v.is_empty())
                    || old.get("evidence").is_some()
                {
                    return Err(Conflict(
                        "review rules and owner edits individually before replacing this record",
                    ));
                }
                next["version"] = json!(old["version"].as_i64().unwrap_or(0) + 1);
            } else {
                if r.kind == "business-rule" {
                    return Err(Conflict(
                        "create each new business rule through owner review",
                    ));
                }
                next["version"] = json!(1);
            }
            next["history"] = json!([]);
            updates.push((r.id.clone(), next));
        }
        d.archive()?;
        d.records.extend(updates);
        d.meta["import"] = json!(digest);
        d.meta["source"] = json!(input.source);
        d.meta["revision"] = json!(input.revision);
        Ok(json!({"records":ids.len(),"digest":digest}))
    })
}
pub async fn read(pool: &Store, scope: Scope, owner: bool) -> Result<Value> {
    pool.with(&scope, |d| visible_snapshot(d, None, owner))
}

// Workbook comparison drafts use Status values such as "Draft · Approved".
// Their workbook status does not authorize local guidance.
pub(crate) fn active_instruction(r: &Value) -> bool {
    crate::studio::current(r)
        && ["Lifecycle", "Status", "Review status"].iter().all(|k| {
            let status = r["fields"][*k]
                .as_str()
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            !matches!(
                status.split('·').next().unwrap_or_default().trim(),
                "draft" | "pending review" | "retired" | "deleted"
            )
        })
}

fn reader_allowed(r: &Value) -> bool {
    crate::studio::readable(r) && (r["kind"] != "agent-rule" || active_instruction(r))
}

pub(crate) fn hidden_ids(d: &Data) -> BTreeSet<String> {
    d.records
        .iter()
        .filter(|(_, r)| !reader_allowed(r))
        .map(|(id, _)| id.clone())
        .collect()
}

fn contains_id(text: &str, hidden: &BTreeSet<String>) -> bool {
    if hidden.is_empty() || !text.contains(':') {
        return false;
    }
    let lower = text.to_ascii_lowercase();
    hidden
        .iter()
        .any(|id| lower.contains(&id.to_ascii_lowercase()))
}

// Check fields, nested evidence and serialized JSON (including escaped IDs).
// Both object keys and values can be record references.
pub(crate) fn mentions_hidden(v: &Value, hidden: &BTreeSet<String>) -> bool {
    if hidden.is_empty() {
        return false;
    }
    match v {
        Value::String(s) => {
            contains_id(s, hidden)
                || (s.contains("\\u")
                    && serde_json::from_str::<Value>(s)
                        .is_ok_and(|inner| mentions_hidden(&inner, hidden)))
        }
        Value::Array(items) => items.iter().any(|item| mentions_hidden(item, hidden)),
        Value::Object(map) => map
            .iter()
            .any(|(k, v)| contains_id(k, hidden) || mentions_hidden(v, hidden)),
        _ => false,
    }
}

// Reapply today's restrictions even to archived records. Preserve independently
// safe entries, dropping an entire evidence item or change when it cites a
// private ID. We can't safely rewrite a quote, an assertion or an old decision.
pub(crate) fn reader_copy(d: &Data, mut book: Value) -> Result<Value> {
    let mut hidden = hidden_ids(d);
    let records = book["records"]
        .as_array_mut()
        .ok_or(Missing("no records"))?;
    for row in records.iter() {
        if let Some(id) = row["id"].as_str()
            && (!reader_allowed(row) || !d.records.contains_key(id))
        {
            hidden.insert(id.to_owned());
        }
    }
    if !hidden.is_empty() {
        records.retain(|r| r["id"].as_str().is_some_and(|id| !hidden.contains(id)));
        for row in records {
            let fields = row.as_object_mut().ok_or(Missing("invalid record"))?;
            fields.retain(|name, value| {
                if contains_id(name, &hidden) {
                    return false;
                }
                match value {
                    Value::Array(items) => items.retain(|item| !mentions_hidden(item, &hidden)),
                    Value::Object(map) if name == "fields" => {
                        if let Some(raw) = map.get_mut("Behavior scenarios")
                            && mentions_hidden(raw, &hidden)
                            && let Some(mut items) = raw
                                .as_str()
                                .and_then(|s| serde_json::from_str::<Vec<Value>>(s).ok())
                        {
                            items.retain(|item| !mentions_hidden(item, &hidden));
                            *raw = json!(Value::Array(items).to_string());
                        }
                        if let Some(raw) = map.get_mut("Related records")
                            && let Some(text) = raw.as_str()
                            && contains_id(text, &hidden)
                        {
                            *raw = json!(
                                text.lines()
                                    .filter(|line| !contains_id(line, &hidden))
                                    .collect::<Vec<_>>()
                                    .join("\n")
                            );
                        }
                        map.retain(|k, v| !contains_id(k, &hidden) && !mentions_hidden(v, &hidden));
                    }
                    _ if name != "id" && mentions_hidden(value, &hidden) => {
                        if matches!(name.as_str(), "title" | "summary" | "source") {
                            *value = json!("");
                        } else {
                            return false;
                        }
                    }
                    _ => (),
                }
                true
            });
        }
        for name in ["source", "revision"] {
            if mentions_hidden(&book[name], &hidden) {
                book[name] = json!("");
            }
        }
    }
    book["capture"] = json!(d.capture_id(&book, false));
    Ok(book)
}

fn visible_snapshot(d: &Data, digest: Option<&str>, owner: bool) -> Result<Value> {
    let current = if owner {
        d.handbook()
    } else {
        reader_copy(d, d.handbook())?
    };
    let Some(id) = digest.filter(|id| current["capture"] != *id) else {
        return Ok(current);
    };
    let archived = d.captured(id, owner)?;
    if owner {
        return Ok(archived);
    }
    let mut copy = reader_copy(d, archived)?;
    // Preserve the archive address even if today's permissions hide more fields.
    copy["capture"] = json!(id);
    Ok(copy)
}

pub async fn capture(pool: &Store, scope: Scope, digest: String, owner: bool) -> Result<Value> {
    pool.with(&scope, |d| visible_snapshot(d, Some(&digest), owner))
}

pub async fn edit(pool: &Store, scope: Scope, input: Edit) -> Result<Value> {
    pool.with(&scope, |d| {
        generated_rule(d.record(&input.id)?)?;
        if input.field == "Locked" {
            return Err(Invalid("use Lock or Unlock on the rule".into()));
        }
        if d.rule_locked(d.record(&input.id)?) || input.field == "Protected paths" {
            return Err(Conflict("Open the locked rule to review changes."));
        }
        if matches!(
            input.field.as_str(),
            "Candidate decisions" | "Rule mapping status"
        ) {
            return Err(Invalid("use rule review".into()));
        }
        apply_edit(d, input)
    })
}
// Agent memory is an optional field on product records. It cannot replace
// a source-owned title or requirement.
pub(crate) fn protected(record: &Value) -> bool {
    record["kind"] == "business-rule"
        && record["fields"]["Protected paths"].as_str().is_some_and(|paths| !paths.trim().is_empty())
}

pub(crate) fn can_edit(record: &Value, field: &str) -> bool {
    if record["fields"].get("Studio schema").is_some() {
        return false;
    }
    if field == "Agent context" {
        return matches!(
            record["kind"].as_str(),
            Some(
                "feature"
                    | "operation"
                    | "screen"
                    | "business-rule"
                    | "architecture-rule"
                    | "note"
                    | "start"
            )
        ) && record["title_field"] != field
            && record["summary_field"] != field;
    }
    record["editable"]
        .as_array()
        .is_some_and(|v| v.contains(&json!(field)))
}

fn apply_edit(d: &mut Data, input: Edit) -> Result<Value> {
    let old = d.record(&input.id)?;
    let version = old["version"].as_i64().ok_or(Conflict("missing version"))?;
    let mut raw = old.clone();
    let mut history = raw["history"].as_array().cloned().unwrap_or_default();
    let data = raw.as_object_mut().unwrap();
    for name in ["history", "version", "evidence", "feature", "managed", "generated"] {
        data.remove(name);
    }
    if input.reason.trim().is_empty() || input.reason.len() > 6000 || input.value.len() > 65536 {
        return Err(StoreError::Invalid(
            "provide an edit reason and a value within the size limit".into(),
        ));
    }

    if version != input.version {
        return Err(StoreError::Conflict(
            "record changed; reload and review the latest version",
        ));
    }
    let mut record: Entry = serde_json::from_value(raw)?;
    if !can_edit(old, &input.field) {
        return Err(StoreError::Invalid(
            "this field is owned by its source".into(),
        ));
    }
    if let Some(prefix) = match input.field.as_str() {
        "Process flow" => Some("flowchart"),
        "Request and response" => Some("sequenceDiagram"),
        _ => None,
    } {
        if !input.value.trim_start().starts_with(prefix) || input.value.len() > 30000 {
            return Err(StoreError::Invalid(format!(
                "expected Mermaid {prefix} under 30000 characters"
            )));
        }
    }
    if input.field == "Related records" {
        let links: Vec<String> = input
            .value
            .lines()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect();
        let resolved = links
            .iter()
            .filter(|id| d.records.contains_key(*id))
            .collect::<BTreeSet<_>>()
            .len();
        if links.len() > 100 || links.contains(&input.id) || resolved as usize != links.len() {
            return Err(StoreError::Invalid(
                "choose up to 100 distinct related records from this workspace".into(),
            ));
        }
        record.links = links;
    }
    if input.field == "Relations" {
        // Each typed relation is also an ordinary link for untyped readers.
        let mut probe = old.clone();
        probe["fields"]["Relations"] = json!(input.value);
        for row in crate::ontology::parse(&input.value).0 {
            if !record.links.contains(&row.target) {
                record.links.push(row.target);
            }
        }
        probe["links"] = json!(record.links);
        let errors = crate::ontology::check_record(&probe, |id| d.records.contains_key(id));
        if !errors.is_empty() || record.links.len() > 100 {
            return Err(StoreError::Invalid(format!("check the relations: {}", errors.join("; "))));
        }
        record.fields.insert("Related records".into(), record.links.join("\n"));
    }
    if record.title_field.as_ref() == Some(&input.field) {
        if input.value.trim().is_empty() {
            return Err(StoreError::Invalid("a title is required".into()));
        }
        record.title.clone_from(&input.value);
    }
    if record.summary_field.as_ref() == Some(&input.field) {
        record.summary.clone_from(&input.value);
    }
    let previous = record
        .fields
        .insert(input.field.clone(), input.value.clone())
        .unwrap_or_default();
    if previous == input.value {
        return Ok(json!({"version":version}));
    }

    if record.kind == "business-rule" && record.summary.trim().is_empty() {
        return Err(Invalid("rule text required".into()));
    }
    if input.field == "Agent context" && !record.editable.contains(&input.field) {
        record.editable.push(input.field.clone());
    }
    let mut next = d.record(&input.id)?.clone();
    next.as_object_mut()
        .unwrap()
        .extend(serde_json::to_value(&record)?.as_object().unwrap().clone());
    next["version"] = json!(version + 1);
    history.insert(0,json!({"field":input.field,"previous":previous,"value":input.value,"reason":input.reason,"actor":"Local owner","at":now()}));
    next["history"] = json!(history);
    d.archive()?;
    d.records.insert(input.id, next);
    Ok(json!({"version":version+1}))
}
#[derive(Default, Deserialize, Serialize, schemars::JsonSchema)]
#[serde(default, deny_unknown_fields)]
pub struct Lookup {
    /// Exact stable record ID, e.g. business-rule:example-key.
    pub id: Option<String>,
    /// Immutable import digest. Search its scoped records or read an exact record, brief or excerpt.
    pub capture: Option<String>,
    /// Search by a phrase, ID, source path or symbol.
    pub query: Option<String>,
    /// Optional record kind for search.
    pub kind: Option<String>,
    /// Return guidance for this exact workbook trigger, plus Every request.
    pub trigger: Option<String>,
    /// Include related work, questions and gaps when explicitly requested.
    pub include_work: bool,
    /// Compact outcome, mapped rules and open discrepancies, without source excerpts.
    pub brief: bool,
    /// Current advisory packet for understand, investigate or plan. Requires an exact ID.
    pub objective: Option<String>,
    /// Optional owner-confirmed incident to bind to the plan.
    pub case_id: Option<String>,
    #[serde(skip)]
    pub owner: bool,
    /// Retrieve a single numbered captured excerpt by zero-based index.
    pub excerpt: Option<usize>,
    /// Return scenario obligations and current Studio outcomes applicable to the record or target.
    /// Studio rows include criterion, status and mapped. Filter with level and state.
    /// Historical captures include only obligations recorded in the snapshot.
    pub tests: bool,
    pub search_source: bool,
    /// With id and brief, filter evidence anchors by path, symbol or caption.
    pub anchor_query: Option<String>,
    pub state: Option<String>,
    pub level: Option<String>,
    pub target: Option<String>,
    pub offset: usize,
}

fn record_excerpts(record: &Value) -> Vec<Value> {
    record["fields"]["Source excerpts"]
        .as_str()
        .and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or_default()
}

fn single_excerpt(record: &Value, revision: &Value, position: usize) -> Result<Value> {
    let excerpts = record_excerpts(record);
    let evidence = excerpts
        .get(position)
        .ok_or(StoreError::Missing("unknown excerpt"))?;
    Ok(json!({"id":record["id"],"revision":revision,"excerpt":position,"evidence":evidence}))
}

fn compact_brief(
    scope: &Scope,
    revision: &Value,
    capture: &Value,
    record: &Value,
    neighbors: &[Value],
    query: Option<&str>,
    offset: usize,
    include_work: bool,
) -> Value {
    let fields = &record["fields"];
    let linked = |kind: &'static str| neighbors.iter().filter(move |r| r["kind"] == kind);
    let rules: Vec<_> = linked("business-rule").map(|r| &r["id"]).collect();
    let issues: Vec<_> = linked("gap")
        .map(|r| json!({"id":r["id"],"title":r["title"]}))
        .collect();
    let guidance: Vec<_> = linked("agent-rule").map(|r| json!({"id":r["id"],"instruction":r["fields"]["Instruction"].as_str().filter(|s| !s.is_empty()).unwrap_or(r["summary"].as_str().unwrap_or(""))})).collect();
    let excerpts = record_excerpts(record);
    let query = query.unwrap_or_default().to_lowercase();
    let matches: Vec<_> = excerpts
        .iter()
        .enumerate()
        .filter(|(_, e)| {
            ["path", "symbol", "title", "code", "quote"]
                .iter()
                .any(|key| {
                    e[*key]
                        .as_str()
                        .is_some_and(|s| s.to_lowercase().contains(&query))
                })
        })
        .collect();
    let anchors: Vec<_> = matches
        .iter()
        .skip(offset)
        .take(4)
        .map(|(i, e)| json!({"excerpt":i,"path":e["path"],"line":e["line"],"title":e["title"]}))
        .collect();
    let status = if !rules.is_empty() {
        "mapped"
    } else if fields["Rule mapping status"] == "reviewed none" {
        "reviewed none"
    } else {
        "needs review"
    };
    let candidates: Vec<Value> = fields["Rule candidates"]
        .as_str()
        .and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or_default();
    let decisions: Value = fields["Candidate decisions"]
        .as_str()
        .and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or(Value::Null);
    let pending = candidates
        .iter()
        .filter(|c| {
            decisions[c["id"].as_str().unwrap_or("")]["observation"]["fingerprint"]
                != c["fingerprint"]
        })
        .count();
    let next = fields["Next verification"]
        .as_str()
        .filter(|s| !s.is_empty())
        .or_else(|| {
            linked("gap").find_map(|r| {
                r["fields"]["Next verification"]
                    .as_str()
                    .filter(|s| !s.is_empty())
            })
        });
    let related: Vec<_> = neighbors
        .iter()
        .filter(|r| {
            let direct = record["links"]
                .as_array()
                .is_some_and(|ids| ids.contains(&r["id"]))
                || r["links"]
                    .as_array()
                    .is_some_and(|ids| ids.contains(&record["id"]));
            direct
                && (include_work
                    || !matches!(
                        r["kind"].as_str(),
                        Some("todo" | "gap" | "work" | "idea" | "design")
                    ))
        })
        .collect();
    // File lists stay short: the first few paths and how many there are.
    let files: BTreeMap<&str, Value> = crate::search::PATH_FIELDS.iter().filter_map(|name| {
        let paths: Vec<&str> = fields[*name].as_str()?.lines().map(str::trim).filter(|s| !s.is_empty()).collect();
        (!paths.is_empty()).then(|| (*name, json!({"total":paths.len(),"paths":&paths[..paths.len().min(12)]})))
    }).collect();
    let workbook: Option<Value> = fields["Workbook counts"]
        .as_str()
        .and_then(|s| serde_json::from_str(s).ok());
    json!({"id":record["id"],"scope":scope,"outcome":record["summary"],"agent_context":fields["Agent context"].as_str().filter(|s| !s.trim().is_empty()),
        "review_status":fields["Review status"],"workbook_status":fields["Workbook status"],"source_reconciliation":fields["Source reconciliation"],"requirement":fields["Requirement"],"decision":fields["Decision"],"instruction":fields["Instruction"],
        "revision":revision,"capture":capture,"governing_rules":rules,"rule_mapping_status":(record["kind"]=="operation").then_some(status),
        "pending_candidate_count":pending,"applicable_instructions":guidance,"open_issues":issues,"consequence":fields["Consequence"],"verification":fields["Verification status"],"product_differs":fields["Where the product differs"].as_str().filter(|s| !s.trim().is_empty()),"text":fields[record["summary_field"].as_str().unwrap_or("Description")].as_str().filter(|s| *s != record["summary"]),"files":files,
        "next_check":next,"workbook_counts":workbook,"workbook_source":fields["Workbook source"],
        "anchors":anchors,"excerpt_count":excerpts.len(),"matching_anchors":matches.len(),"next_offset":(matches.len().max(related.len())>offset+4).then_some(offset+4),
        "related":related.iter().skip(offset).take(4).map(|r| json!({"id":r["id"],"kind":r["kind"],"title":r["title"]})).collect::<Vec<_>>()})
}

fn studio_outcomes(d: &Data, request: &Lookup) -> Vec<Value> {
    // Archived books have no runner receipts. Never attach live evidence to a
    // saved baseline, even when its tracked content matches today's handbook.
    if request.capture.is_some() || !(request.tests || request.brief && request.id.is_some()) {
        return vec![];
    }
    let hidden = if request.owner {
        BTreeSet::new()
    } else {
        hidden_ids(d)
    };
    let collect = |id: &str| crate::studio::reader_evidence(d, id, request.owner);
    let target = request.target.as_deref().filter(|_| request.tests);
    let mut rows = if let Some(id) = request.id.as_deref().or(target) {
        collect(id)
    } else {
        d.records
            .iter()
            .filter(|(_, r)| r["kind"] == "test" && crate::studio::current(r))
            .flat_map(|(id, _)| {
                collect(id)
                    .into_iter()
                    .filter(move |row| row["id"] == id.as_str())
            })
            .collect()
    };
    if let (Some(id), Some(target)) = (request.id.as_deref(), target)
        && id != target
    {
        // A narrower target must not inherit a broader scenario's pass.
        let scoped = collect(target);
        rows.retain_mut(|row| {
            let Some(bound) = scoped
                .iter()
                .find(|r| r["id"] == row["id"] && r["criterion"] == row["criterion"])
            else {
                return false;
            };
            if bound["mapped"] != true {
                *row = bound.clone();
            }
            true
        });
    }
    rows.retain(|row| {
        !mentions_hidden(row, &hidden)
            && row["id"]
                .as_str()
                .and_then(|id| d.records.get(id))
                .is_some_and(|test| test["fields"]["Criteria"].is_string() || test["generated"] == true && test["fields"]["Test analysis"].is_string())
            && [("status", &request.state), ("level", &request.level)]
                .iter()
                .all(|(k, v)| {
                    v.as_ref().is_none_or(|s| {
                        row[*k]
                            .as_str()
                            .is_some_and(|value| value.eq_ignore_ascii_case(s))
                    })
                })
    });
    rows
}

pub async fn lookup(pool: &Store, scope: Scope, request: Lookup) -> Result<Value> {
    if request.offset > 20000
        || [
            &request.id,
            &request.query,
            &request.kind,
            &request.trigger,
            &request.anchor_query,
            &request.target,
            &request.state,
            &request.level,
        ]
        .iter()
        .any(|v| v.as_ref().is_some_and(|v| v.len() > 512))
    {
        return Err(StoreError::Invalid("invalid lookup parameters".into()));
    }

    if let Some(objective) = request.objective.as_deref() {
        if request.capture.is_some()
            || request.excerpt.is_some()
            || request.tests
            || request.brief
            || request.trigger.is_some()
            || request.query.is_some()
        {
            return Err(Invalid("use an objective with one current record".into()));
        }
        let id = request
            .id
            .as_deref()
            .ok_or(Invalid("choose a record".into()))?;
        return pool.with(&scope, |d| {
            if !request.owner && !reader_allowed(d.record(id)?) {
                return Err(Missing("record not found"));
            }
            let mut brief = crate::tasks::scoped_brief(d, id, objective, request.case_id.as_deref())?;
            if let Ok(detail) = pool.detail(d, id, request.owner, None, true) {
                if !detail.is_null() { brief["detail"] = detail; }
            }
            Ok(brief)
        });
    }
    if request.case_id.is_some() {
        return Err(Invalid("use a plan objective with an incident".into()));
    }
    let (book, outcomes, detail) = pool.with(&scope, |d| {
        let book = visible_snapshot(d, request.capture.as_deref(), request.owner)?;
        let detail = request.id.as_deref()
            .filter(|_| request.capture.is_none() && !request.tests && request.excerpt.is_none())
            .and_then(|id| pool.detail(d, id, request.owner, None, true).ok())
            .filter(|value| !value.is_null());
        Ok((book, studio_outcomes(d, &request), detail))
    })?;
    let records = book["records"].as_array().ok_or(Missing("no records"))?;
    let rev = &book["revision"];
    if request.tests {
        let rows = records.iter().filter_map(|r| {
            Some((
                r["id"].as_str()?.to_owned(),
                r["fields"]["Behavior scenarios"].as_str()?.to_owned(),
            ))
        });
        let mut cases = BTreeMap::new();
        for (owner, raw) in rows {
            let scenarios: Vec<Value> = serde_json::from_str(&raw)?;
            for case in scenarios {
                let mapped = request.id.as_ref().is_none_or(|id| {
                    id == &owner
                        || case["scope"]
                            .as_array()
                            .is_some_and(|ids| ids.iter().any(|v| v.as_str() == Some(id)))
                });
                if mapped
                    && [
                        ("state", &request.state),
                        ("level", &request.level),
                        ("target", &request.target),
                    ]
                    .iter()
                    .all(|(k, v)| v.as_ref().is_none_or(|s| case[*k].as_str() == Some(s)))
                {
                    if let Some(id) = case["id"].as_str() {
                        cases.insert((id.to_owned(), String::new()), case);
                    }
                }
            }
        }
        for mut row in outcomes {
            let id = row["id"].as_str().unwrap_or_default().to_owned();
            let criterion = row["criterion"].as_str().unwrap_or_default().to_owned();
            row["source"] = if row["criterion"] == "source" && row["status"] == "unverified" {
                json!("source-analysis")
            } else {
                json!("studio")
            };
            row["state"] = row["status"].clone();
            cases.insert((id, criterion), row);
        }
        let count = cases.len();
        return Ok(
            json!({"scope":scope,"revision":rev,"applicable_recorded":count,"denominator_status":if count==0 {"unknown"} else {"recorded obligations"},"cases":cases.into_values().skip(request.offset).take(30).collect::<Vec<_>>(),"next_offset":(count>request.offset+30).then_some(request.offset+30)}),
        );
    }

    if let Some(id) = &request.id {
        let record = records
            .iter()
            .find(|r| {
                r["id"] == *id
                    && (!request.brief || r["kind"] != "agent-rule" || active_instruction(r))
            })
            .ok_or(Missing("unknown record ID"))?;
        let version = &record["version"];
        if let Some(position) = request.excerpt {
            return single_excerpt(record, rev, position);
        }
        let neighbors: Vec<_> = records
            .iter()
            .filter(|r| {
                if request.brief
                    && (!crate::studio::current(r)
                        || r["kind"] == "agent-rule" && !active_instruction(r))
                {
                    return false;
                }
                r["links"]
                    .as_array()
                    .is_some_and(|a| a.contains(&record["id"]))
                    || record["links"]
                        .as_array()
                        .is_some_and(|a| a.contains(&r["id"]))
                    || (request.brief
                        && r["kind"] == "agent-rule"
                        && r["fields"]["Applies when"] == "Every request")
            })
            .cloned()
            .collect();
        if request.brief {
            let mut brief = compact_brief(
                &scope,
                rev,
                &book["capture"],
                record,
                &neighbors,
                request.anchor_query.as_deref(),
                request.offset,
                request.include_work,
            );
            if !outcomes.is_empty() {
                brief["criterion_count"] = json!(outcomes.len());
                brief["evidence"] = json!(outcomes.iter().take(30).collect::<Vec<_>>());
            }
            if let Some(value) = detail { brief["detail"] = value; }
            return Ok(brief);
        }
        let mut related = neighbors
            .iter()
            .filter(|r| {
                request.include_work
                    || !matches!(
                        r["kind"].as_str(),
                        Some("todo" | "work" | "gap" | "idea" | "design")
                    )
            })
            .skip(request.offset)
            .take(31)
            .map(|r| json!({"id":r["id"],"title":r["title"],"kind":r["kind"]}))
            .collect::<Vec<_>>();
        let next = (related.len() > 30).then_some(request.offset + 30);
        related.truncate(30);
        let excerpts: Vec<Value> = record["fields"]["Source excerpts"]
            .as_str()
            .and_then(|raw| serde_json::from_str(raw).ok())
            .unwrap_or_default();
        let tests: Vec<Value> = excerpts.iter().filter(|e| e["kind"]=="test").map(|e|
            json!({"business_outcome":e["outcome"],"test_name":e["title"],"path":e["path"],"line":e["line"],"execution":"not recorded"})).collect();
        let mut result = json!({"business_area":record["fields"]["Business area"],"written_tests":tests,"scope":scope,"revision":rev,"record":record,"version":version,"related":related,"next_offset":next});
        if let Some(value) = detail { result["detail"] = value; }
        return Ok(result);
    }

    if let Some(trigger) = &request.trigger {
        let rules=records.iter().filter(|r|r["kind"]=="agent-rule"&&active_instruction(r)&&(r["fields"]["Applies when"]=="Every request"||r["fields"]["Applies when"]==*trigger))
          .map(|r|json!({"id":r["id"],"rule":r["summary"],"applies_when":r["fields"]["Applies when"]})).collect::<Vec<_>>();
        let start = records
            .iter()
            .filter(|r| r["kind"] == "start" && crate::studio::current(r))
            .map(|r| json!({"title":r["title"],"text":r["summary"]}))
            .collect::<Vec<_>>();
        return Ok(json!({"scope":scope,"revision":rev,"start":start,"guidance":rules}));
    }
    let mut hits = search(
        records,
        request.query.as_deref().unwrap_or_default(),
        request.kind.as_deref(),
        request.search_source,
        21,
        request.offset,
    );
    let next = (hits.len() > 20).then_some(request.offset + 20);
    hits.truncate(20);
    if request.kind.as_deref() == Some("operation") {
        let mut areas: BTreeMap<String, Vec<&Value>> = BTreeMap::new();
        for hit in &hits {
            areas
                .entry(
                    hit["business_area"]
                        .as_str()
                        .unwrap_or("Area awaiting review")
                        .to_owned(),
                )
                .or_default()
                .push(hit);
        }
        return Ok(
            json!({"scope":scope,"revision":rev,"capture":request.capture,"business_operations_by_area":areas,"matches":hits,"next_offset":next}),
        );
    }
    Ok(
        json!({"scope":scope,"revision":rev,"capture":request.capture,"matches":hits,"next_offset":next}),
    )
}

pub async fn ranked(
    pool: &Store,
    scope: &Scope,
    query: &str,
    kind: Option<&str>,
    source: bool,
    limit: i64,
    offset: i64,
    capture: Option<&str>,
    owner: bool,
) -> Result<Vec<Value>> {
    pool.with(scope, |d| {
        let book = visible_snapshot(d, capture, owner)?;
        Ok(search(
            book["records"].as_array().unwrap(),
            query,
            kind,
            source,
            limit as usize,
            offset as usize,
        ))
    })
}
pub(crate) use crate::search::search;
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Create {
    process_flow: Option<String>,
    request_sequence: Option<String>,
    #[serde(default)]
    business_area: Option<String>,
    kind: String,
    key: String,
    title: String,
    summary: String,
    #[serde(default)]
    links: BTreeSet<String>,
    reason: String,
}

pub async fn create(pool: &Store, scope: Scope, input: Create) -> Result<Value> {
    pool.with(&scope, |d| create_locked(d, input))
}
fn create_locked(d: &mut Data, input: Create) -> Result<Value> {
    const KINDS: &[&str] = &[
        "operation",
        "screen",
        "feature",
        "business-rule",
        "architecture-rule",
        "agent-rule",
        "todo",
        "idea",
        "design",
        "gap",
        "note",
        "job",
        "work",
        "document",
        "start",
        "tag",
    ];
    if input.kind == "operation"
        && !input
            .business_area
            .as_deref()
            .is_some_and(|v| !v.trim().is_empty() && v.len() <= 120)
    {
        return Err(StoreError::Invalid(
            "a business operation requires a business area".into(),
        ));
    }
    if !KINDS.contains(&input.kind.as_str())
        || input.key.is_empty()
        || input.key.len() > 80
        || !input
            .key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        || input.title.trim().is_empty()
        || input.title.len() > 300
        || input.summary.trim().is_empty()
        || input.summary.len() > 65536
        || input.reason.trim().is_empty()
        || input.reason.len() > 2000
        || input.links.len() > 100
    {
        return Err(StoreError::Invalid(
            "choose a record type, stable key, title, text and reason".into(),
        ));
    }

    let id = format!("{}:{}", input.kind, input.key);
    if d.records.contains_key(&id) {
        return Err(Conflict("record exists"));
    }
    if !input.links.iter().all(|i| d.records.contains_key(i)) {
        return Err(Invalid("unknown relation".into()));
    }
    let links = input.links.into_iter().collect::<Vec<_>>();
    let native_rule = matches!(input.kind.as_str(), "business-rule" | "architecture-rule");
    let body_field = if native_rule {
        "Canonical text"
    } else {
        "Description"
    };
    let mut fields = BTreeMap::from([
        ("Title".to_owned(), input.title.clone()),
        (body_field.to_owned(), input.summary.clone()),
    ]);
    if input.kind == "operation" {
        fields.insert(
            "Business area".into(),
            input.business_area.unwrap_or_default().trim().to_owned(),
        );
    }
    if native_rule {
        fields.insert("Canonical source".into(), format!("Contexture / {}", id));
    }
    let mut editable = vec!["Title".to_owned(), body_field.to_owned()];
    if input.kind == "operation" {
        fields.insert("Rule mapping status".into(), "needs review".into());
        fields.insert("Candidate decisions".into(), "{}".into());
        editable.extend(["Rule mapping status".into(), "Candidate decisions".into()]);
    }
    if matches!(input.kind.as_str(), "operation" | "feature") {
        let flow = input
            .process_flow
            .unwrap_or_else(|| "flowchart TD\n  A[Process steps awaiting review]".into());
        let sequence=input.request_sequence.unwrap_or_else(||"sequenceDiagram\nparticipant S as Source review\nNote over S: Request and response awaiting review".into());
        for (field, chart, prefix) in [
            ("Process flow", flow, "flowchart"),
            ("Request and response", sequence, "sequenceDiagram"),
        ] {
            if chart.len() > 30000 || !chart.trim_start().starts_with(prefix) {
                return Err(StoreError::Invalid(format!(
                    "{field} requires a Mermaid {prefix} diagram under 30000 characters"
                )));
            }
            fields.insert(field.into(), chart);
            editable.push(field.into());
        }
    }
    let additional: &[&str] = match input.kind.as_str() {
        "agent-rule" => &[
            "Why",
            "Applies when",
            "Applies to",
            "Authority",
            "Load timing",
            "Exception",
            "Origin",
        ],
        "business-rule" | "architecture-rule" => &["Rationale", "Audience"],
        "todo" => &[
            "Answer",
            "Owner",
            "Branch",
            "Next action",
            "Due",
            "Decision evidence",
            "Status",
        ],
        "gap" => &[
            "Severity",
            "Confidence",
            "Affected audience",
            "Observed behavior",
            "Intended behavior",
            "Next verification",
            "Owner",
            "State",
        ],
        "idea" => &["Problem", "Audience", "Expected benefit"],
        "design" | "document" => &["Detail document", "Document format", "Lifecycle", "Owner"],
        "note" => &["Scope", "Origin", "Last verified", "Superseded by"],
        "job" => &[
            "Trigger",
            "Command",
            "Environment",
            "Last run",
            "Schedule",
            "Time zone",
            "Enabled",
            "Provider",
            "External ID",
        ],
        "tag" => &["Scope", "Origin"],
        "work" => &[
            "Owner",
            "Branch",
            "Goal",
            "Next action",
            "Blocker",
            "Verification evidence",
            "Notes",
            "Status",
        ],
        _ => &[],
    };
    for name in additional {
        fields.insert(name.to_string(), String::new());
        editable.push(name.to_string());
    }
    fields.insert("Related records".into(), links.join("\n"));
    editable.push("Related records".into());
    let record = Entry {
        id: id.clone(),
        kind: input.kind,
        key: input.key,
        title: input.title,
        summary: input.summary,
        fields,
        source: "Contexture".into(),
        row: 0,
        links,
        editable,
        title_field: Some("Title".into()),
        summary_field: Some(body_field.into()),
    };

    let mut row = serde_json::to_value(record)?;
    row["version"] = json!(1);
    row["history"] = json!([{"actor":"Local owner","field":"Created","previous":"","value":row["summary"],"at":now(),"reason":input.reason}]);
    d.archive()?;
    d.records.insert(id.clone(), row);
    Ok(json!({"id":id,"version":1}))
}
pub async fn propose(pool: &Store, scope: Scope, input: Edit, author: &str) -> Result<Value> {
    pool.with(&scope,|d|{
        let record=d.record(&input.id)?;
        if author!="Owner" && !reader_allowed(record){return Err(Missing("record not found"))}
        generated_rule(record)?;
        if d.rule_locked(record) || input.field == "Protected paths" {
            return Err(Conflict("open protected rule review to change this rule"))
        }
        if record["version"]!=input.version{return Err(Conflict("stale record"))}
        if !can_edit(record, &input.field)||
        input.reason.trim().is_empty()||input.reason.len()>2000||input.value.len()>65536||
        matches!(input.field.as_str(),"Candidate decisions"|"Rule mapping status"|"Answer"|"Reason"|"Approved by")||
        (input.field.starts_with("Reason (") && input.field.ends_with(')'))||
        input.field.ends_with("'s notes"){
            return Err(Invalid("invalid proposal or protected field".into()))
        }
        let fingerprint=hash(serde_json::to_vec(&(author,&input,record,&d.status.fingerprint))?);
        let mut rows=d.private["proposals"].as_array().cloned().unwrap_or_default();
        if let Some(row)=rows.iter().find(|r|r["fingerprint"]==fingerprint&&r["state"]=="pending"){return Ok(json!({"id":row["id"]}))}
        let id=rows.len()+1;
        rows.push(json!({"id":id,"draft":input,"author":author,"created_at":now(),"state":"pending","fingerprint":fingerprint}));
        d.private["proposals"]=json!(rows);
        Ok(json!({"id":id}))
    })
}
pub async fn proposals(pool: &Store, scope: Scope, owner: bool) -> Result<Value> {
    pool.with(&scope,|d|{
        let hidden = if owner { BTreeSet::new() } else { hidden_ids(d) };
        let mut baselines=vec![];
        for (id,record) in &d.records{
            if hidden.contains(id) || mentions_hidden(record, &hidden){continue}
            if !d.rule_locked(record)||record["source"]!="Repository" {continue}
            if d.private["decisions"][id].as_array().is_some_and(|a|a.iter().any(|r|r["before"].is_null()&&r["inventory"]==d.status.fingerprint)){continue}
            baselines.push(json!({"id":id,"title":record["title"],"text":record["summary"],"source":record["fields"]["Canonical source"],
                "digest":hash(serde_json::to_vec(&(record,&d.status.fingerprint))?)}));
        }
        let proposals = d.private["proposals"].as_array().into_iter().flatten()
            .filter(|r| r["state"]=="pending" && (owner ||
                !mentions_hidden(r, &hidden) &&
                r["draft"]["id"].as_str().and_then(|id|d.records.get(id)).is_some_and(reader_allowed)))
            .collect::<Vec<_>>();
        Ok(json!({"baselines":baselines,"proposals":proposals}))
    })
}
#[derive(Deserialize)]
pub struct Decision {
    id: Option<i64>,
    baseline: Option<String>,
    digest: Option<String>,
    accept: bool,
    reason: String,
}

pub async fn decide(pool: &Store, scope: Scope, input: Decision) -> Result<Value> {
    if input.reason.trim().is_empty() || input.reason.len() > 2000 {
        return Err(Invalid("review reason required".into()));
    }
    pool.with(&scope, |d| {
        if let Some(id) = &input.baseline {
            let record = d.record(id)?.clone();
            if !input.accept
                || input.id.is_some()
                || !d.rule_locked(&record)
                || record["source"] != "Repository"
                || input.digest
                    != Some(hash(serde_json::to_vec(&(&record, &d.status.fingerprint))?))
            {
                return Err(Conflict("reload the exact rule before confirming"));
            }
            d.decision(id, None, &record, &input.reason)?;
            return Ok(json!({"id":id,"state":"confirmed"}));
        }
        let proposal_id = input.id.ok_or(Invalid("select a proposal".into()))?;
        let mut rows = d.private["proposals"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        let row = rows
            .iter_mut()
            .find(|r| r["state"] == "pending" && r["id"] == proposal_id)
            .ok_or(Missing("pending proposal not found"))?;
        if input.accept {
            let mut edit: Edit = serde_json::from_value(row["draft"].clone())?;
            if row["fingerprint"]
                != hash(serde_json::to_vec(&(
                    &row["author"],
                    &edit,
                    d.record(&edit.id)?,
                    &d.status.fingerprint,
                ))?)
            {
                return Err(Conflict("proposal inputs changed, review again"));
            }
            edit.reason = format!("{} · Owner decision · {}", edit.reason, input.reason);
            apply_edit(d, edit)?;
        }
        let state = if input.accept { "accepted" } else { "rejected" };
        row["state"] = json!(state);
        row["reason"] = json!(input.reason);
        row["reviewed_at"] = json!(now());
        d.private["proposals"] = json!(rows);
        Ok(json!({"id":input.id,"state":state}))
    })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RuleReview {
    id: String,
    version: i64,
    action: String,
    candidate: Option<String>,
    rule: Option<String>,
    reason: String,
}

pub async fn review_mapping(pool: &Store, scope: Scope, input: RuleReview) -> Result<Value> {
    pool.with(&scope,|d|{
    let record=d.record(&input.id)?;
    let mut version=record["version"].as_i64().unwrap_or_default();
    let mut raw=record.clone();
    for key in ["version","history","managed","evidence","feature","generated"]{raw.as_object_mut().unwrap().remove(key);}
    if version != input.version {return Err(StoreError::Conflict("operation changed; review the current version"));}
    let record:Entry=serde_json::from_value(raw)?;
    if record.kind != "operation" {return Err(StoreError::Invalid("select an operation".into()));}
    let edit = |version,field:&str,value:String| Edit {id:input.id.clone(),version,field:field.into(),value,reason:input.reason.clone()};
    let candidates:Vec<Value>=serde_json::from_str(record.fields.get("Rule candidates").map(String::as_str).unwrap_or("[]"))?;
    let mut decisions:BTreeMap<String,Value>=serde_json::from_str(record.fields.get("Candidate decisions").map(String::as_str).unwrap_or("{}"))?;
    let candidate=input.candidate.as_ref().map(|key| candidates.iter().find(|c| c["id"].as_str()==Some(key)).ok_or(StoreError::Invalid("candidate unavailable".into()))).transpose()?;
    if input.reason.trim().is_empty() || input.reason.len()>2000 {
        return Err(StoreError::Invalid("provide a review reason within 2000 characters".into()));
    }
    if let Some(c)=candidate {
        if decisions.get(c["id"].as_str().unwrap_or("")).is_some_and(|d| d["observation"]["fingerprint"]==c["fingerprint"]) {
            return Err(StoreError::Conflict("this candidate already has a recorded decision"));
        }
    }
    if input.action=="reviewed none" {
        let mapped=d.records.values().any(|r|r["kind"]=="business-rule"&&(record.links.iter().any(|i|r["id"]==*i)||r["links"].as_array().is_some_and(|a|a.contains(&json!(input.id)))));
        if mapped || candidates.iter().any(|c| !decisions.get(c["id"].as_str().unwrap_or("")).is_some_and(|d| d["action"]=="dismiss" && d["observation"]["fingerprint"]==c["fingerprint"])) {
            return Err(StoreError::Invalid("resolve the open candidates and mapped rules first".into()));
        }
        apply_edit(d,edit(version,"Rule mapping status","reviewed none".into()))?;
    } else {
        let mut rule=input.rule.clone();
        match input.action.as_str() {
            "dismiss" if candidate.is_some()=>{},
            "accept" if candidate.is_some()=>{
                let c=candidate.unwrap();
                let title=c["title"].as_str().ok_or(StoreError::Invalid("candidate has no wording".into()))?;
                let key=rule.take().unwrap_or_default();
                let created=create_locked(d,Create {kind:"business-rule".into(),key,title:title.into(),summary:title.into(),
                    links:BTreeSet::new(),reason:input.reason.clone(),process_flow:None,request_sequence:None,business_area:None})?;
                rule=created["id"].as_str().map(str::to_owned);
                let refs: Vec<Value> = serde_json::from_str(record.fields.get("Source excerpts").map(String::as_str).unwrap_or("[]"))?;
                let sources:Vec<&Value>=c["anchors"].as_array().into_iter().flatten()
                    .filter_map(|index|index.as_u64().and_then(|n|refs.get(n as usize))).collect();
                let provenance=json!({"Source excerpts":serde_json::to_string(&sources)?,"Scope":c["scope"],"Review origin":input.id});
                d.records.get_mut(created["id"].as_str().unwrap()).unwrap()["fields"].as_object_mut().unwrap().extend(provenance.as_object().unwrap().clone());
            },
            "link"=>{},
            _=>return Err(StoreError::Invalid("unknown review action or missing candidate".into()))
        }
        if matches!(input.action.as_str(),"link"|"accept") {
            let target=rule.as_ref().filter(|id|id.starts_with("business-rule:")).ok_or(StoreError::Invalid("select a business rule".into()))?;
            let mut links=record.links.clone();
            if !links.contains(target) {
                links.push(target.clone());
                let result=apply_edit(d,edit(version,"Related records",links.join("\n")))?;
                version=result["version"].as_i64().unwrap_or(version+1);
            }
        }
        if let Some(c)=candidate {
            decisions.insert(input.candidate.clone().unwrap(),json!({"action":input.action,"rule":rule,"reason":input.reason,"observation":c}));
            apply_edit(d,edit(version,"Candidate decisions",serde_json::to_string(&decisions)?))?;
        }
    }

    Ok(json!({"id":input.id}))
    })
}

/// Fields only agents read: private memory, never product information.
pub const AGENT_FIELDS: &[&str] = &["Agent context"];

// A generated rule is read from its rule page; its wording is changed there.
pub(crate) fn generated_rule(record: &Value) -> Result<()> {
    if record["generated"] == true && record["kind"] == "business-rule" {
        return Err(Invalid(format!(
            "This rule's wording belongs to its rule page ({}). Change it there and refresh.",
            record["fields"]["Canonical source"].as_str().unwrap_or("see the rule page")
        )));
    }
    Ok(())
}
