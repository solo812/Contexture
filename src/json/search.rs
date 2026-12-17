//! One ranking for the portal, the CLI and MCP. Exact IDs first, then what
//! governs a page or file, then titles, then the words of a plain question.
use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

const STOP: &[&str] = &[
    "a", "about", "after", "all", "an", "and", "any", "are", "as", "at", "be", "been", "but", "by",
    "can", "cannot", "could", "did", "do", "does", "doesn", "don", "for", "from", "get", "has",
    "have", "how", "i", "if", "in", "into", "is", "isn", "it", "its", "me", "my", "no", "not",
    "of", "on", "or", "our", "s", "should", "so", "t", "than", "that", "the", "their", "them",
    "then", "there", "these", "they", "this", "to", "too", "us", "was", "we", "were", "what",
    "when", "where", "which", "while", "who", "why", "will", "with", "would", "you", "your",
];
// Fields that list repository paths, one per line ("path" or "path · test name").
pub(crate) const PATH_FIELDS: &[&str] = &[
    "Files", "Template", "frontend", "backend", "tests", "documentation", "Implemented in", "Tests", "Protected paths",
];

/// Light plural and ending tolerance: "tests", "testing" and "tested" all read "test".
pub fn stem(word: &str) -> String {
    let w = word.to_lowercase();
    let n = w.len();
    let mut out = if n > 4 && w.ends_with("ies") {
        format!("{}y", &w[..n - 3])
    } else if n > 5 && w.ends_with("ing") {
        w[..n - 3].to_owned()
    } else if n > 4 && w.ends_with("ed") {
        w[..n - 2].to_owned()
    } else if ["sses", "shes", "ches", "xes", "zes", "uses"].iter().any(|s| w.ends_with(s)) {
        w[..n - 2].to_owned()
    } else if n > 3 && w.ends_with('s') && !["ss", "us", "is"].iter().any(|s| w.ends_with(s)) {
        w[..n - 1].to_owned()
    } else {
        w
    };
    if out.len() > 4 && out.ends_with('e') {
        out.pop();
    }
    out
}

fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty())
}

/// Literal text is matched before a single edit (including adjacent transposition).
pub(crate) fn near(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if !a.is_ascii() || !b.is_ascii() || a.len() < 4 || a.len().abs_diff(b.len()) > 1 {
        return false;
    }
    let i = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    if i == a.len().min(b.len()) {
        return true;
    }
    match a.len().cmp(&b.len()) {
        std::cmp::Ordering::Greater => a[i + 1..] == b[i..],
        std::cmp::Ordering::Less => a[i..] == b[i + 1..],
        std::cmp::Ordering::Equal => {
            a[i + 1..] == b[i + 1..]
                || (i + 1 < a.len()
                    && a[i] == b[i + 1]
                    && b[i] == a[i + 1]
                    && a[i + 2..] == b[i + 2..])
        }
    }
}

// Cache only token sets for content in the already-authorized projection.
// Edits change the digest, so unchanged text can be reused across queries.
fn stems(text: &str) -> std::sync::Arc<BTreeSet<String>> {
    use std::sync::{Arc, LazyLock, Mutex};
    type Terms = Arc<BTreeSet<String>>;
    static INDEX: LazyLock<Mutex<BTreeMap<String, Terms>>> = LazyLock::new(Default::default);
    let key = crate::model::hash(text);
    if let Some(hit) = INDEX.lock().unwrap().get(&key) {
        return hit.clone();
    }
    let result: Terms = Arc::new(words(text).map(stem).collect());
    if text.len() <= 4096 {
        let mut index = INDEX.lock().unwrap();
        if index.len() >= 8192 {
            index.pop_first();
        }
        index.insert(key, result.clone());
    }
    result
}

fn placeholder(r: &Value) -> bool {
    r["fields"]["Documentation status"] == "Undocumented"
        || r["summary"] == "Not documented yet."
        || r["managed"] == true
            && r["history"].as_array().is_none_or(|h| h.iter().all(|e| e["actor"] == "Contexture"))
}

fn lines<'a>(r: &'a Value, field: &str) -> impl Iterator<Item = &'a str> {
    r["fields"][field].as_str().unwrap_or_default().lines()
        .map(|line| line.split(" · ").next().unwrap_or_default().trim())
        .filter(|line| !line.is_empty())
}

/// Route grammar: "/:tenant/Customers/Details/:id??view=air-testing". A trailing
/// ":x?" is optional, ":x" matches one segment, and the condition after the
/// first "?name=" must hold in the address. Leading parameters may be left out.
pub(crate) fn route_matches(template: &str, address: &str) -> Option<bool> {
    let split = template.char_indices().find(|(i, c)| {
        *c == '?' && {
            let rest = &template[i + 1..];
            rest.find('=').is_some_and(|end| end > 0
                && rest[..end].bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-')))
        }
    });
    let (path, condition) = match split {
        Some((i, _)) => (&template[..i], &template[i + 1..]),
        None => (template, ""),
    };
    let address = address.split('#').next().unwrap_or_default();
    let address = match address.find("://") {
        Some(i) => address[i + 3..].find('/').map_or("/", |j| &address[i + 3 + j..]),
        None => address,
    };
    let (address, query) = address.split_once('?').unwrap_or((address, ""));
    let query: BTreeMap<String, String> = query.split('&').filter_map(|pair| pair.split_once('='))
        .map(|(k, v)| (k.to_lowercase(), v.to_lowercase())).collect();
    for pair in condition.split('&').filter(|p| !p.is_empty()) {
        let (name, value) = pair.split_once('=')?;
        match query.get(&name.to_lowercase()) {
            Some(actual) if value.starts_with(':') || actual.eq_ignore_ascii_case(value) => {}
            _ => return None,
        }
    }
    let template = path.split('/').filter(|s| !s.is_empty()).collect::<Vec<_>>();
    let address = address.split('/').filter(|s| !s.is_empty()).collect::<Vec<_>>();
    fn fits(t: &[&str], a: &[&str]) -> bool {
        match (t.split_first(), a.split_first()) {
            (None, None) => true,
            (Some((last, [])), None) => last.starts_with(':') && last.ends_with('?'),
            (Some((s, rest)), Some((x, more))) => {
                (s.starts_with(':') || s.eq_ignore_ascii_case(x)) && fits(rest, more)
            }
            _ => false,
        }
    }
    let mut start = 0;
    while start <= template.len() {
        if fits(&template[start..], &address) {
            return Some(!condition.is_empty());
        }
        if !template.get(start).is_some_and(|s| s.starts_with(':')) {
            break;
        }
        start += 1;
    }
    None
}

// "What governs this page or file": screens for a route or path, the files'
// features and rules, then the rules and feature of each matched page.
fn governing(records: &[&Value], q: &str) -> Vec<(i64, String, usize)> {
    let path = q.trim().trim_start_matches("./");
    let file = path.trim_start_matches('/').to_lowercase();
    let mut out: BTreeMap<usize, (i64, String)> = BTreeMap::new();
    let mut pages = vec![];
    for (i, r) in records.iter().enumerate() {
        if let Some(route) = r["fields"]["Route"].as_str()
            && let Some(specific) = route_matches(route, path)
        {
            out.insert(i, (if specific { 9100 } else { 9000 }, "Page for this address".into()));
            pages.push(i);
            continue;
        }
        if file.contains('/') || file.contains('.') {
            let hit = PATH_FIELDS.iter().find(|f| lines(r, f).any(|line| {
                let line = line.to_lowercase();
                line == file || line.ends_with(&format!("/{file}"))
            }));
            if let Some(field) = hit {
                let (rank, reason) = match (r["kind"].as_str(), *field) {
                    (_, "Implemented in") => (8900, "Rule cited in this file"),
                    (_, "Tests") => (8800, "Rule tested in this file"),
                    (Some("screen"), _) => (8700, "Page uses this file"),
                    (Some("feature"), _) => (8600, "Feature owns this file"),
                    _ => (8600, "Lists this file"),
                };
                out.insert(i, (rank, reason.into()));
                if r["kind"] == "screen" {
                    pages.push(i);
                }
            }
        }
    }
    let index: BTreeMap<&str, usize> = records.iter().enumerate()
        .filter_map(|(i, r)| Some((r["id"].as_str()?, i))).collect();
    for page in pages {
        for link in records[page]["links"].as_array().into_iter().flatten() {
            let Some(&i) = link.as_str().and_then(|id| index.get(id)) else { continue };
            let reason = match records[i]["kind"].as_str() {
                Some("business-rule") => "Rule for this page",
                Some("feature") => "Feature of this page",
                _ => "Linked to this page",
            };
            out.entry(i).or_insert((8500, reason.into()));
        }
    }
    out.into_iter().map(|(i, (rank, reason))| (rank, reason, i)).collect()
}

pub(crate) fn search<'a>(
    records: impl IntoIterator<Item = &'a Value>,
    query: &str,
    kind: Option<&str>,
    source: bool,
    limit: usize,
    offset: usize,
) -> Vec<Value> {
    let q = query.trim().to_lowercase();
    let candidates = records.into_iter().filter(|r| kind.is_none_or(|k| r["kind"] == k)).collect::<Vec<_>>();
    let mut found: BTreeMap<usize, (i64, String)> = BTreeMap::new();
    if q.is_empty() {
        for i in 0..candidates.len() {
            found.insert(i, (1, "Listed".into()));
        }
    }
    // Exact record ID, key or Rule ID.
    for (i, r) in candidates.iter().enumerate().filter(|_| !q.is_empty()) {
        let rule = r["fields"]["Rule ID"].as_str().unwrap_or_default().to_lowercase();
        if !rule.is_empty() && rule == q {
            found.insert(i, (10000, "Exact Rule ID".into()));
        } else if r["id"].as_str().is_some_and(|id| id.to_lowercase() == q)
            || r["key"].as_str().is_some_and(|k| k.to_lowercase() == q)
        {
            found.insert(i, (10000, "Exact record ID".into()));
        }
    }
    let mut address = false;
    let path_like = q.contains('/') || q.contains('.') && !q.contains(' ');
    if path_like {
        for (rank, reason, i) in governing(&candidates, query) {
            found.entry(i).or_insert((rank, reason));
            address = true;
        }
    }
    // Words of a plain question: common words ignored, not every word required.
    let mut terms: Vec<(String, &str)> = vec![];
    for word in words(&q).filter(|w| !STOP.contains(w)) {
        let s = stem(word);
        if !terms.iter().any(|(t, _)| *t == s) {
            terms.push((s, word));
        }
    }
    if terms.is_empty() {
        terms = words(&q).map(|w| (stem(w), w)).collect();
    }
    // A question about behavior is usually answered by the policy itself.
    // Require evidence in the actual wording. An owner, path or test caption
    // alone must not beat a result that directly addresses the question.
    let asks = q.ends_with('?') || (q.contains(' ') && matches!(words(&q).next(),
        Some("can" | "could" | "does" | "do" | "how" | "what" | "when" | "where" | "which" | "who" | "why")));
    let question = !path_like && asks && !terms.iter().any(|(term, _)|
        matches!(term.as_str(), "test" | "assert" | "evidenc" | "proof" | "fail" | "code" | "file" | "screen" | "page" | "decision"));
    let mut matched: Vec<(usize, Vec<(usize, u8)>, f64)> = vec![];
    let mut frequency = vec![0usize; terms.len()];
    for (i, r) in candidates.iter().enumerate() {
        // A matched page address or file path answers by itself.
        if found.contains_key(&i) || terms.is_empty() || address {
            continue;
        }
        let title = r["title"].as_str().unwrap_or_default().to_lowercase();
        if title == q {
            found.insert(i, (8000, "Title matches".into()));
            continue;
        }
        if r["fields"]["Aliases"].as_str().unwrap_or_default().lines()
            .any(|alias| alias.trim().eq_ignore_ascii_case(&q)) {
            found.insert(i, (7500, "Alias".into()));
            continue;
        }
        if q.contains(' ') && title.contains(&q) {
            found.insert(i, (7000, format!("Title contains \u{201c}{}\u{201d}", query.trim())));
            continue;
        }
        let title_words = stems(&title);
        let wording = r["summary"].as_str().unwrap_or_default();
        let summary = match r["fields"]["Rationale"].as_str() {
            Some(why) if question && r["kind"] == "business-rule" => stems(&format!("{wording} {why}")),
            _ => stems(wording),
        };
        // People say "tab" or "page" for a screen, whose own text rarely does.
        let mut body = match (r["kind"].as_str(), r["fields"]["Route"].as_str()) {
            (Some("screen"), Some(route)) if route.contains('=') => "page screen tab".to_owned(),
            (Some("screen"), _) => "page screen".to_owned(),
            _ => String::new(),
        };
        for (field, value) in r["fields"].as_object().into_iter().flatten() {
            if (source || field != "Source excerpts") && field != "Title" {
                body.push(' ');
                body.push_str(value.as_str().unwrap_or_default());
            }
        }
        let body = stems(&body);
        let hits = terms.iter().enumerate().filter_map(|(t, (s, _))| {
            let place = if title_words.contains(s) { 3 } else if summary.contains(s) { 2 } else if body.contains(s) { 1 } else { 0 };
            (place > 0).then_some((t, place))
        }).collect::<Vec<_>>();
        if !hits.is_empty() {
            for (t, _) in &hits {
                frequency[*t] += 1;
            }
            // Of two titles with the same words, the one that says little else is the better match.
            let in_title = hits.iter().filter(|(_, place)| *place == 3).count();
            let share = in_title as f64 / title_words.len().max(1) as f64;
            matched.push((i, hits, share));
        } else if !path_like && !q.contains(':') && terms.len() <= 8
            && terms.iter().all(|(_, w)| words(&title).any(|t| t == *w || near(w, t))) {
            found.insert(i, (850, "Similar spelling".into()));
        }
    }
    // A path or address that governs nothing must match as a whole, not by "src" or "cs".
    let needed = if path_like { terms.len() } else if terms.len() >= 3 { 2 } else { 1 };
    let needed = if path_like || matched.iter().any(|(_, h, _)| h.len() >= needed) { needed } else { 1 };
    let total = candidates.len().max(1) as f64;
    for (i, hits, share) in matched.into_iter().filter(|(_, h, _)| h.len() >= needed) {
        // Rarer words count for more, and a word in the title more than in the text.
        let score: f64 = hits.iter().map(|(t, place)| {
            (1.0 + (total / frequency[*t] as f64).ln()) * f64::from(*place)
        }).sum();
        let content_hits = hits.iter().filter(|(_, place)| *place >= 2).count();
        let policy_bonus = if question && candidates[i]["kind"] == "business-rule" && content_hits >= 2 {
            // Reward each matched policy term by one title hit, ignoring metadata.
            content_hits as f64 * 120.0
        } else { 0.0 };
        let names = |filter: &dyn Fn(u8) -> bool| hits.iter().filter(|(_, p)| filter(*p))
            .map(|(t, _)| terms[*t].1).collect::<Vec<_>>().join(", ");
        let (in_title, elsewhere) = (names(&|p| p == 3), names(&|p| p < 3));
        let reason = match (in_title.is_empty(), elsewhere.is_empty()) {
            (false, true) => format!("Title has {in_title}"),
            (false, false) => format!("Title has {in_title}; text has {elsewhere}"),
            _ => format!("Text has {elsewhere}"),
        };
        let reason = format!("{reason} ({} of {} words)", hits.len(), terms.len());
        found.insert(i, (1000 + ((score * 40.0 + share * 200.0 + policy_bonus) as i64).min(5900), reason));
    }
    let mut hits = found.into_iter().map(|(i, (mut rank, reason))| {
        let r = candidates[i];
        if rank < 10000 && placeholder(r) {
            rank /= 10;
        }
        (rank, r["title"].as_str().unwrap_or_default(), i, reason)
    }).collect::<Vec<_>>();
    hits.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(b.1)).then(a.2.cmp(&b.2)));
    hits.into_iter().skip(offset).take(limit).map(|(rank, _, i, reason)| {
        let r = candidates[i];
        json!({"id":r["id"],"kind":r["kind"],"title":r["title"],"business_area":r["fields"]["Business area"],
            "excerpt":r["summary"].as_str().unwrap_or_default().chars().take(250).collect::<String>(),
            "rank":rank,"reason":reason})
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_match_pages_and_tabs() {
        let tab = "/:tenant/Customers/Details/:id??view=air-testing";
        assert_eq!(route_matches(tab, "/acme/customers/details/5?view=air-testing"), Some(true));
        assert_eq!(route_matches(tab, "http://localhost:5014/acme/Customers/Details/5?view=air-testing#x"), Some(true));
        assert_eq!(route_matches(tab, "/acme/Customers/Details/5?view=contacts"), None);
        assert_eq!(route_matches("/:tenant/Customers/Details/:id?", "/acme/Customers/Details"), Some(false));
        assert_eq!(route_matches("/:tenant/Customers/Details/:id", "/Customers/Details/5"), Some(false));
        assert_eq!(route_matches("/:tenant/Customers", "/acme/Work"), None);
    }

    #[test]
    fn endings_are_tolerated() {
        assert_eq!(stem("testing"), stem("tests"));
        assert_eq!(stem("schedules"), stem("scheduling"));
        assert_eq!(stem("statuses"), stem("status"));
        assert_eq!(stem("emails"), "email");
    }

    fn record(id: &str, title: &str, summary: &str, fields: Value) -> Value {
        json!({"id":id,"kind":id.split(':').next().unwrap(),"key":id.split(':').nth(1).unwrap(),
            "title":title,"summary":summary,"fields":fields})
    }

    #[test]
    fn questions_favor_policy_wording_over_a_similarly_named_check() {
        let rows = vec![
            record("test:cancel", "Cancel a booking in advance", "Exercise the cancellation service.", json!({})),
            record("business-rule:notice", "Notice", "Cancel a booking at least two days in advance.", json!({})),
            record("business-rule:meta", "Other", "", json!({"Tests":"Cancel a booking in advance"})),
        ];
        let first = |q| search(&rows, q, None, false, 1, 0)[0]["id"].clone();
        assert_eq!(first("Can I cancel a booking in advance?"), "business-rule:notice");
        assert_eq!(first("Can I cancel a booking in advance"), "business-rule:notice");
        assert_eq!(first("Which test checks cancel booking in advance?"), "test:cancel");
        assert_eq!(first("Cancel a booking in advance"), "test:cancel");
    }

    #[test]
    fn aliases_typos_and_updated_terms_share_the_same_ranking() {
        let mut rows = vec![record("feature:refund", "Refund", "", json!({"Aliases":"Reverse charge"}))];
        for (query, reason) in [("refnud","Similar spelling"),("reverse charge","Alias")] {
            assert_eq!(search(&rows,query,None,false,1,0)[0]["reason"], reason);
        }
        rows[0]["title"] = json!("Payment");
        assert!(search(&rows,"refnud",None,false,1,0).is_empty());
        assert_eq!(search(&rows,"paymant",None,false,1,0).len(),1);
    }

    #[test]
    fn plain_questions_rank_ids_titles_and_words() {
        let records = vec![
            record("feature:placeholder-air", "Air testing tools", "Not documented yet.", json!({"Documentation status":"Undocumented"})),
            record("business-rule:cus-merge-001", "Merge two customers", "Keeps the older account.", json!({"Rule ID":"CUS-MERGE-001"})),
            record("screen:air-testing", "Air Testing", "Lists air tests for the customer.",
                json!({"Route":"/:tenant/Customers/Details/:id??view=air-testing","Files":"Views/AirTesting.cshtml"})),
            record("operation:air-documents", "Air testing documents and the email that follows", "Lists reports.", json!({})),
            record("business-rule:trace-opt-out", "Opt out of Trace", "A customer can opt out.", json!({"Rule ID":"TRACE-001"})),
            record("operation:schedule", "Schedule a visit", "Books a visit.", json!({})),
        ];
        let first = |q: &str| search(&records, q, None, false, 5, 0)[0].clone();
        assert_eq!(first("CUS-MERGE-001")["reason"], "Exact Rule ID");
        assert_eq!(first("opt out of trace")["id"], "business-rule:trace-opt-out");
        assert_eq!(first("air test")["id"], "screen:air-testing");
        let question = search(&records, "why is the air testing tab empty", None, false, 5, 0);
        assert_eq!(question[0]["id"], "screen:air-testing");
        assert_eq!(question.last().unwrap()["id"], "feature:placeholder-air");
        assert_eq!(first("/acme/Customers/Details/9?view=air-testing")["reason"], "Page for this address");
        assert_eq!(first("Views/AirTesting.cshtml")["reason"], "Page uses this file");
        assert!(question[0]["reason"].as_str().unwrap().contains("tab"));
        assert_ne!(question[0]["reason"], question[1]["reason"]);
    }
}
