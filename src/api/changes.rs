//! A commit is waiting because someone changed the code behind a business rule by
//! hand. Hold what the person has to see and log their answer. A protected rule
//! still needs its typed confirmation. An acknowledgement never replaces one.
use super::{ApiResult, App, Role, protection::portal_only, reviewer::Person, validated};
use crate::{
    library,
    model::Scope,
    store::{
        StoreError::{Conflict, Invalid, Missing},
        now,
    },
};
use axum::{
    Extension, Json,
    extract::{Path, Query, State},
    http::HeaderMap,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeSet;

const KEPT: usize = 200;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Filter {
    key: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Rule {
    id: String,
    text: String,
    #[serde(default)]
    was: Option<String>,
    #[serde(default)]
    missing: Vec<String>,
    files: Vec<String>,
    used_by: Vec<String>,
    /// Why someone asks, in plain words.
    #[serde(default)]
    about: String,
    /// The exact text and files. The same state keeps its answer in a later sitting.
    state: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Code {
    path: String,
    before: String,
    after: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Notice {
    key: String,
    /// "agent" while an agent waits in a session, "commit" while Git does.
    from: String,
    rules: Vec<Rule>,
    code: Vec<Code>,
    /// Other products in the same commit, so a person handles everything at once.
    #[serde(default)]
    also: Vec<Also>,
    /// The Git user of the checkout that waits, so the page need not ask who answers.
    #[serde(default)]
    reviewer: Option<Person>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Also {
    product: String,
    key: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Answer {
    key: String,
    id: String,
    accept: bool,
    name: String,
    note: String,
}

fn hidden(d: &crate::store::Data, role: Role) -> BTreeSet<String> {
    if role == Role::Owner {
        BTreeSet::new()
    } else {
        library::hidden_ids(d)
    }
}

pub(super) async fn list(
    State(app): State<App>,
    Extension(role): Extension<Role>,
    Path(scope): Path<Scope>,
    Query(filter): Query<Filter>,
) -> ApiResult<Value> {
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let hidden = hidden(d, role);
        let mut rows = vec![];
        for row in d.private["changes"].as_object().into_iter().flat_map(|m| m.values()) {
            if filter.key.as_ref().is_some_and(|key| row["key"] != *key)
                || library::mentions_hidden(row, &hidden)
            {
                continue;
            }
            let mut row = row.clone();
            // Whether a rule is protected can change after the notice was made.
            for rule in row["rules"].as_array_mut().into_iter().flatten() {
                let record = d.records.get(rule["id"].as_str().unwrap_or_default());
                rule["title"] = record.map_or(rule["id"].clone(), |r| r["title"].clone());
                rule["protected"] = json!(record.is_some_and(|r| d.rule_locked(r)));
            }
            rows.push(row);
        }
        rows.sort_by(|a, b| b["at"].as_str().cmp(&a["at"].as_str()));
        Ok(json!({"changes":rows}))
    })?))
}

pub(super) async fn open(
    State(app): State<App>,
    Extension(role): Extension<Role>,
    Path(scope): Path<Scope>,
    Json(input): Json<Notice>,
) -> ApiResult<Value> {
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let long = |s: &str, max: usize| s.trim().is_empty() || s.len() > max;
        let hex = |s: &str| s.len() == 24 && s.bytes().all(|b| b.is_ascii_hexdigit());
        if !hex(&input.key)
            || !matches!(input.from.as_str(), "agent" | "commit")
            || input.also.len() > 50
            || input.also.iter().any(|a| !hex(&a.key) || long(&a.product, 200))
            || !(1..=50).contains(&input.rules.len())
            || input.code.len() > 40
            || input.code.iter().any(|c| long(&c.path, 1000) || c.before.len() > 8000 || c.after.len() > 8000)
            || input.rules.iter().any(|r| r.text.len() > 65536 || r.about.len() > 9000 || r.missing.len() > 20 || r.files.len() > 200
                || r.used_by.len() > 60 || r.used_by.iter().any(|s| long(s, 500)) || !hex(&r.state))
        {
            return Err(Invalid("Describe between 1 and 50 rules and the code that changed.".into()));
        }
        if let Some(person) = &input.reviewer {
            person.check()?;
        }
        let hidden = hidden(d, role);
        for rule in &input.rules {
            let record = d.record(&rule.id)?;
            if library::mentions_hidden(record, &hidden) {
                return Err(Missing("rule review requires owner access"));
            }
        }
        let mut next = serde_json::to_value(&input)?;
        let prior: Vec<Value> = d.private["changes"]
            .as_object()
            .into_iter()
            .flat_map(|rows| rows.values())
            .flat_map(|row| row["rules"].as_array().into_iter().flatten())
            .filter(|rule| rule["answer"]["accept"] == true)
            .cloned()
            .collect();
        // The same change was answered before. Ask again only where the answer was no.
        for rule in next["rules"].as_array_mut().into_iter().flatten() {
            if let Some(same) = prior.iter().find(|r| r["id"] == rule["id"] && r["state"] == rule["state"]) {
                rule["answer"] = same["answer"].clone();
            }
        }
        next["at"] = json!(now());
        if !d.private["changes"].is_object() {
            d.private["changes"] = json!({});
        }
        d.private["changes"][&input.key] = next.clone();
        let rows = d.private["changes"].as_object_mut().ok_or(Conflict("Invalid stored changes."))?;
        while rows.len() > KEPT {
            let Some(oldest) = rows
                .iter()
                .min_by(|a, b| a.1["at"].as_str().cmp(&b.1["at"].as_str()))
                .map(|(key, _)| key.clone())
            else {
                break;
            };
            rows.remove(&oldest);
        }
        Ok(next)
    })?))
}

pub(super) async fn answer(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: HeaderMap,
    Json(input): Json<Answer>,
) -> ApiResult<Value> {
    portal_only(&app, &headers)?;
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let name = input.name.trim();
        if name.is_empty() || name.len() > 120 || name.chars().any(char::is_control) || input.note.len() > 600
            || input.note.chars().any(char::is_control)
        {
            return Err(Invalid("Enter your name and a note of up to 600 characters on one line.".into()));
        }
        if d.rule_locked(d.record(&input.id)?) {
            return Err(Conflict("This rule is protected. Type the confirmation phrase to decide."));
        }
        let rule = d
            .private
            .get_mut("changes")
            .and_then(|rows| rows.get_mut(&input.key))
            .and_then(|row| row["rules"].as_array_mut())
            .and_then(|rules| rules.iter_mut().find(|r| r["id"] == *input.id))
            .ok_or(Missing("This change is no longer waiting. Commit again."))?;
        rule["answer"] = json!({"accept":input.accept,"name":name,"note":input.note.trim(),"at":now()});
        Ok(rule["answer"].clone())
    })?))
}
