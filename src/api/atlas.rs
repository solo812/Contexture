// Authenticated routes for the Git-backed workspace. External identities can
// submit receipts only. They cannot use the ordinary read or edit endpoints.
use super::*;
use crate::{cases, explorer, studio, tasks};
use serde_json::Value;

pub(super) fn routes(app: &App, base: &str) -> Router<App> {
    let readers = Router::new()
        .route(&format!("{base}/context/explore"), post(explore))
        .route(&format!("{base}/context/indexing"), get(indexing))
        .route(&format!("{base}/context/studio"), get(read_studio))
        .route(
            &format!("{base}/context/cases"),
            get(read_cases).post(write_case),
        )
        .route_layer(middleware::from_fn_with_state(app.clone(), require_reader));
    let owners = Router::new()
        .route(&format!("{base}/context/diagrams"), get(diagrams))
        .route(&format!("{base}/context/studio"), post(write_studio))
        .route(
            &format!("{base}/context/tasks"),
            get(list_tasks).post(change_task),
        )
        .route_layer(middleware::from_fn_with_state(app.clone(), require_owner));
    readers
        .merge(owners)
        .route(&format!("{base}/context/cases/receipts"), post(receipt))
        .route(&format!("{base}/context/studio/runs"), post(ingest))
        .route(
            &format!("{base}/context/indexing/observations"),
            post(observe),
        )
}

async fn diagrams(
    State(app): State<App>,
    Path(scope): Path<Scope>,
) -> ApiResult<Value> {
    let scope = validated(scope)?;
    let graph = tokio::task::spawn_blocking(move || app.pool.diagrams(&scope))
        .await
        .map_err(|_| StoreError::Conflict("diagram reader unavailable"))??;
    Ok(Json(graph))
}

async fn explore(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    Json(input): Json<explorer::Query>,
) -> ApiResult<Value> {
    let scope = validated(scope)?;
    let mut value = tokio::task::spawn_blocking(move || {
        explorer::explore(&app.pool, scope, input, role == Role::Owner)
    })
    .await
    .map_err(|_| StoreError::Conflict("reader unavailable"))??;
    value["access"] = serde_json::json!(role);
    Ok(Json(value))
}
async fn indexing(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
) -> ApiResult<Value> {
    Ok(Json(
        app.pool
            .trace_index(&validated(scope)?, role == Role::Owner)?,
    ))
}
async fn read_studio(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    Query(input): Query<studio::Query>,
) -> ApiResult<Value> {
    let mut result = studio::read(&app.pool, validated(scope)?, input, role == Role::Owner).await?;
    if role.scoped()
        && let Some(detail) = result.get_mut("detail")
    {
        redact_memory(&mut detail["record"]);
    }
    Ok(Json(result))
}
async fn write_studio(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<studio::Change>,
) -> ApiResult<Value> {
    Ok(Json(
        studio::write(&app.pool, validated(scope)?, input).await?,
    ))
}
async fn read_cases(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    Query(input): Query<cases::Query>,
) -> ApiResult<Value> {
    Ok(Json(cases::read(
        &app.pool,
        validated(scope)?,
        role.actor(),
        input,
    )?))
}
async fn write_case(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Extension(role): Extension<Role>,
    Json(input): Json<cases::Change>,
) -> ApiResult<Value> {
    let actor = role.actor();
    if role.scoped() && !input.permits(actor) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "forbidden",
            "case action unavailable to this account".into(),
        ));
    }
    Ok(Json(cases::write(
        &app.pool,
        validated(scope)?,
        actor,
        input,
    )?))
}
fn receipt_actor(
    scope: &Scope,
    headers: &axum::http::HeaderMap,
) -> std::result::Result<cases::Actor, ApiError> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|s| s.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .filter(|s| validate_token(s));
    token
        .and_then(cases::authenticate)
        .filter(|_| {
            configured_scope("CONTEXTURE_CASE_SCOPE")
                .ok()
                .flatten()
                .as_ref()
                == Some(scope)
        })
        .ok_or(ApiError(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "scoped receipt credential required".into(),
        ))
}
async fn receipt(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: axum::http::HeaderMap,
    Json(input): Json<cases::Change>,
) -> ApiResult<Value> {
    let actor = receipt_actor(&scope, &headers)?;
    Ok(Json(cases::write(
        &app.pool,
        validated(scope)?,
        actor,
        input,
    )?))
}
async fn ingest(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: axum::http::HeaderMap,
    Json(input): Json<studio::Run>,
) -> ApiResult<Value> {
    if !matches!(receipt_actor(&scope, &headers)?, cases::Actor::Runner) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "forbidden",
            "runner required".into(),
        ));
    }
    Ok(Json(
        studio::ingest(
            &app.pool,
            validated(scope)?,
            "configured-runner".into(),
            input,
        )
        .await?,
    ))
}
async fn list_tasks(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<Value> {
    Ok(Json(tasks::read(&app.pool, &validated(scope)?)?))
}
async fn change_task(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<tasks::Command>,
) -> ApiResult<Value> {
    Ok(Json(tasks::change(&app.pool, &validated(scope)?, input)?))
}

async fn observe(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    headers: axum::http::HeaderMap,
    Json(input): Json<tasks::observations::Observation>,
) -> ApiResult<Value> {
    if !matches!(receipt_actor(&scope, &headers)?, cases::Actor::Runner) {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "forbidden",
            "runner required".into(),
        ));
    }
    Ok(Json(tasks::observations::ingest(
        &app.pool,
        validated(scope)?,
        input,
    )?))
}
