//! Only an owner may change whether future edits need sign-off. A toggle never approves a request.
use super::{ApiError, ApiResult, App, validated};
use crate::{
    library,
    model::Scope,
    store::{StoreError::Conflict, now},
};
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Toggle {
    id: String,
    version: i64,
    // Sent by portals before 1.10. The rule's version is enough now.
    #[serde(default)]
    #[allow(dead_code)]
    sequence: Option<usize>,
    locked: bool,
}

pub(super) async fn change(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: HeaderMap,
    Json(input): Json<Toggle>,
) -> ApiResult<Value> {
    if !headers.contains_key(header::AUTHORIZATION)
        && (!headers.get("sec-fetch-site").is_some_and(|v| v == "same-origin")
            || !headers.contains_key(header::ORIGIN))
    {
        return Err(ApiError(StatusCode::FORBIDDEN, "owner_required", "Open the rule in the local portal.".into()));
    }
    Ok(Json(app.pool.with(&validated(scope)?, |d| {
        let id = input.id.clone();
        let rule = d.record(&id)?;
        library::generated_rule(rule)?;
        if rule["kind"] != "business-rule" || rule["generated"] == true {
            return Err(Conflict("Choose a written business rule."));
        }
        if rule["version"] != input.version || input.locked == d.rule_locked(rule) {
            return Err(Conflict("The rule changed. Reload it before changing its lock."));
        }
        // The lock is a field of the rule, with a line in its history like any edit.
        let mut next = rule.clone();
        let previous = next["fields"]["Locked"].as_str().unwrap_or_default().to_owned();
        let value = if input.locked { "yes" } else { "no" };
        next["fields"]["Locked"] = json!(value);
        next["version"] = json!(input.version + 1);
        let mut history = next["history"].as_array().cloned().unwrap_or_default();
        history.insert(0, json!({"field":"Locked","previous":previous,"value":value,
            "reason":if input.locked {"Locked in Contexture."} else {"Unlocked in Contexture."},
            "actor":"Local owner","at":now()}));
        next["history"] = json!(history);
        d.archive()?;
        d.records.insert(id.clone(), next);
        d.protected_change = Some(id.clone());
        // A review that was waiting for this rule is closed.
        if let Some(latest) = d.private.get_mut("protections")
            .and_then(|rows| rows.get_mut(&id)).and_then(Value::as_array_mut)
            .and_then(|rows| rows.last_mut()).filter(|row| row["state"] == "pending")
        {
            latest["state"] = json!("superseded");
        }
        Ok(json!({"locked":input.locked,"version":input.version + 1}))
    })?))
}
