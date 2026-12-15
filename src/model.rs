use std::{collections::BTreeMap, path::Path};

use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const MAX_FILES: usize = 20_000;
pub const MAX_INVENTORY_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_SOURCE_BYTES: u64 = 1024 * 1024;
pub const MAX_DRAFT_BYTES: u64 = 32 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Scope {
    pub repo: String,
    pub worktree: String,
    pub product: String,
}

impl Scope {
    pub fn validate(&self) -> Result<()> {
        for key in [&self.repo, &self.worktree, &self.product] {
            validate_scope_key(key)?;
        }
        Ok(())
    }

    pub fn route(&self) -> String {
        format!(
            "/api/v1/workspaces/{}/{}/{}",
            self.repo, self.worktree, self.product
        )
    }
}

pub fn validate_scope_key(key: &str) -> Result<()> {
    ensure!(
        valid_key(key)
            && key
                .bytes()
                .all(|byte| !byte.is_ascii_uppercase() && byte != b'_'),
        "repository, worktree and product keys must use up to 64 lowercase letters, digits or hyphens and start with a letter or digit"
    );
    Ok(())
}

fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key.as_bytes()[0].is_ascii_alphanumeric()
        && key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 400
        && !path.contains('\\')
        && !path.chars().any(char::is_control)
        && path.split('/').all(|part| {
            !matches!(part, "" | "." | "..") && !part.contains(':') && !excluded_part(part)
        })
}

fn excluded_part(part: &str) -> bool {
    let lower = part.to_ascii_lowercase();
    lower.starts_with(".env")
        || lower.contains("secret")
        || lower.contains("credential")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
        || matches!(
            lower.as_str(),
            ".git"
                | ".contexture"
                | ".ssh"
                | ".aws"
                | ".docker"
                | ".npmrc"
                | ".netrc"
                | ".venv"
                | ".cache"
                | ".next"
                | "node_modules"
                | "vendor"
                | "dist"
                | "build"
                | "target"
                | "bin"
                | "obj"
                | "coverage"
                | "generated"
        )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Document,
    BusinessOperation,
    Feature,
    BusinessRule,
    Screen,
    Endpoint,
    Test,
}

impl Kind {
    pub const ALL: [Self; 7] = [
        Self::Document,
        Self::BusinessOperation,
        Self::Feature,
        Self::BusinessRule,
        Self::Screen,
        Self::Endpoint,
        Self::Test,
    ];

    pub fn key(self) -> &'static str {
        match self {
            Self::Document => "document",
            Self::BusinessOperation => "business-operation",
            Self::Feature => "feature",
            Self::BusinessRule => "business-rule",
            Self::Screen => "screen",
            Self::Endpoint => "endpoint",
            Self::Test => "test",
        }
    }

    pub fn guidance(self) -> &'static str {
        match self {
            Self::Document => "Identify canonical docs, setup, scope and source precedence.",
            Self::BusinessOperation => {
                "Trace one user outcome from its trigger through successful completion and persistence."
            }
            Self::Feature => {
                "Describe the capability, actors, prerequisites and supported variations."
            }
            Self::BusinessRule => {
                "Record the expected outcome, conditions and enforcement evidence."
            }
            Self::Screen => "Map the actual route, screen, entry actions and important states.",
            Self::Endpoint => "Verify method, route, authorization, handler and failure outcomes.",
            Self::Test => "Locate runner cases, covered behavior and gaps. Verify runs separately.",
        }
    }
}

fn source_ext(ext: Option<&str>) -> bool {
    matches!(
        ext,
        Some(
            "rs" | "cs"
                | "cshtml"
                | "razor"
                | "js"
                | "ts"
                | "jsx"
                | "tsx"
                | "py"
                | "php"
                | "rb"
                | "java"
                | "kt"
                | "go"
                | "sql"
                | "html"
                | "htm"
                | "vue"
                | "svelte"
                | "ex"
                | "exs"
        )
    )
}

fn doc_ext(ext: Option<&str>) -> bool {
    matches!(ext, Some("md" | "mdx" | "rst" | "adoc"))
}

pub fn indexable_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    let ext = Path::new(&lower)
        .extension()
        .and_then(|value| value.to_str());
    doc_ext(ext) || source_ext(ext)
}

pub fn classify(path: &str) -> Vec<Kind> {
    let lower = path.to_ascii_lowercase();
    let file = lower.rsplit('/').next().unwrap_or_default();
    let ext = Path::new(file).extension().and_then(|value| value.to_str());
    let source = source_ext(ext);
    let tokens: Vec<_> = lower
        .split(|ch: char| !ch.is_ascii_alphanumeric())
        .filter(|part| !part.is_empty())
        .collect();
    let has = |words: &[&str]| tokens.iter().any(|token| words.contains(token));
    let mut kinds = Vec::new();
    if doc_ext(ext) || has(&["docs"]) && source {
        kinds.push(Kind::Document);
    }
    if source {
        if has(&["test", "tests", "spec", "specs", "e2e"])
            || file.contains("tests.")
            || file.ends_with("_test.go")
        {
            kinds.push(Kind::Test);
        } else {
            if has(&[
                "service",
                "services",
                "domain",
                "models",
                "commands",
                "workflows",
                "jobs",
                "workers",
            ]) {
                kinds.push(Kind::BusinessOperation);
                kinds.push(Kind::BusinessRule);
            }
            if has(&["features", "modules"]) {
                kinds.push(Kind::Feature);
            }
            if has(&["views", "pages", "screens", "components", "templates", "ui"])
                || matches!(
                    ext,
                    Some("cshtml" | "razor" | "jsx" | "tsx" | "html" | "htm" | "vue" | "svelte")
                )
            {
                kinds.push(Kind::Screen);
            }
            if has(&["api", "routes", "controllers", "handlers", "endpoints"])
                || file.contains("controller.")
            {
                kinds.push(Kind::Endpoint);
            }
        }
    }
    kinds
}

pub fn hash(bytes: impl AsRef<[u8]>) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn hex(value: &str, length: usize) -> bool {
    value.len() == length && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    pub path: String,
    pub digest: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Inventory {
    pub files: Vec<Entry>,
}

impl Inventory {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.files.len() <= MAX_FILES,
            "inventory has too many files"
        );
        ensure!(
            self.files
                .windows(2)
                .all(|pair| pair[0].path < pair[1].path),
            "inventory paths must be sorted and unique"
        );
        for entry in &self.files {
            ensure!(
                safe_path(&entry.path) && indexable_path(&entry.path),
                "inventory contains an excluded or invalid path"
            );
            ensure!(hex(&entry.digest, 64), "invalid file digest");
        }
        Ok(())
    }

    pub fn suggestions(&self, counts: &BTreeMap<String, i64>) -> Vec<Suggestion> {
        let mut suggestions: Vec<_> = Kind::ALL
            .iter()
            .map(|kind| Suggestion {
                kind: *kind,
                guidance: kind.guidance(),
                path_count: 0,
                sample_paths: Vec::new(),
                accepted_records: counts.get(kind.key()).copied().unwrap_or_default(),
            })
            .collect();
        for entry in &self.files {
            for kind in classify(&entry.path) {
                let suggestion = suggestions
                    .iter_mut()
                    .find(|suggestion| suggestion.kind == kind)
                    .expect("every kind has a documentation prompt");
                suggestion.path_count += 1;
                if suggestion.sample_paths.len() < 8 {
                    suggestion.sample_paths.push(entry.path.clone());
                }
            }
        }
        suggestions
    }
}

#[derive(Debug, Serialize)]
pub struct Suggestion {
    kind: Kind,
    guidance: &'static str,
    path_count: usize,
    sample_paths: Vec<String>,
    accepted_records: i64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Refresh {
    pub expected_inventory_id: Option<i64>,
    pub inventory: Inventory,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub path: String,
    pub anchor: Option<String>,
    pub line: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Draft {
    pub kind: Kind,
    pub key: String,
    pub title: String,
    pub summary: String,
    pub evidence: Vec<Evidence>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub change_commit: Option<ChangeCommit>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ChangeCommit {
    pub sha: String,
    pub url: String,
    pub author: String,
    pub committed_at: String,
}

impl ChangeCommit {
    fn validate(&self) -> Result<()> {
        ensure!(
            (self.sha.len() == 40 || self.sha.len() == 64)
                && self.sha.bytes().all(|v| v.is_ascii_hexdigit()),
            "provide a full Git commit hash"
        );
        ensure!(
            valid_text(&self.author, 160) && !self.author.chars().any(char::is_control),
            "invalid Git author"
        );
        ensure!(
            self.committed_at.parse::<jiff::Timestamp>().is_ok(),
            "provide an ISO 8601 commit timestamp with a time zone"
        );
        let url = url::Url::parse(&self.url)?;
        ensure!(
            self.url.len() <= 1024
                && url.scheme() == "https"
                && url.host().is_some()
                && url.username().is_empty()
                && url.password().is_none()
                && url.query().is_none()
                && url.fragment().is_none()
                && url
                    .path_segments()
                    .is_some_and(|mut segments| segments
                        .any(|segment| segment.eq_ignore_ascii_case(&self.sha))),
            "provide an HTTPS link containing the full commit hash"
        );
        Ok(())
    }
}

fn valid_text(text: &str, max: usize) -> bool {
    !text.trim().is_empty()
        && text.len() <= max
        && !text
            .chars()
            .any(|ch| ch.is_control() && !matches!(ch, '\n' | '\t'))
}

impl Draft {
    pub fn validate(&self) -> Result<()> {
        ensure!(valid_key(&self.key), "invalid record key");
        ensure!(
            valid_text(&self.title, 160) && !self.title.contains('\n'),
            "invalid title"
        );
        ensure!(valid_text(&self.summary, 4_000), "invalid summary");
        if let Some(commit) = &self.change_commit {
            commit.validate()?;
        }
        ensure!(
            (1..=8).contains(&self.evidence.len()),
            "provide one to eight evidence references"
        );
        for reference in &self.evidence {
            ensure!(
                safe_path(&reference.path),
                "invalid or excluded evidence path"
            );
            if let Some(anchor) = &reference.anchor {
                ensure!(
                    !anchor.trim().is_empty()
                        && anchor.len() <= 240
                        && !anchor.chars().any(char::is_control),
                    "invalid evidence anchor"
                );
            }
            ensure!(reference.line != Some(0), "source lines start at one");
        }
        Ok(())
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Submission {
    pub inventory_id: i64,
    pub draft: Draft,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, clap::ValueEnum)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Accept,
    Reject,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Review {
    pub decision: Decision,
    pub reason: String,
}

impl Review {
    pub fn validate(&self) -> Result<()> {
        ensure!(
            valid_text(&self.reason, 500),
            "provide a review reason up to 500 bytes"
        );
        Ok(())
    }
}
