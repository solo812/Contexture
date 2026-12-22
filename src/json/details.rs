// Optional live supplements belong beside the JSON records. Never put image data
// in the handbook snapshot, an approval digest, a search result or an agent prompt.
use super::*;

const LIMIT: u64 = 8 * 1024 * 1024;
const HEADER: &str = "<!doctype html>\n<meta charset=\"utf-8\">\n";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Edit {
    id: String,
    version: i64,
    revision: String,
    html: String,
}

// The editor emits a deliberately small HTML subset. Only literal, quoted
// attributes produced by the editor are accepted. Even Git edits go through this.
fn text(html: &str) -> Result<String> {
    let bad =
        || Invalid("Unsupported formatting or image. Paste plain text or insert an image.".into());
    if html.len() + HEADER.len() > LIMIT as usize {
        return Err(Invalid("Keep the detail document under 8 MiB.".into()));
    }
    let mut plain = String::new();
    let mut parts = html.split('<');
    plain.push_str(parts.next().unwrap_or_default());
    for part in parts {
        let (tag, body) = part.split_once('>').ok_or_else(bad)?;
        match tag.strip_prefix('/').unwrap_or(tag) {
            "p" | "br" | "h2" | "h3" | "div" | "li" | "ul" | "ol" | "blockquote" | "pre" => {
                plain.push('\n')
            }
            "b" | "strong" | "i" | "em" | "u" | "s" | "strike" | "code" | "a" => {}
            _ => {
                if let Some(src) = tag
                    .strip_prefix("img src=\"data:image/jpeg;base64,")
                    .and_then(|s| s.strip_suffix("\" alt=\"\""))
                {
                    if !src.starts_with("/9j/")
                        || !src
                            .bytes()
                            .all(|c| c.is_ascii_alphanumeric() || b"+/=".contains(&c))
                    {
                        return Err(bad());
                    }
                    plain.push_str(" [image] ");
                } else if let Some(href) = tag
                    .strip_prefix("a href=\"")
                    .and_then(|s| s.strip_suffix('"'))
                {
                    if href.contains(['"', '\n', '\r'])
                        || !href.starts_with("https://")
                        || url::Url::parse(href).is_err()
                    {
                        return Err(bad());
                    }
                } else {
                    return Err(bad());
                }
            }
        }
        plain.push_str(body);
    }
    Ok(plain
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" "))
}

impl Store {
    pub(crate) fn detail(
        &self,
        d: &Data,
        id: &str,
        owner: bool,
        edit: Option<&Edit>,
        excerpt: bool,
    ) -> Result<Value> {
        let record = d.record(id)?;
        if !matches!(record["kind"].as_str(), Some("feature" | "business-rule"))
            || !crate::studio::current(record)
            || (!owner
                && (!crate::studio::readable(record)
                    || crate::library::mentions_hidden(
                        &json!([record["links"], record["fields"]["Scope"]]),
                        &crate::library::hidden_ids(d),
                    )))
        {
            return Err(Missing("No detail document for this record."));
        }
        let name = record["key"]
            .as_str()
            .filter(|s| key(s))
            .ok_or(Missing("Invalid record key"))?;
        let relative = if record["kind"] == "feature" {
            PathBuf::from(format!("features/{name}/{name}_extended.html"))
        } else {
            PathBuf::from(format!("business-rules/{name}_extended.html"))
        };
        let product = &d.status.scope.product;
        let path = self.data.join("products").join(product).join(&relative);
        let folder = path.parent().unwrap();
        let collection = self
            .data
            .join("products")
            .join(product)
            .join(format!("{}s", record["kind"].as_str().unwrap()));
        if collection.try_exists()? {
            directory(&collection)?;
        }
        if folder.try_exists()? {
            directory(folder)?;
        }
        let load = || -> Result<String> {
            let Some(meta) = path.symlink_metadata().map(Some).or_else(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    Ok(None)
                } else {
                    Err(e)
                }
            })?
            else {
                return Ok(String::new());
            };
            if !meta.is_file() {
                return Err(Invalid("Expected a regular detail file.".into()));
            }
            String::from_utf8(crate::workspace::read_bounded(&path, LIMIT).map_err(invalid)?)
                .map_err(|_| Invalid("Expected UTF-8 detail text.".into()))
        };
        let mut content = load()?;
        if let Some(input) = edit {
            if !owner || d.rule_locked(record) || crate::library::protected(record) {
                return Err(Conflict("A locked rule cannot have its details edited."));
            }
            if record["version"] != input.version || input.revision != hash(&content) {
                return Err(Conflict(
                    "The record or document changed. Copy your draft and reload before saving.",
                ));
            }
            if text(&input.html)?.is_empty() {
                return Err(Invalid("Add text or an image before saving.".into()));
            }
            ensure_dir(&collection)?;
            ensure_dir(folder)?;
            let mut next = tempfile::NamedTempFile::new_in(folder)?;
            next.write_all(HEADER.as_bytes())?;
            next.write_all(input.html.as_bytes())?;
            next.as_file().sync_all()?;
            if load()? != content {
                return Err(Conflict("The document changed. Reload before saving."));
            }
            next.persist(&path).map_err(|e| e.error)?;
            content = format!("{HEADER}{}", input.html);
        }
        let html = content.strip_prefix(HEADER).unwrap_or(&content);
        let plain = text(html)?;
        if !owner
            && crate::library::mentions_hidden(
                &json!([html, plain]),
                &crate::library::hidden_ids(d),
            )
        {
            return Err(Missing("No detail document for this record."));
        }
        let mut out = json!({"revision":hash(&content),"path":format!("contexture/products/{product}/{}",relative.display())});
        if excerpt {
            if content.is_empty() {
                return Ok(Value::Null);
            }
            out["text"] = json!(plain.chars().take(4000).collect::<String>());
            out["truncated"] = json!(plain.chars().count() > 4000);
        } else {
            out["html"] = json!(html);
        }
        Ok(out)
    }

    pub fn save_detail(&self, scope: &Scope, input: Edit) -> Result<Value> {
        self.with(scope, |d| {
            self.detail(d, &input.id, true, Some(&input), false)
        })
    }
}
