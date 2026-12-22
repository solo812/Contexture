use std::time::Duration;

use rmcp::{
    ErrorData, ServerHandler, ServiceExt,
    handler::server::{tool::ToolRouter, wrapper::Parameters},
    model::{
        CallToolResult, ListResourcesResult, MetaObject, PaginatedRequestParams,
        ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult, Resource,
        ResourceContents, ServerCapabilities, ServerConfig,
    },
    schemars, service::RequestContext, tool, tool_handler, tool_router, RoleServer,
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    client::LocalClient,
    model::{Kind, Scope},
};

struct DocumentationTools {
    tool_router: ToolRouter<Self>,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct WorkspaceInput {
    repo: String,
    worktree: String,
    product: String,
}

impl WorkspaceInput {
    fn resolve(self) -> Result<Scope, ErrorData> {
        let scope = Scope {
            repo: self.repo,
            worktree: self.worktree,
            product: self.product,
        };
        scope
            .validate()
            .map_err(|error| ErrorData::invalid_params(error.to_string(), None))?;
        Ok(scope)
    }
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct LibraryQuery {
    workspace: WorkspaceInput,
    lookup: crate::library::Lookup,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct RecordsInput {
    workspace: WorkspaceInput,
    /// Accepted proposal ID from next_after in the previous response.
    after: Option<i64>,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct CatalogQuery {
    workspace: WorkspaceInput,
    /// A reviewed title, stable ID, domain, rule text or evidence path.
    query: Option<String>,
    /// A record kind such as business-operation, feature or business-rule.
    kind: Option<String>,
    /// Maximum hits to return, from 1 through 20. Default is 8.
    limit: Option<usize>,
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct CatalogRecordInput {
    workspace: WorkspaceInput,
    kind: String,
    key: String,
}

fn valid_kind(kind: &str) -> Result<(), ErrorData> {
    if Kind::ALL.iter().any(|value| value.key() == kind) {
        return Ok(());
    }
    Err(ErrorData::invalid_params(
        "unknown catalog record kind",
        None,
    ))
}

fn catalog_nodes(catalog: &Value) -> &[Value] {
    catalog["nodes"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn text<'a>(value: &'a Value, field: &str) -> &'a str {
    value[field].as_str().unwrap_or_default()
}

fn exact(value: &Value, kind: &str, key: &str) -> bool {
    text(value, "kind") == kind && text(value, "key") == key
}

type ToolResult = Result<CallToolResult, ErrorData>;

/// The MCP Apps view (io.modelcontextprotocol/ui) for typed relationships.
pub const ONTOLOGY_VIEW: &str = "ui://contexture/ontology.html";
const APP_MIME: &str = "text/html;profile=mcp-app";

fn view_meta() -> MetaObject {
    let Value::Object(map) = json!({"ui":{"resourceUri":ONTOLOGY_VIEW},"openai/outputTemplate":ONTOLOGY_VIEW}) else {
        unreachable!()
    };
    MetaObject(map)
}

/// One self-contained page: shared theme and master logo inlined, no network access.
pub fn ontology_html() -> String {
    include_str!("views/ontology.html")
        .replace("/*THEME*/", include_str!("../web/src/theme.css"))
        .replace("<!--LOGO-->", include_str!("../plugins/contexture/skills/setup/inspector/contexture-inspect.svg"))
}

#[derive(Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
struct OntologyInput {
    workspace: WorkspaceInput,
    /// Optional record ID to centre on, e.g. business-rule:tour-01. Omit for the whole guide.
    focus: Option<String>,
    /// Relationship steps around the focus, 1 to 3. Defaults to 1.
    depth: Option<usize>,
    /// The tab to open first: map, glossary or findings.
    view: Option<String>,
}

// A short text answer for the model; the full view goes to structuredContent.
fn ontology_text(v: &Value) -> String {
    let s = &v["summary"];
    let mut out = format!(
        "{} records, {} relationships ({} authored, {} inferred, {} untyped links), {} terms, {} errors, {} warnings.",
        s["records"], s["edges"], s["origins"]["authored"].as_u64().unwrap_or(0),
        s["origins"]["inferred"].as_u64().unwrap_or(0), s["origins"]["link"].as_u64().unwrap_or(0),
        s["terms"], s["errors"], s["warnings"]
    );
    if let Some(focus) = v["focus"].as_str() {
        out.push_str(&format!("\nAround {focus}:"));
        for e in v["edges"].as_array().into_iter().flatten().take(40) {
            out.push_str(&format!("\n- {} {} {} ({})", text(e, "from"), text(e, "label"), text(e, "to"), text(e, "origin")));
        }
    }
    for f in v["findings"].as_array().into_iter().flatten().take(12) {
        out.push_str(&format!("\n{}: {} {}", text(f, "severity"), text(f, "id"), text(f, "message")));
    }
    out
}

#[tool_router]
impl DocumentationTools {
    #[tool(description = "Get the reusable authoring contract for generating a human and AI product guide from any app checkout. Use before creating or refreshing business operations, rules or test evidence.", annotations(read_only_hint = true))]
    async fn get_handbook_authoring_contract(&self) -> ToolResult {
        Ok(CallToolResult::structured(json!({"instructions":include_str!("../plugins/contexture/skills/contexture/references/handbook-authoring.md"),"skill":"contexture","compiler":"scripts/build_handbook.py"})))
    }
    #[tool(
        description = "Look up private product context for this workspace. Search by query and optional kind. A query can be a Rule ID, a plain question, a page address such as /acme/Customers/Details/5?view=air-testing, or a repository file path; an address or path answers what governs that page or file. Resolve an exact feature or business rule id for linked evidence and optional live detail text, or pass a trigger for Start Here and scoped agent guidance. Follow next_offset for more. Use kind operation for Business Operations grouped by business area. In Git workspaces pass objective (understand, investigate or plan) with id for a current read-only task brief. Use brief=true with id for a compact handoff including open contradictions. The brief includes direct rule mapping, applicable guidance, verification, and up to four evidence anchors. Use anchor_query to select matching anchors, then excerpt with id to read just one. Include capture to pin either request. Use tests=true to retrieve scoped assertions and gaps, with state, level, target and id filters. A path or test name alone does not prove behavior. Report missing explanations or execution evidence explicitly.",
        annotations(read_only_hint = true)
    )]
    async fn get_product_context(&self, Parameters(input): Parameters<LibraryQuery>) -> ToolResult {
        let lookup = serde_json::to_value(&input.lookup)
            .map_err(|error| ErrorData::invalid_params(error.to_string(), None))?;
        Ok(context(&input.workspace.resolve()?, lookup).await)
    }

    #[tool(
        description = "List the registered local documentation workspaces. Select an exact repository, worktree and product before reading its plan or records.",
        annotations(read_only_hint = true)
    )]
    async fn list_documentation_workspaces(&self) -> ToolResult {
        match lookup::<Value>("/api/v1/workspaces").await {
            Ok(mut response) => {
                response.as_object_mut().map(|object| object.remove("role"));
                if let Some(rows)=response["workspaces"].as_array_mut() {
                    let base=LocalClient::from_env(Duration::from_secs(10)).map_err(|_|ErrorData::internal_error("portal unavailable",None))?.origin();
                    for row in rows {
                        let s=&row["scope"];
                        row["portal"]=json!(format!("{base}#guide?repo={}&worktree={}&product={}&section=features",text(s,"repo"),text(s,"worktree"),text(s,"product")));
                    }
                }
                Ok(CallToolResult::structured(response))
            }
            Err(error) => Ok(error),
        }
    }

    #[tool(
        description = "Read the selected workspace's current inventory ID, tracing backlog, provider count and path-based documentation prompts. These prompts are source leads that require verification.",
        annotations(read_only_hint = true)
    )]
    async fn get_documentation_plan(
        &self,
        Parameters(input): Parameters<WorkspaceInput>,
    ) -> ToolResult {
        Ok(
            match lookup::<Value>(&format!("{}/plan", input.resolve()?.route())).await {
                Ok(response) => CallToolResult::structured(response),
                Err(error) => error,
            },
        )
    }

    #[tool(
        description = "Search the reviewed product catalog. Returns human-readable operations, features, business rules, screens, endpoints and tests for the exact workspace. With no published catalog it searches the product records with the same ranking as get_product_context.",
        annotations(read_only_hint = true)
    )]
    async fn search_catalog(&self, Parameters(input): Parameters<CatalogQuery>) -> ToolResult {
        let scope = input.workspace.resolve()?;
        if let Some(kind) = &input.kind {
            valid_kind(kind)?;
        }
        let query = input.query.unwrap_or_default();
        let limit = input.limit.unwrap_or(8);
        if query.len() > 200 || !(1..=20).contains(&limit) {
            return Err(ErrorData::invalid_params(
                "provide a query up to 200 bytes and a limit of 1 through 20",
                None,
            ));
        }
        let catalog = match lookup::<Value>(&format!("{}/catalog", scope.route())).await {
            Ok(catalog) => catalog,
            Err(error) => return Ok(error),
        };
        if catalog["publication_id"].is_null() || catalog_nodes(&catalog).is_empty() {
            let request = json!({"query":query,"kind":record_kind(input.kind.as_deref())});
            return Ok(from_records(&scope, request, limit).await);
        }
        let query = query.to_lowercase();
        let keywords = query
            .split(|c: char| !c.is_alphanumeric())
            .filter(|c| !c.is_empty())
            .collect::<Vec<_>>();
        let mut hits = Vec::new();
        for node in catalog_nodes(&catalog) {
            let kind = text(node, "kind");
            if input.kind.as_deref().is_some_and(|filter| filter != kind) {
                continue;
            }
            let key = text(node, "key");
            let title = text(node, "title");
            let summary = text(node, "summary");
            let domain = text(node, "domain");
            let title_lower = title.to_lowercase();
            let haystack =
                format!("{key} {title} {summary} {domain} {}", node["evidence"]).to_lowercase();
            let rank = if keywords.is_empty() || key.to_lowercase() == query || title_lower == query
            {
                0
            } else if keywords.iter().all(|term| title_lower.contains(term)) {
                1
            } else if keywords.iter().all(|term| haystack.contains(term)) {
                2
            } else {
                continue;
            };
            hits.push((rank, title, json!({
                "kind": kind, "key": key, "title": title, "summary": summary,
                "domain": node["domain"], "outcome": node["outcome"], "availability": node["availability"]
            })));
        }
        hits.sort_by_key(|(rank, title, _)| (*rank, *title));
        let total = hits.len();
        let matches = hits
            .into_iter()
            .take(limit)
            .map(|(_, _, item)| item)
            .collect::<Vec<_>>();
        Ok(CallToolResult::structured(json!({
            "scope": scope, "inventory_id": catalog["inventory_id"], "publication_id": catalog["publication_id"],
            "total_matches": total, "matches": matches
        })))
    }

    #[tool(
        description = "Read an exact reviewed product record, its outcome and entry paths, and up to 30 inbound and outbound relationships with evidence. With no published catalog it returns the record's brief instead.",
        annotations(read_only_hint = true)
    )]
    async fn get_catalog_record(
        &self,
        Parameters(input): Parameters<CatalogRecordInput>,
    ) -> ToolResult {
        let scope = input.workspace.resolve()?;
        valid_kind(&input.kind)?;
        if input.key.is_empty() || input.key.len() > 64 {
            return Err(ErrorData::invalid_params(
                "provide a valid stable record key",
                None,
            ));
        }
        let catalog = match lookup::<Value>(&format!("{}/catalog", scope.route())).await {
            Ok(catalog) => catalog,
            Err(error) => return Ok(error),
        };
        let nodes = catalog_nodes(&catalog);
        if catalog["publication_id"].is_null() || nodes.is_empty() {
            let id = format!("{}:{}", record_kind(Some(&input.kind)).unwrap_or_default(), input.key);
            return Ok(context(&scope, json!({"id":id,"brief":true})).await);
        }
        let Some(record) = nodes
            .iter()
            .find(|node| exact(node, &input.kind, &input.key))
        else {
            return Ok(CallToolResult::structured_error(
                json!({"message": "No reviewed record matches this workspace, kind and key"}),
            ));
        };
        let mut edges = Vec::new();
        let mut total = 0;
        for edge in catalog["edges"].as_array().into_iter().flatten() {
            let outgoing = exact(&edge["from"], &input.kind, &input.key);
            if !outgoing && !exact(&edge["to"], &input.kind, &input.key) {
                continue;
            }
            total += 1;
            if edges.len() == 30 {
                continue;
            }
            let neighbor = if outgoing { &edge["to"] } else { &edge["from"] };
            let title = nodes
                .iter()
                .find(|node| exact(node, text(neighbor, "kind"), text(neighbor, "key")))
                .map(|node| text(node, "title"));
            edges.push(json!({
                "direction": if outgoing { "outgoing" } else { "incoming" },
                "label": if outgoing { &edge["label"] } else { &edge["inverse_label"] },
                "record": neighbor, "title": title, "evidence": edge["evidence"],
            }));
        }
        Ok(CallToolResult::structured(json!({
            "scope": scope, "inventory_id": catalog["inventory_id"], "publication_id": catalog["publication_id"],
            "record": record, "relationships": edges, "relationship_count": total,
        })))
    }

    #[tool(
        description = "Show the product guide's typed relationships, constraint findings and glossary. Each relationship says how two records connect (a rule governs a feature, a test verifies a rule, a record uses a glossary term) and whether it was authored or inferred from an untyped link. Findings flag relationships the guide expects but lacks, invalid relations and wording the glossary asks to avoid. Pass focus with a record ID to see its neighbourhood. Clients that support MCP Apps render an interactive map.",
        annotations(read_only_hint = true),
        meta = view_meta()
    )]
    async fn explore_product_ontology(&self, Parameters(input): Parameters<OntologyInput>) -> ToolResult {
        let scope = input.workspace.resolve()?;
        let depth = input.depth.unwrap_or(1);
        if !(1..=3).contains(&depth) {
            return Err(ErrorData::invalid_params("depth must be 1, 2 or 3", None));
        }
        let view = input.view.unwrap_or_else(|| "map".into());
        if !matches!(view.as_str(), "map" | "glossary" | "findings") {
            return Err(ErrorData::invalid_params("view must be map, glossary or findings", None));
        }
        let mut path = format!("{}/context/ontology?depth={depth}", scope.route());
        if let Some(focus) = &input.focus {
            if focus.len() > 140 || !focus.contains(':') {
                return Err(ErrorData::invalid_params("focus must be a record ID such as feature:tour", None));
            }
            path.push_str("&focus=");
            path.push_str(&url::form_urlencoded::byte_serialize(focus.as_bytes()).collect::<String>());
        }
        Ok(match lookup::<Value>(&path).await {
            Ok(mut v) => {
                v["scope"] = json!(scope);
                v["view"] = json!(view);
                let mut result = CallToolResult::structured(v.clone());
                result.content = vec![rmcp::model::ContentBlock::text(ontology_text(&v))];
                result
            }
            Err(error) => error,
        })
    }

    #[tool(
        description = "Read up to 50 owner-reviewed documentation records with provenance and freshness for the exact selected workspace.",
        annotations(read_only_hint = true)
    )]
    async fn list_documented_records(
        &self,
        Parameters(input): Parameters<RecordsInput>,
    ) -> ToolResult {
        let after = input.after.unwrap_or_default();
        if after < 0 {
            return Err(ErrorData::invalid_params(
                "after must be a nonnegative proposal ID",
                None,
            ));
        }
        let scope = input.workspace.resolve()?;
        Ok(
            match lookup::<Vec<Value>>(&format!("{}/records?after={after}", scope.route())).await {
                Ok(records) => {
                    let next = records
                        .last()
                        .and_then(|record| record.get("proposal_id"))
                        .filter(|_| records.len() == 50);
                    let mut out = json!({"scope": scope, "records": records, "next_after": next});
                    if after == 0 && records.is_empty() {
                        out["message"] = json!(NO_CATALOG);
                    }
                    CallToolResult::structured(out)
                }
                Err(error) => error,
            },
        )
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for DocumentationTools {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().enable_resources().build())
    }

    async fn list_resources(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, ErrorData> {
        let resource: Resource = serde_json::from_value(json!({
            "uri": ONTOLOGY_VIEW, "name": "contexture-ontology", "title": "Contexture relationships",
            "description": "Interactive map of typed relationships, constraint findings and glossary terms.",
            "mimeType": APP_MIME
        }))
        .map_err(|e| ErrorData::internal_error(e.to_string(), None))?;
        Ok(ListResourcesResult { resources: vec![resource], ..Default::default() })
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResponse, ErrorData> {
        if request.uri != ONTOLOGY_VIEW {
            return Err(ErrorData::resource_not_found(format!("unknown resource {}", request.uri), None));
        }
        let Value::Object(ui) = json!({"ui":{"prefersBorder":true,"csp":{"connectDomains":[],"resourceDomains":[]}}}) else {
            unreachable!()
        };
        Ok(ReadResourceResult::new(vec![ResourceContents::TextResourceContents {
            uri: ONTOLOGY_VIEW.into(),
            mime_type: Some(APP_MIME.into()),
            text: ontology_html(),
            meta: Some(MetaObject(ui)),
        }])
        .into())
    }
}

const NO_CATALOG: &str =
    "No reviewed catalog is published here. Use get_product_context with a query, a page address or a file path.";

// Catalog kinds map to record kinds; the rest are the same.
fn record_kind(kind: Option<&str>) -> Option<&str> {
    kind.map(|k| if k == "business-operation" { "operation" } else { k })
}

async fn context(scope: &Scope, request: Value) -> CallToolResult {
    let path = format!("{}/context/lookup", scope.route());
    let result = async {
        LocalClient::for_route(Duration::from_secs(10), &path)?
            .post::<Value>(&path, &request)
            .await
    }
    .await;
    match result {
        Ok(value) => CallToolResult::structured(value),
        Err(error) => CallToolResult::structured_error(json!({"message":error.to_string()})),
    }
}

// Search the product records when no reviewed catalog is published.
async fn from_records(scope: &Scope, request: Value, limit: usize) -> CallToolResult {
    let result = context(scope, request).await;
    let Some(found) = result.structured_content.as_ref().filter(|_| result.is_error != Some(true)) else {
        return result;
    };
    let matches = found["matches"].as_array().into_iter().flatten().take(limit).map(|hit| {
        let id = text(hit, "id");
        let (kind, key) = id.split_once(':').unwrap_or(("", id));
        json!({"kind":kind,"key":key,"id":id,"title":hit["title"],"summary":hit["excerpt"],"reason":hit["reason"]})
    }).collect::<Vec<_>>();
    CallToolResult::structured(json!({"scope":scope,"source":"product records (no catalog is published)",
        "matches":matches,"more":found["next_offset"].is_number()}))
}

async fn lookup<T: serde::de::DeserializeOwned>(path: &str) -> Result<T, CallToolResult> {
    let result = async {
        LocalClient::for_route(Duration::from_secs(5), path)?
            .get(path)
            .await
    }
    .await;
    result.map_err(|error| CallToolResult::structured_error(json!({"message": error.to_string()})))
}

pub async fn serve() -> anyhow::Result<()> {
    let server = DocumentationTools {
        tool_router: DocumentationTools::tool_router(),
    }
    .serve(rmcp::transport::stdio())
    .await?;
    server.waiting().await?;
    Ok(())
}

struct CustomerTools { tool_router:ToolRouter<Self> }
#[derive(Deserialize,schemars::JsonSchema)]
struct SearchCustomer {query:String}
#[derive(Deserialize,schemars::JsonSchema)]
struct GetCustomer {key:String}
async fn customer_lookup(input:crate::publication::CustomerLookup)->ToolResult {
    let client=LocalClient::from_env(Duration::from_secs(5)).map_err(|_|ErrorData::internal_error("customer connection unavailable",None))?;
    let result=client.post::<Value>("/api/v1/customer/knowledge",&input).await.map_err(|_|ErrorData::internal_error("customer knowledge unavailable",None))?;
    Ok(CallToolResult::structured(result))
}
#[tool_router]
impl CustomerTools {
    #[tool(description="Search approved product knowledge",annotations(read_only_hint=true))]
    async fn search_product_knowledge(&self,Parameters(input):Parameters<SearchCustomer>)->ToolResult{
        customer_lookup(crate::publication::CustomerLookup{query:Some(input.query),key:None}).await
    }
    #[tool(description="Get approved wording and related public keys",annotations(read_only_hint=true))]
    async fn get_product_knowledge(&self,Parameters(input):Parameters<GetCustomer>)->ToolResult{
        customer_lookup(crate::publication::CustomerLookup{query:None,key:Some(input.key)}).await
    }
}
#[tool_handler(router=self.tool_router)]
impl ServerHandler for CustomerTools {
    fn get_info(&self)->ServerConfig {ServerConfig::new(ServerCapabilities::builder().enable_tools().build())}
}
pub async fn serve_customer()->anyhow::Result<()> {
    CustomerTools{tool_router:CustomerTools::tool_router()}.serve(rmcp::transport::stdio()).await?.waiting().await?;
    Ok(())
}
