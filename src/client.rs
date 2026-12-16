use std::{fs, net::IpAddr, path::PathBuf, time::Duration};

use anyhow::{Context, Result, anyhow, ensure};
use reqwest::{Client, RequestBuilder, StatusCode, Url};
use serde::{Serialize, de::DeserializeOwned};

use crate::{
    api::validate_token,
    model::{Scope, hash},
    store::Status,
};

pub struct LocalClient {
    client: Client,
    base: Url,
    token: Option<String>,
    agent: bool,
    // Checkout key of the hosting choice, used to say how to start the service.
    host: Option<String>,
}

impl LocalClient {
    pub fn origin(&self) -> String {
        if std::env::var("CONTEXTURE_CONTAINER").as_deref() == Ok("1")
            && let Some(port) = std::env::var("CONTEXTURE_PORT").ok().and_then(|s| s.parse::<u16>().ok())
        {
            return format!("http://127.0.0.1:{port}/");
        }
        self.base.to_string()
    }
    pub fn from_env(timeout: Duration) -> Result<Self> {
        Self::for_route(timeout, "")
    }

    /// Prefer the service registered for the worktree named in the route. Some
    /// clients start the MCP connection in another checkout of the repository.
    pub fn for_route(timeout: Duration, route: &str) -> Result<Self> {
        let token = std::env::var("CONTEXTURE_TOKEN").ok();
        let host = route.split('/').find_map(|part| part.strip_prefix("local-").map(str::to_owned)).or_else(checkout_key);
        let raw = std::env::var("CONTEXTURE_URL")
            .ok()
            .or_else(|| route.split('/').find_map(|part| registered_origin(part.strip_prefix("local-")?)))
            .or_else(|| registered_origin(&checkout_key()?))
            .unwrap_or_else(|| "http://127.0.0.1:4780".into());
        let base = Url::parse(&raw).context("parse CONTEXTURE_URL")?;
        let loopback = match base.host() {
            Some(url::Host::Ipv4(ip)) => {
                IpAddr::V4(ip).is_loopback() && ip.octets() == [127, 0, 0, 1]
            }
            Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
            Some(url::Host::Domain("localhost")) => true,
            _ => false,
        };
        ensure!(
            base.scheme() == "http"
                && loopback
                && base.username().is_empty()
                && base.password().is_none()
                && base.path() == "/"
                && base.query().is_none()
                && base.fragment().is_none(),
            "CONTEXTURE_URL must be an HTTP loopback origin"
        );
        ensure!(token.as_deref().is_none_or(validate_token), "invalid CONTEXTURE_TOKEN format");
        let client = Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .resolve("localhost", "127.0.0.1:0".parse()?)
            .timeout(timeout)
            .build()?;
        Ok(Self {
            client,
            base,
            token,
            agent: true,
            host,
        })
    }

    pub fn local_owner(mut self) -> Self {
        self.agent = false;
        self
    }

    pub async fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T> {
        self.response(self.client.get(self.base.join(path)?)).await
    }

    pub async fn post<T: DeserializeOwned>(&self, path: &str, value: &impl Serialize) -> Result<T> {
        self.response(self.client.post(self.base.join(path)?).json(value))
            .await
    }

    async fn response<T: DeserializeOwned>(&self, builder: RequestBuilder) -> Result<T> {
        let builder = match &self.token {
            Some(token) => builder.bearer_auth(token),
            None if self.agent => builder.header("x-contexture-client", "agent"),
            None => builder,
        };
        let response = builder
            .send()
            .await
            .map_err(|error| match error.is_connect() || error.is_timeout() {
                true => anyhow!(
                    "The Contexture service is not answering at {}. {}",
                    self.base,
                    start_hint(self.host.as_deref())
                ),
                false => anyhow!(error).context("contact the local Contexture service"),
            })?;
        let status = response.status();
        if status.is_success() {
            return Ok(response.json().await?);
        }
        // A request the service cannot parse is answered in plain text.
        let body = response.text().await.unwrap_or_default();
        let problem = serde_json::from_str::<serde_json::Value>(&body).unwrap_or_default();
        let message = match problem.get("message").and_then(|value| value.as_str()) {
            Some(message) => message.to_owned(),
            None if body.trim().is_empty() => "request failed".to_owned(),
            None => body.trim().chars().take(300).collect(),
        };
        Err(anyhow!(ServiceError { status, message }))
    }

    pub async fn status(&self, scope: &Scope) -> Result<Status> {
        self.get(&scope.route()).await
    }
}

#[derive(Debug, thiserror::Error)]
#[error("Contexture HTTP {status}: {message}")]
struct ServiceError {
    status: StatusCode,
    message: String,
}

fn config_directory() -> Option<PathBuf> {
    std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
        .map(|dir| dir.join("contexture"))
}

fn checkout_key() -> Option<String> {
    let cwd = std::env::current_dir().ok()?.canonicalize().ok()?;
    let root = cwd.ancestors().find(|p| p.join("contexture/manifest.json").is_file() && p.join(".git").exists())?;
    Some(hash(root.as_os_str().as_encoded_bytes())[..24].to_owned())
}

/// How to start the service, from the hosting choice saved by setup for this checkout.
pub fn start_hint(key: Option<&str>) -> &'static str {
    let mode = key
        .filter(|k| k.len() == 24 && k.bytes().all(|b| b.is_ascii_hexdigit()))
        .and_then(|k| fs::read(config_directory()?.join("hosting").join(format!("{k}.json"))).ok())
        .and_then(|raw| serde_json::from_slice::<serde_json::Value>(&raw).ok())
        .and_then(|v| v["mode"].as_str().map(str::to_owned));
    match mode.as_deref() {
        Some("docker") => "Start Docker, or run contexture.rebuild.sh --docker.",
        Some("native") => "Run contexture.rebuild.sh --native.",
        _ => "Run contexture.rebuild.sh --docker or --native from the Contexture checkout.",
    }
}

fn registered_origin(key: &str) -> Option<String> {
    if key.len() != 24 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let file = config_directory()?.join("ports").join(key);
    let port = fs::read_to_string(file).ok()?.trim().parse::<u16>().ok()?;
    Some(format!("http://127.0.0.1:{port}"))
}
