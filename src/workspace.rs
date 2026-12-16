use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, anyhow, bail, ensure};
use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};

use crate::model::{
    Entry, Inventory, MAX_FILES, MAX_INVENTORY_BYTES, MAX_SOURCE_BYTES, Scope, hash,
    indexable_path, safe_path, validate_scope_key,
};

const MAX_WALK_ENTRIES: usize = 100_000;
const MAX_READ_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    version: u32,
    repo: String,
    product: String,
    pub roots: Vec<String>,
}

pub struct Workspace {
    pub root: PathBuf,
    pub config: Config,
    pub needs_config: bool,
}

impl Config {
    fn validate(&self) -> Result<()> {
        ensure!(
            self.version == 1,
            "unsupported Contexture configuration version"
        );
        validate_scope_key(&self.repo)?;
        validate_scope_key(&self.product)?;
        ensure!(
            (1..=16).contains(&self.roots.len()),
            "configure one to sixteen scan roots"
        );
        for (index, root) in self.roots.iter().enumerate() {
            ensure!(
                root == "." || safe_path(root),
                "scan roots must be eligible relative paths"
            );
            for prior in &self.roots[..index] {
                ensure!(
                    root != "."
                        && prior != "."
                        && !Path::new(root).starts_with(prior)
                        && !Path::new(prior).starts_with(root),
                    "scan roots cannot overlap"
                );
            }
        }
        Ok(())
    }
}

impl Workspace {
    pub fn prepare(
        directory: &Path,
        repo: Option<String>,
        product: Option<String>,
        roots: Vec<String>,
    ) -> Result<Self> {
        let root = directory
            .canonicalize()
            .context("resolve the selected folder")?;
        ensure!(root.is_dir(), "select a directory to attach");
        if let Some(config) = load_config(&root, product.as_deref())? {
            ensure!(
                repo.is_none_or(|repo| repo == config.repo),
                "folder already has another repository key"
            );
            ensure!(
                product.is_none_or(|product| product == config.product),
                "folder already has another product key"
            );
            ensure!(
                roots.is_empty() || roots == config.roots,
                "edit the existing configuration to change scan roots"
            );
            return Ok(Self {
                root,
                config,
                needs_config: false,
            });
        }
        let config = Config {
            version: 1,
            repo: repo.context("provide --key for a new folder")?,
            product: product.context("provide --product for a new folder")?,
            roots: if roots.is_empty() {
                vec![".".into()]
            } else {
                roots
            },
        };
        config.validate()?;
        Ok(Self {
            root,
            config,
            needs_config: true,
        })
    }

    pub fn find(start: &Path) -> Result<Option<Self>> {
        let directory = start
            .canonicalize()
            .context("resolve the selected folder")?;
        ensure!(directory.is_dir(), "select a directory");
        for root in directory.ancestors() {
            if let Some(config) = load_config(root, None)? {
                return Ok(Some(Self {
                    root: root.to_owned(),
                    config,
                    needs_config: false,
                }));
            }
        }
        Ok(None)
    }

    /// Every registered product of the nearest checkout, or only CONTEXTURE_PRODUCT when set.
    pub fn all(start: &Path) -> Result<Vec<Self>> {
        if std::env::var_os("CONTEXTURE_PRODUCT").is_some() {
            return Ok(vec![required(start)?]);
        }
        let directory = start.canonicalize().context("resolve the selected folder")?;
        let root = directory
            .ancestors()
            .find(|r| r.join("contexture/manifest.json").is_file())
            .ok_or_else(|| anyhow!("folder is not configured; run contexture attach --plan to start"))?
            .to_owned();
        let path = root.join("contexture/manifest.json");
        let manifest: serde_json::Value = serde_json::from_slice(&read_bounded(&path, 65536)?)?;
        let products: Vec<String> = serde_json::from_value(manifest["products"].clone())?;
        products
            .iter()
            .map(|product| {
                let config = load_config(&root, Some(product))?.ok_or_else(|| anyhow!("missing product guide"))?;
                Ok(Self { root: root.clone(), config, needs_config: false })
            })
            .collect()
    }

    pub fn scope(&self) -> Scope {
        let directory_hash = hash(self.root.as_os_str().as_encoded_bytes());
        Scope {
            repo: self.config.repo.clone(),
            worktree: format!("local-{}", &directory_hash[..24]),
            product: self.config.product.clone(),
        }
    }

    pub fn config_text(&self) -> Result<String> {
        Ok(serde_json::to_string_pretty(&self.config)?)
    }

    pub fn inventory(&self) -> Result<Inventory> {
        let root = self.root.clone();
        let roots: Vec<PathBuf> = self.config.roots.iter().map(PathBuf::from).collect();
        for scan_root in &roots {
            check_inside(&root, &root.join(scan_root), true)?;
        }
        let mut builder = WalkBuilder::new(&root);
        builder
            .parents(false)
            .git_global(false)
            .git_exclude(false)
            .require_git(false)
            .follow_links(false)
            .max_depth(Some(40))
            .add_custom_ignore_filename(".contextureignore");
        builder.filter_entry(move |entry| {
            if entry.depth() == 0 {
                return true;
            }
            relative(&root, entry.path()).is_some_and(|path| {
                !path.starts_with("contexture/") && !path.starts_with("third-party/") && safe_path(path)
                    && roots.iter().any(|scan_root| {
                        scan_root == Path::new(".")
                            || Path::new(path).starts_with(scan_root)
                            || scan_root.starts_with(path)
                    })
            })
        });

        let mut files = BTreeMap::new();
        let mut bytes_read = 0;
        for (index, entry) in builder.build().enumerate() {
            ensure!(
                index < MAX_WALK_ENTRIES,
                "too many directory entries; narrow the scan roots"
            );
            let entry = entry.context("walk the workspace; active inventory was preserved")?;
            if let Some(error) = entry.error() {
                bail!("invalid ignore rules or unreadable directory: {error}");
            }
            if !entry
                .file_type()
                .is_some_and(|file_type| file_type.is_file())
            {
                continue;
            }
            let Some(path) = relative(&self.root, entry.path()) else {
                continue;
            };
            if !indexable_path(path) {
                continue;
            }
            let metadata = check_inside(&self.root, entry.path(), false)?;
            if metadata.len() > MAX_SOURCE_BYTES {
                continue;
            }
            let contents = read_bounded(entry.path(), MAX_SOURCE_BYTES)?;
            let after = fs::symlink_metadata(entry.path())?;
            ensure!(
                after.is_file()
                    && metadata.len() == after.len()
                    && contents.len() as u64 == after.len()
                    && metadata.modified()? == after.modified()?,
                "a source file changed during the scan; refresh again"
            );
            bytes_read += contents.len() as u64;
            ensure!(
                bytes_read <= MAX_READ_BYTES,
                "too much source to index at once; narrow the scan roots"
            );
            if std::str::from_utf8(&contents).is_err() || contents.contains(&0) {
                continue;
            }
            files.insert(path.to_owned(), hash(&contents));
            ensure!(
                files.len() <= MAX_FILES,
                "too many eligible files; narrow the scan roots"
            );
        }
        let files = files
            .into_iter()
            .map(|(path, digest)| Entry { path, digest })
            .collect();
        let inventory = Inventory { files };
        ensure!(
            serde_json::to_vec(&inventory)?.len() <= MAX_INVENTORY_BYTES - 1024,
            "inventory payload is too large; narrow the scan roots"
        );
        Ok(inventory)
    }
}

fn check_regular_directory(path: &Path) -> Result<fs::Metadata> {
    let metadata = fs::symlink_metadata(path)?;
    ensure!(
        metadata.is_dir(),
        "expected a real directory at {}",
        path.display()
    );
    Ok(metadata)
}

fn check_inside(root: &Path, path: &Path, directory: bool) -> Result<fs::Metadata> {
    let canonical = path
        .canonicalize()
        .with_context(|| format!("resolve {}", path.display()))?;
    ensure!(
        canonical.starts_with(root) && canonical == path,
        "scan paths must stay inside the workspace without symlinks"
    );
    let metadata = fs::symlink_metadata(path)?;
    ensure!(
        if directory {
            metadata.is_dir()
        } else {
            metadata.is_file()
        },
        "scan path is not a regular file or directory"
    );
    Ok(metadata)
}

fn relative<'a>(root: &Path, path: &'a Path) -> Option<&'a str> {
    path.strip_prefix(root).ok()?.to_str()
}

fn load_config(root: &Path, selected: Option<&str>) -> Result<Option<Config>> {
    let handbook = root.join("contexture");
    if handbook.join("manifest.json").is_file() {
        check_regular_directory(&handbook)?;
        let path = handbook.join("manifest.json");
        ensure!(fs::symlink_metadata(&path)?.is_file(), "invalid product guide manifest");
        let manifest: serde_json::Value = serde_json::from_slice(&read_bounded(&path, 65536)?)?;
        ensure!(manifest["format"] == "contexture/1", "unsupported product guide format");
        let products: Vec<String> = serde_json::from_value(manifest["products"].clone())?;
        let product = match selected.map(str::to_owned).or_else(|| std::env::var("CONTEXTURE_PRODUCT").ok()) {
            Some(id) => id,
            None if products.len() == 1 => products[0].clone(),
            _ => bail!("select a registered product with CONTEXTURE_PRODUCT"),
        };
        ensure!(products.contains(&product), "unknown product in CONTEXTURE_PRODUCT");
        let config = Config {
            version:1, repo:serde_json::from_value(manifest["repo"].clone())?,
            roots:serde_json::from_value(manifest["roots"][&product].clone())?, product
        };
        config.validate()?;
        return Ok(Some(config));
    }
    Ok(None)
}

pub fn read_bounded(path: &Path, limit: u64) -> Result<Vec<u8>> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file: File = options
        .open(path)
        .with_context(|| format!("read {}", path.display()))?;
    ensure!(file.metadata()?.is_file(), "only regular files may be read");
    read_stream_bounded(file, limit)
}

pub fn read_stream_bounded(input: impl Read, limit: u64) -> Result<Vec<u8>> {
    let mut buffer = Vec::new();
    input.take(limit + 1).read_to_end(&mut buffer)?;
    ensure!(
        buffer.len() as u64 <= limit,
        "input exceeds the allowed size"
    );
    Ok(buffer)
}

pub fn required(start: &Path) -> Result<Workspace> {
    Workspace::find(start)?
        .ok_or_else(|| anyhow!("folder is not configured; run contexture attach --plan to start"))
}
