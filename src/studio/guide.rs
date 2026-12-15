//! Local guide publication keeps customer copy separate from internal blocks.
use super::*;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Block {
    kind: String,
    text: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Release {
    key: String,
    title: String,
    summary: String,
    production_evidence: String,
}

fn safe_diagram(text: &str) -> bool {
    let source = text.trim();
    let Some((header, body)) = source.split_once(['\n', ';']) else {
        return false;
    };
    let kind = header.split_whitespace().collect::<Vec<_>>();
    if !matches!(
        kind.as_slice(),
        ["flowchart", "TD" | "TB" | "BT" | "LR" | "RL"] | ["sequenceDiagram"]
    ) || body.trim().is_empty()
        || source.len() > 30000
    {
        return false;
    }
    let lower = source.to_ascii_lowercase();
    let compact: String = lower.chars().filter(|c| !c.is_whitespace()).collect();
    ![
        "%%",
        "---",
        "<",
        "\\",
        "#",
        "@{",
        "://",
        "javascript:",
        "data:",
        "vbscript:",
        "href",
        "url(",
    ]
    .iter()
    .any(|s| compact.contains(s))
        && !lower
            .split(|c: char| !c.is_ascii_alphanumeric())
            .any(|word| {
                matches!(
                    word,
                    "click" | "link" | "links" | "linkstyle" | "classdef" | "style" | "callback"
                )
            })
        && source.matches('[').count() == source.matches(']').count()
}

pub(super) fn validate(d: &Data, r: &Value) -> Result<()> {
    required(r, &["Owner", "Audience"])?;
    if !matches!(
        field(r, "Audience"),
        "Stakeholders" | "Developers" | "QA" | "Support"
    ) {
        return Err(Invalid("Choose a guide audience.".into()));
    }
    let list: Vec<Block> = serde_json::from_str(field(r, "Blocks"))
        .map_err(|_| Invalid("Use an ordered list of guide sections.".into()))?;
    if list.is_empty() || list.len() > 100 {
        return Err(Invalid(
            "Include between one and 100 guide sections.".into(),
        ));
    }
    for (i, b) in list.iter().enumerate() {
        let valid = match b.kind.as_str() {
            "heading" | "text" | "checklist" => true,
            "code" => matches!(field(r, "Audience"), "Developers" | "QA"),
            "mermaid" => safe_diagram(&b.text),
            "rule" | "test" => {
                links(r).any(|id| id == b.text)
                    && d.records.get(&b.text).is_some_and(|ref_row| {
                        active(ref_row)
                            && if b.kind == "test" {
                                ref_row["kind"] == "test"
                            } else {
                                is_rule(ref_row)
                            }
                    })
            }
            _ => false,
        };
        if !valid || b.text.trim().is_empty() {
            return Err(Invalid(format!(
                "Check guide section {}. Use an active link, restricted diagram or permitted block for this audience.",
                i + 1
            )));
        }
    }
    Ok(())
}

fn suitable(d: &Data, r: &Value) -> bool {
    !stale(d, r)
        && reference_ids(r).all(|id| {
            d.records.get(id).is_some_and(|target| {
                current(target)
                    && !stale(d, target)
                    && !note_stale(d, target)
                    && evidence(d, id).iter().all(|e| e["status"] == "passed")
            })
        })
}

// The approved set must stay the same, even if an unsuccessful test later
// disappears from live coverage. An empty set is allowed at initial review
// because an owner can attest to production evidence outside the test system.
fn proof(d: &Data, r: &Value) -> String {
    let mut bindings = dependencies(d, r);
    for id in reference_ids(r) {
        for item in evidence(d, id) {
            let test = text(&item["id"]);
            if let Some(record) = d.records.get(test) {
                bindings
                    .entry(test.to_owned())
                    .or_insert_with(|| hash(serde_json::to_vec(record).unwrap()));
            }
        }
    }
    hash(serde_json::to_vec(&bindings).unwrap())
}

// An extra boundary around the separate owner-authored public projection.
// This rejects recognizable work IDs, source filenames, paths and markup.
// An owner must still review the meaning of the proposed wording.
pub(crate) fn plain(value: &str) -> bool {
    if value.trim().is_empty() || value.len() > 4000
        || value.contains(['<', '>', '/', '\\', '`', ':', '#', '@', '_', '{', '}', '=', '[', ']'])
        || value.chars().any(|c| c.is_control() || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')) {
        return false;
    }
    value
        .split(|c: char| !(c.is_alphanumeric() || c == '-' || c == '.'))
        .all(|word| {
            let token = word.trim_matches('.');
            let issue = token
                .split('-')
                .zip(token.split('-').skip(1))
                .any(|(prefix, number)| {
                    !prefix.is_empty()
                        && prefix.chars().all(|c| c.is_ascii_alphabetic())
                        && number.chars().any(|c| c.is_ascii_digit())
                });
            let file = token.rsplit_once('.').is_some_and(|(_, suffix)| {
                matches!(
                    suffix.to_ascii_lowercase().as_str(),
                    "cs" | "csproj"
                        | "js"
                        | "mjs"
                        | "cjs"
                        | "jsx"
                        | "ts"
                        | "tsx"
                        | "py"
                        | "php"
                        | "java"
                        | "kt"
                        | "rb"
                        | "go"
                        | "rs"
                        | "sql"
                        | "html"
                        | "css"
                        | "sh"
                        | "md"
                        | "json"
                        | "toml"
                        | "yaml"
                        | "yml"
                        | "env"
                        | "xml"
                        | "cpp"
                        | "c"
                        | "h"
                        | "vue"
                        | "swift"
                        | "ps1"
                        | "com"
                        | "net"
                        | "org"
                        | "invalid"
                        | "example"
                        | "io"
                )
            });
            !issue && !file
        })
}

pub(super) fn validate_publication(d: &Data, r: &Value, release: Option<&Release>) -> Result<()> {
    validate(d, r)?;
    if !active(r) || field(r, "Studio schema") != "1" || stale(d, r) {
        return Err(Conflict(
            "Review changed or retired guide references before publishing.",
        ));
    }
    if let Some(v) = release {
        if crate::model::validate_scope_key(&v.key).is_err()
            || [&v.title, &v.summary, &v.production_evidence]
                .iter()
                .any(|s| s.trim().is_empty() || s.len() > 4000)
            || ![&v.key, &v.title, &v.summary].iter().all(|s| plain(s))
            || !suitable(d, r)
        {
            return Err(Invalid("Check customer key, plain approved wording, production evidence and unresolved linked tests.".into()));
        }
        if d.private["publication"]
            .as_object()
            .into_iter()
            .flatten()
            .any(|(id, p)| id != text(&r["id"]) && p["customer_key"] == v.key)
        {
            return Err(Conflict("Choose a unique customer key."));
        }
    }
    Ok(())
}

pub(super) fn record(d: &mut Data, r: &Value, input: &Change) {
    let id = &input.id;
    let old = d.private["studio"]["guides"][id]["generation"]
        .as_u64()
        .unwrap_or_default();
    let enabled = input.action == "publish";
    let snapshot = json!({"generation":old+1,"enabled":enabled,"record":r,"at":now(),"actor":"Local owner","reason":input.reason,"release":input.release,"fingerprint":d.status.fingerprint,
        "linked":linked_details(d,r,true),"proof":proof(d,r)});
    d.private["studio"]["guide_history"][id][(old + 1).to_string()] = snapshot.clone();
    d.private["studio"]["guides"][id] = snapshot;
    // Only explicitly entered projection fields can cross the customer API.
    // Never resolve linked blocks, source, diagram, authors or work IDs there.
    if let Some(v) = &input.release {
        d.private["publication"][id] = json!({"enabled":true,"customer_key":v.key,"title":v.title,"summary":v.summary,"generation":old+1});
    } else if !d.private["publication"][id].is_null() {
        d.private["publication"][id]["enabled"] = json!(false);
    }
}

fn edition_current(d: &Data, p: &Value) -> bool {
    let r = &p["record"];
    p["fingerprint"] == d.status.fingerprint
        && suitable(d, r)
        && p["linked"].is_array()
        && p["proof"] == proof(d, r)
}

// Latch withdrawals in the mutable projection only. A failing or newly
// associated test must not be retired to silently reinstate an earlier claim.
pub(super) fn suspend_changed(d: &mut Data) {
    let suspended: Vec<_> = d.private["publication"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(id, p)| p["enabled"] == true && id.starts_with("document:") && !visible(d, id, p))
        .map(|(id, _)| id.clone())
        .collect();
    for id in suspended {
        d.private["publication"][&id]["enabled"] = json!(false);
        d.private["publication"][&id]["suspended_at"] = json!(now());
    }
}

pub(super) fn published(d: &Data, id: &str) -> Value {
    let p = &d.private["studio"]["guides"][id];
    if p["enabled"] != true || !p["linked"].is_array() || !p["proof"].is_string() {
        return Value::Null;
    }
    let r = &p["record"];
    let customer = &d.private["publication"][id];
    let visible =
        p["release"].is_object() && customer["enabled"] == true && visible(d, id, customer);
    let outdated = if p["release"].is_object() {
        !visible
    } else {
        !edition_current(d, p)
    };
    json!({"version":r["version"],"generation":p["generation"],"at":p["at"],"record":r,"linked":p["linked"],"outdated":outdated,"customer":visible})
}

pub(crate) fn visible(d: &Data, id: &str, p: &Value) -> bool {
    let Some(r) = d.records.get(id) else {
        return false;
    };
    if !["customer_key", "title", "summary"]
        .iter()
        .all(|k| plain(text(&p[*k])))
    {
        return false;
    }
    if r["kind"] != "document" {
        return current(r) && p["digest"] == hash(serde_json::to_vec(r).unwrap());
    }
    let saved = &d.private["studio"]["guides"][id];
    active(r)
        && saved["enabled"] == true
        && saved["release"].is_object()
        && saved["generation"] == p["generation"]
        && saved["release"]["key"] == p["customer_key"]
        && saved["release"]["title"] == p["title"]
        && saved["release"]["summary"] == p["summary"]
        && edition_current(d, saved)
}
