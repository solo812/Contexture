//! Only an owner may change whether future edits need sign-off. A toggle never approves a request.
use super::{ApiError, ApiResult, App, validated};
use crate::{
    library,
    model::{Scope, hash},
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
    sequence: usize,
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
        let id = &input.id;
        let rule = d.record(id)?;
        library::generated_rule(rule)?;
        if rule["kind"] != "business-rule" || rule["generated"] == true {
            return Err(Conflict("Choose a written business rule."));
        }
        if d.meta.get("rule_locks").is_some_and(|locks| !locks.is_object()) {
            return Err(Conflict("Check the rule lock history before continuing."));
        }
        let prior = &d.meta["rule_locks"][id];
        let mut history = prior["history"].as_array().cloned().unwrap_or_default();
        if rule["version"] != input.version || history.len() != input.sequence
            || input.locked == d.rule_locked(rule)
        {
            return Err(Conflict("The rule changed. Reload it before changing its lock."));
        }
        let digest = if input.locked {
            Some(hash(serde_json::to_vec(&d.file_form(id, rule)?.ok_or(Conflict("Choose a written rule."))?)?))
        } else {
            None
        };
        history.push(json!({"at":now(),"locked":input.locked}));
        d.archive()?;
        let lock = json!({"digest":digest,"history":history});
        d.meta["rule_locks"][id] = lock.clone();
        // Keep evidence of the owner's explicit choice outside the checkout.
        // A hand-edited index alone cannot establish an authorized unlock.
        d.private["rule_locks"][id] = lock;
        if let Some(latest) = d.private.get_mut("protections")
            .and_then(|rows| rows.get_mut(id)).and_then(Value::as_array_mut)
            .and_then(|rows| rows.last_mut()).filter(|row| row["state"] == "pending")
        {
            latest["state"] = json!("superseded");
        }
        Ok(json!({"locked":input.locked}))
    })?))
}
