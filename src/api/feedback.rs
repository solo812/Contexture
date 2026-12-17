//! Local discussion belongs to the workspace, outside exports and rule approval receipts.
use super::*;
use crate::store::{
    Data,
    StoreError::{Conflict, Invalid, Missing},
    now,
};
use serde_json::{Value, json};
use std::collections::BTreeSet;

#[derive(Deserialize)]
pub(super) struct Filter {
    record: Option<String>,
    id: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Message {
    request: String,
    author: String,
    body: String,
    #[serde(default)]
    version: u64,
    id: Option<String>,
    record: Option<String>,
    title: Option<String>,
    kind: Option<String>,
    priority: Option<String>,
    status: Option<String>,
}

// A previously shared record can be restricted while a conversation is in flight.
// Recheck the thread and referenced IDs against current permissions on every request.
fn restricted(data: &Data) -> BTreeSet<String> {
    let mut hidden = crate::library::hidden_ids(data);
    for (id, record) in &data.records {
        if ["Access", "Source access"].iter().any(|k| {
            record["fields"][k]
                .as_str()
                .is_some_and(|v| v.trim().eq_ignore_ascii_case("private"))
        }) {
            hidden.insert(id.clone());
        }
    }
    hidden
}

fn owner_credential(app: &App) -> bool {
    app.credentials
        .accounts
        .iter()
        .any(|(role, _)| *role == Role::Owner)
}

pub(super) async fn list(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    Query(filter): Query<Filter>,
) -> ApiResult<Value> {
    let scope = validated(scope)?;
    let result = app.pool.with(&scope, |data| {
        let hidden = restricted(data);
        let mut threads: Vec<_> = data.private["feedback"]
            .as_object()
            .into_iter()
            .flat_map(|map| map.values())
            .filter(|item| filter.id.as_ref().is_none_or(|id| item["id"] == *id))
            .filter(|item| {
                filter
                    .record
                    .as_ref()
                    .is_none_or(|record| item["record"] == *record)
            })
            .filter(|item| data.records.contains_key(item["record"].as_str().unwrap_or_default())
                && !crate::library::mentions_hidden(item, &hidden))
            .collect();
        threads.sort_by(|a, b| b["updated_at"].as_str().cmp(&a["updated_at"].as_str()));
        Ok(json!({"threads":threads,"role":role,"credential_required":role==Role::Owner && owner_credential(&app)}))
    })?;
    Ok(Json(result))
}

fn prose(s: &str, max: usize) -> bool {
    !s.trim().is_empty()
        && s.chars().count() <= max
        && !s.chars().any(|ch| ch.is_control() && ch != '\n')
}

pub(super) async fn write(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    headers: axum::http::HeaderMap,
    Json(input): Json<Message>,
) -> ApiResult<Value> {
    let scope = validated(scope)?;
    if role == Role::Owner && owner_credential(&app) && !headers.contains_key(header::AUTHORIZATION)
    {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "Enter the configured owner credential to post as owner.".into(),
        ));
    }
    if role != Role::Owner
        && (input.status.is_some() || input.id.is_some() && input.priority.is_some())
    {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "Only an owner can change priority or status.".into(),
        ));
    }
    let result = app.pool.with(&scope, |data| {
        if !(8..=80).contains(&input.request.len())
            || !input
                .request
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
            || !prose(&input.author, 80)
            || input.author.contains('\n')
            || !prose(&input.body, 4000)
            || input
                .priority
                .as_deref()
                .is_some_and(|p| !matches!(p, "low" | "normal" | "high" | "urgent"))
            || input
                .status
                .as_deref()
                .is_some_and(|s| !matches!(s, "open" | "in-progress" | "completed"))
        {
            return Err(Invalid(
                "Provide a unique request key, display name, message and valid options.".into(),
            ));
        }
        let digest = hash(serde_json::to_vec(&(&role, &input))?);
        let id = input
            .id
            .clone()
            .unwrap_or_else(|| format!("request-{}", &hash(&input.request)[..16]));
        let record = if input.id.is_some() {
            data.private["feedback"][&id]["record"].as_str()
        } else {
            input.record.as_deref()
        }
        .ok_or(Missing("Select a shared record."))?;
        let hidden = restricted(data);
        if !data.records.contains_key(record)
            || hidden.contains(record)
            || crate::library::mentions_hidden(&data.private["feedback"][&id], &hidden)
        {
            return Err(Missing("Select a shared record."));
        }
        if crate::library::mentions_hidden(&json!([input.author, input.title, input.body]), &hidden)
        {
            return Err(Invalid(
                "Remove references to restricted records before sharing.".into(),
            ));
        }
        let receipt = &data.private["feedback_requests"][&input.request];
        if !receipt.is_null() {
            if receipt != &digest {
                return Err(Conflict("Request key was already used."));
            }
            return Ok(data.private["feedback"][&id].clone());
        }
        let at = now();
        let mut thread = data.private["feedback"][&id].clone();
        if input.id.is_none() {
            if !thread.is_null()
                || input.version != 0
                || input.status.is_some()
                || !input
                    .title
                    .as_deref()
                    .is_some_and(|s| prose(s, 160) && !s.contains('\n'))
                || !matches!(
                    input.kind.as_deref(),
                    Some("question" | "enhancement" | "must-change")
                )
            {
                return Err(Invalid("Provide a new title and a request type.".into()));
            }
            thread = json!({"id":id,"record":record,"kind":input.kind,"title":input.title,
                "priority":"normal","status":"open","created_at":at,"messages":[]});
        } else if thread["version"] != input.version {
            return Err(Conflict(
                "The conversation changed. Refresh and read the latest reply.",
            ));
        } else if input.title.is_some() || input.record.is_some() || input.kind.is_some() {
            return Err(Invalid(
                "Replies must keep the original subject and record.".into(),
            ));
        }
        if let Some(p) = input.priority {
            thread["priority"] = json!(p);
        }
        if let Some(s) = input.status {
            thread["status"] = json!(s);
        }
        thread["updated_at"] = json!(at);
        thread["version"] = json!(input.version + 1);
        let msg = json!({"author":input.author.trim(),"role":role,"body":input.body.trim(),
            "at":at,"priority":thread["priority"],"status":thread["status"]});
        thread["messages"]
            .as_array_mut()
            .ok_or(Conflict("Invalid stored conversation."))?
            .push(msg);
        data.private["feedback_requests"][input.request] = json!(digest);
        data.private["feedback"][&id] = thread.clone();
        Ok(thread)
    })?;
    Ok(Json(result))
}
