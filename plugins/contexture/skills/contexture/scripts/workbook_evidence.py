"""Compare a complete workbook snapshot or capture one feature from an XLSX file."""
import argparse
import hashlib
import json
import re
import os
import sys
from html import unescape
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

from capture_coverage import reconcile
from scheduled_jobs import SKIP, paths_in
from workbook_tables import Workbook

TEXT_SUFFIXES = set(".cs .cshtml .razor .ts .tsx .js .mjs .jsx .vue .py .go .rs .java .kt .swift .rb .php .html .css .sql .c .cpp .h".split())
COUNT_COLUMNS = {"unit": "Unit tests", "integration": "Integration tests", "playwright": "Playwright tests", "code_refs": "Code refs"}


def rows(sheet, required, columns):
    iterator = sheet.rows()
    for _, cells in iterator:
        headers = {column: columns.get(str(value or "").strip(), str(value or "").strip()) for column, value in cells.items()}
        if required <= set(headers.values()):
            break
    else:
        raise ValueError(f"{sheet.title} needs headers {sorted(required)}")
    for row, cells in iterator:
        yield row, {name: cells.get(column) for column, name in headers.items()}


def inventory(values):
    counts = {}
    for key, column in COUNT_COLUMNS.items():
        value = values.get(column)
        if value is not None:
            if not isinstance(value, (int, float)) or isinstance(value, bool) or value < 0 or int(value) != value:
                raise ValueError(f"invalid count in {column}: {value!r}")
            counts[key] = int(value)
    return counts


def read_source(root, path):
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root):
        return None
    if path.stat().st_size > 2_000_000:
        return None
    raw = path.read_bytes()
    try:
        return raw.decode("utf-8-sig").splitlines(), hashlib.sha256(raw).hexdigest()
    except UnicodeError:
        return None


def reference(root, path, source, line, label, kind):
    lines, digest = source
    start = max(1, line - 1)
    end = min(len(lines), line + 7)
    return dict(path=path.relative_to(root).as_posix(), start=start, end=end, line=line, digest=digest,
                code="\n".join(lines[start-1:end]), kind=kind, title=label)


def find_references(root, source_dirs, keys):
    matches = {key: [] for key in keys}
    if not keys:
        return matches
    pattern = re.compile(r"(?<![\w-])(" + "|".join(re.escape(key) for key in keys) + r")(?![\w-])")
    seen = set()
    for directory in source_dirs:
        directory = (root / directory).resolve()
        if not directory.is_dir() or not directory.is_relative_to(root):
            raise ValueError("source directory must be inside the selected checkout")
        for relative in paths_in(directory):
            path = directory / relative
            if path in seen or path.suffix.lower() not in TEXT_SUFFIXES or any(part in SKIP for part in Path(relative).parts):
                continue
            seen.add(path)
            source = read_source(root, path)
            if not source:
                continue
            for line, text in enumerate(source[0], 1):
                for key in sorted(set(pattern.findall(text))):
                    # A tag identifies an anchor. It cannot prove an assertion, a policy, or a test run.
                    matches[key].append(reference(root, path, source, line, f"{path.name} · line {line}", "reference"))
    return matches


class RuleParagraph(HTMLParser):
    """Read explicitly marked rule wording from the linked documentation section."""

    def __init__(self):
        super().__init__()
        self.active = False
        self.text = []

    def handle_starttag(self, tag, attrs):
        if tag == "p":
            self.active = "rule-text" in dict(attrs).get("class", "").split()

    def handle_endtag(self, tag):
        if tag == "p":
            self.active = False

    def handle_data(self, text):
        if self.active:
            self.text.append(text)


def detail_reference(root, target):
    if not target:
        return None
    link = urlsplit(str(target))
    if link.scheme or link.netloc or not link.fragment:
        return None
    path = root / unquote(link.path)
    source = read_source(root, path)
    if not source:
        return None
    anchor = re.compile(r"""\bid\s*=\s*(["'])""" + re.escape(unquote(link.fragment)) + r"""\1""", re.I)
    for line, text in enumerate(source[0], 1):
        if anchor.search(text):
            ref = reference(root, path, source, line, f"{path.name} · {link.fragment}", "document")
            ref["start"] = line
            for index in range(line - 1, ref["end"]):
                if "</section>" in source[0][index].lower():
                    ref["end"] = index + 1
                    break
            ref["code"] = "\n".join(source[0][line-1:ref["end"]])
            return ref
    return None


def import_feature(workbook_path, root, product, feature, feature_sheet, rule_sheet, source_dirs, capture=None, columns=None):
    header_map = {str(value): key for key, value in (columns or {}).items()}
    workbook = Workbook(workbook_path)
    try:
        features = [(row, data) for row, data in rows(workbook[feature_sheet], {"Feature ID", "Friendly name", "One-line summary"}, header_map)
                    if str(data["Feature ID"]) == feature]
        if len(features) != 1:
            raise ValueError(f"expected one feature row for {feature!r}, found {len(features)}")
        rules = [(row, data) for row, data in rows(workbook[rule_sheet], {"Feature ID", "Rule ID", "Plain-English rule", "Friendly name"}, header_map)
                 if str(data["Feature ID"]) == feature]
    finally:
        workbook.close()
    keys = [str(data["Rule ID"] or "").strip() for _, data in rules]
    if not all(keys) or len(set(keys)) != len(keys):
        raise ValueError("rule IDs must be present and unique within the feature")
    root = root.resolve()
    base_records = (capture or {}).get("records", [])
    if any(r["fields"].get("Workbook binding") not in (None, product) for r in base_records):
        raise ValueError("the base capture contains a different workbook product binding")
    product_key = re.sub(r"[^a-z0-9]", "", product.lower())
    declared = {r["fields"]["Product"] for r in base_records if r["fields"].get("Product")}
    if any(re.sub(r"[^a-z0-9]", "", name.lower()) != product_key for name in declared):
        raise ValueError("the base capture declares a different product")
    removed = {r["key"] for r in base_records if r["kind"] == "business-rule"
               and r["fields"].get("Workbook feature ID") == feature and r["key"] not in keys}
    if removed:
        raise ValueError(f"workbook rules removed; review their disposition: {sorted(removed)}")
    refs = find_references(root, source_dirs, keys)
    digest = hashlib.sha256(workbook_path.read_bytes()).hexdigest()
    records = {item["id"]: item for item in base_records}
    updated = []
    feature_id = "feature:" + feature

    def add(kind, key, sheet, row, data, summary, fields, links):
        identity = f"{kind}:{key}"
        source = f"{workbook_path.name} · {sheet}"
        existing = records.get(identity, {})
        old = existing.get("fields", {})
        workbook_owned = existing.get("source") == source and old.get("Workbook binding") == product
        if workbook_owned:
            existing, old = {}, {}
        if old.get("Workbook sheet") and old["Workbook sheet"] != sheet:
            raise ValueError(f"conflicting product or workbook source on {identity}")
        title = str(data["Friendly name"] or "").strip()
        if not title or not isinstance(summary, str) or not summary.strip():
            raise ValueError(f"{sheet} row {row} lacks title or wording")
        combined_links = list(dict.fromkeys([*existing.get("links", []), *links]))
        fields.update({"Product": old.get("Product", product), "Workbook binding": product, "Workbook feature ID": feature, "Workbook source": f"{source} · row {row}", "Workbook sheet": sheet,
                       "Workbook fingerprint": digest, "Workbook counts": json.dumps(inventory(data)),
                       "Workbook wording": summary, "Workbook audience": str(data.get("Audience") or ""),
                       "Workbook status": str(data.get("Status") or ""), "Workbook tags": str(data.get("Tags") or ""),
                       "Detail link": str(data.get("Detail link") or data.get("Detail HTML") or ""),
                       "Related records": "\n".join(combined_links)})
        fields.setdefault("Verification status", "Workbook inventory and source references. No execution result attached.")
        # Prefer an authored handbook's task wording, diagrams and verified evidence over workbook defaults.
        merged = {"Handbook title": title, "Handbook summary": summary, **old, **fields}
        records[identity] = dict(id=identity, kind=kind, key=key, title=existing.get("title", title),
                                 summary=existing.get("summary", summary), source=existing.get("source", source),
                                 row=existing.get("row", row), fields=merged, links=combined_links,
                                 title_field="Handbook title", summary_field="Handbook summary",
                                 editable=list(dict.fromkeys([*existing.get("editable", []), "Handbook title", "Handbook summary", "Related records"]
                                                            + (["Requirement"] if kind == "business-rule" else []))))

        updated.append(records[identity])

    row, data = features[0]
    add("feature", feature, feature_sheet, row, data, data["One-line summary"], {}, ["business-rule:" + k for k in keys])
    for (row, data), key in zip(rules, keys):
        wording = data["Plain-English rule"]
        anchors = refs[key]
        detail = detail_reference(root, data.get("Detail link"))
        if detail:
            anchors = [detail, *anchors]
        existing = records.get("business-rule:" + key, {}).get("fields", {})
        if records.get("business-rule:" + key, {}).get("source") == f"{workbook_path.name} · {rule_sheet}":
            existing = {}
        original = json.loads(existing.get("Source excerpts", "[]"))
        original = [ref for ref in original if ref.get("origin") != "workbook-cross-reference"]
        for ref in anchors:
            ref["origin"] = "workbook-cross-reference"
        fields = {"Requirement": existing.get("Requirement", wording), "Canonical text": existing.get("Canonical text", wording),
                  "Canonical source": existing.get("Canonical source", f"{workbook_path.name} · {rule_sheet} · row {row}"),
                  "Source excerpts": json.dumps([*original, *anchors], ensure_ascii=False),
                  "Checkout reference count": str(len(refs[key])),
                  "Next verification": "Compare the workbook wording with the linked implementation and assertions. Check runtime results separately."}
        if detail:
            paragraph = RuleParagraph()
            paragraph.feed(detail["code"])
            canonical = " ".join("".join(paragraph.text).split())
            if canonical:
                fields["Checkout rule wording"] = canonical
                if canonical != " ".join(wording.split()):
                    fields["Source reconciliation"] = "The workbook and linked checkout describe this rule in different words. Check applicability and reconcile any differences."
        add("business-rule", key, rule_sheet, row, data, wording, fields, [feature_id])
    # Reuse the checkout compiler's byte-for-byte Git pinning for these same excerpts.
    reconcile(root, updated)
    out = list(records.values())
    fingerprint = hashlib.sha256(json.dumps(out, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return {"source": "Workbook and checkout evidence", "revision": "Source capture " + fingerprint, "records": out}


# An inventory is a review artifact. Never import it as a replacement handbook.
SPEC_ROLES = {"feature": ("Feature ID", "One-line summary"),
              "business-rule": ("Rule ID", "Plain-English rule"),
              "architecture-rule": ("Rule ID", "Plain-English rule"),
              "agent-rule": ("No.", "Rule")}
OTHER_ROLES = {"start", "todo", "idea", "gap", "tag", "note", "work", "design", "lists", "job", "other"}


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def checkout_index(root, product):
    def load(path):
        if path.is_symlink() or path.resolve() != path or not path.is_relative_to(root):
            raise ValueError("unsafe handbook path")
        return json.loads(path.read_text(encoding="utf8"))

    base = root / "contexture"
    manifest = load(base / "manifest.json")
    if manifest["format"] != "contexture/1" or not re.fullmatch("[a-z0-9-]+", product) or product not in manifest["products"]:
        raise ValueError("unknown product")
    scopes = [Path(s) for s in manifest["roots"][product]]
    if not scopes or any(s.is_absolute() or ".." in s.parts for s in scopes):
        raise ValueError("invalid product roots")
    base = base / "products" / product
    saved, pages, anchors, drift = {}, {}, {}, []
    for path in sorted(base.glob("*/*.json")):
        item = load(path)
        identity = item["id"].casefold()
        if identity in saved:
            raise ValueError(f"duplicate handbook identity {identity}")
        saved[identity] = item
    seen = set()
    for layer in ("documentation", "backend", "frontend", "tests"):
        for entry in load(base / (layer + ".json")):
            name = entry["path"]
            rel = Path(name)
            if (rel.is_absolute() or ".." in rel.parts or any(p in SKIP or p.startswith(".") for p in rel.parts)
                    or not any(rel.is_relative_to(s) for s in scopes) or (root / rel).resolve() != root / rel):
                raise ValueError("unsafe or out-of-scope inventory entry")
            if name in seen or rel.suffix not in TEXT_SUFFIXES or re.search(r"(?i)(^|/)(credentials?|secrets?|keyvault)([./]|$)", name):
                continue
            seen.add(name)
            src = read_source(root, root / rel)
            if not src or src[1] != entry["digest"]:
                drift.append({"path": name, "state": "changed" if src else "unreadable"})
            if not src:
                continue
            lines, digest = src
            if rel.suffix == ".html":
                html = "\n".join(lines)
                for match in re.finditer(r'<section class="rule" id="([^"]+)">(.*?)</section>', html, re.S):
                    key, section = match.groups()
                    if key in pages or "</h3>" not in section:
                        raise ValueError(f"duplicate or malformed rule section {key}")
                    body = section.split("</h3>", 1)[1]

                    def plain(value):
                        return " ".join(unescape(re.sub("<[^>]*>", " ", value)).split())

                    pages[key] = dict(path=name, line=html.count("\n", 0, match.start())+1, sha256=digest,
                                      hash=hashlib.sha256(plain(body).encode()).hexdigest()[:12],
                                      wording=plain(body.split('<p class="rule-touches">')[0]))
                continue
            path = "/" + name
            lane = ("playwright" if "/tests/playwright/" in path else
                    "integration" if "/tests/integration/" in path else
                    "unit" if "/tests/" in path or path.endswith((".test.js", ".test.mjs")) else "code_refs")
            for number, line in enumerate(lines, 1):
                for key in re.findall(r"(?://|@\*) Rule:\s*([A-Z0-9][A-Z0-9_-]+)", line):
                    anchors.setdefault(key, []).append(dict(path=name, line=number, sha256=digest, lane=lane))
    return saved, pages, anchors, drift


def owner_reason(values):
    """Prefer the neutral header and accept a single legacy named reviewer."""
    for label in ("Reason (Owner)", "Reason"):
        if label in values:
            return values[label]
    labels = [key for key in values if key.startswith("Reason (") and key.endswith(")")]
    if len(labels) > 1:
        raise ValueError("Ambiguous rationale columns. Specify Reason (Owner).")
    return values[labels[0]] if labels else ""


def compare_snapshot(snapshot, root, product, summaries=None):
    from build_handbook import reader_summary
    summaries = {} if summaries is None else summaries
    if not isinstance(summaries, dict):
        raise ValueError("use a summary object keyed by exact record ID")
    tabs = snapshot["tabs"]
    expected = snapshot["inventory"]
    if (product != snapshot["product"] or not tabs or not snapshot.get("id")
            or len({tab["gid"] for tab in tabs}) != len(tabs)
            or len({tab["name"] for tab in tabs}) != len(tabs)
            or {tab["name"]: tab["gid"] for tab in tabs} != expected):
        raise ValueError("check product and complete workbook inventory including hidden sheets")
    versions = {v for tab in tabs for v in tab["versions"]}
    if len(versions) != 1 or not all(tab["versions"] for tab in tabs) or not all(versions):
        raise ValueError("use one workbook revision for every tab")
    saved, pages, anchors, drift = checkout_index(root.resolve(), product)
    specs, ledger, keys, lists = {}, [], {}, {}
    for tab in tabs:
        role, name, data = tab["role"], tab["name"], tab["rows"]
        header = tab.get("header", 1)
        if (role not in SPEC_ROLES and role not in OTHER_ROLES or not 0 <= header <= len(data)
                or not data or len(data) != tab["last_row"]):
            raise ValueError(f"check role, header and last row of {name}")
        columns = data[header-1] if header else []
        if role == "lists":
            if not columns or len(columns) != len(tab["targets"]) or not all(tab["targets"]):
                raise ValueError("map all lookup columns")
            for target in tab["targets"]:
                lists.setdefault(target, [])
        if role in SPEC_ROLES:
            required = set(SPEC_ROLES[role])
            if role != "agent-rule":
                required.update(("Friendly name", "Feature ID"))
            if any(columns.count(c) != 1 for c in required):
                raise ValueError(f"check required columns of {name}")
        rows = []
        ledger.append(dict(name=name, gid=tab["gid"], role=role, hidden=bool(tab.get("hidden")),
                           fingerprint=fingerprint(data), rows=rows, header=header))
        for n, cells in enumerate(data, 1):
            if not cells or not any(c is not None and c != "" for c in cells):
                continue
            row = dict(row=n, fingerprint=fingerprint(cells))
            rows.append(row)
            if n <= header:
                row["state"] = "header" if n == header else "preface"
                continue
            if role == "lists":
                for col, target in enumerate(tab["targets"]):
                    if col < len(cells) and cells[col]:
                        lists.setdefault(target, []).append(str(cells[col]))
                row["state"] = "lookup"
                continue
            values = {col: str(v).strip() for col, v in zip(columns, cells) if col and v is not None}
            key = values.get(SPEC_ROLES[role][0], "") if role in SPEC_ROLES else str(cells[0] or "")
            identity = f"{role}:{key}".casefold()
            prior = saved.get(identity)
            row["state"] = "id only" if prior else "absent"
            if role == "start":
                row["state"] = "guidance"
                continue
            keys.setdefault(role, set()).add(key)
            row["key"] = key
            if values.get("Status"):
                row["status"] = values["Status"]
            if values.get("Feature ID"):
                row["feature"] = values["Feature ID"]
            for heading, label in (("Rule IDs", "rules"), ("Rule ID", "rules"), ("Tags", "tags"), ("Todo IDs", "todos")):
                if values.get(heading) and not (heading == "Rule ID" and role in ("business-rule", "architecture-rule")):
                    row[label] = [v.strip() for v in re.split("[,;]", values[heading]) if v.strip()]
            if role not in SPEC_ROLES:
                for heading in ("Kind", "Type", "Row type", "Enabled", "Interval", "Provider", "Sync status"):
                    if heading in values:
                        row[heading] = values[heading]
                continue
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,150}", key) or identity in specs:
                raise ValueError(f"missing, invalid or duplicate key on {name} row {n}")
            wording = values.get(SPEC_ROLES[role][1])
            title = "Agent guidance " + key if role == "agent-rule" else values.get("Friendly name")
            if not wording or not title:
                raise ValueError(f"missing wording or title on {name} row {n}")
            if prior:
                old = prior["fields"]
                row["state"] = ("inventory" if prior.get("managed") and prior["summary"].startswith("Source map for ")
                                else "same wording" if wording in (prior["summary"], old.get("Canonical text"),
                                                                   old.get("Requirement"), old.get("Decision"))
                                else "compare wording")
                row["previous_summary"] = prior["summary"]
                row["previous_status"] = old.get("Workbook status")
            record_id = prior["id"] if prior else f"{role}:{key}"
            source = f'{snapshot["source"]} · {name} · row {n}'
            fields = {"Workbook source": source, "Workbook binding": product, "Workbook sheet": name,
                      "Workbook wording": wording, "Workbook status": values.get("Status", ""),
                      "Workbook row fingerprint": row["fingerprint"], "Review status": "Pending review",
                      "Workbook ID": snapshot["id"], "Workbook revision": tab["versions"][0],
                      "Status": "Draft · " + (values.get("Status") or "Pending review")}
            row["id"] = record_id
            if role == "agent-rule":
                # Never supply a trigger or Instruction from an imported row.
                summary = "Archived for review. This entry does not supply active guidance."
                fields.update({"Workbook trigger": values.get("Applies when", ""), "Workbook scope": values.get("Applies to", ""),
                               "Workbook reason": values.get("Why", "")})
            else:
                summary = summaries.get(record_id, wording)
                try:
                    if not isinstance(summary, str) or not summary.strip():
                        raise ValueError("empty summary")
                    reader_summary(summary)
                except ValueError:
                    if record_id in summaries:
                        raise ValueError(f"invalid reader summary for {record_id}")
                    row["needs_summary"] = True
                counts = inventory({c: int(values[c]) for c in COUNT_COLUMNS.values() if values.get(c)})
                detail = values.get("Detail link") or values.get("Detail HTML", "")
                fields.update({"Workbook feature ID": values["Feature ID"], "Workbook counts": json.dumps(counts),
                               "Workbook audience": values.get("Audience", ""), "Workbook tags": values.get("Tags", ""),
                               "Detail link": detail, "Verification status": "Source inventory only. Assertions and test runs are unverified."})
                if role == "feature":
                    row["declared_rules"] = {}
                    for kind, heading in (("business-rule", "Feature rules (02)"), ("architecture-rule", "Architecture rules (03)")):
                        match = re.match(r"(\d+)\s+rules?\b", values.get(heading, ""))
                        if match:
                            row["declared_rules"][kind] = int(match[1])
                    fields.update({"Module": values.get("Module", ""), "Code folder": values.get("Code folder", ""),
                                   "Agent context": f"Trace entry paths for {key}. Check the linked rules against each operation before assigning them."})
                else:
                    page = pages.get(key)
                    expected_hash = values.get("Text hash")
                    row["page"] = ("missing" if not page else "moved" if detail and detail != page["path"]+"#"+key
                                   else "unverified" if not expected_hash else "match" if expected_hash == page["hash"] else "changed")
                    row["workbook_hash"] = expected_hash
                    if page:
                        fields.update({"Checkout rule wording": page["wording"], "Canonical text": page["wording"],
                                       "Canonical source": page["path"]+"#"+key})
                        row["checkout"] = {k: v for k, v in page.items() if k != "wording"}
                    if row["page"] != "match":
                        fields["Source reconciliation"] = f'Rule page {row["page"]}. Check both sources before relying on this entry.'
                    refs = anchors.get(key, [])
                    actual = {k: sum(a["lane"] == k for a in refs) for k in COUNT_COLUMNS}
                    row["counts"] = actual
                    row["count_changes"] = [k for k in counts if counts[k] != actual[k]]
                    fields["Checkout counts"] = json.dumps(actual)
                    fields["Workbook text hash"] = expected_hash or ""
                    fields["Checkout text hash"] = page["hash"] if page else ""
                    if row["count_changes"]:
                        fields["Count differences"] = ", ".join(row["count_changes"])
                    fields.update({"Requirement" if role == "business-rule" else "Decision": summary,
                                   "Workbook rationale": owner_reason(values),
                                   "Checkout references": json.dumps(refs),
                                   "Agent context": f'{key} governs {values["Feature ID"]}. Page check {row["page"]}. '
                                   f'{actual["code_refs"]} code and {len(refs)-actual["code_refs"]} test annotations. '
                                   'Check enforcement and assertions separately. No test run is attached.'})
            fields.update({"Title": title, "Description": summary})
            specs[identity] = dict(id=record_id, kind=role, key=record_id.split(":", 1)[1], title=title, summary=summary,
                                   fields=fields, row=n, source="Repository", links=[], editable=[], title_field="Title",
                                   summary_field="Description", version=1, history=[])
    rule_ids = keys.get("business-rule", set()) | keys.get("architecture-rule", set())
    if len({k.casefold() for k in rule_ids}) != sum(len(keys.get(r, set())) for r in ("business-rule", "architecture-rule")):
        raise ValueError("ambiguous rule ID across rule tabs")
    for record in specs.values():
        if record["kind"] in ("business-rule", "architecture-rule"):
            feature = specs.get("feature:" + record["fields"]["Workbook feature ID"].casefold())
            if not feature:
                raise ValueError(f'orphan rule {record["id"]}')
            record["links"].append(feature["id"])
            feature["links"].append(record["id"])
    for record in specs.values():
        record["fields"]["Related records"] = "\n".join(record["links"])
    if set(summaries) - {r["id"] for r in specs.values() if r["kind"] != "agent-rule"}:
        raise ValueError("unknown summary identity")
    keys["rules"] = rule_ids
    unresolved = []
    for tab in ledger:
        for row in tab["rows"]:
            if "declared_rules" in row:
                links = specs[row["id"].casefold()]["links"]
                for kind, total in row["declared_rules"].items():
                    if sum(link.startswith(kind+":") for link in links) != total:
                        unresolved.append(dict(sheet=tab["name"], row=row["row"], field=kind, expected=total))
            for label, target in (("rules", "rules"), ("todos", "todo"), ("tags", "tag")):
                for key in row.get(label, []):
                    if key not in keys.get(target, set()):
                        unresolved.append(dict(sheet=tab["name"], row=row["row"], field=label, key=key))
            if row.get("feature") and row["feature"] not in keys.get("feature", set()):
                unresolved.append(dict(sheet=tab["name"], row=row["row"], field="feature", key=row["feature"]))
    differences = {}
    for target, ids in lists.items():
        expected_ids = keys.get(target, set())
        differences[target] = dict(missing=sorted(expected_ids-set(ids)), extra=sorted(set(ids)-expected_ids),
                                   duplicates=len(ids)-len(set(ids)), rows=len(ids))
    return dict(product=product, source=snapshot["source"], workbook=snapshot["id"], revision=versions.pop(),
                purpose="Private comparison only. Preserve the existing handbook and decisions.",
                tabs=ledger, drafts=list(specs.values()), lists=differences, unresolved=unresolved, inventory_drift=drift,
                handbook_only=sorted(r["id"] for k, r in saved.items() if k not in specs),
                checkout_only={k: {name: v for name, v in pages[k].items() if name != "wording"}
                               for k in sorted(set(pages)-rule_ids)})


def snapshot_main():
    parser = argparse.ArgumentParser(description="Compare every worksheet with an applied product, without writing to the checkout.")
    parser.add_argument("--product", required=True)
    for name in ("snapshot", "root", "output", "summaries"):
        parser.add_argument("--"+name, type=Path, required=name != "summaries")
    args = parser.parse_args()
    try:
        if args.output.resolve().is_relative_to(args.root.resolve()):
            raise ValueError("choose a private output outside the checkout")
        summaries = json.loads(args.summaries.read_text()) if args.summaries else {}
        result = compare_snapshot(json.loads(args.snapshot.read_text()), args.root, args.product, summaries)
        with open(args.output, "x", encoding="utf8", opener=lambda path, flags: os.open(path, flags, 0o600)) as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
    except (ValueError, TypeError, KeyError, OSError) as error:
        parser.exit(1, f"Workbook comparison failed: {error}\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("product", "feature", "feature-sheet", "rule-sheet"):
        parser.add_argument("--" + name, required=True)
    for name in ("workbook", "root", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--columns", type=Path, help="optional JSON map from canonical header names to workbook headers")
    parser.add_argument("--capture", type=Path, help="existing private capture for this product")
    parser.add_argument("--source-dir", action="append", type=Path, default=[], help="checkout-relative implementation/test directory to scan")
    args = parser.parse_args()
    try:
        base = json.loads(args.capture.read_text()) if args.capture else None
        columns = json.loads(args.columns.read_text()) if args.columns else {}
        result = import_feature(args.workbook, args.root, args.product, args.feature, args.feature_sheet, args.rule_sheet, args.source_dir, base, columns)
        with args.output.open("x") as stream:
            json.dump(result, stream, ensure_ascii=False)
    except (ValueError, KeyError, OSError) as error:
        parser.exit(1, f"Workbook capture failed: {error}\n")


if __name__ == "__main__":
    if any(arg.split("=")[0] == "--snapshot" for arg in sys.argv):
        snapshot_main()
    else:
        main()
