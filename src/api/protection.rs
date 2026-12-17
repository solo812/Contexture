//! One evolving change per business rule. The proposal, decision and permitted
//! code scope share a revision, persisted under the store's existing journal.
use super::{ApiError, ApiResult, App, Role, validated};
use crate::{
    library,
    model::{Scope, hash},
    store::{
        Data, Result,
        StoreError::{Conflict, Invalid, Missing},
        now,
    },
};
use axum::{
    Extension, Json,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode, header},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

const PATHS: &str = "Protected paths";
const STALE: &str = "The rule, scope or evidence changed. Review a new revision.";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Filter {
    id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Draft {
    id: String,
    version: i64,
    revision: usize,
    field: String,
    value: String,
    reason: String,
    implications: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Decision {
    id: String,
    revision: usize,
    fingerprint: String,
    accept: bool,
    reviewer: String,
    note: String,
}

fn text(v: &Value) -> &str {
    v.as_str().unwrap_or_default()
}
fn lines(s: &str) -> Vec<&str> {
    s.lines().map(str::trim).filter(|s| !s.is_empty()).collect()
}
fn credential_required(app: &App) -> bool {
    app.credentials
        .accounts
        .iter()
        .any(|(role, _)| *role == Role::Owner)
}

fn digest(value: &Value) -> Result<String> {
    Ok(hash(serde_json::to_vec(value)?))
}

fn source_digest(d: &Data, record: &Value) -> Result<String> {
    // Use the file form for comparison in the hook and staged checker.
    digest(
        &d.file_form(text(&record["id"]), record)?
            .ok_or(Conflict("choose a written rule"))?,
    )
}

fn rule<'a>(d: &'a Data, id: &str) -> Result<&'a Value> {
    let record = d.record(id)?;
    if record["kind"] != "business-rule" {
        return Err(Missing("choose a business rule"));
    }
    library::generated_rule(record)?;
    Ok(record)
}

// Display direct callers as well as outgoing links. Re-read all of them when
// deciding so an intervening change to an operation invalidates the preview.
fn related<'a>(d: &'a Data, record: &Value, field: &str, after: &str) -> Vec<&'a Value> {
    let mut ids = record["links"]
        .as_array()
        .into_iter()
        .flatten()
        .map(text)
        .collect::<BTreeSet<_>>();
    if field == "Related records" {
        ids.extend(lines(after));
    }
    d.records
        .iter()
        .filter(|(id, r)| {
            ids.contains(id.as_str())
                || r["links"]
                    .as_array()
                    .is_some_and(|links| links.contains(&record["id"]))
        })
        .map(|(_, r)| r)
        .collect()
}

fn explain(rows: &[&Value]) -> Vec<Value> {
    rows.iter()
        .map(|r| json!({"id":r["id"],"kind":r["kind"],"title":r["title"],"summary":r["summary"]}))
        .collect()
}

fn snapshot(d: &Data, record: &Value, scope: &[&Value]) -> Result<String> {
    Ok(hash(serde_json::to_vec(&(
        &d.status.scope,
        &d.status.fingerprint,
        record,
        scope,
    ))?))
}

fn check_visibility(value: &Value, hidden: &BTreeSet<String>) -> Result<()> {
    if library::mentions_hidden(value, hidden) {
        return Err(Missing("rule review requires owner access"));
    }
    Ok(())
}

pub(super) async fn list(
    State(app): State<App>,
    Extension(role): Extension<Role>,
    Path(scope): Path<Scope>,
    Query(filter): Query<Filter>,
) -> ApiResult<Value> {
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let hidden = if role == Role::Owner { BTreeSet::new() } else { library::hidden_ids(d) };
        let history = &d.private["protections"];
        let Some(id) = filter.id else {
            let mut reviews = vec![];
            for (id,rows) in history.as_object().into_iter().flatten() {
                let Some(r) = rows.as_array().and_then(|a|a.last()) else {continue};
                let Some(rule) = d.records.get(id) else {continue};
                if library::mentions_hidden(rule,&hidden) || library::mentions_hidden(r,&hidden) {continue}
                reviews.push(json!({"id":id,"title":rule["title"],"revision":r["revision"],"state":r["state"],"created_at":r["created_at"]}));
            }
            reviews.sort_by(|a,b|text(&b["created_at"]).cmp(text(&a["created_at"])));
            return Ok(json!({"reviews":reviews}))
        };
        let record = rule(d, &id)?;
        check_visibility(record,&hidden)?;
        let neighbors = related(d, record, "", "");
        let mut revisions = vec![];
        for r in history[&id].as_array().into_iter().flatten().rev() {
            check_visibility(r, &hidden)?;
            let mut row = r.clone();
            row["stale"] = json!(r["state"] == "pending" && r["snapshot"] != snapshot(d,record,
                &related(d,record,text(&r["field"]),text(&r["after"])))?);
            revisions.push(row);
        }
        let result = json!({"id":id,"version":record["version"],"summary_field":record["summary_field"],
            "paths":lines(text(&record["fields"][PATHS])),"related":explain(&neighbors),"revisions":revisions,
            "credential_required":credential_required(&app)});
        check_visibility(&result,&hidden)?;
        Ok(result)
    })?))
}

// Build exactly the record the reviewer will authorize. Keep the source's
// editing restrictions, even if the proposal came from a local owner.
fn prepare(d: &Data, record: &Value, field: &str, value: &str) -> Result<Value> {
    let studio = record["fields"]["Studio schema"] == "1";
    let implementation_only = field == record["summary_field"] && record["fields"][field] == value;
    let allowed = if studio {
        matches!(
            field,
            "Canonical text"
                | "Title"
                | "Related records"
                | "Condition"
                | "Rationale"
                | "Authority"
                | "Exception"
                | "Implementation"
        )
    } else {
        library::can_edit(record, field)
    };
    if field == PATHS {
        let paths = lines(value);
        if paths.len() > 100
            || paths.iter().collect::<BTreeSet<_>>().len() != paths.len()
            || paths.iter().any(|p| !d.layers.contains_key(*p))
            || paths == lines(text(&record["fields"][PATHS]))
        {
            return Err(Invalid("Choose up to 100 different indexed files, one exact path per line. Clear all paths to remove protection.".into()));
        }
    } else if !library::protected(record)
        || !(allowed || implementation_only)
        || matches!(
            field,
            "Access"
                | "Source access"
                | "Studio schema"
                | "Approved by"
                | "Lifecycle"
                | "Candidate decisions"
                | "Rule mapping status"
        )
    {
        return Err(Invalid(
            "choose an editable field on a protected rule".into(),
        ));
    }
    let mut next = record.clone();
    next["fields"][field] = json!(value);
    if record["summary_field"] == field {
        if value.trim().is_empty() {
            return Err(Invalid("rule text required".into()));
        }
        next["summary"] = json!(value);
    }
    if record["title_field"] == field {
        if value.trim().is_empty() || value.len() > 300 {
            return Err(Invalid("a title under 300 characters is required".into()));
        }
        next["title"] = json!(value);
    }
    if field == "Related records" {
        let links = lines(value);
        if links.len() > 100
            || links.iter().collect::<BTreeSet<_>>().len() != links.len()
            || links
                .iter()
                .any(|id| record["id"] == **id || !d.records.contains_key(*id))
        {
            return Err(Invalid("choose up to 100 different related records".into()));
        }
        next["links"] = json!(links);
    }
    if studio {
        crate::studio::validate(d, &next, record)?;
    }
    Ok(next)
}

pub(super) async fn propose(
    State(app): State<App>,
    Extension(role): Extension<Role>,
    Path(scope): Path<Scope>,
    Json(input): Json<Draft>,
) -> ApiResult<Value> {
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let id = &input.id;
        let record = rule(d, id)?;
        let mut rows = d.private["protections"][id].as_array().cloned().unwrap_or_default();
        if record["version"]!=input.version || rows.len()!=input.revision {return Err(Conflict(STALE))}
        if input.reason.trim().is_empty() || input.reason.len()>2000 || input.implications.trim().is_empty()
            || input.implications.len()>6000 || input.value.len()>65536 || input.field.trim().is_empty() || input.field.len()>200 {
            return Err(Invalid("Include a reason and explain effects, risks and tests for the proposed change.".into()));
        }
        let next = prepare(d,record,&input.field,&input.value)?;
        let neighbors = related(d,record,&input.field,&input.value);
        let revision = rows.len()+1;
        let paths = lines(text(&next["fields"][PATHS]));
        let mut row = json!({"revision":revision,"state":"pending","author":if role==Role::Owner {"Owner"} else {"Agent"},
            "created_at":now(),"field":input.field,"before":text(&record["fields"][&input.field]),"after":input.value,
            "reason":input.reason,"implications":input.implications,"paths":paths,"related":explain(&neighbors),
            "snapshot":snapshot(d,record,&neighbors)?,"base_digest":source_digest(d,record)?});
        if role != Role::Owner {
            let hidden = library::hidden_ids(d);
            check_visibility(record,&hidden)?;
            check_visibility(&row,&hidden)?;
        }
        let fingerprint = digest(&row)?;
        row["fingerprint"] = json!(fingerprint);
        if let Some(prior) = rows.last_mut() && prior["state"] == "pending" {
            prior["state"] = json!("superseded");
        }
        rows.push(row);
        d.private["protections"][id] = Value::Array(rows);
        Ok(json!({"id":id,"revision":revision,"fingerprint":fingerprint}))
    })?))
}

pub(super) async fn decide(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: HeaderMap,
    Json(input): Json<Decision>,
) -> ApiResult<Value> {
    // The surrounding owner middleware has already checked any supplied bearer.
    // Do not turn an omitted credential into a review in a token-enabled setup.
    let authenticated = headers.contains_key(header::AUTHORIZATION);
    if !authenticated
        && (credential_required(&app)
            || !headers
                .get("sec-fetch-site")
                .is_some_and(|v| v == "same-origin")
            || !headers.contains_key(header::ORIGIN))
    {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "Confirm in the local portal using the configured owner credential.".into(),
        ));
    }
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let id = &input.id;
        let record = rule(d,id)?;
        let mut rows = d.private["protections"][id].as_array().cloned().unwrap_or_default();
        let row = rows.last_mut().ok_or(Missing("no pending review"))?;
        if row["state"]!="pending" || row["revision"]!=input.revision || row["fingerprint"]!=input.fingerprint {
            return Err(Conflict(STALE));
        }
        if input.note.trim().is_empty() || input.note.len()>2000 || input.reviewer.trim().is_empty()
            || input.reviewer.len()>120 || input.reviewer.chars().any(char::is_control) {
            return Err(Invalid("Give your name and decision note.".into()));
        }
        let at = jiff::Timestamp::now();
        row["reviewer"] = json!(input.reviewer.trim());
        row["identity"] = json!(if authenticated {"owner credential"} else {"local browser"});
        row["note"] = json!(input.note);
        row["reviewed_at"] = json!(at.to_string());
        row["state"] = json!(if input.accept {"approved"} else {"denied"});
        if input.accept {
            let field = text(&row["field"]);
            let value = text(&row["after"]);
            if row["snapshot"]!=snapshot(d,record,&related(d,record,field,value))? {return Err(Conflict(STALE))}
            let mut next = prepare(d,record,field,value)?;
            d.archive()?;
            let mut history = record["history"].as_array().cloned().unwrap_or_default();
            history.insert(0,json!({"actor":row["reviewer"],"at":row["reviewed_at"],"field":field,
                "previous":row["before"],"value":value,"reason":format!("{} · {}",text(&row["reason"]),input.note),
                "action":"approved","review_revision":input.revision,"fingerprint":input.fingerprint,
                "base_digest":row["base_digest"],"identity":row["identity"],"implications":row["implications"]}));
            next["history"] = Value::Array(history);
            next["version"] = json!(record["version"].as_i64().unwrap_or_default()+1);
            let mut linked = BTreeMap::new();
            for r in related(d,&next,"","") {
                if let Some(mut file) = d.file_form(text(&r["id"]),r)? {
                    // Approval-only metadata must not create an endless cycle
                    // between two otherwise unchanged, mutually linked rules.
                    if let Some(object) = file.as_object_mut() {
                        object.remove("history");
                        object.remove("version");
                    }
                    linked.insert(text(&r["id"]),digest(&file)?);
                }
            }
            let paths = lines(text(&next["fields"][PATHS]));
            let sources = d.inventory.files.iter().filter(|f|paths.contains(&f.path.as_str()))
                .map(|f|(&f.path,&f.digest)).collect::<BTreeMap<_,_>>();
            if sources.len()!=paths.len() {return Err(Conflict("Refresh or correct missing protected paths."))}
            row["expires_at"] = json!(at.as_second()+86400);
            row["sources"] = json!(sources);
            row["linked"] = json!(linked);
            row["accepted_digest"] = json!(source_digest(d,&next)?);
            d.protected_change = Some(id.clone());
            d.records.insert(id.clone(), next);
        }
        let result = json!({"id":id,"revision":input.revision,"state":row["state"]});
        d.private["protections"][id] = Value::Array(rows);
        Ok(result)
    })?))
}
