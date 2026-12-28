//! Single local writer. Tracked records and private review state never share a directory.
#[path = "details.rs"]
pub mod details;
#[path = "generated.rs"]
mod generated;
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
    // With its cause, for example "read …: No such file or directory".
    Invalid(format!("{err:#}"))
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
    references: Arc<Mutex<BTreeMap<PathBuf, (Stamp, Arc<Reference>)>>>,
}

/// The summary's modified time and size, and the modified time of the folder with its parts.
type Stamp = (std::time::SystemTime, u64, Option<std::time::SystemTime>);

/// The refresh's generated reference, parsed once per change.
/// Its records are merged at read time and never written back.
#[derive(Default)]
pub struct Reference {
    pub records: BTreeMap<String, Value>,
    links: BTreeMap<String, Vec<String>>,
    rule_evidence: BTreeMap<String, BTreeMap<String, String>>,
    pub drift: Vec<Value>,
    pub coverage: Value,
    /// What a browser can reach: server actions, named controls, scripts and page links.
    pub surface: Value,
}

/// What a read-time merge added to one record, so a write restores the file form.
#[derive(Default)]
struct Overlay {
    links: Vec<String>,
    fields: BTreeMap<String, Option<Value>>,
}

// File lists that always come from the generated record.
fn source_fields(kind: &str) -> &'static [&'static str] {
    match kind {
        "feature" => &["frontend", "backend", "tests", "documentation"],
        "screen" => &["Files"],
        _ => &[],
    }
}

fn parse_reference(value: Value, scope: &Scope) -> std::result::Result<Reference, String> {
    if value["format"] != "contexture-reference/1" {
        return Err("it is not a contexture-reference/1 file".into());
    }
    if value["repo"] != scope.repo.as_str() || value["product"] != scope.product.as_str() {
        return Err("it belongs to another repository or product".into());
    }
    let mut records = BTreeMap::new();
    for record in value["records"].as_array().ok_or("records must be a list")? {
        let id = record["id"].as_str().ok_or("a record has no id")?;
        let kind = record["kind"].as_str().unwrap_or_default();
        if format!("{kind}:{}", record["key"].as_str().unwrap_or_default()) != id
            || record_path(id).is_err()
            || record["generated"] != true
            || !record["version"].as_i64().is_some_and(|v| v > 0)
            || !record["fields"].is_object()
            || !record["editable"].is_array()
            || !record["links"].is_array()
            || !record["title"].is_string()
        {
            return Err(format!("record {id} is not a valid generated record"));
        }
        if records.insert(id.to_owned(), record.clone()).is_some() {
            return Err(format!("record {id} appears twice"));
        }
    }
    let links = match &value["links"] {
        Value::Null => BTreeMap::new(),
        raw => serde_json::from_value(raw.clone()).map_err(|_| "links must map record IDs to lists")?,
    };
    let rule_evidence = match &value["ruleEvidence"] {
        Value::Null => BTreeMap::new(),
        raw => serde_json::from_value(raw.clone()).map_err(|_| "invalid ruleEvidence")?,
    };
    let drift = match &value["drift"] {
        Value::Null => vec![],
        Value::Array(rows) => rows.clone(),
        _ => return Err("drift must be a list".into()),
    };
    Ok(Reference { records, links, rule_evidence, drift, coverage: value["coverage"].clone(), surface: value["surface"].clone() })
}
pub(crate) const RELEASE: &str = concat!(env!("CARGO_PKG_VERSION_MAJOR"), ".", env!("CARGO_PKG_VERSION_MINOR"));

#[derive(Deserialize)]
struct Manifest {
    #[serde(rename = "schemaVersion", default)]
    schema_version: Option<String>,
    format: String,
    repo: String,
    products: Vec<String>,
}

pub(crate) fn read(path: &Path) -> Result<Value> {
    // Another program, such as Git's commit check, replaces a file by renaming a new
    // copy over it. A shared folder in Docker on a Mac can show the name as missing
    // for a moment, so look again before calling it an error.
    let mut attempt = 0;
    let bytes = loop {
        if !fs::symlink_metadata(path)?.is_file() {
            return Err(Invalid("expected regular file".into()));
        }
        match crate::workspace::read_bounded(path, 64 * 1024 * 1024) {
            Ok(bytes) => break bytes,
            Err(error) if attempt < 20 && error.root_cause().downcast_ref::<std::io::Error>()
                .is_some_and(|e| e.kind() == std::io::ErrorKind::NotFound) => {
                attempt += 1;
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            Err(error) => return Err(invalid(error)),
        }
    };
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
pub(crate) fn ensure_dir(path: &Path) -> Result<()> {
    if !path.try_exists()? {
        fs::create_dir(path)?;
    }
    directory(path)
}
pub(crate) fn replace(path: &Path, value: &Value) -> Result<()> {
    let parent = path.parent().unwrap();
    // Built in memory and written in one go. Written piece by piece, a large file
    // takes thousands of small writes, which is slow on a shared folder in Docker.
    let mut bytes = serde_json::to_vec_pretty(value)?;
    bytes.push(b'\n');
    if bytes.len() > 64 * 1024 * 1024 {
        return Err(Invalid("JSON write exceeds the storage limit".into()));
    }
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    file.write_all(&bytes)?;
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
    /// Set only inside the owner decision transaction, never decoded from disk.
    pub(crate) protected_change: Option<String>,
    pub suppress_triggers: bool,
    pub records: BTreeMap<String, Value>,
    pub meta: Value,
    /// Index values worked out from the source lists. They are never written back.
    derived: BTreeMap<&'static str, Value>,
    pub review_base: Value,
    pub private: Value,
    archive: PathBuf,
    pub catalog: Value,
    pub inventory: Inventory,
    pub layers: BTreeMap<String, String>,
    pub status: Status,
    pub reference: Option<Arc<Reference>>,
    overlays: BTreeMap<String, Overlay>,
}
// A rule is locked when its own record says "Locked": "yes". Without that field,
// a rule that names protected files is locked. Keep in step with `ruleLocked` in
// plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs.
pub(crate) fn rule_locked(rule: &Value) -> bool {
    if rule["kind"] != "business-rule" || rule["generated"] == true {
        return false;
    }
    match rule["fields"]["Locked"].as_str().map(str::trim).filter(|v| !v.is_empty()) {
        Some(value) => ["yes", "true", "locked"].iter().any(|word| value.eq_ignore_ascii_case(word)),
        None => crate::library::protected(rule),
    }
}

impl Data {
    // The file form of a record: generated records stay out unless edited,
    // and read-time additions are removed before anything is written.
    pub(crate) fn file_form(&self, id: &str, v: &Value) -> Result<Option<Value>> {
        if v["generated"] == true {
            let original = self.reference.as_ref().and_then(|r| r.records.get(id));
            if original == Some(v) {
                return Ok(None);
            }
            crate::library::generated_rule(v)?;
        }
        let mut out = v.clone();
        if v["generated"] == true {
            // Someone described it. It becomes an ordinary record without the generated status.
            let related = v["links"].as_array().into_iter().flatten().filter_map(Value::as_str).collect::<Vec<_>>();
            out["source"] = json!("Repository");
            out["fields"]["Related records"] = json!(related.join("\n"));
            if let Some(editable) = out["editable"].as_array_mut() {
                editable.push(json!("Related records"));
            }
            if let Some(object) = out.as_object_mut() {
                object.remove("generated");
                if let Some(fields) = object.get_mut("fields").and_then(Value::as_object_mut) {
                    fields.remove("Documentation status");
                }
            }
        }
        if let Some(overlay) = self.overlays.get(id) {
            if let Some(links) = out["links"].as_array_mut() {
                links.retain(|l| !overlay.links.iter().any(|x| l == x));
            }
            if let Some(fields) = out["fields"].as_object_mut() {
                for (name, original) in &overlay.fields {
                    match original {
                        Some(value) => fields.insert(name.clone(), value.clone()),
                        None => fields.remove(name),
                    };
                }
            }
        }
        Ok(Some(out))
    }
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
    pub(crate) fn rule_locked(&self, rule: &Value) -> bool {
        rule_locked(rule)
    }
    // Only project citations for readers. Writes, history and protection reviews
    // must always operate on the author's actual fields.
    pub(crate) fn rule_citation(&self, record: &Value, field: &str) -> Option<&str> {
        if record["kind"] != "business-rule" || record["generated"] == true
            || !matches!(field, "Implemented in" | "Tests")
            || (field == "Implemented in" && (self.rule_locked(record) || crate::library::protected(record)))
        {
            return None;
        }
        let row = self.reference.as_ref()?.rule_evidence.get(record["id"].as_str()?)?;
        let id = record["fields"]["Rule ID"].as_str()?.trim();
        if id.is_empty() || !id.eq_ignore_ascii_case(row.get("ruleId")?) {
            return None;
        }
        row.get(field).map(String::as_str)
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
        // Expose lock state only on the returned copy. The rule and its recorded
        // history must remain byte-for-byte independent of the editing lock.
        for record in book["records"].as_array_mut().unwrap() {
            if record["kind"] == "business-rule" {
                record.as_object_mut().unwrap().remove("beforeCommit");
                let id = record["id"].as_str().unwrap_or_default();
                let link = &self.review_base["links"][id];
                if link["url"].is_string() && self.review_base["fingerprint"] == self.meta["fingerprint"]
                    && self.file_form(id, record).ok().flatten().is_some_and(|r|
                        link["fields"] == hash(serde_json::to_vec(&r["fields"]).unwrap()))
                {
                    record["beforeCommit"] = link["url"].clone();
                }
                record.as_object_mut().unwrap().remove("ruleLock");
                if record["generated"] != true {
                    // Oldest first, as the portal shows it.
                    let history = record["history"].as_array().into_iter().flatten().rev()
                        .filter(|entry| entry["field"] == "Locked")
                        .map(|entry| json!({"at":entry["at"],"locked":rule_locked(&json!({
                            "kind":"business-rule","fields":{"Locked":entry["value"]}})),"by":entry["email"]}))
                        .collect::<Vec<_>>();
                    record["ruleLock"] = json!({"locked":self.rule_locked(record),"history":history});
                    for field in ["Implemented in", "Tests"] {
                        if let Some(value) = self.rule_citation(record, field) {
                            record["fields"][field] = json!(value);
                            if let Some(editable) = record["editable"].as_array_mut() {
                                editable.retain(|name| name != field);
                            }
                        }
                    }
                }
            }
        }
        book["capture"] = json!(self.capture_id(&book, true));
        book
    }
    fn files(&self) -> Result<BTreeMap<String, Value>> {
        let mut out = BTreeMap::new();
        for (id, v) in &self.records {
            let Some(v) = self.file_form(id, v)? else {
                continue;
            };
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
            let errors = crate::ontology::check_record(&v, |t| self.records.contains_key(t));
            if !errors.is_empty() {
                return Err(Invalid(format!("invalid relations in {id}: {}", errors.join("; "))));
            }
            out.insert(record_path(id)?, v);
        }
        let mut index = self.meta.clone();
        if let Some(object) = index.as_object_mut() {
            object.retain(|name, value| self.derived.get(name.as_str()) != Some(value));
        }
        out.insert("index.json".into(), index);
        out.insert("catalog.json".into(), self.catalog.clone());
        out.insert("private.json".into(), self.private.clone());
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
            references: Default::default(),
        };
        store.scopes()?;
        Ok(store)
    }
    fn scopes(&self) -> Result<Vec<Scope>> {
        let m: Manifest = serde_json::from_value(read(&self.data.join("manifest.json"))?)?;
        if m.schema_version.as_deref().is_some_and(|v| v != RELEASE) {
            return Err(Conflict("incompatible handbook version, install the team release"));
        }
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
                let marker = self.private_dir(&s).join("schema.json");
                if marker.try_exists()? && read(&marker)?["version"] != RELEASE {
                    return Err(Conflict("incompatible private state, migrate this checkout"));
                }
                Ok(s)
            })
            .collect()
    }
    /// Team constraints, tracked beside the guide and shared by its products.
    pub(crate) fn team_ontology(&self) -> Result<Vec<crate::ontology::Constraint>> {
        let path = self.data.join("ontology.json");
        if !path.try_exists()? {
            return Ok(vec![]);
        }
        crate::ontology::team_constraints(&read(&path)?).map_err(Invalid)
    }
    pub fn with<T>(&self, scope: &Scope, action: impl FnOnce(&mut Data) -> Result<T>) -> Result<T> {
        let started = std::time::Instant::now();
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
        // A refresh rewrites the indexes and reference.json one file at a time.
        // Wait briefly for it to finish instead of reading half of it.
        let mut attempt = 0;
        let mut data = loop {
            match load(self, &dir, &private, scope) {
                Err(Conflict(REFRESHING)) if attempt < 20 => {
                    attempt += 1;
                    std::thread::sleep(std::time::Duration::from_millis(150));
                }
                other => break other?,
            }
        };
        let loaded = started.elapsed();
        let before = data.files()?;
        let result = action(&mut data)?;
        let acted = started.elapsed();
        let after = data.files()?;
        // An owner can edit an unlocked rule directly. A locked change must
        // come through a recorded decision, including in Studio.
        for (path, row) in before.iter() {
            if after.get(path) == Some(row) || !rule_locked(row) {
                continue;
            }
            let id = row["id"].as_str().unwrap_or_default();
            if data.protected_change.as_deref() != Some(id) {
                return Err(Conflict("Open the locked rule to review changes."));
            }
        }
        // Only owner-authorized library actions can mutate a rule. A receipt in
        // private state binds the exact prior and accepted JSON to this inventory.
        let reviewed = after
            .iter()
            .filter(|(path, row)| row["kind"] == "business-rule" && before.get(*path) != Some(*row))
            .map(|(path, row)| (row["id"].as_str().unwrap_or_default().to_owned(), path.clone(), row.clone()))
            .collect::<Vec<_>>();
        for (id, path, row) in reviewed {
            data.decision(&id, before.get(&path), &row, "Owner review")?;
        }
        // Queue selected owner edits in the very same private journal. Reads,
        // imports, recovery and external refreshes cannot dispatch tasks.
        let wake = !data.suppress_triggers
            && before["index.json"]["import"] == data.meta["import"]
            && crate::tasks::changes(&mut data, &before, &after)?;
        let mut changes = vec![];
        for (name, next) in data.files()? {
            if before.get(&name) != Some(&next) {
                changes.push(json!({"path":name,"old":before.get(&name),"new":next}));
            }
        }
        if !changes.is_empty() {
            self.scopes()?;
            let writes = Value::Array(changes);
            check_files(&dir, &private, &writes, false)?;
            replace(&journal, &writes)?;
            apply(&dir, &private, writes)?;
            fs::remove_file(&journal)?;
        }
        if wake {
            crate::tasks::wake();
        }
        // Say where a slow request spent its time, so it can be found and fixed.
        let total = started.elapsed();
        if total.as_millis() >= 500 {
            eprintln!("Slow request for {}: waited and loaded {} ms, worked {} ms, saved {} ms",
                scope.product, loaded.as_millis(), (acted - loaded).as_millis(), (total - acted).as_millis());
        }
        Ok(result)
    }

    /// Only a product projection may leave the checkout. Never serve the
    /// combined HTML, the analysis cache or a path supplied by a client.
    pub fn diagrams(&self, scope: &Scope) -> Result<Value> {
        if !self.scopes()?.contains(scope) {
            return Err(Missing("workspace is not attached"));
        }
        let dir = self.data.join("diagrams");
        if !dir.try_exists()? {
            return Err(Missing("run the diagram hook in the checkout"));
        }
        directory(&dir)?;
        // Saved in parts since 1.10. An earlier guide holds one finished graph per product.
        let index = dir.join("index.json");
        if index.try_exists()? {
            let saved = read(&index)?;
            let roots = &read(&self.data.join("manifest.json"))?["roots"][&scope.product];
            if saved["format"] != "contexture-diagrams/2" || saved["repo"] != scope.repo.as_str()
                || !roots.is_array() || &saved["roots"][&scope.product] != roots
            {
                return Err(Conflict("diagram scope changed, run the hook again"));
            }
            return generated::diagrams(&dir, &scope.repo, &scope.product, roots);
        }
        let path = dir.join(format!("product-{}.json", scope.product));
        if !path.try_exists()? {
            return Err(Missing("diagrams have not been generated"));
        }
        let graph = read(&path)?;
        let manifest = read(&self.data.join("manifest.json"))?;
        let roots = &manifest["roots"][&scope.product];
        if graph["format"] != "contexture-diagrams/1"
            || graph["repo"] != scope.repo.as_str()
            || graph["product"] != scope.product.as_str()
            || graph["products"] != json!([scope.product])
            || !roots.is_array()
            || &graph["roots"] != roots
        {
            return Err(Conflict("diagram scope changed, run the hook again"));
        }
        Ok(graph)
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

    /// The product's private state folder. Its name is a hash, never request text.
    pub fn private_dir(&self, scope: &Scope) -> PathBuf {
        self.state.join(hash(scope.route()))
    }

    /// The host's inspector settings for an attached product, if it has any.
    pub fn inspector_path(&self, scope: &Scope) -> Result<PathBuf> {
        let product = self.scopes()?.into_iter().find(|s| s == scope)
            .ok_or(Missing("workspace is not attached"))?.product;
        Ok(self.data.join("inspector").join(product).join("inspector.json"))
    }

    /// Run `action` on the private folder under the product's lock file only.
    /// The guide is not loaded, so a refresh or a broken guide does not block it.
    pub fn with_private<T>(&self, scope: &Scope, action: impl FnOnce(&Path) -> Result<T>) -> Result<T> {
        if !self.scopes()?.contains(scope) {
            return Err(Missing("workspace is not attached"));
        }
        let private = self.private_dir(scope);
        ensure_dir(&private)?;
        let lock = File::options().create(true).truncate(false).write(true).open(private.join("lock"))?;
        lock.lock()?;
        action(&private)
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

fn load(store: &Store, dir: &Path, private: &Path, scope: &Scope) -> Result<Data> {
    // A refresh leaves this mark while it replaces files one at a time.
    let refreshing = || fs::symlink_metadata(dir.join(".refreshing")).and_then(|m| m.modified())
        .is_ok_and(|at| at.elapsed().is_ok_and(|age| age.as_secs() < 60));
    if refreshing() {
        return Err(Conflict(REFRESHING));
    }
    let mut meta = read(&dir.join("index.json"))?;
    let mut newest = std::time::SystemTime::UNIX_EPOCH;
    let mut files = vec![];
    let mut layers = BTreeMap::new();
    // Match the stable layer order in apply.mjs and refuse a partial refresh.
    let mut encoded = Vec::new();
    for layer in ["frontend", "backend", "tests", "documentation"] {
        let path = dir.join(format!("{layer}.json"));
        newest = newest.max(fs::symlink_metadata(&path)?.modified()?);
        let rows: Vec<crate::model::Entry> = serde_json::from_value(read(&path)?)?;
        for entry in &rows {
            layers.insert(entry.path.clone(), layer.to_owned());
        }
        encoded.push(format!("\"{layer}\":{}", serde_json::to_string(&rows)?));
        files.extend(rows);
    }
    let actual = hash(format!("{{{}}}", encoded.join(",")));
    let mut derived = BTreeMap::new();
    if let Some(expected) = meta["fingerprint"].as_str() {
        if actual != expected {
            return Err(Conflict(REFRESHING));
        }
    } else if meta.is_object() && meta["revision"].is_null() {
        // A digest and a time in a shared file would conflict in every merge, so a refresh of
        // the working tree leaves them out.
        derived.insert("revision", json!(format!("Working tree {actual}")));
        derived.insert("fingerprint", json!(actual));
        derived.insert("indexed_at", json!(jiff::Timestamp::try_from(newest).map(|t| t.to_string()).unwrap_or_default()));
        for (name, value) in &derived {
            meta[*name] = value.clone();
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
    let reference = store.reference(dir, scope)?;
    if refreshing() {
        return Err(Conflict(REFRESHING));
    }
    let overlays = reference.as_deref().map(|r| merge(&mut records, r)).unwrap_or_default();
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
        protected_change: None,
        suppress_triggers: false,
        records,
        review_base: optional(private.join("review-base.json"))?,
        meta,
        derived,
        archive: private.join("captures"),
        private: optional(private.join("private.json"))?,
        catalog: optional(dir.join("catalog.json"))?,
        inventory,
        layers,
        status,
        reference,
        overlays,
    })
}

pub const REFRESHING: &str = "A Contexture refresh is in progress. Try again in a moment.";

impl Store {
    // Parse the reference once per change. The modified times and size are read on every
    // request, so a refresh is seen at once. Replacing a part also changes its folder.
    fn reference(&self, dir: &Path, scope: &Scope) -> Result<Option<Arc<Reference>>> {
        let path = dir.join("reference.json");
        let Ok(meta) = fs::symlink_metadata(&path) else {
            return Ok(None);
        };
        let parts = self.data.join("reference").join(&scope.product);
        let stamp = (meta.modified()?, meta.len(), fs::symlink_metadata(&parts).and_then(|m| m.modified()).ok());
        let mut cache = self.references.lock().map_err(|_| Conflict("restart the service"))?;
        if let Some((known, parsed)) = cache.get(&path)
            && *known == stamp
        {
            return Ok(Some(parsed.clone()));
        }
        let problem = |detail: String| {
            Invalid(format!(
                "contexture/products/{}/reference.json cannot be used: {detail}. Run contexture refresh to rebuild it.",
                scope.product
            ))
        };
        let value = match read(&path).and_then(|head| generated::reference(head, &parts)) {
            Ok(value) => value,
            // A half-written file during a refresh.
            Err(Serialization(_)) => return Err(Conflict(REFRESHING)),
            Err(error) => return Err(problem(error.to_string())),
        };
        let parsed = Arc::new(parse_reference(value, scope).map_err(problem)?);
        cache.insert(path, (stamp, parsed.clone()));
        Ok(Some(parsed))
    }
}

// Authored records win. Generated ones fill the rest; their file lists and links
// still apply to an authored record with the same ID.
fn merge(records: &mut BTreeMap<String, Value>, reference: &Reference) -> BTreeMap<String, Overlay> {
    let mut overlays: BTreeMap<String, Overlay> = BTreeMap::new();
    let add_links = |record: &mut Value, extra: &[Value], overlay: &mut Overlay| {
        if let Some(links) = record["links"].as_array_mut() {
            for link in extra {
                if !links.contains(link) {
                    links.push(link.clone());
                    overlay.links.extend(link.as_str().map(str::to_owned));
                }
            }
        }
    };
    for (id, generated) in &reference.records {
        let fields = source_fields(generated["kind"].as_str().unwrap_or_default());
        let Some(authored) = records.get_mut(id) else {
            records.insert(id.clone(), generated.clone());
            overlays.insert(id.clone(), Overlay {
                links: generated["links"].as_array().into_iter().flatten()
                    .filter_map(|l| l.as_str().map(str::to_owned)).collect(),
                fields: fields.iter().filter(|f| generated["fields"].get(**f).is_some())
                    .map(|f| (f.to_string(), None)).collect(),
            });
            continue;
        };
        let overlay = overlays.entry(id.clone()).or_default();
        add_links(authored, generated["links"].as_array().map(Vec::as_slice).unwrap_or_default(), overlay);
        for name in fields {
            if let Some(value) = generated["fields"].get(*name)
                && let Some(target) = authored["fields"].as_object_mut()
            {
                let previous = target.insert(name.to_string(), value.clone());
                overlay.fields.insert(name.to_string(), previous);
            }
        }
    }
    for (id, extra) in &reference.links {
        if let Some(authored) = records.get_mut(id).filter(|r| r["generated"] != true) {
            let extra = extra.iter().map(|l| json!(l)).collect::<Vec<_>>();
            add_links(authored, &extra, overlays.entry(id.clone()).or_default());
        }
    }
    overlays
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
        let mut plan = json!({"inventory":d.status,"prompts":d.inventory.suggestions(&counts),
            "agent_fields":crate::library::AGENT_FIELDS});
        if let Some(reference) = &d.reference {
            let drift = reference.drift.iter().map(|row| {
                let mut row = row.clone();
                row["title"] = d.records.get(row["id"].as_str().unwrap_or_default())
                    .map(|r| r["title"].clone()).unwrap_or(Value::Null);
                row
            }).collect::<Vec<_>>();
            plan["reference"] = json!({"coverage":reference.coverage,"drift":drift});
        }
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
