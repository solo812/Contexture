//! One evolving change per business rule. The proposal, decision and permitted
//! code scope share a revision, persisted under the store's existing journal.
use super::{ApiError, ApiResult, App, Role, approvers, validated};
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
    passcode: String,
    note: String,
}

fn text(v: &Value) -> &str {
    v.as_str().unwrap_or_default()
}
// Trim only plain blanks. Keep in step with `tidy` in the plugin's signatures.mjs.
fn tidy(s: &str) -> &str {
    s.trim_matches([' ', '\t', '\r'])
}
fn lines(s: &str) -> Vec<&str> {
    s.split('\n').map(tidy).filter(|s| !s.is_empty()).collect()
}

/// Files a protected rule covers. Every file that implements the rule is
/// covered unless a reviewed `!path` line leaves it open.
/// Keep in step with `pathsOf` in the plugin's protection.mjs.
pub(super) fn covered(record: &Value) -> Vec<String> {
    let (open, named): (Vec<&str>, Vec<&str>) =
        lines(text(&record["fields"][PATHS])).into_iter().partition(|p| p.starts_with('!'));
    if named.is_empty() {
        return vec![];
    }
    let mut out: Vec<String> = vec![];
    for path in named.into_iter().map(str::to_owned).chain(implementers(record)) {
        if !out.contains(&path) && !open.iter().any(|o| tidy(&o[1..]) == path) {
            out.push(path);
        }
    }
    out
}
fn implementers(record: &Value) -> Vec<String> {
    lines(text(&record["fields"]["Implemented in"]))
        .into_iter()
        .map(|line| tidy(line.split(" · ").next().unwrap_or_default()))
        .filter(|p| {
            !p.starts_with('/')
                && !p.contains("://")
                && p.split('/').all(|part| !part.is_empty() && part != "." && part != "..")
                && p.rsplit('/').next().is_some_and(|name| name.trim_matches('.').contains('.'))
        })
        .map(str::to_owned)
        .collect()
}

// Implementing files a reviewer chose to leave out. Show them with every review.
fn open_files(record: &Value) -> Vec<String> {
    lines(text(&record["fields"][PATHS]))
        .into_iter()
        .filter_map(|p| p.strip_prefix('!').map(|p| tidy(p).to_owned()))
        .collect()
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

// Evidence hashes follow the code. The staged checker validates each one, so a
// refreshed hash is not a change to what a person decided.
// Keep in step with `settled` in the plugin's protection.mjs.
fn settled(record: &Value) -> Value {
    let mut out = record.clone();
    for item in out.get_mut("evidence").and_then(Value::as_array_mut).into_iter().flatten() {
        if let Some(item) = item.as_object_mut() {
            item.remove("sha256");
        }
    }
    out
}

// Bind a preview to the rule, its neighbors and its own files. Work elsewhere
// in the product refreshes the index all day and must not cancel a review.
fn snapshot(d: &Data, record: &Value, scope: &[&Value]) -> Result<String> {
    let files = covered(record);
    let sources = d
        .inventory
        .files
        .iter()
        .filter(|f| files.contains(&f.path))
        .map(|f| (&f.path, &f.digest))
        .collect::<BTreeMap<_, _>>();
    Ok(hash(serde_json::to_vec(&(
        &d.status.scope,
        sources,
        settled(record),
        scope.iter().map(|r| settled(r)).collect::<Vec<_>>(),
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
    let approvers = approvers::names(&app)?;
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
            return Ok(json!({"reviews":reviews,"approvers":approvers,"credential_required":credential_required(&app)}))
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
            "paths":covered(record),"open":open_files(record),"approvers":approvers,"related":explain(&neighbors),"revisions":revisions,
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
        let rows = lines(value);
        let listed = implementers(record);
        let (open, named): (Vec<&str>, Vec<&str>) = rows.iter().partition(|p| p.starts_with('!'));
        if rows.len() > 100
            || rows.iter().collect::<BTreeSet<_>>().len() != rows.len()
            || named.iter().any(|p| !d.layers.contains_key(*p))
            || (named.is_empty() && !open.is_empty())
            || open.iter().any(|p| {
                let p = tidy(&p[1..]);
                named.contains(&p) || !listed.iter().any(|l| l == p)
            })
            || rows == lines(text(&record["fields"][PATHS]))
        {
            return Err(Invalid("Choose up to 100 different indexed files, one exact path per line. Put ! before an implementing file to leave it open. Clear all paths to remove protection.".into()));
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
        let paths = covered(&next);
        let mut row = json!({"revision":revision,"state":"pending","author":if role==Role::Owner {"Owner"} else {"Agent"},
            "created_at":now(),"field":input.field,"before":text(&record["fields"][&input.field]),"after":input.value,
            "reason":input.reason,"implications":input.implications,"paths":paths,"open":open_files(&next),"related":explain(&neighbors),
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

// A browser on the portal's own origin, or a supplied owner token. This blocks
// other web pages. It does not identify a person: the passcode does that.
pub(super) fn portal_only(app: &App, headers: &HeaderMap) -> std::result::Result<(), ApiError> {
    if !headers.contains_key(header::AUTHORIZATION)
        && (credential_required(app)
            || !headers.get("sec-fetch-site").is_some_and(|v| v == "same-origin")
            || !headers.contains_key(header::ORIGIN))
    {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "Confirm in the local portal using the configured owner credential.".into(),
        ));
    }
    Ok(())
}

pub(super) async fn decide(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: HeaderMap,
    Json(input): Json<Decision>,
) -> ApiResult<Value> {
    portal_only(&app, &headers)?;
    let scope = validated(scope)?;
    if input.note.trim().is_empty() || input.note.len() > 2000 {
        return Err(Invalid("Add a decision note.".into()).into());
    }
    let signing = approvers::unlock(&app, &input.reviewer, input.passcode).await?;
    let token = headers.contains_key(header::AUTHORIZATION);
    Ok(Json(app.pool.with(&scope, |d| {
        let id = &input.id;
        let record = rule(d,id)?;
        let mut rows = d.private["protections"][id].as_array().cloned().unwrap_or_default();
        let row = rows.last_mut().ok_or(Missing("no pending review"))?;
        if row["state"]!="pending" || row["revision"]!=input.revision || row["fingerprint"]!=input.fingerprint {
            return Err(Conflict(STALE));
        }
        let at = jiff::Timestamp::now();
        row["reviewer"] = json!(signing.name);
        row["identity"] = json!(if token {"approval passcode and owner credential"} else {"approval passcode"});
        row["key"] = json!(signing.key);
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
            let mut event = json!({"actor":row["reviewer"],"at":row["reviewed_at"],"field":field,
                "previous":row["before"],"value":value,"reason":format!("{} · {}",text(&row["reason"]),input.note),
                "action":"approved","review_revision":input.revision,"fingerprint":input.fingerprint,
                "base_digest":row["base_digest"],"identity":row["identity"],"implications":row["implications"],"key":signing.key});
            event["signature"] = json!(signing.sign("contexture-approval/1",
                &json!({"repo":scope.repo,"product":scope.product,"id":id,"event":event}))?);
            history.insert(0,event);
            next["history"] = Value::Array(history);
            next["version"] = json!(record["version"].as_i64().unwrap_or_default()+1);
            let mut linked = BTreeMap::new();
            // Linked rules stay part of the decision. Operations, features and tests
            // describe the work, and updating them is how the work gets finished.
            for r in related(d,&next,"","").into_iter().filter(|r|r["kind"]=="business-rule") {
                if let Some(mut file) = d.file_form(text(&r["id"]),r)? {
                    // Approval-only metadata must not create an endless cycle
                    // between two otherwise unchanged, mutually linked rules.
                    if let Some(object) = file.as_object_mut() {
                        object.remove("history");
                        object.remove("version");
                    }
                    linked.insert(text(&r["id"]),digest(&settled(&file))?);
                }
            }
            let paths = covered(&next);
            let sources = d.inventory.files.iter().filter(|f|paths.contains(&f.path))
                .map(|f|(&f.path,&f.digest)).collect::<BTreeMap<_,_>>();
            if sources.len()!=paths.len() {return Err(Conflict("A protected or implementing file is missing from the index. Refresh the guide or correct the rule's file list."))}
            row["expires_at"] = json!(at.as_second()+86400);
            row["sources"] = json!(sources);
            row["linked"] = json!(linked);
            let state = |r: &Value| -> Result<String> {
                digest(&settled(&d.file_form(text(&r["id"]),r)?.ok_or(Conflict("choose a written rule"))?))
            };
            row["prior_digest"] = json!(state(record)?);
            row["accepted_digest"] = json!(state(&next)?);
            d.protected_change = Some(id.clone());
            d.records.insert(id.clone(), next);
        }
        // Sign the whole receipt. An edited or invented state file grants nothing.
        row["signature"] = json!(signing.sign("contexture-grant/1",
            &json!({"repo":scope.repo,"worktree":scope.worktree,"product":scope.product,"id":id,"row":row}))?);
        let result = json!({"id":id,"revision":input.revision,"state":row["state"]});
        d.private["protections"][id] = Value::Array(rows);
        Ok(result)
    })?))
}
