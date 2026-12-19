//! An owner can defer documentation work. No change to the guide, approvals or tests.
use super::{ApiError, ApiResult, App, Role, validated};
use crate::{
    model::Scope,
    store::{
        self,
        StoreError::{Conflict, Invalid},
    },
};
use axum::{
    Json,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
};
use serde::Deserialize;
use serde_json::{Value, json};

const FORMAT: &str = "contexture-documentation-override/1";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Change {
    sequence: usize,
    enabled: bool,
    #[serde(default)]
    reason: String,
}

fn credential_required(app: &App) -> bool {
    app.credentials
        .accounts
        .iter()
        .any(|(role, _)| *role == Role::Owner)
}

fn policy(app: App, scope: Scope, change: Option<Change>) -> ApiResult<Value> {
    let route = scope.route();
    Ok(Json(app.pool.with_private(&scope, |dir| {
        let path = dir.join("documentation-override.json");
        let mut value = if path.try_exists()? {
            store::read(&path)?
        } else {
            json!({"format":FORMAT,"scope":route,"history":[]})
        };
        if value["format"] != FORMAT || value["scope"] != route {
            return Err(Conflict(
                "Check the documentation override for this workspace.",
            ));
        }
        let history = value["history"]
            .as_array_mut()
            .ok_or(Conflict("Invalid documentation override history."))?;
        for (i, event) in history.iter().enumerate() {
            if event["enabled"] != (i % 2 == 0)
                || !event["at"].is_string()
                || !event["reason"].is_string()
            {
                return Err(Conflict("Invalid documentation override event."));
            }
        }
        if let Some(input) = change {
            if history.len() != input.sequence || input.enabled == (history.len() % 2 == 1) {
                return Err(Conflict(
                    "The override changed. Reload Coverage and try again.",
                ));
            }
            if input.reason.chars().count() > 500 {
                return Err(Invalid("Keep the reason within 500 characters.".into()));
            }
            history.push(
                json!({"enabled":input.enabled,"at":store::now(),"reason":input.reason.trim()}),
            );
            store::replace(&path, &value)?;
        }
        let events = value["history"].as_array().unwrap();
        Ok(json!({"sequence":events.len(),"enabled":events.len()%2==1,
            "last":events.last(),"credential_required":credential_required(&app)}))
    })?))
}

pub(super) async fn status(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<Value> {
    policy(app, validated(scope)?, None)
}

pub(super) async fn change(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: HeaderMap,
    Json(input): Json<Change>,
) -> ApiResult<Value> {
    if !headers.contains_key(header::AUTHORIZATION)
        && (credential_required(&app)
            || !headers
                .get("sec-fetch-site")
                .is_some_and(|v| v == "same-origin")
            || !headers.contains_key(header::ORIGIN))
    {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "Use the local owner portal and supply the owner token if configured.".into(),
        ));
    }
    policy(app, validated(scope)?, Some(input))
}
