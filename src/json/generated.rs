//! Reads the generated files that a refresh saves in small parts, so that Git can join
//! unrelated changes. See reference-parts.mjs and diagrams.mjs in the plugin.
use super::{Result, StoreError::*, directory, read};
use serde_json::{Map, Value, json};
use std::{fs, path::{Path, PathBuf}};

fn names(dir: &Path, extension: &str) -> Result<Vec<PathBuf>> {
    directory(dir)?;
    let mut found = vec![];
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        let plain = path.file_stem().and_then(|n| n.to_str())
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'));
        if plain && path.extension().and_then(|x| x.to_str()) == Some(extension) {
            found.push(path);
        }
    }
    found.sort();
    Ok(found)
}

/// Join the parts of a reference into the form that older releases saved as one file.
pub(super) fn reference(head: Value, dir: &Path) -> Result<Value> {
    if head["format"] != "contexture-reference/2" {
        return Ok(head);
    }
    let mut out = head;
    let mut records = vec![];
    let mut maps = [("link", Map::new()), ("rule", Map::new()), ("template", Map::new()), ("page", Map::new())];
    let mut actions = vec![];
    if out["parts"] == true {
        let files = names(dir, "json")?;
        if files.is_empty() {
            return Err(Invalid("its parts are missing".into()));
        }
        for path in files {
            let Value::Array(rows) = read(&path)? else {
                return Err(Invalid("a part must be a list".into()));
            };
            let mut rows = rows.into_iter();
            if !rows.next().is_some_and(|h| h["format"] == "contexture-reference-part/1" && h["product"] == out["product"]) {
                return Err(Invalid("a part belongs to another product".into()));
            }
            for row in rows {
                let Value::Array(mut cells) = row else {
                    records.push(row);
                    continue;
                };
                if cells.len() != 3 {
                    return Err(Invalid("a part has an invalid entry".into()));
                }
                let value = cells.pop().unwrap_or_default();
                let kind = cells[0].as_str().unwrap_or_default();
                if kind == "action" {
                    actions.push(value);
                    continue;
                }
                let (_, map) = maps.iter_mut().find(|(name, _)| *name == kind)
                    .ok_or(Invalid("a part has an unknown entry".into()))?;
                map.insert(cells[1].as_str().unwrap_or_default().to_owned(), value);
            }
        }
    }
    let text = |row: &Value, key: &str| row[key].as_str().unwrap_or_default().to_owned();
    records.sort_by_key(|row| text(row, "id"));
    actions.sort_by_key(|row| (text(row, "route"), text(row, "path")));
    let [(_, links), (_, rules), (_, templates), (_, pages)] = maps;
    out["format"] = json!("contexture-reference/1");
    out["records"] = Value::Array(records);
    out["links"] = Value::Object(links);
    if out["ruleEvidence"] == true {
        out["ruleEvidence"] = Value::Object(rules);
    }
    if out["templates"] == true {
        out["templates"] = Value::Object(templates);
    }
    if out["surface"].is_object() {
        out["surface"]["actions"] = Value::Array(actions);
        out["surface"]["pages"] = Value::Object(pages);
    }
    Ok(out)
}

/// The saved entries of one product. The portal links them into a graph.
/// Entries of other products stay in the checkout.
pub(super) fn diagrams(dir: &Path, repo: &str, product: &str, roots: &Value) -> Result<Value> {
    let folders = roots.as_array().into_iter().flatten().filter_map(Value::as_str).collect::<Vec<_>>();
    let mut files = vec![];
    let mut records = vec![];
    for path in names(&dir.join("parts"), "js")? {
        if !fs::symlink_metadata(&path)?.is_file() {
            return Err(Invalid("expected regular file".into()));
        }
        let bytes = crate::workspace::read_bounded(&path, 64 * 1024 * 1024).map_err(super::invalid)?;
        let text = std::str::from_utf8(&bytes).map_err(|_| Conflict("run the diagram hook again"))?;
        let list = text.split_once("contexture.push(").and_then(|(_, rest)| rest.rsplit_once(')')).map(|(list, _)| list)
            .ok_or(Conflict("diagrams changed on disk, run the hook again"))?;
        let Value::Array(rows) = serde_json::from_str(list)? else {
            return Err(Conflict("diagrams changed on disk, run the hook again"));
        };
        let mut rows = rows.into_iter();
        let guide = rows.next().is_some_and(|header| header["guide"].is_string());
        for row in rows {
            if guide {
                if row["product"] == product {
                    records.push(row);
                }
            } else if row["path"].as_str().is_some_and(|path| folders.iter().any(|root| {
                *root == "." || path.strip_prefix(root).is_some_and(|rest| rest.starts_with('/'))
            })) {
                files.push(row);
            }
        }
    }
    Ok(json!({"format":"contexture-diagrams/2","repo":repo,"product":product,"products":[product],
        "roots":roots,"files":files,"records":records}))
}
