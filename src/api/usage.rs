// Usage coverage. Pages of the host application report what Contexture does
// not know yet, and owners read what is still open. The receiver takes writes
// from other origins without a credential, so every input is treated as hostile.
use super::*;
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path as FsPath,
    sync::{LazyLock, Mutex},
    time::{Instant, SystemTime},
};

const FORMAT: &str = "contexture-usage/1";
const MAX_BODY: usize = 8 * 1024;
const MAX_ITEMS: usize = 100;
const MAX_TEXT: usize = 300;
const MAX_STORED: usize = 2_000;
const PER_SECOND: u32 = 20;
const KINDS: &[&str] = &["page", "action", "link", "control", "script", "thin"];
const MARKS: &[&str] = &["description", "rules", "feature"];

#[derive(Deserialize)]
struct Message {
    format: String,
    index: String,
    items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item {
    kind: String,
    page: String,
    shape: String,
}

#[derive(Default)]
struct Inspector {
    enabled: bool,
    origins: Vec<String>,
    not_ours: Vec<(String, String)>,
}

type Cached = (SystemTime, u64, Arc<Inspector>);
static INSPECTORS: LazyLock<Mutex<HashMap<PathBuf, Cached>>> = LazyLock::new(Default::default);
static RATES: LazyLock<Mutex<HashMap<String, (Instant, u32)>>> = LazyLock::new(Default::default);

fn refuse(status: StatusCode, code: &'static str, message: &str) -> Response {
    ApiError(status, code, message.into()).into_response()
}

/// The product's inspector settings, parsed once per file change.
/// A missing or invalid file reads as switched off.
fn inspector(pool: &Backend, scope: &Scope) -> Arc<Inspector> {
    let Ok(path) = pool.inspector_path(scope) else { return Default::default() };
    let Ok(meta) = fs::symlink_metadata(&path) else { return Default::default() };
    let stamp = (meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len());
    let Ok(mut cache) = INSPECTORS.lock() else { return Default::default() };
    if let Some((modified, len, parsed)) = cache.get(&path)
        && (*modified, *len) == stamp
    {
        return parsed.clone();
    }
    let parsed = Arc::new(parse_inspector(&path).unwrap_or_default());
    cache.insert(path, (stamp.0, stamp.1, parsed.clone()));
    parsed
}

fn parse_inspector(path: &FsPath) -> Option<Inspector> {
    let bytes = crate::workspace::read_bounded(path, 16 * 1024 * 1024).ok()?;
    let value: Value = serde_json::from_slice(&bytes).ok()?;
    let origins = value["origins"].as_array()?.iter()
        .map(|o| o.as_str().filter(|o| !o.is_empty() && *o != "null").map(str::to_owned))
        .collect::<Option<Vec<_>>>()?;
    let not_ours = match &value["notOurs"] {
        Value::Null => vec![],
        Value::Array(rows) => rows.iter().map(|row| {
            let path = row["path"].as_str().filter(|p| !p.is_empty() && p.len() <= MAX_TEXT)?;
            let reason = row["reason"].as_str().unwrap_or_default();
            Some((path.to_owned(), reason.chars().take(MAX_TEXT).collect()))
        }).collect::<Option<Vec<_>>>()?,
        _ => return None,
    };
    Some(Inspector { enabled: value["enabled"] == true, origins, not_ours })
}

pub(super) fn scope_from(path: &str) -> Option<Scope> {
    let rest = path.strip_prefix("/api/v1/usage/")?;
    let mut parts = rest.split('/');
    let scope = Scope {
        repo: parts.next()?.to_owned(),
        worktree: parts.next()?.to_owned(),
        product: parts.next()?.to_owned(),
    };
    (parts.next().is_none() && scope.validate().is_ok()).then_some(scope)
}

fn within_rate(key: String) -> bool {
    let Ok(mut rates) = RATES.lock() else { return false };
    let now = Instant::now();
    let entry = rates.entry(key).or_insert((now, 0));
    if now.duration_since(entry.0).as_secs() >= 1 {
        *entry = (now, 0);
    }
    entry.1 += 1;
    entry.1 <= PER_SECOND
}

/// `POST /api/v1/usage/{repo}/{worktree}/{product}`: a page's misses. Write only.
pub(super) async fn receive(State(app): State<App>, req: Request) -> Response {
    let forbidden = || refuse(StatusCode::FORBIDDEN, "foreign_origin", "this origin may not report usage");
    let Some(origin) = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()).map(str::to_owned)
    else { return forbidden() };
    let Some(scope) = scope_from(req.uri().path()) else { return forbidden() };
    let pool = app.pool.clone();
    let checked = scope.clone();
    let allowed = tokio::task::spawn_blocking(move || {
        let config = inspector(&pool, &checked);
        config.enabled && config.origins.iter().any(|o| o.as_bytes() == origin.as_bytes())
    }).await.unwrap_or(false);
    if !allowed {
        return forbidden();
    }
    if !within_rate(scope.route()) {
        return refuse(StatusCode::TOO_MANY_REQUESTS, "rate_limited", "too many usage reports");
    }
    let too_large = || refuse(StatusCode::PAYLOAD_TOO_LARGE, "too_large", "usage reports are at most 8 KB");
    if req.headers().get(header::CONTENT_LENGTH).and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.parse::<usize>().map_or(true, |n| n > MAX_BODY))
    {
        return too_large();
    }
    let Ok(body) = axum::body::to_bytes(req.into_body(), MAX_BODY).await else { return too_large() };
    let Some(message) = serde_json::from_slice::<Message>(&body).ok().filter(valid_message) else {
        return refuse(StatusCode::BAD_REQUEST, "invalid_usage", "the usage report is not valid");
    };
    let pool = app.pool.clone();
    let stored = tokio::task::spawn_blocking(move || {
        pool.with_private(&scope, |dir| store_items(dir, message))
    }).await;
    match stored {
        Ok(Ok(())) => StatusCode::NO_CONTENT.into_response(),
        _ => refuse(StatusCode::SERVICE_UNAVAILABLE, "storage_unavailable", "usage could not be stored"),
    }
}

fn valid_message(m: &Message) -> bool {
    m.format == FORMAT
        && !m.index.is_empty() && m.index.len() <= 64
        && m.index.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && (1..=MAX_ITEMS).contains(&m.items.len())
        && m.items.iter().all(valid_item)
}

fn valid_item(item: &Item) -> bool {
    if !KINDS.contains(&item.kind.as_str()) || !valid_page(item) || !valid_text(&item.shape) {
        return false;
    }
    match item.kind.as_str() {
        "page" => item.page == item.shape,
        "thin" => {
            let marks = item.shape.split(',').collect::<Vec<_>>();
            marks.iter().all(|m| MARKS.contains(m)) && marks.iter().collect::<BTreeSet<_>>().len() == marks.len()
        }
        _ => true,
    }
}

/// A known page is named by its route template, which can end in `:id?` and name a tab: `/orders/:id??view=lines`.
fn valid_page(item: &Item) -> bool {
    let (path, tab) = match item.page.split_once("?") {
        Some((path, tab)) if item.kind != "page" => (path, tab.strip_prefix('?').unwrap_or(tab)),
        _ => return valid_text(&item.page),
    };
    valid_text(path) && (tab.is_empty() || tab.split('&').all(|pair| pair.split_once('=').is_some_and(|(name, value)|
        [name, value].iter().all(|part| valid_text(part) && part.chars().all(|c| c.is_ascii_alphanumeric() || "_.:~-".contains(c))))))
}

/// Short, printable, and free of anything that identifies a person or a record.
fn valid_text(text: &str) -> bool {
    !text.is_empty()
        && text.chars().count() <= MAX_TEXT
        && !text.chars().any(|c| c.is_control() || c == '?' || c == '%')
        && !names_domain(text)
        && text.split('/').all(|segment| !record_like(segment))
}

/// `@` followed by a domain, as in an email address.
fn names_domain(text: &str) -> bool {
    // A control key starts with the sign: "@Customer.Name" is a field, not an address.
    text.match_indices('@').filter(|(i, _)| *i > 0).any(|(i, _)| {
        let host = text[i + 1..].split(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '.')).next().unwrap_or_default();
        host.split('.').filter(|label| !label.is_empty()).count() >= 2
    })
}

/// Four digits in a row, or a GUID with or without dashes.
fn record_like(segment: &str) -> bool {
    let bytes = segment.as_bytes();
    let run = |pred: fn(&u8) -> bool, len: usize| bytes.windows(len).any(|w| w.iter().all(pred));
    if run(u8::is_ascii_digit, 4) || run(u8::is_ascii_hexdigit, 32) {
        return true;
    }
    bytes.windows(36).any(|w| w.iter().enumerate().all(|(i, b)|
        if matches!(i, 8 | 13 | 18 | 23) { *b == b'-' } else { b.is_ascii_hexdigit() }))
}

fn stamp() -> String {
    jiff::Timestamp::now().strftime("%Y-%m-%dT%H:%M:%S%.6fZ").to_string()
}

fn stored_items(dir: &FsPath) -> Vec<Value> {
    let path = dir.join("usage.json");
    // Private state written only here. A damaged file starts over instead of blocking reports.
    store::read(&path).ok()
        .filter(|v| v["format"] == FORMAT)
        .and_then(|v| v["items"].as_array().cloned())
        .unwrap_or_default()
}

fn store_items(dir: &FsPath, message: Message) -> store::Result<()> {
    let key = |v: &Value| (v["kind"].as_str().unwrap_or_default().to_owned(),
        v["page"].as_str().unwrap_or_default().to_owned(), v["shape"].as_str().unwrap_or_default().to_owned());
    let mut items: BTreeMap<_, Value> = stored_items(dir).into_iter().map(|v| (key(&v), v)).collect();
    let now = stamp();
    for item in message.items {
        let row = items.entry((item.kind.clone(), item.page.clone(), item.shape.clone())).or_insert_with(|| json!({
            "kind": item.kind, "page": item.page, "shape": item.shape, "count": 0, "first": now,
        }));
        row["count"] = json!(row["count"].as_u64().unwrap_or_default() + 1);
        row["last"] = json!(now);
        row["index"] = json!(message.index);
    }
    let mut rows = items.into_values().collect::<Vec<_>>();
    if rows.len() > MAX_STORED {
        // Keep the most recently seen. The stamps share one fixed format, so text order is time order.
        rows.sort_by(|a, b| b["last"].as_str().cmp(&a["last"].as_str()));
        rows.truncate(MAX_STORED);
        rows.sort_by_key(key);
    }
    store::replace(&dir.join("usage.json"), &json!({"format": FORMAT, "items": rows}))
}

/// `*` matches any text, including none.
fn glob(pattern: &str, text: &str) -> bool {
    let (p, t) = (pattern.to_ascii_lowercase(), text.to_ascii_lowercase());
    let mut parts = p.split('*');
    let first = parts.next().unwrap_or_default();
    let Some(mut rest) = t.strip_prefix(first) else { return false };
    let parts = parts.collect::<Vec<_>>();
    let Some((last, middle)) = parts.split_last() else { return rest.is_empty() };
    for part in middle {
        match rest.find(part) {
            Some(i) => rest = &rest[i + part.len()..],
            None => return false,
        }
    }
    rest.len() >= last.len() && rest.ends_with(last)
}

fn route_fits(template: &str, address: &str) -> bool {
    crate::search::route_matches(template, address).is_some()
}

fn strings(value: &Value) -> impl Iterator<Item = &str> {
    value.as_array().into_iter().flatten().filter_map(Value::as_str)
}

/// The marks a page has: description, rules and feature.
struct Pages<'a> {
    records: &'a BTreeMap<String, Value>,
    neighbors: BTreeMap<&'a str, BTreeSet<&'a str>>,
    rules_by_file: BTreeMap<&'a str, Vec<&'a str>>,
}

impl<'a> Pages<'a> {
    fn new(data: &'a crate::store::Data) -> Self {
        let records = &data.records;
        let mut neighbors: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
        let mut rules_by_file: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        for (id, record) in records {
            for link in strings(&record["links"]) {
                neighbors.entry(id).or_default().insert(link);
                neighbors.entry(link).or_default().insert(id);
            }
            if record["kind"] == "business-rule" {
                let files = data.rule_citation(record, "Implemented in")
                    .or_else(|| record["fields"]["Implemented in"].as_str()).unwrap_or_default();
                for line in files.lines() {
                    let path = line.split(" · ").next().unwrap_or_default().trim();
                    if !path.is_empty() {
                        rules_by_file.entry(path).or_default().push(id);
                    }
                }
            }
        }
        Self { records, neighbors, rules_by_file }
    }

    fn kind(&self, id: &str) -> &str {
        self.records.get(id).and_then(|r| r["kind"].as_str()).unwrap_or_default()
    }

    fn related(&self, id: &str, kind: &str) -> Vec<&'a str> {
        self.neighbors.get(id).into_iter().flatten().copied().filter(|n| self.kind(n) == kind).collect()
    }

    /// A tab with its own record answers for itself. Its page answers only when it has none.
    fn screens(&self, page: &str) -> impl Iterator<Item = &'a Value> {
        let page = page.replacen("??", "?", 1);
        let found = self.records.values().filter(|r| r["kind"] == "screen")
            .filter_map(|r| Some((crate::search::route_matches(r["fields"]["Route"].as_str()?, &page)?, r)))
            .collect::<Vec<_>>();
        let tab = found.iter().any(|(tab, _)| *tab);
        found.into_iter().filter(move |(own, _)| *own == tab).map(|(_, r)| r)
    }

    fn missing(&self, page: &str) -> BTreeSet<&'static str> {
        let mut missing = MARKS.iter().copied().collect::<BTreeSet<_>>();
        for screen in self.screens(page) {
            let id = screen["id"].as_str().unwrap_or_default();
            let fields = &screen["fields"];
            let note = fields["Description"].as_str().filter(|s| !s.trim().is_empty())
                .or(screen["summary"].as_str()).unwrap_or_default().trim();
            let status = fields["Documentation status"].as_str().unwrap_or_default().to_ascii_lowercase();
            if !note.is_empty() && note != "Not documented yet." && !status.starts_with("not described") && !status.starts_with("undocumented") {
                missing.remove("description");
            }
            let operations = self.related(id, "operation");
            let feature = fields["Feature"].as_str().is_some_and(|f| self.kind(f) == "feature")
                || !self.related(id, "feature").is_empty()
                || operations.iter().any(|op| !self.related(op, "feature").is_empty());
            if feature {
                missing.remove("feature");
            }
            let files = fields["Files"].as_str().unwrap_or_default().lines()
                .chain(fields["Template"].as_str())
                .map(|l| l.split(" · ").next().unwrap_or_default().trim());
            let rules = !self.related(id, "business-rule").is_empty()
                || operations.iter().any(|op| !self.related(op, "business-rule").is_empty())
                || files.into_iter().any(|f| self.rules_by_file.contains_key(f));
            if rules {
                missing.remove("rules");
            }
        }
        missing
    }
}

/// The page behind another spelling of its address: `/orders/index?view=late` is `/orders?view=late`.
fn canonical(page: &str, pages: &Pages, surface: &Value) -> String {
    if pages.screens(page).next().is_some() {
        return page.to_owned();
    }
    let tab = page.match_indices('?').map(|(i, _)| i)
        .find(|i| page[i + 1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '_'));
    let (path, tab) = page.split_at(tab.unwrap_or(page.len()));
    surface["aliases"].as_object().into_iter().flatten().find(|(alias, _)| route_fits(alias, path))
        .and_then(|(_, route)| route.as_str()).map_or_else(|| page.to_owned(), |route| format!("{route}{tab}"))
}

/// Whether the current guide already accounts for an item.
fn known(item: &Value, pages: &Pages, surface: &Value) -> bool {
    let page = &canonical(item["page"].as_str().unwrap_or_default(), pages, surface);
    let shape = item["shape"].as_str().unwrap_or_default();
    let action = |route: &Value| route.as_str().is_some_and(|r| route_fits(r, shape));
    // A page also answers with its defaults written out: /orders/index for /orders.
    let spelled = || surface["aliases"].as_object().into_iter().flatten().any(|(alias, _)| route_fits(alias, shape));
    match item["kind"].as_str().unwrap_or_default() {
        "page" => pages.screens(shape).next().is_some() || spelled(),
        "action" => surface["actions"].as_array().into_iter().flatten().any(|a| action(&a["route"])) || spelled(),
        "link" => surface["pages"].as_object().into_iter().flatten()
            .any(|(route, links)| (route == "*" || route_fits(route, page))
                && links["actions"].as_array().into_iter().flatten().any(action)),
        "control" => strings(&surface["controls"]).any(|c| glob(c, shape)),
        "script" => strings(&surface["scripts"]).any(|s| glob(s, shape)),
        "thin" => {
            let missing = pages.missing(page);
            !shape.split(',').any(|mark| missing.contains(mark))
        }
        _ => false,
    }
}

fn refreshed_at(dir: &FsPath) -> Option<jiff::Timestamp> {
    store::read(&dir.join("usage-refresh.json")).ok()?["at"].as_str()?.parse().ok()
}

/// `GET {workspace}/usage`: what pages used that the guide does not account for yet.
pub(super) async fn list(State(app): State<App>, Path(scope): Path<Scope>) -> ApiResult<Value> {
    let scope = validated(scope)?;
    let pool = app.pool.clone();
    let report = tokio::task::spawn_blocking(move || {
        let config = inspector(&pool, &scope);
        let dir = pool.private_dir(&scope);
        pool.with(&scope, |d| {
            let empty = Value::Null;
            let surface = d.reference.as_ref().map_or(&empty, |r| &r.surface);
            let pages = Pages::new(d);
            let refreshed = refreshed_at(&dir);
            let mut closed = 0;
            let mut open = vec![];
            for mut item in stored_items(&dir) {
                // Both ends of a link are known. When a re-scan cannot read it from source, use has settled it.
                let first = item["first"].as_str().and_then(|s| s.parse::<jiff::Timestamp>().ok());
                let scanned = refreshed.zip(first).is_some_and(|(at, first)| at > first);
                if (scanned && item["kind"] == "link") || known(&item, &pages, surface) {
                    closed += 1;
                    continue;
                }
                let shape = item["shape"].as_str().unwrap_or_default();
                let (state, rank) = if let Some((_, reason)) = config.not_ours.iter().find(|(p, _)| glob(p, shape)) {
                    item["reason"] = json!(reason);
                    ("excluded", 2)
                } else if item["kind"] != "thin" && scanned {
                    ("gap", 1)
                } else {
                    ("open", 0)
                };
                item["state"] = json!(state);
                open.push((rank, item));
            }
            open.sort_by(|(ra, a), (rb, b)| ra.cmp(rb)
                .then(b["count"].as_u64().cmp(&a["count"].as_u64()))
                .then(b["last"].as_str().cmp(&a["last"].as_str()))
                .then(a["kind"].as_str().cmp(&b["kind"].as_str()))
                .then(a["page"].as_str().cmp(&b["page"].as_str()))
                .then(a["shape"].as_str().cmp(&b["shape"].as_str())));
            Ok(json!({"items": open.into_iter().map(|(_, item)| item).collect::<Vec<_>>(), "closed": closed}))
        })
    }).await.map_err(|_| ApiError(StatusCode::SERVICE_UNAVAILABLE, "storage_unavailable", "usage is unavailable".into()))?;
    Ok(Json(report?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_rules() {
        assert!(valid_text("/:value/api/labels/:value/print"));
        assert!(valid_text("@Login"));
        assert!(!valid_text("/acme/Customers/12345"));
        assert!(!valid_text("/x/3f2504e0-4f89-11d3-9a0c-0305e82c3301"));
        assert!(!valid_text("/x?q=1"));
        assert!(!valid_text("/x/%41"));
        assert!(!valid_text("/x/someone@example.com"));
        assert!(!valid_text(&"a".repeat(301)));
    }

    #[test]
    fn globs() {
        assert!(glob("#row-*", "#row-:value"));
        assert!(glob("/vendor/*", "/vendor/a/b.js"));
        assert!(!glob("/vendor/*", "/app/vendor/a"));
        assert!(glob("a*b*c", "a-b-c"));
        assert!(!glob("ab", "abc"));
    }
}
