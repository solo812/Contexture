//! Single local writer. Tracked records and private review state never share a directory.
use crate::{
    catalog::{CatalogEdge, Publish},
    model::{Decision, Inventory, Refresh, Review, Scope, Submission, hash, validate_scope_key},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

pub type Result<T> = std::result::Result<T, StoreError>;
#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("{0}")]
    Invalid(String),
    #[error("{0}")]
    Missing(&'static str),
    #[error("{0}")]
    Conflict(&'static str),
    #[error("product guide storage is unavailable")]
    Io(#[from] std::io::Error),
    #[error("invalid product guide JSON")]
    Serialization(#[from] serde_json::Error),
}
use StoreError::*;
fn invalid(err: anyhow::Error) -> StoreError {
    Invalid(err.to_string())
}
pub fn now() -> String {
    jiff::Timestamp::now().to_string()
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Status {
    pub scope: Scope,
    pub inventory_id: i64,
    pub fingerprint: String,
    pub files: usize,
    pub has_context: Option<bool>,
    indexed_at: String,
}
pub type Plan = Value;
pub type Proposal = Value;
pub type Record = Value;
#[derive(Clone)]
pub struct Store {
    data: PathBuf,
    state: PathBuf,
    worktree: String,
    lock: Arc<Mutex<()>>,
}
#[derive(Deserialize)]
struct Manifest {
    format: String,
    repo: String,
    products: Vec<String>,
}

fn read(path: &Path) -> Result<Value> {
    if !fs::symlink_metadata(path)?.is_file() {
        return Err(Invalid("expected regular file".into()));
    }
    let bytes = crate::workspace::read_bounded(path, 64 * 1024 * 1024).map_err(invalid)?;
    Ok(serde_json::from_slice(&bytes)?)
}
fn directory(path: &Path) -> Result<()> {
    if !fs::symlink_metadata(path)?.is_dir() {
        return Err(Invalid(
            "expected directory, symlinks are not allowed".into(),
        ));
    }
    Ok(())
}
fn ensure_dir(path: &Path) -> Result<()> {
    if !path.try_exists()? {
        fs::create_dir(path)?;
    }
    directory(path)
}
fn replace(path: &Path, value: &Value) -> Result<()> {
    let parent = path.parent().unwrap();
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    serde_json::to_writer_pretty(&mut file, value)?;
    file.write_all(b"\n")?;
    if file.as_file().metadata()?.len() > 64 * 1024 * 1024 {
        return Err(Invalid("JSON write exceeds the storage limit".into()));
    }
    file.as_file().sync_all()?;
    file.persist(path).map_err(|e| e.error)?;
    File::open(parent)?.sync_all()?;
    Ok(())
}
fn key(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 150
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}
fn record_path(id: &str) -> Result<String> {
    let (kind, name) = id
        .split_once(':')
        .ok_or(Invalid("invalid record identity".into()))?;
    if !key(kind) || !key(name) {
        return Err(Invalid("invalid record identity".into()));
    }
    Ok(format!("{kind}s/{name}.json"))
}
pub struct Data {
    pub suppress_triggers: bool,
    pub records: BTreeMap<String, Value>,
    pub meta: Value,
    pub private: Value,
    archive: PathBuf,
    pub catalog: Value,
    pub inventory: Inventory,
    pub layers: BTreeMap<String, String>,
    pub status: Status,
}
impl Data {
    pub fn decision(
        &mut self,
        id: &str,
        old: Option<&Value>,
        row: &Value,
        reason: &str,
    ) -> Result<()> {
        let decisions = &mut self.private["decisions"];
        if decisions.is_null() {
            *decisions = json!({});
        }
        let chain = decisions
            .as_object_mut()
            .ok_or(Invalid("expected a decision map".into()))?
            .entry(id.to_owned())
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .ok_or(Invalid("expected a decision history".into()))?;
        chain.push(json!({"before":old,"after":row,"inventory":self.status.fingerprint,"reason":reason,"at":now()}));
        Ok(())
    }
    pub fn archive(&self) -> Result<()> {
        if self.records.is_empty() {
            return Ok(());
        }
        let book = self.handbook();
        ensure_dir(&self.archive)?;
        // Keep the reader's scoped capture address usable after a mutation.
        // Store only the authorized projection under that address, so a later
        // change in the owner's private rows cannot alter its contents.
        let reader = crate::library::reader_copy(self, book.clone())?;
        for snapshot in [&book, &reader] {
            let file = self
                .archive
                .join(format!("{}.json", snapshot["capture"].as_str().unwrap()));
            if !file.try_exists()? {
                replace(&file, snapshot)?;
            }
        }
        Ok(())
    }
    pub fn captured(&self, id: &str, owner: bool) -> Result<Value> {
        if id.len() != 64 || !id.bytes().all(|c| c.is_ascii_hexdigit()) {
            return Err(Missing("unknown capture"));
        }
        if !self.archive.try_exists()? {
            return Err(Missing("unknown capture"));
        }
        directory(&self.archive)?;
        let file = self.archive.join(format!("{id}.json"));
        if !file.try_exists()? {
            return Err(Missing("unknown capture"));
        }
        let saved = read(&file)?;
        let keys = ["capture", "source", "revision", "inventory", "records"];
        if !saved.as_object().is_some_and(|map| {
            map.len() == keys.len() && keys.iter().all(|key| map.contains_key(*key))
        }) || saved["capture"] != id
            || self.capture_id(&saved, owner) != id
        {
            return Err(Missing("unknown capture"));
        }
        Ok(saved)
    }
    pub fn record(&self, id: &str) -> Result<&Value> {
        self.records.get(id).ok_or(Missing("record not found"))
    }
    pub fn capture_id(&self, book: &Value, owner: bool) -> String {
        hash(
            serde_json::to_vec(&(
                "contexture-capture/1",
                &self.status.scope,
                owner,
                &book["source"],
                &book["revision"],
                &book["inventory"],
                &book["records"],
            ))
            .unwrap(),
        )
    }
    pub fn handbook(&self) -> Value {
        let mut book = json!({"source":self.meta["source"],"revision":self.meta["revision"],
            "inventory":self.status.fingerprint,"records":self.records.values().collect::<Vec<_>>()});
        book["capture"] = json!(self.capture_id(&book, true));
        book
    }
    fn files(&self) -> Result<BTreeMap<String, &Value>> {
        let mut out = BTreeMap::new();
        for (id, v) in &self.records {
            if v["id"] != *id
                || format!(
                    "{}:{}",
                    v["kind"].as_str().unwrap_or(""),
                    v["key"].as_str().unwrap_or("")
                ) != *id
                || !v["links"].as_array().is_some_and(|links| {
                    links
                        .iter()
                        .all(|l| l.as_str().is_some_and(|s| self.records.contains_key(s)))
                })
            {
                return Err(Invalid(format!("invalid record or broken links in {id}")));
            }
            out.insert(record_path(id)?, v);
        }
        out.insert("index.json".into(), &self.meta);
        out.insert("catalog.json".into(), &self.catalog);
        out.insert("private.json".into(), &self.private);
        Ok(out)
    }
}
impl Store {
    pub fn open() -> anyhow::Result<Self> {
        let root = std::env::var_os("CONTEXTURE_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("contexture"));
        directory(&root)?;
        let data = root.canonicalize()?;
        let worktree = std::env::var("CONTEXTURE_WORKTREE").unwrap_or_else(|_| {
            format!(
                "local-{}",
                &hash(data.parent().unwrap().as_os_str().as_encoded_bytes())[..24]
            )
        });
        validate_scope_key(&worktree)?;
        let state = std::env::var_os("CONTEXTURE_STATE_DIR")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config/contexture/state"))
            })
            .ok_or_else(|| anyhow::anyhow!("set CONTEXTURE_STATE_DIR"))?;
        fs::create_dir_all(&state)?;
        let state = state.canonicalize()?;
        anyhow::ensure!(
            !state.starts_with(&data),
            "private state must stay outside the product guide"
        );
        let store = Self {
            data,
            state,
            worktree,
            lock: Default::default(),
        };
        store.scopes()?;
        Ok(store)
    }
    fn scopes(&self) -> Result<Vec<Scope>> {
        let m: Manifest = serde_json::from_value(read(&self.data.join("manifest.json"))?)?;
        if m.format != "contexture/1"
            || m.products.is_empty()
            || m.products.iter().collect::<BTreeSet<_>>().len() != m.products.len()
        {
            return Err(Invalid("invalid Contexture manifest".into()));
        }
        m.products
            .into_iter()
            .map(|product| {
                let s = Scope {
                    repo: m.repo.clone(),
                    worktree: self.worktree.clone(),
                    product,
                };
                s.validate().map_err(invalid)?;
                Ok(s)
            })
            .collect()
    }
    pub fn with<T>(&self, scope: &Scope, action: impl FnOnce(&mut Data) -> Result<T>) -> Result<T> {
        let _guard = self
            .lock
            .lock()
            .map_err(|_| Conflict("restart service after an interrupted edit"))?;
        if !self.scopes()?.contains(scope) {
            return Err(Missing("workspace is not attached"));
        }
        let products = self.data.join("products");
        directory(&products)?;
        let dir = products.join(&scope.product);
        directory(&dir)?;
        let private = self.state.join(hash(scope.route()));
        ensure_dir(&private)?;
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(private.join("lock"))?;
        lock.lock()?;
        let journal = private.join("pending.json");
        if journal.try_exists()? {
            apply(&dir, &private, read(&journal)?)?;
            fs::remove_file(&journal)?;
        }
        let mut data = load(&dir, &private, scope)?;
        let before = data
            .files()?
            .into_iter()
            .map(|(name, v)| (name, v.clone()))
            .collect::<BTreeMap<_, _>>();
        let result = action(&mut data)?;
        // Only owner-authorized library actions can mutate a rule. A receipt in
        // private state binds the exact prior and accepted JSON to this inventory.
        let mut reviewed = Vec::new();
        for (id, row) in &data.records {
            if row["kind"] != "business-rule" {
                continue;
            }
            let path = record_path(id)?;
            if before.get(&path) != Some(row) {
                reviewed.push((id.clone(), path, row.clone()));
            }
        }
        for (id, path, row) in reviewed {
            data.decision(&id, before.get(&path), &row, "Owner review")?;
        }
        // Queue selected owner edits in the very same private journal. Reads,
        // imports, recovery and external refreshes cannot dispatch tasks.
        let wake = !data.suppress_triggers
            && before["index.json"]["import"] == data.meta["import"]
            && crate::tasks::changes(&mut data, &before)?;
        let mut changes = vec![];
        for (name, next) in data.files()? {
            if before.get(&name) != Some(next) {
                changes.push(json!({"path":name,"old":before.get(&name),"new":next}));
            }
        }
        if !changes.is_empty() {
            let writes = Value::Array(changes);
            check_files(&dir, &private, &writes, false)?;
            replace(&journal, &writes)?;
            apply(&dir, &private, writes)?;
            fs::remove_file(&journal)?;
        }
        if wake {
            crate::tasks::wake();
        }
        Ok(result)
    }

    pub fn trace_index(&self, scope: &Scope, owner: bool) -> Result<Value> {
        self.with(scope, |d| {
            let dir = self.data.join("products").join(&scope.product);
            let path = dir.join("trace-work.json");
            let index = if path.try_exists()? {
                read(&path)?
            } else {
                Value::Null
            };
            crate::tasks::index(d, index, owner, &dir)
        })
    }
}

fn check_files(dir: &Path, private: &Path, writes: &Value, recovery: bool) -> Result<Vec<PathBuf>> {
    let mut paths = vec![];
    for row in writes.as_array().ok_or(Conflict("invalid write journal"))? {
        let name = row["path"].as_str().ok_or(Conflict("invalid path"))?;
        let path = match name {
            "private.json" => private.join(name),
            "index.json" | "catalog.json" => dir.join(name),
            _ => {
                let id = row["new"]["id"]
                    .as_str()
                    .ok_or(Conflict("missing record ID"))?;
                if record_path(id)? != name {
                    return Err(Conflict("invalid write target"));
                }
                let path = dir.join(name);
                ensure_dir(path.parent().unwrap())?;
                path
            }
        };
        let current = if path.try_exists()? {
            read(&path)?
        } else {
            Value::Null
        };
        if current != row["old"] && !(recovery && current == row["new"]) {
            return Err(Conflict("product guide changed on disk, reload before applying"));
        }
        paths.push(path);
    }
    Ok(paths)
}
fn apply(dir: &Path, private: &Path, writes: Value) -> Result<()> {
    let paths = check_files(dir, private, &writes, true)?;
    for (path, row) in paths.iter().zip(writes.as_array().unwrap()) {
        replace(path, &row["new"])?
    }
    Ok(())
}

fn load(dir: &Path, private: &Path, scope: &Scope) -> Result<Data> {
    let meta = read(&dir.join("index.json"))?;
    let mut files = vec![];
    let mut layers = BTreeMap::new();
    // Match the stable layer order in apply.mjs and refuse a partial refresh.
    let mut encoded = Vec::new();
    for layer in ["frontend", "backend", "tests", "documentation"] {
        let path = dir.join(format!("{layer}.json"));
        let rows: Vec<crate::model::Entry> = serde_json::from_value(read(&path)?)?;
        for entry in &rows {
            layers.insert(entry.path.clone(), layer.to_owned());
        }
        encoded.push(format!("\"{layer}\":{}", serde_json::to_string(&rows)?));
        files.extend(rows);
    }
    if let Some(expected) = meta["fingerprint"].as_str() {
        let actual = hash(format!("{{{}}}", encoded.join(",")));
        if actual != expected {
            return Err(Conflict("source indexes changed, finish the Git refresh"));
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    let inventory = Inventory { files };
    if inventory.files.len() > crate::model::MAX_FILES
        || inventory.files.iter().any(|f| {
            !crate::model::safe_path(&f.path)
                || f.digest.len() != 64
                || !f.digest.bytes().all(|b| b.is_ascii_hexdigit())
        })
    {
        return Err(Invalid("invalid source inventory".into()));
    }
    let fingerprint = hash(serde_json::to_vec(&inventory)?);
    let inventory_id = i64::from_str_radix(&fingerprint[..12], 16).unwrap();
    let mut records = BTreeMap::new();
    let mut unique = BTreeSet::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_type()?.is_symlink() {
            return Err(Invalid("unexpected symlink".into()));
        }
        if !entry.file_type()?.is_dir() {
            continue;
        }
        for file in fs::read_dir(entry.path())? {
            let path = file?.path();
            if path.extension().and_then(|x| x.to_str()) != Some("json") {
                continue;
            }
            let record = read(&path)?;
            let id = record["id"]
                .as_str()
                .ok_or(Invalid("missing ID".into()))?
                .to_string();
            if !unique.insert(id.to_ascii_lowercase())
                || !record["version"].as_i64().is_some_and(|v| v > 0)
                || !record["fields"].is_object()
                || !record["editable"].is_array()
                || !record["title"].is_string()
                || dir.join(record_path(&id)?) != path
                || records.insert(id, record).is_some()
            {
                return Err(Invalid("duplicate or misplaced record".into()));
            }
        }
    }
    let status = Status {
        scope: scope.clone(),
        inventory_id,
        fingerprint,
        files: inventory.files.len(),
        has_context: Some(!records.is_empty()),
        indexed_at: meta["indexed_at"].as_str().unwrap_or_default().into(),
    };
    let optional = |p: PathBuf| -> Result<Value> {
        if p.try_exists()? {
            read(&p)
        } else {
            Ok(Value::Null)
        }
    };
    Ok(Data {
        suppress_triggers: false,
        records,
        meta,
        archive: private.join("captures"),
        private: optional(private.join("private.json"))?,
        catalog: optional(dir.join("catalog.json"))?,
        inventory,
        layers,
        status,
    })
}
pub async fn workspaces(pool: &Store) -> Result<Vec<Status>> {
    pool.scopes()?
        .into_iter()
        .map(|s| pool.with(&s, |d| Ok(d.status.clone())))
        .collect()
}
pub async fn status(pool: &Store, scope: Scope) -> Result<Status> {
    pool.with(&scope, |d| Ok(d.status.clone()))
}
pub async fn refresh(pool: &Store, scope: Scope, input: Refresh, _attach: bool) -> Result<Status> {
    input.inventory.validate().map_err(invalid)?;
    pool.with(&scope, |d| {
        if hash(serde_json::to_vec(&input.inventory)?) != d.status.fingerprint {
            return Err(Conflict(
                "refresh with the Git assessment skill to update the tracked source snapshot",
            ));
        }
        Ok(d.status.clone())
    })
}
pub async fn plan(pool: &Store, scope: Scope) -> Result<Plan> {
    pool.with(&scope, |d| {
        let mut counts = BTreeMap::new();
        for r in d.records.values().filter(|r| crate::studio::readable(r) && crate::studio::current(r)) {
            *counts
                .entry(r["kind"].as_str().unwrap_or_default().to_owned())
                .or_default() += 1;
        }
        let dir = pool.data.join("products").join(&scope.product);
        let queue = dir.join("trace-work.json");
        let mut plan = json!({"inventory":d.status,"prompts":d.inventory.suggestions(&counts)});
        if queue.try_exists()? {
            let mut work = read(&queue)?;
            if work["format"] != "contexture-traces/1" || work["repo"] != scope.repo || work["product"] != scope.product {
                return Err(Invalid("invalid trace workspace".into()));
            }
            crate::tasks::checked_traces(d, &mut work, &dir)?;
            let hidden = crate::library::hidden_ids(d);
            let mut states = BTreeMap::new();
            let mut next = Vec::new();
            for item in work["items"].as_array().ok_or(Invalid("invalid trace items".into()))? {
                if crate::library::mentions_hidden(item, &hidden) { continue; }
                let state = if crate::tasks::expired(item) { "expired" } else {
                    item["state"].as_str().ok_or(Invalid("invalid trace state".into()))?
                };
                *states.entry(state).or_insert(0) += 1;
                if matches!(state, "pending" | "review" | "partial" | "expired" | "stale" | "conflict" | "unmapped") && next.len() < 12 {
                    next.push(json!({"id":item["id"],"state":state,"files":item["paths"].as_array().map(Vec::len)}));
                }
            }
            plan["tracing"] = json!({"counts":states,"next":next,"providers":work["providers"].as_array().map(Vec::len)});
        }
        Ok(plan)
    })
}

fn version(d: &Data, kind: &Value, key: &Value) -> i64 {
    d.catalog["nodes"]
        .as_array()
        .and_then(|rows| rows.iter().find(|r| r["kind"] == *kind && r["key"] == *key))
        .and_then(|r| r["version"].as_i64())
        .unwrap_or(0)
}
pub async fn propose(pool: &Store, scope: Scope, input: Submission) -> Result<Value> {
    input.draft.validate().map_err(invalid)?;
    pool.with(&scope, |d| {
        if input.inventory_id != d.status.inventory_id {
            return Err(Conflict("stale inventory"));
        }
        if input
            .draft
            .evidence
            .iter()
            .any(|e| !d.inventory.files.iter().any(|f| f.path == e.path))
        {
            return Err(Invalid("unknown evidence".into()));
        }
        let mut draft = serde_json::to_value(input.draft)?;
        let base = version(d, &draft["kind"], &draft["key"]);
        let fingerprint = hash(serde_json::to_vec(&(&draft, base, input.inventory_id))?);
        let mut rows = d.private["drafts"].as_array().cloned().unwrap_or_default();
        if let Some(r) = rows.iter().find(|r| r["fingerprint"] == fingerprint) {
            return Ok(r.clone());
        }
        draft["record_key"] = draft["key"].take();
        draft["id"] = json!(rows.len() + 1);
        draft["inventory_id"] = json!(input.inventory_id);
        draft["base_version"] = json!(base);
        draft["state"] = json!("pending");
        draft["fingerprint"] = json!(fingerprint);
        draft["created_at"] = json!(now());
        rows.push(draft.clone());
        d.private["drafts"] = json!(rows);
        Ok(draft)
    })
}
pub async fn proposals(
    pool: &Store,
    scope: Scope,
    state: &str,
    before: Option<i64>,
) -> Result<Vec<Value>> {
    pool.with(&scope, |d| {
        Ok(d.private["drafts"]
            .as_array()
            .into_iter()
            .flatten()
            .rev()
            .filter(|r| {
                (state == "all" || r["state"] == state)
                    && before.is_none_or(|id| r["id"].as_i64() < Some(id))
            })
            .take(50)
            .cloned()
            .collect())
    })
}
pub async fn review(pool: &Store, scope: Scope, id: i64, review: Review) -> Result<Value> {
    review.validate().map_err(invalid)?;
    pool.with(&scope,|d|{
        let mut items=d.private["drafts"].as_array().cloned().unwrap_or_default();
        let row=items.iter_mut().find(|r|r["id"]==id).ok_or(Missing("unknown proposal"))?;
        if row["state"]!="pending"{return Err(Conflict("already reviewed"))}
        row["reviewed_at"]=json!(now());
        row["review_reason"]=json!(review.reason);
        row["state"]=json!("rejected");
        if matches!(review.decision,Decision::Accept){
            let base=version(d,&row["kind"],&row["record_key"]);
            if row["inventory_id"]!=d.status.inventory_id||row["base_version"]!=base{return Err(Conflict("stale proposal"))}
            row["state"]=json!("accepted");
            let mut nodes=d.catalog["nodes"].as_array().cloned().unwrap_or_default();
            nodes.retain(|n|n["kind"]!=row["kind"]||n["key"]!=row["record_key"]);
            nodes.push(json!({"kind":row["kind"],"key":row["record_key"],"title":row["title"],"summary":row["summary"],"evidence":row["evidence"],"version":base+1,"proposal_id":id,"current_inventory":true,
                "history":{"updated":{"reviewed_at":row["reviewed_at"],"reviewer":"Local owner","reason":review.reason,"commit":row["change_commit"]}}}));
            if d.catalog.is_null(){d.catalog=json!({"edges":[],"truncated":false})}
            d.catalog["nodes"]=json!(nodes);
            d.catalog["inventory_id"]=json!(d.status.inventory_id);
        }
        let out=row.clone();
        d.private["drafts"]=json!(items);
        Ok(out)
    })
}
pub async fn records(pool: &Store, scope: Scope, after: i64) -> Result<Vec<Value>> {
    pool.with(&scope, |d| {
        let mut rows: Vec<_> = d.catalog["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|n| n["proposal_id"].as_i64() > Some(after))
            .cloned()
            .collect();
        rows.sort_by_key(|r| r["proposal_id"].as_i64());
        rows.truncate(50);
        for r in &mut rows {
            r["record_key"] = r["key"].clone();
        }
        Ok(rows)
    })
}
pub async fn catalog(pool: &Store, scope: Scope) -> Result<Value> {
    pool.with(&scope,|d|{
        if d.catalog.is_null(){return Ok(json!({"inventory_id":d.status.inventory_id,"nodes":[],"edges":[],"truncated":false}))}
        let mut value=d.catalog.clone();
        if value["inventory_id"]!=d.status.inventory_id{
            for node in value["nodes"].as_array_mut().into_iter().flatten(){node["current_inventory"]=json!(false);}
            value["inventory_id"]=json!(d.status.inventory_id);
        }
        Ok(value)
    })
}
pub async fn preview_catalog(pool: &Store, scope: Scope) -> Result<Value> {
    let v = catalog(pool, scope).await?;
    if v["publication_id"].is_null() || v["published_inventory_id"] != v["inventory_id"] {
        return Err(Missing("no current publication"));
    }
    Ok(v)
}
pub async fn publish_catalog(pool: &Store, scope: Scope, input: Publish) -> Result<Value> {
    pool.with(&scope,|d|{
        if input.inventory_id!=d.status.inventory_id||input.reason.trim().is_empty(){return Err(Conflict("check inventory and publication reason"))}
        let paths=d.inventory.files.iter().map(|f|f.path.as_str()).collect();
        let c=input.catalog.validate(&paths).map_err(invalid)?;
        let mut nodes=vec![];
        let publication=d.catalog["publication_id"].as_i64().unwrap_or(0)+1;
        for (i,(draft,meta)) in c.nodes.into_iter().enumerate(){
            let mut node=serde_json::to_value(&draft)?;
            let base=version(d,&node["kind"],&node["key"]);
            node.as_object_mut().unwrap().extend(serde_json::to_value(meta)?.as_object().unwrap().clone());
            node["version"]=json!(base+1);
            node["proposal_id"]=json!(publication*1000+i as i64);
            node["current_inventory"]=json!(true);
            node["history"]=json!({"updated":{"reviewer":"Local owner","reviewed_at":now(),"reason":input.reason,"commit":draft.change_commit}});
            nodes.push(node);
        }
        let edges=c.edges.into_iter().map(CatalogEdge::from).collect::<Vec<_>>();
        d.catalog=json!({"inventory_id":input.inventory_id,"published_inventory_id":input.inventory_id,"publication_id":publication,"published_at":now(),"nodes":nodes,"edges":edges,"truncated":false});
        Ok(d.catalog.clone())
    })
}
