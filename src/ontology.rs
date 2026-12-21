//! Typed relationships, constraints and vocabulary for guide records.
//! The definition is shared with the Node checks and the portal through
//! plugins/contexture/skills/contexture-maintain/ontology.json. The rules here
//! mirror scripts/ontology.mjs; tests/ontology.test.mjs compares both.
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

pub const DEFINITION: &str =
    include_str!("../plugins/contexture/skills/contexture-maintain/ontology.json");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Relation {
    pub key: String,
    pub inverse: String,
    pub label: String,
    pub inverse_label: String,
    pub from: Vec<String>,
    pub to: Vec<String>,
    #[serde(default)]
    pub same_kind: bool,
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
pub struct Constraint {
    pub id: String,
    pub kind: String,
    pub relation: String,
    #[serde(default)]
    pub min: Option<u64>,
    #[serde(default)]
    pub max: Option<u64>,
    #[serde(default = "warning")]
    pub severity: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub team: bool,
}
fn warning() -> String {
    "warning".into()
}

#[derive(Debug, Deserialize)]
struct Terms {
    required: Vec<String>,
    implementation: Vec<String>,
    scanned: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct Ontology {
    format: String,
    pub kinds: BTreeMap<String, String>,
    pub relations: Vec<Relation>,
    pub constraints: Vec<Constraint>,
    terms: Terms,
}

pub fn base() -> &'static Ontology {
    static BASE: OnceLock<Ontology> = OnceLock::new();
    BASE.get_or_init(|| {
        let o: Ontology = serde_json::from_str(DEFINITION).expect("packaged ontology.json");
        assert_eq!(o.format, "contexture-ontology/1");
        o
    })
}

fn kind_of(id: &str) -> &str {
    id.split(':').next().unwrap_or_default()
}

fn allows(list: &[String], kind: &str) -> bool {
    list.iter().any(|k| k == "*" || k == kind)
}

fn permits(r: &Relation, from: &str, to: &str) -> bool {
    allows(&r.from, from) && allows(&r.to, to) && (!r.same_kind || from == to)
}

fn retired(r: &Value) -> bool {
    let s = r["fields"]["Lifecycle"].as_str().unwrap_or_default().trim().to_ascii_lowercase();
    s == "retired" || s == "archived"
}

/// Validates a team's contexture/ontology.json. Teams add constraints only.
pub fn team_constraints(value: &Value) -> Result<Vec<Constraint>, String> {
    if value["format"] != "contexture-ontology/1" {
        return Err("contexture/ontology.json needs format contexture-ontology/1".into());
    }
    let o = base();
    let known: BTreeSet<&str> =
        o.relations.iter().flat_map(|r| [r.key.as_str(), r.inverse.as_str()]).collect();
    let rows = match &value["constraints"] {
        Value::Null => return Ok(vec![]),
        Value::Array(rows) => rows,
        _ => return Err("contexture/ontology.json constraints must be an array".into()),
    };
    rows.iter()
        .enumerate()
        .map(|(i, row)| {
            let at = format!("contexture/ontology.json constraint {}", i + 1);
            let mut c: Constraint =
                serde_json::from_value(row.clone()).map_err(|e| format!("{at}: {e}"))?;
            if c.id.is_empty()
                || !c.id.chars().all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
            {
                return Err(format!("{at} needs a lowercase id"));
            }
            if !o.kinds.contains_key(&c.kind) {
                return Err(format!("{at} names unknown kind {}", c.kind));
            }
            if !known.contains(c.relation.as_str()) {
                return Err(format!("{at} names unknown relation {}", c.relation));
            }
            if c.min.is_none() && c.max.is_none() {
                return Err(format!("{at} needs min or max"));
            }
            if c.severity != "warning" && c.severity != "error" {
                return Err(format!("{at} severity must be warning or error"));
            }
            c.team = true;
            Ok(c)
        })
        .collect()
}

fn lookup(key: &str) -> Option<(&'static Relation, bool)> {
    let o = base();
    o.relations.iter().find_map(|r| {
        if r.key == key {
            Some((r, true))
        } else if r.inverse == key {
            Some((r, false))
        } else {
            None
        }
    })
}

pub struct Row {
    pub key: String,
    pub target: String,
}

pub fn parse(text: &str) -> (Vec<Row>, Vec<String>) {
    let (mut rows, mut errors) = (vec![], vec![]);
    for (i, raw) in text.split('\n').enumerate() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        let mut parts = line.split_whitespace();
        let (Some(key), Some(target), None) = (parts.next(), parts.next(), parts.next()) else {
            errors.push(format!("line {} must read \"<relation> <kind:key>\"", i + 1));
            continue;
        };
        let word = |s: &str| {
            s.chars().next().is_some_and(|c| c.is_ascii_lowercase())
                && s.chars().all(|c| c.is_ascii_lowercase() || c == '-')
        };
        match target.split_once(':') {
            Some((kind, rest)) if word(key) && word(kind) && !rest.is_empty() => {
                rows.push(Row { key: key.into(), target: target.into() })
            }
            _ => errors.push(format!("line {} must read \"<relation> <kind:key>\"", i + 1)),
        }
    }
    (rows, errors)
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Edge {
    pub from: String,
    pub relation: String,
    pub to: String,
}

fn edge_for(source: &str, row: &Row) -> Result<Edge, String> {
    let Some((r, forward)) = lookup(&row.key) else {
        return Err(format!("unknown relation \"{}\"", row.key));
    };
    let (from, to) = if forward { (source, row.target.as_str()) } else { (row.target.as_str(), source) };
    if !permits(r, kind_of(from), kind_of(to)) {
        return Err(format!(
            "\"{}\" cannot connect {} to {}",
            row.key,
            kind_of(source),
            kind_of(&row.target)
        ));
    }
    Ok(Edge { from: from.into(), relation: r.key.clone(), to: to.into() })
}

fn infer(a: &str, b: &str) -> Edge {
    let mut found = vec![];
    for r in &base().relations {
        if r.key == "related-to" || r.same_kind {
            continue;
        }
        if permits(r, kind_of(a), kind_of(b)) {
            found.push(Edge { from: a.into(), relation: r.key.clone(), to: b.into() });
        }
        if a != b && permits(r, kind_of(b), kind_of(a)) {
            found.push(Edge { from: b.into(), relation: r.key.clone(), to: a.into() });
        }
    }
    if found.len() == 1 {
        found.pop().unwrap()
    } else {
        Edge { from: a.into(), relation: "related-to".into(), to: b.into() }
    }
}

/// Errors in one record's Relations field. `exists` resolves record IDs.
pub fn check_record(record: &Value, exists: impl Fn(&str) -> bool) -> Vec<String> {
    let id = record["id"].as_str().unwrap_or_default();
    let (rows, mut errors) = parse(record["fields"]["Relations"].as_str().unwrap_or_default());
    let links: BTreeSet<&str> =
        record["links"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    for row in rows {
        if row.target == id {
            errors.push(format!("{} cannot point to the record itself", row.key));
        } else if !exists(&row.target) {
            errors.push(format!("{} does not exist", row.target));
        } else if let Err(e) = edge_for(id, &row) {
            errors.push(e);
        } else if !links.contains(row.target.as_str()) {
            errors.push(format!("{} must also be listed in links", row.target));
        }
    }
    errors
}

fn pair(a: &str, b: &str) -> (String, String) {
    if a < b { (a.into(), b.into()) } else { (b.into(), a.into()) }
}

pub struct Graph {
    pub edges: Vec<(Edge, &'static str, String)>,
    pub errors: Vec<Value>,
}

pub fn graph(records: &[&Value]) -> Graph {
    let live: Vec<&Value> = records.iter().copied().filter(|r| !retired(r)).collect();
    let ids: BTreeSet<&str> = live.iter().filter_map(|r| r["id"].as_str()).collect();
    let mut edges: BTreeMap<Edge, (&'static str, String)> = BTreeMap::new();
    let mut errors = vec![];
    let mut linked = BTreeSet::new();
    for r in &live {
        let id = r["id"].as_str().unwrap_or_default();
        for message in check_record(r, |t| ids.contains(t)) {
            errors.push(json!({"id":id,"code":"invalid-relation","severity":"error","message":message}));
        }
        let (rows, _) = parse(r["fields"]["Relations"].as_str().unwrap_or_default());
        for row in rows {
            if row.target == id || !ids.contains(row.target.as_str()) {
                continue;
            }
            if let Ok(edge) = edge_for(id, &row) {
                linked.insert(pair(&edge.from, &edge.to));
                edges.entry(edge).or_insert(("authored", id.into()));
            }
        }
    }
    for r in &live {
        let id = r["id"].as_str().unwrap_or_default();
        for l in r["links"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            if l == id || !ids.contains(l) || !linked.insert(pair(id, l)) {
                continue;
            }
            let edge = infer(id, l);
            let origin = if edge.relation == "related-to" { "link" } else { "inferred" };
            edges.entry(edge).or_insert((origin, id.into()));
        }
    }
    Graph { edges: edges.into_iter().map(|(e, (o, s))| (e, o, s)).collect(), errors }
}

fn perspective(edges: &[(Edge, &'static str, String)], id: &str, key: &str) -> u64 {
    let Some((r, forward)) = lookup(key) else { return 0 };
    let symmetric = r.key == r.inverse;
    edges
        .iter()
        .filter(|(e, _, _)| {
            e.relation == r.key
                && if symmetric {
                    e.from == id || e.to == id
                } else if forward {
                    e.from == id
                } else {
                    e.to == id
                }
        })
        .count() as u64
}

fn words(value: &Value) -> Vec<String> {
    value
        .as_str()
        .unwrap_or_default()
        .split(['\n', ','])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .collect()
}

/// Whole-word, case-insensitive match that also accepts a plural ending.
pub fn mentions(text: &str, word: &str) -> bool {
    let hay: Vec<char> = text.to_lowercase().chars().collect();
    let needle: Vec<char> = word.to_lowercase().chars().collect();
    if needle.is_empty() || needle.len() > hay.len() {
        return false;
    }
    let boundary = |i: Option<&char>| i.is_none_or(|c| !c.is_alphanumeric());
    for start in 0..=hay.len() - needle.len() {
        if hay[start..start + needle.len()] != needle[..] || !boundary(start.checked_sub(1).and_then(|i| hay.get(i))) {
            continue;
        }
        let end = start + needle.len();
        for suffix in [0, 1, 2] {
            let tail: String = hay[end..(end + suffix).min(hay.len())].iter().collect();
            if (suffix == 0 || tail == ["s", "es"][suffix - 1]) && boundary(hay.get(end + suffix)) {
                return true;
            }
        }
    }
    false
}

pub fn vocabulary(records: &[&Value]) -> Vec<Value> {
    let o = base();
    let live: Vec<&Value> = records.iter().copied().filter(|r| !retired(r)).collect();
    let terms: Vec<&Value> = live.iter().copied().filter(|r| r["kind"] == "term").collect();
    let mut out = vec![];
    for t in &terms {
        for field in &o.terms.required {
            if t["fields"][field].as_str().unwrap_or_default().trim().is_empty() {
                let title = t["title"].as_str().filter(|s| !s.is_empty()).or(t["id"].as_str()).unwrap_or_default();
                out.push(json!({"id":t["id"],"code":"term-missing-definition","severity":"error",
                    "message":format!("{title} has no {field}.")}));
            }
        }
    }
    for r in &live {
        if r["kind"] == "term" {
            continue;
        }
        if r["kind"] == "business-rule" {
            for (field, fallback) in [("Title", "title"), ("Canonical text", "summary")] {
                let value = r["fields"][field].as_str().filter(|s| !s.is_empty()).or(r[fallback].as_str()).unwrap_or_default();
                if let Some(word) = o.terms.implementation.iter().find(|w| mentions(value, w)) {
                    out.push(json!({"id":r["id"],"code":"technical-rule-wording","severity":"warning",
                        "word":word,"field":field,"message":format!("Check “{word}”. Say who is affected, when the rule applies and what happens. Keep technical details in Implementation.")}));
                    break;
                }
            }
        }
        for t in &terms {
            for word in words(&t["fields"]["Avoid"]) {
                let hit = o.terms.scanned.iter().find(|f| mentions(r["fields"][f.as_str()].as_str().unwrap_or_default(), &word));
                if let Some(field) = hit {
                    out.push(json!({"id":r["id"],"code":"avoided-wording","severity":"warning","term":t["id"],
                        "word":word,"field":field,"message":format!("{field} says \"{word}\". The glossary prefers \"{}\".",
                        t["title"].as_str().unwrap_or_default())}));
                }
            }
        }
    }
    out
}

pub fn constraints(records: &[&Value], edges: &[(Edge, &'static str, String)], extra: &[Constraint]) -> Vec<Value> {
    let mut out = vec![];
    // Generated records are scanner leads, not authored claims about the product.
    for r in records.iter().filter(|r| !retired(r) && r["generated"] != true) {
        let id = r["id"].as_str().unwrap_or_default();
        for c in base().constraints.iter().chain(extra) {
            if r["kind"] != c.kind.as_str() {
                continue;
            }
            let n = perspective(edges, id, &c.relation);
            if c.min.is_some_and(|m| n < m) || c.max.is_some_and(|m| n > m) {
                let message = if c.message.is_empty() {
                    match (c.min, c.max) {
                        (Some(m), _) => format!("{} at least {m}", c.relation),
                        (_, Some(m)) => format!("{} at most {m}", c.relation),
                        _ => String::new(),
                    }
                } else {
                    c.message.clone()
                };
                out.push(json!({"id":id,"code":"constraint","constraint":c.id,"severity":c.severity,
                    "team":c.team,"count":n,"message":message}));
            }
        }
    }
    out
}

/// The typed view of one product guide, optionally narrowed to a record's neighbourhood.
pub fn view(records: &[&Value], extra: &[Constraint], focus: Option<&str>, depth: usize) -> Value {
    let o = base();
    let g = graph(records);
    let mut findings = g.errors.clone();
    findings.extend(constraints(records, &g.edges, extra));
    findings.extend(vocabulary(records));
    let labels: BTreeMap<&str, &Relation> = o.relations.iter().map(|r| (r.key.as_str(), r)).collect();
    let mut keep: Option<BTreeSet<String>> = None;
    if let Some(focus) = focus {
        let mut seen = BTreeSet::from([focus.to_owned()]);
        let mut frontier = seen.clone();
        for _ in 0..depth.clamp(1, 3) {
            let mut next = BTreeSet::new();
            for (e, _, _) in &g.edges {
                if frontier.contains(&e.from) && seen.len() + next.len() < 80 && !seen.contains(&e.to) {
                    next.insert(e.to.clone());
                }
                if frontier.contains(&e.to) && seen.len() + next.len() < 80 && !seen.contains(&e.from) {
                    next.insert(e.from.clone());
                }
            }
            seen.extend(next.iter().cloned());
            frontier = next;
        }
        keep = Some(seen);
    }
    let within = |id: &str| keep.as_ref().is_none_or(|k| k.contains(id));
    let by_id: BTreeMap<&str, &Value> = records.iter().filter_map(|r| r["id"].as_str().map(|id| (id, *r))).collect();
    let edges: Vec<Value> = g
        .edges
        .iter()
        .filter(|(e, _, _)| within(&e.from) && within(&e.to))
        .map(|(e, origin, source)| {
            let r = labels[e.relation.as_str()];
            json!({"from":e.from,"to":e.to,"relation":e.relation,"label":r.label,
                "inverseLabel":r.inverse_label,"origin":origin,"source":source})
        })
        .collect();
    let mut nodes: Vec<Value> = by_id
        .iter()
        .filter(|(id, r)| within(id) && !retired(r))
        .map(|(id, r)| {
            let area = ["Business area", "Area", "Module"]
                .iter()
                .find_map(|f| r["fields"][*f].as_str().filter(|s| !s.trim().is_empty()))
                .unwrap_or_default();
            json!({"id":id,"kind":r["kind"],"title":r["title"],"area":area,
                "summary":r["summary"].as_str().unwrap_or_default().chars().take(240).collect::<String>()})
        })
        .collect();
    if keep.is_none() && nodes.len() > 400 {
        // The full map is for browsing. Large guides are narrowed with a focus.
        nodes.truncate(400);
    }
    let terms: Vec<Value> = records
        .iter()
        .filter(|r| r["kind"] == "term" && !retired(r))
        .map(|t| {
            let id = t["id"].as_str().unwrap_or_default();
            let mut mentioned = 0;
            let names: Vec<String> = std::iter::once(t["title"].as_str().unwrap_or_default().to_owned())
                .chain(words(&t["fields"]["Aliases"]))
                .filter(|s| !s.is_empty())
                .collect();
            for r in records.iter().filter(|r| r["kind"] != "term" && !retired(r)) {
                if o.terms.scanned.iter().any(|f| names.iter().any(|n| mentions(r["fields"][f.as_str()].as_str().unwrap_or_default(), n))) {
                    mentioned += 1;
                }
            }
            json!({"id":id,"title":t["title"],"definition":t["fields"]["Definition"],
                "aliases":words(&t["fields"]["Aliases"]),"avoid":words(&t["fields"]["Avoid"]),
                "codeNames":words(&t["fields"]["Code names"]),"area":t["fields"]["Business area"],
                "mentions":mentioned,
                "usedBy":g.edges.iter().filter(|(e,_,_)| e.relation=="uses-term" && e.to==id).count()})
        })
        .collect();
    let relations: Vec<Value> = o.relations.iter().map(|r| json!({"key":r.key,"inverse":r.inverse,
        "label":r.label,"inverseLabel":r.inverse_label,"from":r.from,"to":r.to})).collect();
    let mut counts = BTreeMap::<&str, usize>::new();
    for f in &findings {
        *counts.entry(if f["severity"] == "error" { "errors" } else { "warnings" }).or_default() += 1;
    }
    let mut origins = BTreeMap::<&str, usize>::new();
    for (_, origin, _) in &g.edges {
        *origins.entry(origin).or_default() += 1;
    }
    let constraints: Vec<&Constraint> = o.constraints.iter().chain(extra).collect();
    json!({"format":"contexture-ontology-view/1","focus":focus,"relations":relations,
        "constraints":constraints,"nodes":nodes,"edges":edges,"terms":terms,
        "findings":findings.into_iter().filter(|f| f["id"].as_str().is_none_or(&within)).collect::<Vec<_>>(),
        "summary":{"records":by_id.len(),"edges":g.edges.len(),"origins":origins,
            "errors":counts.get("errors").copied().unwrap_or(0),"warnings":counts.get("warnings").copied().unwrap_or(0),
            "terms":records.iter().filter(|r| r["kind"]=="term").count()}})
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(id: &str, links: &[&str], fields: Value) -> Value {
        let (kind, key) = id.split_once(':').unwrap();
        json!({"id":id,"kind":kind,"key":key,"title":key,"links":links,"fields":fields})
    }

    #[test]
    fn authored_relations_are_typed_and_checked() {
        let rule = rec("business-rule:notice", &["feature:tour", "test:t1"],
            json!({"Relations":"governs feature:tour\nverifies test:t1"}));
        let errors = check_record(&rule, |_| true);
        assert_eq!(errors, vec!["\"verifies\" cannot connect business-rule to test"]);
        let ok = rec("test:t1", &["business-rule:notice"], json!({"Relations":"verifies business-rule:notice"}));
        assert!(check_record(&ok, |_| true).is_empty());
        let missing = rec("test:t2", &[], json!({"Relations":"verifies business-rule:notice"}));
        assert_eq!(check_record(&missing, |_| true), vec!["business-rule:notice must also be listed in links"]);
        let bad = rec("test:t3", &[], json!({"Relations":"verifies"}));
        assert_eq!(check_record(&bad, |_| true).len(), 1);
    }

    #[test]
    fn untyped_links_are_inferred_only_when_unambiguous() {
        let feature = rec("feature:tour", &["business-rule:notice", "feature:home"], json!({}));
        let rule = rec("business-rule:notice", &["feature:tour"], json!({}));
        let home = rec("feature:home", &[], json!({}));
        let g = graph(&[&feature, &rule, &home]);
        let rows: Vec<(String, &str)> = g.edges.iter().map(|(e, o, _)| (format!("{} {} {}", e.from, e.relation, e.to), *o)).collect();
        assert!(rows.contains(&("feature:tour governed-by business-rule:notice".into(), "inferred")));
        assert!(rows.contains(&("feature:tour related-to feature:home".into(), "link")));
        assert_eq!(rows.len(), 2);
    }

    #[test]
    fn constraints_and_vocabulary_report_findings() {
        let rule = rec("business-rule:notice", &[], json!({"Canonical text":"Private showings need 24 hours of notice."}));
        let term = rec("term:tour", &[], json!({"Definition":"A private visit to one home.","Avoid":"showing"}));
        let empty = rec("term:slot", &[], json!({}));
        let records = [&rule, &term, &empty];
        let v = view(&records, &[], None, 1);
        let codes: Vec<String> = v["findings"].as_array().unwrap().iter()
            .map(|f| format!("{}:{}", f["code"].as_str().unwrap(), f["constraint"].as_str().unwrap_or(""))).collect();
        assert!(codes.contains(&"constraint:rule-governs".into()));
        assert!(codes.contains(&"constraint:rule-verified".into()));
        assert!(codes.contains(&"avoided-wording:".into()));
        assert!(codes.contains(&"term-missing-definition:".into()));
        assert!(mentions("Two Showings today", "showing") && !mentions("showingroom", "showing"));
    }

    // tests/ontology.test.mjs checks the Node implementation against the same file.
    #[test]
    fn matches_the_shared_fixture() {
        let fx: Value = serde_json::from_str(include_str!("../tests/fixtures/ontology-cases.json")).unwrap();
        let records: Vec<&Value> = fx["records"].as_array().unwrap().iter().collect();
        let team = team_constraints(&fx["team"]).unwrap();
        let v = view(&records, &team, None, 1);
        let mut edges: Vec<String> = v["edges"].as_array().unwrap().iter().map(|e| format!("{} {} {} {}",
            e["from"].as_str().unwrap(), e["relation"].as_str().unwrap(), e["to"].as_str().unwrap(), e["origin"].as_str().unwrap())).collect();
        edges.sort();
        let mut findings: Vec<String> = v["findings"].as_array().unwrap().iter().map(|f| format!("{} {} {} {}",
            f["id"].as_str().unwrap(), f["code"].as_str().unwrap(), f["constraint"].as_str().unwrap_or(""), f["severity"].as_str().unwrap())).collect();
        findings.sort();
        let want = |k: &str| fx["expected"][k].as_array().unwrap().iter().map(|s| s.as_str().unwrap().to_owned()).collect::<Vec<_>>();
        assert_eq!(edges, want("edges"));
        assert_eq!(findings, want("findings"));
        let focused = view(&records, &team, Some("business-rule:notice"), 1);
        assert!(focused["nodes"].as_array().unwrap().iter().all(|n| ["business-rule:notice","feature:tour","test:notice","term:tour"].contains(&n["id"].as_str().unwrap())));
        assert_eq!(focused["terms"][0]["mentions"], 2);
    }

    #[test]
    fn team_constraints_are_validated() {
        let ok = json!({"format":"contexture-ontology/1","constraints":[{"id":"screen-rule","kind":"screen","relation":"governed-by","min":1}]});
        assert_eq!(team_constraints(&ok).unwrap()[0].severity, "warning");
        let bad = json!({"format":"contexture-ontology/1","constraints":[{"id":"x","kind":"screen","relation":"owns","min":1}]});
        assert!(team_constraints(&bad).unwrap_err().contains("unknown relation"));
    }
}
