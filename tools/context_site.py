#!/usr/bin/env python3
"""Export a private Contexture product guide to Markdown, an offline HTML Context Site and JSON.

The export reads the canonical private DTO from a local portal

    GET /api/v1/workspaces/{repo}/{worktree}/{product}/context

and writes a self-contained, private, local artifact. It is NOT a customer
publication: nothing is filtered for customer visibility, every page says so, and
the manifest records ``"customer_publication": false``.

Usage (the token is read from the environment only, never from arguments or URLs):

    export CONTEXTURE_TOKEN=...
    tools/context_site.py --out ~/private/ctx-export \\
        --url 'http://127.0.0.1:4780/#guide?repo=acme&worktree=main&product=air'
    tools/context_site.py --out ~/private/ctx-export \\
        --repo acme --worktree main --product air [--base http://127.0.0.1:4780]

``--input FILE`` rebuilds the export from a previously saved DTO without any network use.

Safety properties:
  * only loopback portals are contacted; no proxies, no redirects, bearer token in a header only;
  * the output directory must be absent or empty and is published with one atomic rename;
  * file names come from a slug plus a hash of the record ID, never from record text;
  * the HTML has no scripts, a restrictive CSP and escapes every value;
  * the export aborts if the token would appear anywhere in the written files.

Python standard library only.
"""

import argparse
import base64
import hashlib
import html
import ipaddress
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

NOTICE = ("PRIVATE internal engineering context exported from a local Contexture portal. "
          "This is not a customer publication and has not been filtered for customer visibility. "
          "Do not publish or share it outside the team.")
DEFAULT_BASE = "http://127.0.0.1:4780"
MAX_BYTES = 64 << 20
SCOPE_KEYS = ("repo", "worktree", "product")
KEY = re.compile(r"[a-z0-9][a-z0-9-]{0,63}\Z")
TOKEN = re.compile(r"[A-Za-z0-9_-]{32,128}\Z")
CREDENTIAL_NAME = re.compile(r"token|secret|bearer|authori[sz]ation|password|credential|api[-_]?key", re.I)
SAFE_PATH = re.compile(r"(?:[a-z0-9][a-z0-9._-]*/)*\.?[a-z0-9][a-z0-9._-]*\Z")

# Record kind -> portal handbook section, mirroring web/src/context-model.ts. The portal's
# `section` parameter is a section ID, which differs from the kind for most kinds; kinds
# that are not listed fall back to the kind itself.
SECTIONS = {
    "start": "start", "operation": "operations", "feature": "features",
    "business-rule": "business-rules", "architecture-rule": "architecture-rules",
    "agent-rule": "agent-rules", "todo": "work", "work": "in-flight", "idea": "ideas",
    "gap": "gaps", "tag": "tags", "note": "notes", "design": "design", "job": "jobs",
    "document": "documents",
}

CSS = """
:root{color-scheme:light dark;--line:#8884;--muted:#777}
body{font:16px/1.55 system-ui,sans-serif;max-width:60rem;margin:0 auto;padding:1rem 1.25rem 4rem}
.banner{border:2px solid #b3261e;border-radius:6px;padding:.6rem .8rem;font-weight:600}
nav,.meta,.kind,.muted{color:var(--muted);font-size:.9rem}
nav a{margin-right:.75rem}
h1{line-height:1.2;overflow-wrap:anywhere}
h2{margin-top:2.2rem;border-bottom:1px solid var(--line);padding-bottom:.2rem}
h3{margin:1.2rem 0 .3rem;overflow-wrap:anywhere}
pre{white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--line);border-radius:6px;padding:.7rem;margin:0;font:inherit}
pre.data{font:13px/1.45 ui-monospace,monospace}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.2rem 1rem}
dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}
li{margin:.3rem 0;overflow-wrap:anywhere}
code{font:13px ui-monospace,monospace}
"""


class ExportError(Exception):
    """A refusal or failure that is safe to show to the user."""


# ---------------------------------------------------------------- scope and portal

def _loopback(host):
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def local_origin(url):
    """Return the origin of a loopback portal root URL, or refuse."""
    parts = urlsplit(url)
    try:
        port = parts.port
    except ValueError:
        raise ExportError("the portal URL has an invalid port") from None
    host = parts.hostname or ""
    if parts.scheme not in ("http", "https") or not host:
        raise ExportError("the portal URL must be an http(s) URL")
    if parts.username is not None or parts.password is not None:
        raise ExportError("the portal URL must not contain credentials")
    if not _loopback(host):
        raise ExportError("only a local (loopback) Contexture portal can be exported")
    if parts.path not in ("", "/") or parts.query:
        raise ExportError("the portal URL must be the portal root with no path or query; "
                          "tokens never belong in URLs")
    netloc = f"[{host}]" if ":" in host else host
    return f"{parts.scheme}://{netloc}" + (f":{port}" if port else "")


def check_scope(scope):
    for name in SCOPE_KEYS:
        value = scope.get(name)
        if not isinstance(value, str) or not KEY.match(value):
            raise ExportError(f"{name} must use up to 64 lowercase letters, digits or hyphens "
                              "and start with a letter or digit")
    return {name: scope[name] for name in SCOPE_KEYS}


def parse_scoped_url(url):
    """Split a scoped portal URL (…/#guide?repo=…&worktree=…&product=…) into origin and scope."""
    parts = urlsplit(url)
    origin = local_origin(url.split("#", 1)[0])
    params = parse_qs(parts.fragment.partition("?")[2], keep_blank_values=True)
    if any(CREDENTIAL_NAME.search(name) for name in params):
        raise ExportError("the portal URL must not carry credentials; set CONTEXTURE_TOKEN instead")
    scope = {}
    for name in SCOPE_KEYS:
        values = params.get(name, [])
        if len(values) != 1:
            raise ExportError(f"the portal URL must carry exactly one {name}= in its #… route")
        scope[name] = values[0]
    return origin, check_scope(scope)


def section_for(kind):
    return SECTIONS.get(kind, kind)


def portal_url(origin, scope, record=None):
    params = dict(scope)
    if record is not None:
        params["section"] = section_for(_text(record.get("kind")))
        params["id"] = record["id"]
    return f"{origin}/#guide?{urlencode(params, errors='replace')}"


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch_context(origin, scope, token):
    """Read the private DTO from the local portal. The token travels in a header only."""
    if token is not None and not TOKEN.match(token):
        raise ExportError("set CONTEXTURE_TOKEN to a valid Contexture token")
    url = "{}/api/v1/workspaces/{repo}/{worktree}/{product}/context".format(origin, **scope)
    request = Request(url, headers={"Accept": "application/json", **({"Authorization": "Bearer " + token} if token else {})})
    opener = build_opener(ProxyHandler({}), _NoRedirect)
    try:
        with opener.open(request, timeout=30) as response:
            body = response.read(MAX_BYTES + 1)
    except HTTPError as error:
        error.close()
        raise ExportError(f"the portal answered HTTP {error.code} for the context request") from None
    except (URLError, OSError) as error:
        raise ExportError(f"could not reach the local portal: {getattr(error, 'reason', error)}") from None
    if len(body) > MAX_BYTES:
        raise ExportError("the context response is larger than this exporter accepts")
    return parse_payload(body)


# ---------------------------------------------------------------- DTO handling

def parse_payload(body):
    try:
        return check_payload(json.loads(body))
    except (ValueError, RecursionError):
        raise ExportError("the context payload is not valid JSON") from None


def check_payload(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ExportError("the context payload must be an object with a records list")
    seen = set()
    for record in payload["records"]:
        if not isinstance(record, dict) or not isinstance(record.get("id"), str) or not record["id"]:
            raise ExportError("every context record needs a non-empty string id")
        if record["id"] in seen:
            raise ExportError("the context payload repeats a record id")
        seen.add(record["id"])
    return payload


def _text(value):
    """Full text of a DTO value; non-strings keep their JSON form."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, indent=2)


def _items(value):
    return value if isinstance(value, list) else [] if value is None else [value]


def _fields(record):
    fields = record.get("fields")
    return fields if isinstance(fields, dict) else {} if fields is None else {"fields": fields}


def _title(record):
    return _text(record.get("title")).strip() or _text(record.get("key")).strip() or record["id"]


def _stems(records):
    """Stable, filesystem-safe file stem per record ID: readable slug plus a hash of the ID."""
    stems, used = {}, set()
    for record in records:
        label = _text(record.get("key")) or record["id"]
        slug = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")[:48].strip("-") or "record"
        digest = hashlib.sha256(record["id"].encode("utf-8", "surrogatepass")).hexdigest()
        stem = f"{slug}-{digest[:12]}"
        if stem in used:
            stem = f"{slug}-{digest}"
        used.add(stem)
        stems[record["id"]] = stem
    return stems


def _groups(records):
    groups = {}
    for record in records:
        groups.setdefault(_text(record.get("kind")) or "record", []).append(record)
    order = list(SECTIONS)
    return sorted(groups.items(), key=lambda item: (order.index(item[0]) if item[0] in order else len(order), item[0]))


def _backlinks(records):
    back = {}
    for record in records:
        for target in _items(record.get("links")):
            if isinstance(target, str):
                back.setdefault(target, []).append(record)
    return back


# ---------------------------------------------------------------- Markdown

def md_inline(value):
    """Escape text for one line of Markdown prose, link text or a heading."""
    line = " ".join(_text(value).split())
    line = line.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return re.sub(r"([\\`*_\[\]|~#])", r"\\\1", line)


def md_block(value):
    """Verbatim block: a fence longer than any backtick run inside keeps the content intact."""
    body = _text(value)
    fence = "`" * max(3, max((len(run) for run in re.findall(r"`+", body)), default=0) + 1)
    return f"{fence}text\n{body}\n{fence}"


def _md_links(heading, targets, by_id, stems, prefix=""):
    if not targets:
        return []
    lines = [f"## {heading}", ""]
    for target in targets:
        other = by_id.get(target) if isinstance(target, str) else None
        if other:
            lines.append(f"- [{md_inline(_title(other))}]({prefix}{stems[other['id']]}.md) "
                         f"— {md_inline(other.get('kind'))}")
        else:
            lines.append(f"- {md_inline(target)} (not in this export)")
    return lines + [""]


def images(record):
    raw = _fields(record).get("Image attachments", "[]")
    try:
        items=json.loads(raw)
        if not isinstance(items,list):
            return []
        return [(item["alt"],item["data"]) for item in items if isinstance(item,dict)
                and isinstance(item.get("alt"),str) and isinstance(item.get("data"),str)
                and item["data"].startswith("iVBORw0KGgo") and re.fullmatch(r"[a-zA-Z0-9+/=]+",item["data"])]
    except (ValueError,TypeError):
        return []


def markdown_record(record, by_id, stems, back, origin, scope):
    lines = [f"# {md_inline(_title(record))}", "", f"> {NOTICE}", "", "[Start here](../index.md)", ""]
    if _text(record.get("summary")):
        lines += [md_block(record["summary"]), ""]
    for label, name in (("ID", "id"), ("Kind", "kind"), ("Key", "key"), ("Source", "source"),
                        ("Row", "row"), ("Version", "version")):
        if record.get(name) is not None:
            lines.append(f"- **{label}:** {md_inline(record[name])}")
    if _items(record.get("editable")):
        lines.append("- **Editable fields:** " + ", ".join(md_inline(name) for name in _items(record["editable"])))
    lines += [f"- **Private portal (local sign-in required):** <{portal_url(origin, scope, record)}>", ""]
    if _fields(record):
        lines += ["## Fields", ""]
        for name, value in _fields(record).items():
            if name=="Image attachments" and images(record):
                continue
            if name in ("Process flow","Request and response") and "```" not in value:
                lines += ["### "+name,"","```mermaid",value,"```",""]
                continue
            lines += [f"### {md_inline(name) or '(unnamed)'}", "", md_block(value), ""]
    for alt,data in images(record):
        lines += [f"![{md_inline(alt)}](data:image/png;base64,{data})",""]
    lines += _md_links("Links", _items(record.get("links")), by_id, stems)
    lines += _md_links("Referenced by", [other["id"] for other in back.get(record["id"], [])], by_id, stems)
    if _items(record.get("history")):
        lines += ["## History", "", md_block(json.dumps(record["history"], ensure_ascii=False, indent=2)), ""]
    return "\n".join(lines)


def markdown_index(payload, stems, origin, scope):
    records = payload["records"]
    lines = ["# Contexture product guide export", "", f"> {NOTICE}", "",
             "- **Scope:** " + " / ".join(scope[name] for name in SCOPE_KEYS),
             f"- **Source:** {md_inline(payload.get('source'))}",
             f"- **Revision:** {md_inline(payload.get('revision'))}",
             f"- **Records:** {len(records)}",
             f"- **Private portal (local sign-in required):** <{portal_url(origin, scope)}>", ""]
    for kind, group in _groups(records):
        lines += [f"## {md_inline(kind)} ({len(group)})", ""]
        for record in group:
            summary = md_inline(record.get("summary"))
            lines.append(f"- [{md_inline(_title(record))}](records/{stems[record['id']]}.md)"
                         + (f" — {summary}" if summary else ""))
        lines.append("")
    return "\n".join(lines)


# ---------------------------------------------------------------- offline HTML

def esc(value):
    return html.escape(_text(value), quote=True)


def _page(title, body):
    digest = base64.b64encode(hashlib.sha256(CSS.encode()).digest()).decode()
    policy = f"default-src 'none'; style-src 'sha256-{digest}'; img-src data:; base-uri 'none'; form-action 'none'"
    return ("<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
            f"<meta http-equiv=\"Content-Security-Policy\" content=\"{policy}\">\n"
            "<meta name=\"referrer\" content=\"no-referrer\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n"
            f"<title>{esc(title)} · Contexture private export</title>\n<style>{CSS}</style>\n</head>\n<body>\n"
            f"<p class=\"banner\">{esc(NOTICE)}</p>\n{body}\n</body>\n</html>\n")


def _html_links(heading, targets, by_id, stems):
    if not targets:
        return ""
    rows = []
    for target in targets:
        other = by_id.get(target) if isinstance(target, str) else None
        if other:
            rows.append(f"<li><a href=\"{stems[other['id']]}.html\">{esc(_title(other))}</a> "
                        f"<span class=\"kind\">{esc(other.get('kind'))}</span></li>")
        else:
            rows.append(f"<li><code>{esc(target)}</code> <span class=\"muted\">not in this export</span></li>")
    return f"<h2>{esc(heading)}</h2>\n<ul>\n" + "\n".join(rows) + "\n</ul>\n"


def html_record(record, by_id, stems, back, origin, scope):
    meta = "".join(
        f"<dt>{label}</dt><dd>{esc(record[name])}</dd>\n"
        for label, name in (("ID", "id"), ("Kind", "kind"), ("Key", "key"), ("Source", "source"),
                            ("Row", "row"), ("Version", "version"))
        if record.get(name) is not None)
    if _items(record.get("editable")):
        meta += "<dt>Editable fields</dt><dd>" + esc(", ".join(_text(name) for name in _items(record["editable"]))) + "</dd>\n"
    body = ("<nav><a href=\"../index.html\">Context Site</a></nav>\n"
            f"<h1>{esc(_title(record))}</h1>\n")
    if _text(record.get("summary")):
        body += f"<pre>{esc(record['summary'])}</pre>\n"
    body += (f"<dl class=\"meta\">\n{meta}</dl>\n"
             f"<p><a href=\"{esc(portal_url(origin, scope, record))}\" rel=\"noopener noreferrer\">"
             "Open in the private portal</a> <span class=\"muted\">(local sign-in required)</span></p>\n")
    if _fields(record):
        body += "<h2>Fields</h2>\n" + "".join(
            f"<h3>{esc(name) or '(unnamed)'}</h3>\n<pre>{esc(value)}</pre>\n" for name, value in _fields(record).items() if name!="Image attachments" or not images(record))
    for alt,data in images(record):
        body += f'<img width="650" alt="{esc(alt)}" src="data:image/png;base64,{data}">'
    body += _html_links("Links", _items(record.get("links")), by_id, stems)
    body += _html_links("Referenced by", [other["id"] for other in back.get(record["id"], [])], by_id, stems)
    if _items(record.get("history")):
        body += ("<h2>History</h2>\n<pre class=\"data\">"
                 + esc(json.dumps(record["history"], ensure_ascii=False, indent=2)) + "</pre>\n")
    return _page(_title(record), body)


def html_index(payload, stems, origin, scope):
    records = payload["records"]
    groups = _groups(records)
    body = ("<h1>Contexture product guide export</h1>\n<dl class=\"meta\">\n"
            f"<dt>Scope</dt><dd>{esc(' / '.join(scope[name] for name in SCOPE_KEYS))}</dd>\n"
            f"<dt>Source</dt><dd>{esc(payload.get('source'))}</dd>\n"
            f"<dt>Revision</dt><dd>{esc(payload.get('revision'))}</dd>\n"
            f"<dt>Records</dt><dd>{len(records)}</dd>\n</dl>\n"
            f"<p><a href=\"{esc(portal_url(origin, scope))}\" rel=\"noopener noreferrer\">Open the private portal</a> "
            "<span class=\"muted\">(local sign-in required)</span></p>\n<nav>"
            + "".join(f"<a href=\"#k{index}\">{esc(kind)} ({len(group)})</a>" for index, (kind, group) in enumerate(groups))
            + "</nav>\n")
    for index, (kind, group) in enumerate(groups):
        body += f"<h2 id=\"k{index}\">{esc(kind)} ({len(group)})</h2>\n<ul>\n"
        for record in group:
            summary = " ".join(_text(record.get("summary")).split())
            body += (f"<li><a href=\"records/{stems[record['id']]}.html\">{esc(_title(record))}</a>"
                     + (f" <span class=\"muted\">— {esc(summary)}</span>" if summary else "") + "</li>\n")
        body += "</ul>\n"
    return _page("Context Site", body)


# ---------------------------------------------------------------- build and write

def build(payload, origin, scope):
    """Return {relative path: text} for the whole export. Paths never derive from record text."""
    check_payload(payload)
    scope = check_scope(scope)
    records = payload["records"]
    by_id = {record["id"]: record for record in records}
    stems, back = _stems(records), _backlinks(records)
    files = {
        ".gitignore": "# Private Contexture export: never commit.\n*\n",
        "context.json": json.dumps(payload, indent=2) + "\n",
        "markdown/index.md": markdown_index(payload, stems, origin, scope),
        "site/index.html": html_index(payload, stems, origin, scope),
    }
    entries, kinds = [], {}
    for record in records:
        stem = stems[record["id"]]
        files[f"markdown/records/{stem}.md"] = markdown_record(record, by_id, stems, back, origin, scope)
        files[f"site/records/{stem}.html"] = html_record(record, by_id, stems, back, origin, scope)
        kind = _text(record.get("kind"))
        kinds[kind] = kinds.get(kind, 0) + 1
        entries.append({"id": record["id"], "kind": kind, "markdown": f"markdown/records/{stem}.md",
                        "html": f"site/records/{stem}.html", "portal": portal_url(origin, scope, record)})
    files["manifest.json"] = json.dumps({
        "format": "contexture-private-context-export", "schema": 1,
        "audience": "private-internal", "customer_publication": False, "notice": NOTICE,
        "portal": origin, "scope": scope, "source": payload.get("source"),
        "revision": payload.get("revision"), "record_count": len(records), "kinds": kinds,
        "entry_points": {"markdown": "markdown/index.md", "html": "site/index.html", "json": "context.json"},
        "records": entries,
    }, indent=2) + "\n"
    return files


def write_export(files, out, token=None):
    """Write into a private staging directory, then publish with one rename. Never overwrites."""
    out = Path(out).expanduser()
    if out.name in ("", ".", ".."):
        raise ExportError("name the export directory explicitly")
    parent = out.parent.resolve()
    if not parent.is_dir():
        raise ExportError(f"the parent directory {parent} does not exist")
    out = parent / out.name
    if out.is_symlink() or (out.exists() and (not out.is_dir() or any(out.iterdir()))):
        raise ExportError(f"{out} already exists and is not an empty directory; refusing to overwrite")
    if token and any(token in content for content in files.values()):
        raise ExportError("the access token appears in the exported content; nothing was written")
    stage = Path(tempfile.mkdtemp(prefix=".contexture-export-", dir=parent))
    try:
        root = stage.resolve()
        for relative, content in files.items():
            if not SAFE_PATH.match(relative) or ".." in relative.split("/"):
                raise ExportError(f"unsafe export path {relative!r}")
            path = root / relative
            if root not in path.parents:
                raise ExportError(f"unsafe export path {relative!r}")
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
            with os.fdopen(os.open(path, flags, 0o600), "w", encoding="utf-8", errors="replace", newline="\n") as handle:
                handle.write(content)
        try:
            os.rename(stage, out)
        except OSError:
            raise ExportError(f"{out} changed during the export; refusing to overwrite") from None
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description="Export a private Contexture product guide to Markdown, offline HTML and JSON.")
    parser.add_argument("--out", required=True, help="private directory to create; must be absent or empty")
    parser.add_argument("--url", help="scoped local portal URL: http://127.0.0.1:4780/#guide?repo=…&worktree=…&product=…")
    parser.add_argument("--base", help=f"local portal root when the scope is given explicitly (default {DEFAULT_BASE})")
    for name in SCOPE_KEYS:
        parser.add_argument("--" + name)
    parser.add_argument("--input", help="read a saved context DTO from this JSON file instead of the portal")
    args = parser.parse_args(argv)
    try:
        explicit = {name: getattr(args, name) for name in SCOPE_KEYS}
        if args.url:
            if args.base or any(explicit.values()):
                raise ExportError("give either --url or --repo/--worktree/--product (with optional --base)")
            origin, scope = parse_scoped_url(args.url)
        else:
            if not all(explicit.values()):
                raise ExportError("give --url, or all of --repo, --worktree and --product")
            origin = local_origin(args.base or os.environ.get("CONTEXTURE_URL") or DEFAULT_BASE)
            scope = check_scope(explicit)
        token = os.environ.get("CONTEXTURE_TOKEN")
        if args.input:
            try:
                payload = parse_payload(Path(args.input).read_bytes())
            except OSError as error:
                raise ExportError(f"could not read {args.input}: {error.strerror}") from None
        else:
            payload = fetch_context(origin, scope, token)
        out = write_export(build(payload, origin, scope), args.out, token)
    except ExportError as error:
        print(f"context_site: {error}", file=sys.stderr)
        return 1
    print(f"Private export of {len(payload['records'])} records written to {out}\n"
          f"  Markdown  {out / 'markdown' / 'index.md'}\n"
          f"  HTML      {out / 'site' / 'index.html'}\n"
          f"  JSON      {out / 'context.json'}\n"
          "Internal only: this is not a customer publication.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
