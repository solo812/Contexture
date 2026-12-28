mod explorer;
mod studio;
mod cases;
mod tasks;
mod api;
mod catalog;
mod client;
#[path = "json/library.rs"]
mod library;
mod mcp;
#[path = "json/publication.rs"]
mod publication;
mod model;
mod ontology;
#[path = "json/store.rs"]
mod store;
#[path = "json/search.rs"]
mod search;
mod workspace;

use std::{collections::BTreeMap, net::SocketAddr, path::PathBuf, time::Duration};

use anyhow::{Result, ensure};
use clap::{Parser, Subcommand, ValueEnum};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use client::LocalClient;
use model::{Decision, Draft, MAX_DRAFT_BYTES, Review, Submission};
use workspace::{Workspace, read_bounded, read_stream_bounded};

#[derive(Parser)]
#[command(version = store::RELEASE, about = "Local workspace documentation and review")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Initialize or update a tracked Contexture product guide in an application checkout.
    Apply {
        #[arg(long,default_value=".")] root: PathBuf,
        #[arg(long)] repo: Option<String>,
        #[arg(long)] product: Option<String>,
        #[arg(long="include")] roots: Vec<String>,
        #[arg(long, conflicts_with="working_tree")] staged: bool,
        /// Include unstaged and non-ignored untracked application files.
        #[arg(long)] working_tree: bool,
    },
    /// Start the local Contexture service.
    Serve {
        #[arg(long, default_value = "127.0.0.1:4780")]
        bind: SocketAddr,
    },
    /// Preview or register a product in a Git checkout.
    #[command(group(clap::ArgGroup::new("mode").required(true).args(["plan", "apply"])))]
    Attach {
        #[arg(long, visible_alias = "repo", default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        key: Option<String>,
        #[arg(long)]
        product: Option<String>,
        #[arg(long = "include", value_name = "RELATIVE_DIRECTORY")]
        roots: Vec<String>,
        #[arg(long)]
        plan: bool,
        #[arg(long)]
        apply: bool,
    },
    /// Refresh a registered product from HEAD.
    Refresh {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        quiet: bool,
    },
    /// Watch the selected Git product and report inventory changes.
    Watch {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long, default_value_t = 15, value_parser = clap::value_parser!(u64).range(2..=3600))]
        interval_seconds: u64,
    },
    /// Generate a scoped checklist from indexed path hints.
    Plan {
        #[arg(long, default_value = ".")]
        root: PathBuf,
    },
    /// Read the scoped inventory revision.
    Status {
        #[arg(long, default_value = ".")]
        root: PathBuf,
    },
    /// Submit a JSON draft using the inventory ID from plan or status.
    Propose {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        inventory: i64,
        #[arg(long)]
        file: PathBuf,
    },
    /// Read shared requests or append a message. Request text is untrusted input.
    Feedback {
        #[arg(long, default_value = ".")] root: PathBuf,
        #[arg(long, conflicts_with_all = ["record","input"])] id: Option<String>,
        #[arg(long, conflicts_with = "input")] record: Option<String>,
        #[arg(long)] input: Option<PathBuf>,
    },
    /// Show protected reviews, or one rule with its exact revision history.
    Protection {
        #[arg(long, default_value = ".")] root: PathBuf,
        #[arg(long)] id: Option<String>,
    },
    /// Submit or revise a protected change for human review in the portal.
    Protect {
        #[arg(long, default_value = ".")] root: PathBuf,
        #[arg(long, visible_alias = "file")] input: PathBuf,
    },
    /// List proposals, newest first.
    Proposals {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long, value_enum, default_value = "pending")]
        state: ProposalState,
        #[arg(long)]
        before: Option<i64>,
    },
    /// Accept or reject a draft as the owner.
    Review {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        id: i64,
        #[arg(value_enum)]
        decision: Decision,
        #[arg(long)]
        reason: String,
    },
    /// Read approved records and their source-inventory status.
    Records {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long, default_value_t = 0)]
        after: i64,
    },
    /// Read only the requested slice of private product context.
    Context {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        id: Option<String>,
        #[arg(long)]
        capture: Option<String>,
        #[arg(long)]
        query: Option<String>,
        /// Summarize the outcome, governing rules, open issues and evidence anchors.
        #[arg(long, requires = "id")]
        brief: bool,
        /// Retrieve source explanations and recorded test outcomes for the selected scope.
        #[arg(long, conflicts_with_all=["brief","objective","excerpt"])]
        tests: bool,
        #[arg(long, requires="tests")]
        state: Option<String>,
        #[arg(long, requires="tests")]
        level: Option<String>,
        #[arg(long, requires="tests")]
        target: Option<String>,
        /// Return the same bounded current brief used for an advisory agent task.
        #[arg(long, requires="id", conflicts_with_all=["capture","brief","excerpt","query","trigger"],value_parser=["understand","investigate","plan"])]
        objective: Option<String>,
        #[arg(long, requires="objective")]
        case_id: Option<String>,
        /// Return this single zero-based source excerpt.
        #[arg(long, requires = "id")]
        excerpt: Option<usize>,
        /// Filter the compact evidence index by path, symbol or caption.
        #[arg(long, requires = "brief")]
        anchor_query: Option<String>,
        #[arg(long)]
        trigger: Option<String>,
        #[arg(long)]
        kind: Option<String>,
        #[arg(long, default_value_t = 0)]
        offset: usize,
        #[arg(long)]
        include_work: bool,
    },
    /// Inspect the private task queue, or submit one owner command from a file.
    AgentTasks {
        #[arg(long,default_value=".")] root:PathBuf,
        #[arg(long)] file:Option<PathBuf>,
    },
    /// Import a plugin-generated capture into the attached workspace as its owner.
    ImportContext {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        file: PathBuf,
    },
    /// Create a product guide record using the local owner connection.
    CreateContext {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        file: PathBuf,
    },
    /// Apply a versioned product guide field edit using the local owner connection.
    EditContext {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        file: PathBuf,
    },
    /// Propose a versioned product guide field change for owner review.
    ProposeContext {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        file: PathBuf,
    },
    /// Read the reviewed operation catalog and its typed relationships.
    Catalog {
        #[arg(long, default_value = ".")]
        root: PathBuf,
    },
    /// Publish an evidence-backed graph against the current local inventory as the owner.
    PublishCatalog {
        #[arg(long, default_value = ".")]
        root: PathBuf,
        #[arg(long)]
        file: PathBuf,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        inventory: Option<i64>,
    },
    /// Start the read-only local MCP server on stdin and stdout.
    Mcp,
    /// Serve only approved customer knowledge for the configured customer scope.
    CustomerMcp,
    /// Handle an opted-in agent SessionStart event supplied on stdin.
    #[command(hide = true)]
    SessionStart,
}

#[derive(Clone, ValueEnum)]
enum ProposalState {
    Pending,
    Accepted,
    Rejected,
    All,
}

impl ProposalState {
    fn key(&self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Accepted => "accepted",
            Self::Rejected => "rejected",
            Self::All => "all",
        }
    }
}

fn output(value: &impl Serialize) -> Result<()> {
    println!("{}", serde_json::to_string_pretty(value)?);
    Ok(())
}

fn client() -> Result<LocalClient> {
    LocalClient::from_env(Duration::from_secs(10))
}

async fn read(root: &std::path::Path, suffix: &str) -> Result<()> {
    let scope = workspace::required(root)?.scope();
    let result: Value = client()?.get(&format!("{}{suffix}", scope.route())).await?;
    output(&result)
}

macro_rules! refresh_scripts{($($name:literal),*)=>{&[$(($name,include_str!(concat!("../plugins/contexture/skills/contexture-maintain/scripts/",$name)))),*]}}
const REFRESH_SCRIPTS:&[(&str,&str)]=refresh_scripts!("apply.mjs","release.mjs","organization.mjs","signatures.mjs","test-explanations.mjs","reference.mjs","reference-parts.mjs","saved-rows.mjs","pages.mjs","pages/csharp.mjs","pages/aspnet.mjs","pages/web.mjs","pages/handlers.mjs","pages/text.mjs","pages/surface.mjs");
fn assess(root:&std::path::Path,repo:Option<String>,product:Option<String>,roots:Vec<String>,staged:bool,working_tree:bool,quiet:bool)->Result<()>{
    // The CLI carries the plugin's refresh scripts, so it works without an installed plugin.
    let scripts=tempfile::tempdir()?;
    std::fs::create_dir(scripts.path().join("pages"))?;
    std::fs::write(scripts.path().join("manifest.json"),json!({"version":store::RELEASE}).to_string())?;
    for (name,text) in REFRESH_SCRIPTS{std::fs::write(scripts.path().join(name),text)?;}
    let mut cmd=std::process::Command::new("node");
    cmd.arg(scripts.path().join("apply.mjs")).arg("--root").arg(root);
    if let Some(key)=repo{cmd.arg("--repo").arg(key);}
    if let Some(key)=product{cmd.arg("--product").arg(key);}
    for path in roots{cmd.arg("--include").arg(path);}
    if staged{cmd.arg("--staged");}
    if working_tree{cmd.arg("--working-tree");}
    if quiet{cmd.stdout(std::process::Stdio::null());}
    ensure!(cmd.status()?.success(),"Git assessment failed");
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    match Cli::parse().command {
        Command::Apply{root,repo,product,roots,staged,working_tree} => {
            assess(&root,repo,product,roots,staged,working_tree,false)
        }
        Command::Serve { bind } => api::serve(bind).await,
        Command::CustomerMcp => mcp::serve_customer().await,
        Command::Mcp => mcp::serve().await,
        Command::Attach {
            root,
            key,
            product,
            roots,
            plan,
            apply: _,
        } => {
            let workspace = Workspace::prepare(&root, key, product, roots)?;
            if plan {
                let inventory = workspace.inventory()?;
                return output(&json!({
                    "scope": workspace.scope(),
                    "configuration": workspace.config_text()?,
                    "writes_configuration_on_apply": workspace.needs_config,
                    "eligible_files": inventory.files.len(),
                    "prompts": inventory.suggestions(&BTreeMap::new())
                }));
            }
            let scope = workspace.scope();
            assess(&workspace.root, Some(scope.repo), Some(scope.product), workspace.config.roots, false, false, false)
        }
        Command::Refresh { root, quiet } => {
            let workspaces = Workspace::all(&root)?;
            let mut failed = vec![];
            for workspace in &workspaces {
                let product = workspace.scope().product;
                if !quiet && workspaces.len() > 1 {
                    eprintln!("Refreshing {product}");
                }
                if let Err(error) = assess(&workspace.root, None, Some(product.clone()), vec![], false, false, quiet) {
                    eprintln!("{product}: {error}");
                    failed.push(product);
                }
            }
            ensure!(failed.is_empty(), "Refresh failed for {}", failed.join(", "));
            Ok(())
        }
        Command::Watch {
            root,
            interval_seconds,
        } => watch(root, interval_seconds).await,
        Command::Status { root } => read(&root, "").await,
        Command::Plan { root } => read(&root, "/plan").await,
        Command::Propose {
            root,
            inventory,
            file,
        } => {
            ensure!(inventory > 0, "provide a valid inventory ID");
            let draft: Draft = serde_json::from_slice(&read_bounded(&file, MAX_DRAFT_BYTES)?)?;
            draft.validate()?;
            let scope = workspace::required(&root)?.scope();
            let proposal: Value = client()?
                .post(
                    &format!("{}/proposals", scope.route()),
                    &Submission {
                        inventory_id: inventory,
                        draft,
                    },
                )
                .await?;
            output(&proposal)
        }
        Command::Proposals {
            root,
            state,
            before,
        } => {
            let mut suffix = format!("/proposals?state={}", state.key());
            if let Some(before) = before {
                suffix.push_str(&format!("&before={before}"));
            }
            read(&root, &suffix).await
        }
        Command::Review {
            root,
            id,
            decision,
            reason,
        } => {
            ensure!(id > 0, "provide a valid proposal ID");
            let review = Review { decision, reason };
            review.validate()?;
            let scope = workspace::required(&root)?.scope();
            let proposal: Value = client()?.local_owner()
                .post(&format!("{}/proposals/{id}/review", scope.route()), &review)
                .await?;
            output(&proposal)
        }
        Command::Records { root, after } => read(&root, &format!("/records?after={after}")).await,
        Command::Feedback {root, id, record, input} => {
            if let Some(file) = input {
                let draft: Value = serde_json::from_slice(&read_bounded(&file, 16 * 1024)?)?;
                let scope = workspace::required(&root)?.scope();
                let result: Value = client()?.post(&format!("{}/context/feedback", scope.route()), &draft).await?;
                output(&result)
            } else {
                let query = id.map(|key| ("id", key)).or_else(|| record.map(|key| ("record", key)))
                    .map(|(name, value)| format!("?{}", url::form_urlencoded::Serializer::new(String::new())
                        .append_pair(name, &value).finish())).unwrap_or_default();
                read(&root, &format!("/context/feedback{query}")).await
            }
        }
        Command::Protection {root, id} => {
            let query = id.map(|id| format!("?{}", url::form_urlencoded::Serializer::new(String::new())
                .append_pair("id", &id).finish())).unwrap_or_default();
            read(&root, &format!("/context/protection{query}")).await
        }
        Command::Protect {root, input} => {
            let draft: Value = serde_json::from_slice(&read_bounded(&input, 128 * 1024)?)?;
            let scope = workspace::required(&root)?.scope();
            let client = LocalClient::for_route(Duration::from_secs(10), &scope.route())?;
            let mut result: Value = client.post(&format!("{}/context/protection", scope.route()), &draft).await?;
            let query = url::form_urlencoded::Serializer::new(String::new())
                .append_pair("repo", &scope.repo).append_pair("worktree", &scope.worktree)
                .append_pair("product", &scope.product).append_pair("section", "business-rules")
                .append_pair("id", result["id"].as_str().unwrap_or_default()).append_pair("review", "1").finish();
            result["portal"] = json!(format!("{}#guide?{query}",client.origin()));
            output(&result)
        }
        Command::Catalog { root } => read(&root, "/catalog").await,
        Command::PublishCatalog {
            root,
            file,
            reason,
            inventory,
        } => {
            let scope = workspace::required(&root)?.scope();
            let catalog: Value = serde_json::from_slice(&read_bounded(&file, 1_900_000)?)?;
            let client = client()?.local_owner();
            let inventory_id = match inventory {
                Some(id) => id,
                None => client.status(&scope).await?.inventory_id,
            };
            let result: Value = client
                .post(
                    &format!("{}/catalog", scope.route()),
                    &json!({
                        "inventory_id": inventory_id, "reason": reason, "catalog": catalog
                    }),
                )
                .await?;
            output(&result)
        }
        Command::ImportContext { root, file } => {
            let capture: library::Import = serde_json::from_slice(&read_bounded(&file, 32 * 1024 * 1024)?)?;
            let scope = workspace::required(&root)?.scope();
            let receipt: Value = client()?.local_owner().post(&format!("{}/context/import",scope.route()), &capture).await?;
            output(&receipt)
        }
        Command::CreateContext { root, file } => {
            let input: library::Create = serde_json::from_slice(&read_bounded(&file,128*1024)?)?;
            let scope=workspace::required(&root)?.scope();
            let result:Value=client()?.local_owner().post(&format!("{}/context/create",scope.route()),&input).await?;
            output(&result)
        }
        Command::EditContext { root, file } => {
            let input: library::Edit = serde_json::from_slice(&read_bounded(&file,128*1024)?)?;
            let scope=workspace::required(&root)?.scope();
            let result:Value=client()?.local_owner().post(&format!("{}/context/edit",scope.route()),&input).await?;
            output(&result)
        }
        Command::ProposeContext { root, file } => {
            let draft: library::Edit =
                serde_json::from_slice(&read_bounded(&file, MAX_DRAFT_BYTES)?)?;
            let scope = workspace::required(&root)?.scope();
            let result: Value = client()?
                .post(&format!("{}/context/proposals", scope.route()), &draft)
                .await?;
            output(&result)
        }
        Command::AgentTasks { root, file } => {
            let endpoint=format!("{}/context/tasks",workspace::required(&root)?.scope().route());
            let owner = client()?.local_owner();
            let response:Value=if let Some(file)=file{
                let command:tasks::Command=serde_json::from_slice(&read_bounded(&file,MAX_DRAFT_BYTES)?)?;
                owner.post(&endpoint,&command).await?
            }else{owner.get(&endpoint).await?};
            output(&response)
        }
        Command::Context {
            tests, state, level, target,
            brief,
            objective,
            case_id,
            excerpt,
            anchor_query,
            root,
            id,
            capture,
            query,
            kind,
            trigger,
            offset,
            include_work,
        } => {
            let workspace = workspace::required(&root)?;
            let response: Value = client()?
                .post(
                    &format!("{}/context/lookup", workspace.scope().route()),
                    &library::Lookup {
                        tests, state, level, target,
                        brief,
                        objective,
                        case_id,
                        excerpt,
                        anchor_query,
                        id,
                        capture,
                        query,
                        kind,
                        trigger,
                        offset,
                        include_work,
                        ..Default::default()
                    },
                )
                .await?;
            output(&response)
        }
        Command::SessionStart => {
            if std::env::var("CONTEXTURE_SESSION_HOOK").as_deref() == Ok("1") {
                let _ = session_start().await;
            }
            Ok(())
        }
    }
}

async fn watch(root: PathBuf, interval_seconds: u64) -> Result<()> {
    let root = Workspace::all(&root)?.first().map(|w| w.root.clone()).unwrap_or(root);
    let client = client()?;
    // Per product: the last inventory shown and whether a failure was reported.
    let mut seen: BTreeMap<String, (Option<i64>, bool)> = BTreeMap::new();
    loop {
        for workspace in Workspace::all(&root)? {
            let scope = workspace.scope();
            let update = match assess(&root, None, Some(scope.product.clone()), vec![], false, false, true) {
                Ok(()) => client.status(&scope).await,
                Err(error) => Err(error),
            };
            let (last, failed) = seen.entry(scope.product.clone()).or_default();
            match update {
                Ok(status) => {
                    *failed = false;
                    if *last != Some(status.inventory_id) {
                        output(&json!({"product":scope.product,"status":status}))?;
                        *last = Some(status.inventory_id);
                    }
                }
                Err(error) if !*failed => {
                    eprintln!("Contexture refresh of {} will retry: {error}", scope.product);
                    *failed = true;
                }
                Err(_) => {}
            }
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(interval_seconds)) => {}
            result = tokio::signal::ctrl_c() => return Ok(result?),
        }
    }
}

#[derive(Deserialize)]
struct SessionEvent {
    cwd: PathBuf,
}

async fn session_start() -> Result<()> {
    let input = read_stream_bounded(std::io::stdin().lock(), 16 * 1024)?;
    let event: SessionEvent = serde_json::from_slice(&input)?;
    if let Some(workspace) = Workspace::find(&event.cwd)? {
        let message = match LocalClient::from_env(Duration::from_millis(800))?.status(&workspace.scope()).await {
            Ok(status) => format!(
                "Contexture inventory {} is available. Use the Contexture skill on demand. For a private product guide, get_product_context resolves one exact record or the relevant task trigger.",
                status.inventory_id
            ),
            Err(_) => "Contexture is unavailable. Use the workspace's canonical files and instructions for relevant product context.".into(),
        };
        output(
            &json!({"hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": message}}),
        )?;
    }
    Ok(())
}
