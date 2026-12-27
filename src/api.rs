mod atlas;
mod approvers;
mod changes;
mod protection;
mod rule_lock;
mod documentation;
mod usage;
mod feedback;
use std::{collections::HashMap, fs, net::SocketAddr, path::PathBuf, sync::Arc, time::Duration};

use anyhow::{Context, Result, ensure};
use axum::{
    Extension, Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, Request, State},
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use crate::store::Store as Backend;
use subtle::ConstantTimeEq;

use crate::{
    catalog, library,
    model::{MAX_INVENTORY_BYTES, Refresh, Review, Scope, Submission, hash},
    store::{self, StoreError},
};

type CatalogResponse = serde_json::Value;
const USAGE_ROUTE: &str = "/api/v1/usage/{repo}/{worktree}/{product}";

#[derive(Clone)]
struct App {
    pool: Backend,
    credentials: Arc<Credentials>,
    portal: Arc<Portal>,
    preview_scope: Option<Scope>,
    handbook_preview: Option<Scope>,
    customer:Option<(Scope,String)>,
}

struct Credentials {
    accounts: Vec<(Role,String)>,
    case_scope: Option<Scope>,
}

impl Credentials {
    fn load() -> Result<Self> {
        let case_scope = configured_scope("CONTEXTURE_CASE_SCOPE")?;
        let mut accounts = Vec::new();
        let mut used = std::collections::HashSet::new();
        // Fail closed before binding a socket. A durable account must not
        // also authenticate as a reviewer, customer or receipt producer.
        for (name, role) in [
            ("CONTEXTURE_OWNER_TOKEN", Some(Role::Owner)),
            ("CONTEXTURE_AGENT_TOKEN", Some(Role::Agent)),
            ("CONTEXTURE_READER_TOKEN", Some(Role::Reader)),
            ("CONTEXTURE_REPORTER_TOKEN", Some(Role::Reporter)),
            ("CONTEXTURE_CUSTOMER_TOKEN", None),
            ("CONTEXTURE_ENGINEERING_TOKEN", None),
            ("CONTEXTURE_QA_TOKEN", None),
            ("CONTEXTURE_RUNNER_TOKEN", None),
            ("CONTEXTURE_RELEASE_TOKEN", None),
        ] {
            if std::env::var_os(name).is_none_or(|s|s.is_empty()) {continue}
            let digest=hash(credential(name)?);
            ensure!(used.insert(digest.clone()),"all Contexture credentials must be distinct");
            if let Some(role)=role {
                ensure!(!role.scoped() || case_scope.is_some(),
                    "{name} requires CONTEXTURE_CASE_SCOPE");
                accounts.push((role,digest));
            }
        }
        Ok(Self {
            accounts,
            case_scope,
        })
    }
}

pub fn validate_token(token: &str) -> bool {
    (32..=128).contains(&token.len())
        && token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn credential(name: &str) -> Result<String> {
    let token = std::env::var(name).with_context(|| format!("set {name}"))?;
    ensure!(
        validate_token(&token),
        "{name} must be a 32–128 character URL-safe token"
    );
    Ok(token)
}

pub async fn serve(bind: SocketAddr) -> Result<()> {
    ensure!(bind.ip().is_loopback() || (bind.ip().is_unspecified()
        && std::env::var("CONTEXTURE_CONTAINER").as_deref()==Ok("1")),
        "serve requires a loopback address outside the local container");
    let credentials=Credentials::load()?;
    let customer=if let Some(scope)=configured_scope("CONTEXTURE_CUSTOMER_SCOPE")? {
        let digest=hash(credential("CONTEXTURE_CUSTOMER_TOKEN")?);
        Some((scope,digest))
    } else {None};
    let state = App {
        customer,
        pool: Backend::open()?,
        credentials: Arc::new(credentials),
        portal: Arc::new(Portal::load()?),
        preview_scope: configured_scope("CONTEXTURE_PREVIEW_SCOPE")?,
        handbook_preview: configured_scope("CONTEXTURE_LOCAL_HANDBOOK_SCOPE")?,
    };
    let workspace = "/workspaces/{repo}/{worktree}/{product}";
    let directory=Router::new()
        .route("/workspaces", get(workspaces))
        .route_layer(middleware::from_fn_with_state(state.clone(), require_directory));
    let readers = Router::new()
        .route(workspace, get(status))
        .route(&format!("{workspace}/context/search"),get(handbook_search))
        .route(&format!("{workspace}/context/detail"),get(read_detail))
        .route(&format!("{workspace}/context/ontology"),get(read_ontology))
        .route(&format!("{workspace}/context/captures/{{digest}}"),get(captured_library))
        .route(&format!("{workspace}/context"), get(read_library))
        .route(&format!("{workspace}/usage"), get(usage::list))
        .route_layer(middleware::from_fn_with_state(state.clone(), require_reader));
    let agents = Router::new()
        .route(&format!("{workspace}/context/protection"), get(protection::list).post(protection::propose))
        .route(&format!("{workspace}/context/feedback"), get(feedback::list).post(feedback::write))
        .route(&format!("{workspace}/context/changes"), get(changes::list).post(changes::open))
        .route(
            &format!("{workspace}/context/proposals"),
            get(context_proposals).post(propose_context),
        )
        .route(&format!("{workspace}/telemetry"),get(telemetry))
        .route(&format!("{workspace}/context/lookup"), post(lookup_library))
        .route(&format!("{workspace}/plan"), get(plan))
        .route(&format!("{workspace}/inventories"), post(refresh))
        .route(
            &format!("{workspace}/proposals"),
            get(proposals).post(propose),
        )
        .route(&format!("{workspace}/records"), get(records))
        .route(&format!("{workspace}/catalog"), get(get_catalog))
        .route_layer(middleware::from_fn_with_state(state.clone(), require_agent));
    let owners = Router::new()
        .route(&format!("{workspace}/context/documentation-override"), get(documentation::status).post(documentation::change))
        .route(&format!("{workspace}/context/rule-lock"), post(rule_lock::change))
        .route(&format!("{workspace}/context/protection/decide"), post(protection::decide))
        .route(&format!("{workspace}/context/changes/answer"), post(changes::answer))
        .route(&format!("{workspace}/context/protection/approver"), post(approvers::enrol))
        .route(&format!("{workspace}/context/publication"),get(publication_policy).post(approve_publication))
        .route(workspace, post(attach))
        .route(&format!("{workspace}/context/decide"), post(decide_context))
        .route(&format!("{workspace}/context/create"), post(create_context))
        .route(&format!("{workspace}/context/rule-review"), post(review_mapping))
        .route(
            &format!("{workspace}/context/import"),
            post(import_library).layer(DefaultBodyLimit::max(32 * 1024 * 1024)),
        )
        .route(&format!("{workspace}/context/edit"), post(edit_library))
        .route(&format!("{workspace}/context/detail"),post(save_detail).layer(DefaultBodyLimit::max(12 * 1024 * 1024)))
        .route(&format!("{workspace}/catalog"), post(publish_catalog))
        .route(
            &format!("{workspace}/proposals/{{id}}/review"),
            post(review),
        )
        .route_layer(middleware::from_fn_with_state(state.clone(), require_owner));
    let owners = owners.merge(atlas::routes(&state, workspace));
    let router = Router::new()
        .route("/", get(portal_index))
        .route("/assets/{name}", get(portal_asset))
        // Pages of the host application report usage here. No credential: the
        // handler accepts only the origins in the product's inspector settings.
        .route(USAGE_ROUTE, post(usage::receive))
        .route("/api/v1/customer/knowledge",post(customer_knowledge))
        .route("/api/v1/customer/knowledge/{key}",get(customer_record))
        .route("/api/v1/customer/knowledge/{key}/export",get(customer_export))
        .route("/health/live", get(|| async { StatusCode::NO_CONTENT }))
        .route("/health/ready", get(ready))
        .route("/api/v1/preview/workspaces", get(preview_workspaces))
        .route("/api/v1/preview/workspaces/{repo}/{worktree}/{product}/context/captures/{digest}",get(preview_capture))
        .route("/api/v1/preview/workspaces/{repo}/{worktree}/{product}/context/search",get(preview_search))
        .route("/api/v1/preview/workspaces/{repo}/{worktree}/{product}/context", get(preview_library))
        .route(
            "/api/v1/preview/workspaces/{repo}/{worktree}/{product}/catalog",
            get(preview_catalog),
        )
        .nest("/api/v1", directory.merge(readers).merge(agents).merge(owners))
        .layer(DefaultBodyLimit::max(MAX_INVENTORY_BYTES))
        .layer(middleware::from_fn(local_response))
        .with_state(state.clone());
    let listener = tokio::net::TcpListener::bind(bind).await?;
    crate::tasks::start(state.pool.clone());
    eprintln!("Contexture listening on {bind}");
    axum::serve(listener, router)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

async fn local_response(req: Request, next: Next) -> Response {
    let host_allowed = req
        .headers()
        .get(header::HOST)
        .and_then(|header| header.to_str().ok())
        .and_then(|value| value.parse::<axum::http::uri::Authority>().ok())
        .is_some_and(|authority| matches!(authority.host(), "localhost" | "127.0.0.1" | "[::1]"));
    if !host_allowed {
        return ApiError(
            StatusCode::BAD_REQUEST,
            "unsupported_host",
            "use the Contexture loopback address".into(),
        )
        .into_response();
    }
    // Direct links can originate in any application. Their subsequent API
    // requests must come from the portal itself, including on localhost.
    // The usage receiver checks the origin against the product's own settings.
    if req.uri().path().starts_with("/api/") && !(req.method() == axum::http::Method::POST
        && usage::scope_from(req.uri().path()).is_some())
    {
        let headers = req.headers();
        let origin = format!("http://{}", headers[header::HOST].to_str().unwrap_or_default());
        if headers.get(header::ORIGIN).is_some_and(|v| v.as_bytes()!=origin.as_bytes())
            || headers.get("sec-fetch-site").is_some_and(|v| v!="same-origin" && v!="none")
        {
            return ApiError(StatusCode::FORBIDDEN,"foreign_origin","open the local portal directly".into()).into_response();
        }
    }
    let mut response = next.run(req).await;
    response.headers_mut().insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

async fn ready(State(app): State<App>) -> StatusCode {
    match store::workspaces(&app.pool).await {
        Ok(_) => StatusCode::NO_CONTENT,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

// The read allowlist is separate from the agent and owner routers. A new
// write endpoint cannot become available by changing a role comparison.
enum Access {
    Directory,
    Read(HashMap<String,String>),
    Agent,
    Owner,
}

async fn require_directory(State(app):State<App>,req:Request,next:Next)->Response{
    authorize(&app.credentials,req,next,Access::Directory).await
}

async fn require_reader(
    State(app): State<App>, Path(params):Path<HashMap<String,String>>, req:Request, next:Next,
) -> Response {
    authorize(&app.credentials,req,next,Access::Read(params)).await
}

async fn require_agent(State(app): State<App>, req: Request, next: Next) -> Response {
    authorize(&app.credentials, req, next, Access::Agent).await
}

async fn require_owner(State(app): State<App>, req: Request, next: Next) -> Response {
    authorize(&app.credentials, req, next, Access::Owner).await
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Role {
    Owner,
    Agent,
    Reporter,
    Reader,
}

impl Role {
    fn scoped(self)->bool {
        matches!(self,Self::Reader|Self::Reporter)
    }
    fn actor(self)->crate::cases::Actor {
        match self {
            Self::Owner=>crate::cases::Actor::Owner,
            Self::Agent=>crate::cases::Actor::Agent,
            Self::Reporter=>crate::cases::Actor::Reporter,
            Self::Reader=>crate::cases::Actor::Reader,
        }
    }
}

async fn authorize(
    credentials: &Credentials,
    mut req: Request,
    next: Next,
    access: Access,
) -> Response {
    let token = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|header| header.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .filter(|token| validate_token(token));
    // Single-user workstation. A supplied automation credential must still
    // match its assigned role. Never promote a rejected credential to owner.
    let role = if !req.headers().contains_key(header::AUTHORIZATION) {
        Some(if req.headers().get("x-contexture-client").is_some_and(|v|v=="agent") {
            Role::Agent
        } else { Role::Owner })
    } else { token.map(hash).and_then(|digest| {
        credentials.accounts.iter().find_map(|(role,expected)|
            bool::from(digest.as_bytes().ct_eq(expected.as_bytes())).then_some(*role))
    }) };
    match role {
        Some(role) if matches!(access,Access::Owner) && role!=Role::Owner => ApiError(
            StatusCode::FORBIDDEN,
            "owner_required",
            "this action requires owner access".into(),
        )
        .into_response(),
        Some(role) if role.scoped() && matches!(access,Access::Agent) =>
            ApiError(StatusCode::FORBIDDEN,"agent_required","agent or owner access required".into()).into_response(),
        Some(role) => {
            if let Access::Read(params)=access
                && role.scoped()
                && !credentials.case_scope.as_ref().is_some_and(|scope|
                    params.get("repo")==Some(&scope.repo)
                    && params.get("worktree")==Some(&scope.worktree)
                    && params.get("product")==Some(&scope.product))
            {
                return ApiError(StatusCode::NOT_FOUND,"not_found","workspace unavailable".into()).into_response();
            }
            req.extensions_mut().insert(role);
            next.run(req).await
        }
        None => {
            // A pre-upgrade MCP process still forwards the server's message.
            // Give it a recovery path without accepting its old credential.
            let message = if matches!(access, Access::Directory)
                || req.uri().path().ends_with("/context/lookup")
            {
                "Invalid API credential. For an existing session, reconnect Contexture MCP. \
                 For a local review, use the installed CLI from the host root with CONTEXTURE_PRODUCT \
                 and context --id ID --brief, or read the authorized Git guide. Check any explicit \
                 CONTEXTURE_TOKEN without printing it."
            } else {
                "invalid API credential"
            };
            ApiError(StatusCode::UNAUTHORIZED, "unauthorized", message.into()).into_response()
        }
    }
}

#[derive(Serialize)]
struct WorkspaceDirectory {
    role: Role,
    workspaces: Vec<store::Status>,
}

async fn workspaces(
    State(app): State<App>,
    Extension(role): Extension<Role>,
) -> ApiResult<WorkspaceDirectory> {
    let workspaces=if role.scoped(){
        let scope=app.credentials.case_scope.clone().ok_or(StoreError::Missing("workspace unavailable"))?;
        vec![store::status(&app.pool,scope).await?]
    }else{
        store::workspaces(&app.pool).await?
    };
    Ok(Json(WorkspaceDirectory {
        role,
        workspaces,
    }))
}

#[derive(Default)]
struct Portal {
    index: Option<Bytes>,
    assets: HashMap<String, Asset>,
}

struct Asset {
    content_type: &'static str,
    body: Bytes,
}

impl Portal {
    fn load() -> Result<Self> {
        let configured = std::env::var_os("CONTEXTURE_UI_DIR");
        let dir = configured
            .as_ref()
            .map_or_else(|| PathBuf::from("web/dist"), PathBuf::from);
        let index = match fs::read(dir.join("index.html")) {
            Ok(index) => index.into(),
            Err(error) if configured.is_none() && error.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Self::default());
            }
            Err(error) => {
                return Err(error)
                    .with_context(|| format!("load the Contexture portal from {}", dir.display()));
            }
        };

        let mut assets = HashMap::new();
        for entry in fs::read_dir(dir.join("assets")).context("load Contexture portal assets")? {
            let entry = entry?;
            if !entry.file_type()?.is_file() {
                continue;
            }
            let content_type = match entry.path().extension().and_then(|ext| ext.to_str()) {
                Some("js" | "mjs") => "text/javascript; charset=utf-8",
                Some("css") => "text/css; charset=utf-8",
                Some("svg") => "image/svg+xml",
                Some("png") => "image/png",
                Some("jpeg" | "jpg") => "image/jpeg",
                Some("webp") => "image/webp",
                Some("woff") => "font/woff",
                Some("woff2") => "font/woff2",
                _ => continue,
            };
            if let Ok(name) = entry.file_name().into_string() {
                let body = fs::read(entry.path())?.into();
                assets.insert(name, Asset { content_type, body });
            }
        }
        Ok(Self {
            index: Some(index),
            assets,
        })
    }
}

fn portal_response(content_type: &'static str, body: Bytes) -> Response {
    ([
        (header::CONTENT_TYPE, content_type),
        (header::CONTENT_SECURITY_POLICY, "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
        (header::REFERRER_POLICY, "no-referrer"),
    ], body).into_response()
}

async fn portal_index(State(app): State<App>) -> Response {
    match &app.portal.index {
        Some(index) => portal_response("text/html; charset=utf-8", index.clone()),
        None => "Contexture onboarding. Use the contexture CLI or build the browser portal with npm --prefix web run build.\n".into_response(),
    }
}

async fn portal_asset(State(app): State<App>, Path(name): Path<String>) -> Response {
    match app.portal.assets.get(&name) {
        Some(asset) => portal_response(asset.content_type, asset.body.clone()),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

type ApiResult<T> = std::result::Result<Json<T>, ApiError>;
struct ApiError(StatusCode, &'static str, String);

#[derive(Serialize)]
struct ErrorBody {
    code: &'static str,
    message: String,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.0,
            Json(ErrorBody {
                code: self.1,
                message: self.2,
            }),
        )
            .into_response()
    }
}

impl From<StoreError> for ApiError {
    fn from(error: StoreError) -> Self {
        let (status, code) = match error {
            StoreError::Invalid(_) => (StatusCode::UNPROCESSABLE_ENTITY, "invalid_input"),
            StoreError::Missing(_) => (StatusCode::NOT_FOUND, "not_found"),
            StoreError::Conflict(_) => (StatusCode::CONFLICT, "conflict"),
            _ => (StatusCode::SERVICE_UNAVAILABLE, "storage_unavailable"),
        };
        Self(status, code, error.to_string())
    }
}

fn validated(scope: Scope) -> std::result::Result<Scope, ApiError> {
    scope
        .validate()
        .map_err(|error| StoreError::Invalid(error.to_string()))?;
    Ok(scope)
}

async fn attach(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<Refresh>,
) -> ApiResult<store::Status> {
    Ok(Json(
        store::refresh(&app.pool, validated(scope)?, input, true).await?,
    ))
}

async fn refresh(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<Refresh>,
) -> ApiResult<store::Status> {
    Ok(Json(
        store::refresh(&app.pool, validated(scope)?, input, false).await?,
    ))
}

async fn status(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<store::Status> {
    Ok(Json(store::status(&app.pool, validated(scope)?).await?))
}

async fn plan(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<store::Plan> {
    Ok(Json(store::plan(&app.pool, validated(scope)?).await?))
}

async fn propose(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<Submission>,
) -> ApiResult<store::Proposal> {
    Ok(Json(
        store::propose(&app.pool, validated(scope)?, input).await?,
    ))
}

#[derive(Deserialize)]
struct ProposalFilter {
    state: Option<String>,
    before: Option<i64>,
}

async fn proposals(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Query(filter): Query<ProposalFilter>,
) -> ApiResult<Vec<store::Proposal>> {
    let state = filter.state.as_deref().unwrap_or("pending");
    if !matches!(state, "pending" | "accepted" | "rejected" | "all") {
        return Err(StoreError::Invalid("invalid proposal state".into()).into());
    }
    Ok(Json(
        store::proposals(&app.pool, validated(scope)?, state, filter.before).await?,
    ))
}

#[derive(Deserialize)]
struct RecordFilter {
    after: Option<i64>,
}

async fn records(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Query(filter): Query<RecordFilter>,
) -> ApiResult<Vec<store::Record>> {
    Ok(Json(
        store::records(
            &app.pool,
            validated(scope)?,
            filter.after.unwrap_or_default(),
        )
        .await?,
    ))
}

#[derive(Deserialize)]
struct ScopedProposal {
    repo: String,
    worktree: String,
    product: String,
    id: i64,
}

async fn review(
    State(app): State<App>,
    Path(path): Path<ScopedProposal>,
    Json(input): Json<Review>,
) -> ApiResult<store::Proposal> {
    let scope = Scope {
        repo: path.repo,
        worktree: path.worktree,
        product: path.product,
    };
    Ok(Json(
        store::review(&app.pool, validated(scope)?, path.id, input).await?,
    ))
}

fn configured_scope(name: &str) -> Result<Option<Scope>> {
    let Ok(config) = std::env::var(name) else {
        return Ok(None);
    };
    if config.is_empty() {
        return Ok(None);
    }
    let keys = config.split('/').collect::<Vec<_>>();
    ensure!(
        keys.len() == 3,
        "{name} must be repo/worktree/product"
    );
    let scope = Scope {
        repo: keys[0].into(),
        worktree: keys[1].into(),
        product: keys[2].into(),
    };
    scope.validate()?;
    Ok(Some(scope))
}

#[derive(Serialize)]
struct PreviewWorkspaces {
    workspaces: Vec<store::Status>,
}

async fn preview_workspaces(State(app): State<App>) -> ApiResult<PreviewWorkspaces> {
    let mut workspaces = Vec::new();
    if let Some(scope) = app.preview_scope {
        match store::status(&app.pool, scope).await {
            Ok(status) => workspaces.push(status),
            Err(StoreError::Missing(_)) => {}
            Err(error) => return Err(error.into()),
        }
    }
    if let Some(scope) = app.handbook_preview {
        match store::status(&app.pool, scope.clone()).await {
            Ok(mut status) => {
                status.has_context = Some(true);
                workspaces.retain(|w| w.scope != scope);
                workspaces.push(status);
            }
            Err(StoreError::Missing(_)) => {}
            Err(error) => return Err(error.into()),
        }
    }
    Ok(Json(PreviewWorkspaces { workspaces }))
}

// Reader previews and scoped accounts never receive private agent memory.
fn reader_copy(mut book: serde_json::Value) -> serde_json::Value {
    for record in book["records"].as_array_mut().into_iter().flatten() {
        redact_memory(record);
    }
    book
}

fn redact_memory(record:&mut serde_json::Value){
        if let Some(fields) = record["fields"].as_object_mut() {
            fields.remove("Agent context");
        }
        if let Some(history) = record["history"].as_array_mut() {
            history.retain(|edit| edit["field"] != "Agent context");
        }
        if let Some(fields) = record["editable"].as_array_mut() {
            fields.retain(|field| field != "Agent context");
        }
}

async fn preview_library(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<serde_json::Value> {
    if app.handbook_preview.as_ref() != Some(&scope) {
        return Err(StoreError::Missing("product guide preview is unavailable").into());
    }
    Ok(Json(reader_copy(library::read(&app.pool, validated(scope)?, false).await?)))
}

async fn preview_catalog(
    State(app): State<App>,
    Path(scope): Path<Scope>,
) -> ApiResult<CatalogResponse> {
    let scope = validated(scope)?;
    if app.preview_scope.as_ref() != Some(&scope) {
        return Err(StoreError::Missing("catalog preview is unavailable").into());
    }
    Ok(Json(store::preview_catalog(&app.pool, scope).await?))
}

async fn get_catalog(
    State(app): State<App>,
    Path(scope): Path<Scope>,
) -> ApiResult<CatalogResponse> {
    Ok(Json(store::catalog(&app.pool, validated(scope)?).await?))
}

async fn publish_catalog(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<catalog::Publish>,
) -> ApiResult<CatalogResponse> {
    Ok(Json(
        store::publish_catalog(&app.pool, validated(scope)?, input).await?,
    ))
}

async fn read_library(
    Extension(role): Extension<Role>,
    State(app): State<App>,
    Path(scope): Path<Scope>,
) -> ApiResult<serde_json::Value> {
    let result=library::read(&app.pool, validated(scope)?, role.eq(&Role::Owner)).await?;
    Ok(Json(if role.scoped(){reader_copy(result)}else{result}))
}
async fn import_library(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Import>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::import(&app.pool, validated(scope)?, input).await?,
    ))
}
async fn edit_library(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Edit>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::edit(&app.pool, validated(scope)?, input).await?,
    ))
}

#[derive(Deserialize)]
struct DetailQuery { id: String }

async fn read_detail(
    Extension(role): Extension<Role>, State(app): State<App>, Path(scope): Path<Scope>,
    Query(query): Query<DetailQuery>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(app.pool.with(&validated(scope)?, |d|
        app.pool.detail(d, &query.id, role == Role::Owner, None, false))?))
}

async fn save_detail(
    State(app): State<App>, Path(scope): Path<Scope>, Json(input): Json<store::details::Edit>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(app.pool.save_detail(&validated(scope)?, input)?))
}

async fn lookup_library(
    Extension(role): Extension<Role>,
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Lookup>,
) -> ApiResult<serde_json::Value> {
    let input=library::Lookup{owner:role==Role::Owner,..input};
    Ok(Json(
        library::lookup(&app.pool, validated(scope)?, input).await?,
    ))
}

async fn review_mapping(State(app): State<App>, Path(scope): Path<Scope>, Json(input): Json<library::RuleReview>) -> ApiResult<serde_json::Value> {
    Ok(Json(library::review_mapping(&app.pool, validated(scope)?, input).await?))
}

async fn create_context(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Create>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::create(&app.pool, validated(scope)?, input).await?,
    ))
}

async fn context_proposals(
    Extension(role): Extension<Role>,
    State(app): State<App>,
    Path(scope): Path<Scope>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::proposals(&app.pool, validated(scope)?, role.eq(&Role::Owner)).await?,
    ))
}
async fn propose_context(
    State(app): State<App>,
    Extension(role): Extension<Role>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Edit>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::propose(
            &app.pool,
            validated(scope)?,
            input,
            if role == Role::Owner {
                "Owner"
            } else {
                "Agent"
            },
        )
        .await?,
    ))
}
async fn decide_context(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Json(input): Json<library::Decision>,
) -> ApiResult<serde_json::Value> {
    Ok(Json(
        library::decide(&app.pool, validated(scope)?, input).await?,
    ))
}

#[derive(Deserialize)]
struct PolicyId { id:String, destination:Option<String> }
async fn publication_policy(State(app):State<App>,Path(scope):Path<Scope>,Query(input):Query<PolicyId>)->ApiResult<serde_json::Value>{
    Ok(Json(crate::publication::policy(&app.pool,validated(scope)?,input.id,input.destination).await?))
}
async fn approve_publication(State(app):State<App>,Path(scope):Path<Scope>,Json(input):Json<crate::publication::Approval>)->ApiResult<serde_json::Value>{
    Ok(Json(crate::publication::approve(&app.pool,validated(scope)?,input).await?))
}
async fn customer_knowledge(State(app):State<App>,headers:axum::http::HeaderMap,Json(input):Json<crate::publication::CustomerLookup>)->ApiResult<serde_json::Value>{
    let (scope,digest)=app.customer.as_ref().ok_or(StoreError::Missing("customer publication is offline"))?;
    let authorized=headers.get(header::AUTHORIZATION).and_then(|v|v.to_str().ok()).and_then(|v|v.strip_prefix("Bearer ")).filter(|v|validate_token(v)).is_some_and(|v|bool::from(hash(v).as_bytes().ct_eq(digest.as_bytes())));
    if !authorized {return Err(ApiError(StatusCode::UNAUTHORIZED,"unauthorized","customer credential required".into()));}
    // Only approved fields may leave through this boundary, including errors.
    let records = crate::publication::customer(&app.pool,scope,input).await.map_err(|_| {
        ApiError(StatusCode::SERVICE_UNAVAILABLE, "knowledge_unavailable", "Customer knowledge is unavailable.".into())
    })?;
    Ok(Json(records))
}

async fn customer_record(
    app: State<App>,
    headers: axum::http::HeaderMap,
    Path(key): Path<String>,
) -> ApiResult<serde_json::Value> {
    let lookup = crate::publication::CustomerLookup { key: Some(key), query: None };
    let Json(mut response) = customer_knowledge(app, headers, Json(lookup)).await?;
    let row = response["records"].as_array_mut().and_then(Vec::pop)
        .ok_or(StoreError::Missing("Customer record unavailable."))?;
    Ok(Json(row))
}

async fn customer_export(
    app: State<App>,
    headers: axum::http::HeaderMap,
    key: Path<String>,
) -> std::result::Result<Response,ApiError> {
    // Resolve the current publication again at download time. There is no
    // stored customer artifact that could survive a suspension or withdrawal.
    let record = customer_record(app, headers, key).await?;
    Ok(([(header::CONTENT_DISPOSITION, "attachment; filename=\"customer-knowledge.json\"")],
        record).into_response())
}

#[derive(Deserialize)]
struct CapturePath {repo:String,worktree:String,product:String,digest:String}
impl CapturePath {fn scope(&self)->Scope {Scope{repo:self.repo.clone(),worktree:self.worktree.clone(),product:self.product.clone()}}}
async fn captured_library(
    Extension(role): Extension<Role>,
    State(app): State<App>,
    Path(input): Path<CapturePath>,
) -> ApiResult<serde_json::Value> {
    let result=library::capture(&app.pool,validated(input.scope())?,input.digest, role.eq(&Role::Owner)).await?;
    Ok(Json(if role.scoped(){reader_copy(result)}else{result}))
}
async fn preview_capture(State(app):State<App>,Path(input):Path<CapturePath>)->ApiResult<serde_json::Value>{
    if app.handbook_preview.as_ref()!=Some(&input.scope()){return Err(StoreError::Missing("product guide preview unavailable").into());}
    // The unauthenticated preview exposes only the currently selected baseline.
    let current=library::read(&app.pool,input.scope(), false).await?;
    if current["capture"].as_str()!=Some(input.digest.as_str()){return Err(StoreError::Missing("this baseline requires workspace access").into());}
    Ok(Json(reader_copy(current)))
}

#[derive(Deserialize)]
struct TelemetryQuery { id:String }
async fn telemetry(Path(scope):Path<Scope>,Query(request):Query<TelemetryQuery>)->ApiResult<serde_json::Value>{
    let scope=validated(scope)?;
    let disconnected=serde_json::json!({"state":"No telemetry source connected","events":[]});
    let Some(origin)=std::env::var("CONTEXTURE_VICTORIALOGS_URL").ok().filter(|v|!v.is_empty()) else {return Ok(Json(disconnected));};
    let configured=std::env::var("CONTEXTURE_TELEMETRY_SCOPE").unwrap_or_default();
    if configured!=format!("{}/{}/{}",scope.repo,scope.worktree,scope.product) {return Ok(Json(disconnected));}
    if request.id.len()>200 || !request.id.bytes().all(|b|b.is_ascii_alphanumeric() || b"-:_.".contains(&b)) {
        return Err(StoreError::Invalid("invalid telemetry record ID".into()).into());
    }
    let query=format!("contexture_product:=\"{}\" contexture_worktree:=\"{}\" contexture_record:=\"{}\" | fields _time,http_status,duration_ms,rule_key",scope.product,scope.worktree,request.id);
    let unavailable=||ApiError(StatusCode::SERVICE_UNAVAILABLE,"telemetry_unavailable","Telemetry source unavailable".into());
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(4)).build().map_err(|_|unavailable())?;
    let mut response=client.get(format!("{}/select/logsql/query",origin.trim_end_matches('/')))
        .query(&[("query",query.as_str()),("limit","50"),("start","15m"),("end","now")]).send().await.map_err(|_|unavailable())?.error_for_status().map_err(|_|unavailable())?;
    let mut body=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|unavailable())? {
        if body.len()+chunk.len()>65536 {return Err(unavailable());}
        body.extend_from_slice(&chunk);
    }
    let mut events=Vec::new();
    for line in std::str::from_utf8(&body).map_err(|_|unavailable())?.lines().take(50) {
        let row:serde_json::Value=serde_json::from_str(line).map_err(|_|unavailable())?;
        let duration=row["duration_ms"].as_str().and_then(|v|v.parse::<f64>().ok()).filter(|n|n.is_finite() && *n>=0.);
        let status=row["http_status"].as_str().and_then(|v|v.parse::<u16>().ok()).filter(|n|(100..=599).contains(n));
        let time=row["_time"].as_str().filter(|v|v.len()<=40 && v.bytes().all(|b|b.is_ascii_digit() || b"-:TZ.+".contains(&b)));
        let rule=row["rule_key"].as_str().filter(|v|v.len()<=100 && v.bytes().all(|b|b.is_ascii_alphanumeric() || b"-:_".contains(&b)));
        events.push(serde_json::json!({"at":time,"status":status,"duration_ms":duration,"rule":rule}));
    }
    Ok(Json(serde_json::json!({"state":"Connected","source":"VictoriaLogs","range":"Last 15 minutes","events":events})))
}

#[derive(Deserialize)]
struct SearchQuery {q:String, #[serde(default)] source:bool, #[serde(default)] short:bool, capture:Option<String>}
async fn handbook_search(
    Extension(role): Extension<Role>,
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Query(input): Query<SearchQuery>,
) -> ApiResult<Vec<serde_json::Value>> {
    if role.scoped(){
        let scope=validated(scope)?;
        let book=reader_copy(match input.capture {
            Some(digest)=>library::capture(&app.pool,scope,digest,false).await?,
            None=>library::read(&app.pool,scope,false).await?,
        });
        return Ok(Json(library::search(book["records"].as_array().unwrap(), &input.q, None,
            input.source, if input.short {6} else {20000}, 0)))
    }
    Ok(Json(library::ranked(&app.pool,&validated(scope)?,&input.q,None,input.source,if input.short{6}else{20000},0,input.capture.as_deref(), role.eq(&Role::Owner)).await?))
}
async fn preview_search(State(app):State<App>,Path(scope):Path<Scope>,Query(input):Query<SearchQuery>)->ApiResult<Vec<serde_json::Value>>{
    if app.handbook_preview.as_ref()!=Some(&scope){return Err(StoreError::Missing("product guide preview unavailable").into());}
    if let Some(digest)=&input.capture {
        let current = library::read(&app.pool,scope.clone(), false).await?["capture"].as_str().map(str::to_owned);
        if current.as_ref()!=Some(digest) {return Err(StoreError::Missing("this baseline requires workspace access").into());}
    }
    {
        let book = reader_copy(library::read(&app.pool, validated(scope)?, false).await?);
        Ok(Json(library::search(book["records"].as_array().unwrap(), &input.q, None,
            input.source, if input.short {6} else {20000}, 0)))
    }
}

#[derive(Deserialize)]
struct OntologyQuery {focus:Option<String>, depth:Option<usize>}
// The typed relationships, constraint findings and glossary of one product guide.
async fn read_ontology(
    State(app): State<App>,
    Path(scope): Path<Scope>,
    Query(input): Query<OntologyQuery>,
) -> ApiResult<serde_json::Value> {
    let book = reader_copy(library::read(&app.pool, validated(scope)?, false).await?);
    let extra = app.pool.team_ontology()?;
    let records: Vec<&serde_json::Value> = book["records"].as_array().into_iter().flatten().collect();
    if let Some(focus) = input.focus.as_deref() {
        if !records.iter().any(|r| r["id"] == focus) {
            return Err(StoreError::Missing("record not found").into());
        }
    }
    Ok(Json(crate::ontology::view(&records, &extra, input.focus.as_deref(), input.depth.unwrap_or(1))))
}
