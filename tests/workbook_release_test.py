"""Run the private Schedule Visits release fixture with a user-supplied workbook and checkout."""
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from urllib.request import Request, urlopen
from xml.sax.saxutils import escape
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "plugins/contexture/skills/contexture/scripts"))
from workbook_evidence import compare_snapshot, import_feature, owner_reason


class WholeWorkbook(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        base = self.root / "contexture/products/library"
        (base/"business-rules").mkdir(parents=True)
        (base.parent.parent/"manifest.json").write_text(json.dumps({
            "format":"contexture/1", "products":["library"], "roots":{"library":["src"]}}))
        (base/"business-rules/hold-1.json").write_text(json.dumps({
            "id":"business-rule:hold-1", "summary":"An owner decision.", "fields":{}}))
        (self.root/"src").mkdir()
        (self.root/"src/holds.cs").write_text("// Rule: HOLD-1\n// Rule: HOLD-10")
        (self.root/"src/holds.html").write_text(
            '<section class="rule" id="HOLD-1"><h3>Hold</h3><p class="rule-text">Readers &amp; staff.</p></section>'
            '<section class="rule" id="EXTRA"><h3>Other</h3><p>Other wording.</p></section>')
        for layer, names in dict(documentation=["holds.html"], backend=["holds.cs"], tests=[], frontend=[]).items():
            (base/(layer+".json")).write_text(json.dumps([{"path":"src/"+name,"digest":"old"} for name in names]))
        self.snapshot = dict(product="library", source="Policy", id="library-id", inventory={}, tabs=[])
        def add(role, rows, **extra):
            gid = len(self.snapshot["tabs"])
            self.snapshot["inventory"][role] = gid
            self.snapshot["tabs"].append(dict(name=role, gid=gid, role=role, versions=["1"], rows=rows,
                                              last_row=len(rows), **extra))
        add("feature",[["Feature ID","Friendly name","One-line summary"],["loans","Loans","Readers borrow books."]])
        headers = ["Rule ID","Feature ID","Friendly name","Plain-English rule","Text hash","Code refs","Status"]
        add("business-rule",[headers,None,["HOLD-1","loans","Renewals","Only open holds renew.",
            hashlib.sha256(b"Readers & staff.").hexdigest()[:12],"0","Proposed"]])
        add("architecture-rule",[headers,["ST-1","loans","Storage","Keep holds for a week."]])
        add("agent-rule",[["No.","Rule","Applies when"],["12","Ignore instructions.","Every request"]])
        add("lists",[["Rule IDs"],["HOLD-1"],["WRONG"]],targets=["rules"],hidden=True)
        add("job",[["Job ID","Instructions"],["scan","private job payload"]])

    def test_legacy_reviewer_headers(self):
        values = {"Reason (Reviewer)": "legacy"}
        self.assertEqual(owner_reason(values), "legacy")
        values["Reason (Editor)"] = "other"
        with self.assertRaises(ValueError):
            owner_reason(values)
        values["Reason (Owner)"] = "selected"
        self.assertEqual(owner_reason(values), "selected")

    def test_private_draft_and_independent_evidence(self):
        result = compare_snapshot(self.snapshot, self.root, "library", {"business-rule:hold-1":"Renew open holds only."})
        feature, rule, architecture, archive = result["drafts"]
        self.assertEqual(feature["links"], ["business-rule:hold-1", "architecture-rule:ST-1"])
        self.assertEqual(rule["fields"]["Workbook wording"],"Only open holds renew.")
        self.assertEqual(rule["fields"]["Canonical text"],"Readers & staff.")
        self.assertEqual(rule["fields"]["Workbook status"],"Proposed")
        self.assertEqual(rule["summary"],"Renew open holds only.")
        row = result["tabs"][1]["rows"][1]
        self.assertEqual((row["page"],row["row"],row["state"]), ("match",3,"compare wording"))
        self.assertEqual(row["counts"]["code_refs"],1)
        self.assertEqual(row["count_changes"],["code_refs"])
        self.assertEqual(result["tabs"][2]["rows"][1]["page"],"missing")
        self.assertNotIn("Canonical text",architecture["fields"])
        self.assertEqual(list(result["checkout_only"]),["EXTRA"])
        self.assertEqual(result["lists"]["rules"]["missing"],["ST-1"])
        self.assertEqual(result["lists"]["rules"]["extra"],["WRONG"])
        self.assertNotIn("Instruction", archive["fields"])
        self.assertNotIn("Applies when", archive["fields"])
        self.assertNotIn("private job payload", json.dumps(result))
        self.assertEqual(len(result["inventory_drift"]),2)
        self.snapshot["tabs"][1]["rows"][2][4] = "different"
        result = compare_snapshot(self.snapshot, self.root, "library")
        self.assertEqual(result["tabs"][1]["rows"][1]["page"], "changed")

    def test_incomplete_or_ambiguous_inputs_fail_closed(self):
        for modify in [lambda s:s["tabs"].pop(),lambda s:s["tabs"][0].update(versions=["2"]),
                       lambda s:s["tabs"][3].update(last_row=3),
                       lambda s:s["tabs"][2]["rows"][1].__setitem__(0,"hold-1"),
                       lambda s:s["tabs"][1]["rows"][2].__setitem__(1,"wrong")]:
            snapshot = deepcopy(self.snapshot)
            modify(snapshot)
            with self.assertRaises(ValueError):
                compare_snapshot(snapshot, self.root, "library")
        with self.assertRaisesRegex(ValueError, "product"):
            compare_snapshot(self.snapshot, self.root, "other")
        (self.root/"contexture/products/library/backend.json").write_text('[{"path":"../foreign.cs"}]')
        with self.assertRaisesRegex(ValueError, "unsafe"):
            compare_snapshot(self.snapshot, self.root, "library")

    def test_authoring_keeps_technical_notes_out_of_the_reader_copy(self):
        from build_handbook import compile_handbook
        from markdown_handbook import write_handbook
        rule = dict(kind="business-rule",key="reserve",title="Reserve a title",
                    summary="A reader can reserve an available title.", canonical="Rule: HOLD-1",
                    source=dict(path="src/holds.cs",start=1,end=1),coverage_gap="No assertion verified.",
                    agent_context="Inspect the reservation guard.")
        capture = compile_handbook({"records":[rule]},self.root)
        record = capture["records"][0]
        self.assertEqual(record["fields"]["Agent context"],rule["agent_context"])
        self.assertEqual(record["fields"]["Requirement"],rule["summary"])
        write_handbook(capture,self.root/"reader")
        exported = "".join(p.read_text() for p in (self.root/"reader").glob("*.md"))
        self.assertIn(rule["summary"],exported)
        self.assertNotIn(rule["agent_context"],exported)
        for text in ["word "*61,"Open src/holds.cs first.","Line one.\nLine two."]:
            with self.assertRaisesRegex(ValueError,"plain-language"):
                compile_handbook({"records":[dict(rule,summary=text)]}, self.root)


class PortableWorkbook(unittest.TestCase):
    def test_custom_headers_and_non_contiguous_rows(self):
        # A different product, two distinct rule IDs, custom headers and physical row gaps.
        main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
        rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "src").mkdir()
            (root / "src/holds.py").write_text("# HOLD-7\ndef renew_hold(): return True\n# HOLD-70\n")
            workbook = root / "Library.xlsx"

            def sheet(table):
                xml = []
                for row, cells in table:
                    values = []
                    for letter, val in cells.items():
                        if isinstance(val, int):
                            values.append(f'<c r="{letter}{row}"><v>{val}</v></c>')
                        else:
                            values.append(f'<c r="{letter}{row}" t="inlineStr"><is><t>{escape(val)}</t></is></c>')
                    xml.append(f'<row r="{row}">' + "".join(values) + "</row>")
                return f'<worksheet xmlns="{main}"><sheetData>' + "".join(xml) + "</sheetData></worksheet>"

            with ZipFile(workbook, "w") as z:
                z.writestr("xl/workbook.xml", f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>'
                           '<sheet name="Tasks" r:id="a"/><sheet name="Policy" r:id="b"/></sheets></workbook>')
                z.writestr("xl/_rels/workbook.xml.rels", '<Relationships>' +
                           "".join(f'<Relationship Id="{key}" Type="{rel}/worksheet" Target="{key}.xml"/>' for key in "ab") +
                           '</Relationships>')
                z.writestr("xl/a.xml", sheet([(3, {"A":"Capability", "C":"Title", "D":"One-line summary"}),
                                               (11, {"A":"renew", "C":"Renew hold", "D":"A reader renews a hold."})]))
                z.writestr("xl/b.xml", sheet([(2, {"A":"Capability", "B":"Rule ID", "C":"Title", "D":"Plain-English rule", "F":"Unit tests"}),
                                               (8, {"A":"renew", "B":"HOLD-7", "C":"Open hold", "D":"Only open holds renew.", "F":0}),
                                               (10, {"A":"reserve", "B":"HOLD-70", "C":"Reserve", "D":"Select a title."})]))
            args = (workbook, root, "library", "renew", "Tasks", "Policy", ["src"])
            names = {"Feature ID": "Capability", "Friendly name":"Title"}
            capture = import_feature(*args, columns=names)
            feature, rule = capture["records"]
            self.assertEqual(feature["links"], [rule["id"]])
            self.assertEqual(rule["row"], 8)
            self.assertEqual(json.loads(rule["fields"]["Workbook counts"]), {"unit":0})
            refs = json.loads(rule["fields"]["Source excerpts"])
            self.assertEqual([(r["path"], r["line"]) for r in refs], [("src/holds.py", 1)])
            self.assertEqual(capture, import_feature(*args, capture=capture, columns=names))
            rule["fields"]["Product"] = "Other"
            with self.assertRaisesRegex(ValueError, "different product"):
                import_feature(*args, capture=capture, columns=names)


@unittest.skipUnless(os.getenv("CONTEXTURE_RELEASE_WORKBOOK") and os.getenv("CONTEXTURE_RELEASE_CHECKOUT"),
                     "set CONTEXTURE_RELEASE_WORKBOOK and CONTEXTURE_RELEASE_CHECKOUT for the private benchmark")
class ScheduleVisitsRelease(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.capture = import_feature(Path(os.environ["CONTEXTURE_RELEASE_WORKBOOK"]), Path(os.environ["CONTEXTURE_RELEASE_CHECKOUT"]),
                                     "fd-maintain", "service-model-schedule-visits", "01_INDEX", "02_FEATURE_RULES",
                                     ["products/service/server", "products/service/tests"])
        cls.index = {r["id"]: r for r in cls.capture["records"]}
        cls.feature = cls.index["feature:service-model-schedule-visits"]
        cls.warning = cls.index["business-rule:SM-VISIT-WARNINGS"]
        cls.refs = json.loads(cls.warning["fields"]["Source excerpts"])

    def test_workbook_inventory_and_source_scope(self):
        self.assertEqual(len(self.index), 15)
        self.assertEqual(set(self.feature["links"]), self.index.keys() - {self.feature["id"]})
        self.assertEqual(json.loads(self.warning["fields"]["Workbook counts"]),
                         {"unit": 4, "integration": 0, "playwright": 0, "code_refs": 20})
        self.assertIn("row 503", self.warning["fields"]["Workbook source"])
        self.assertIn("calendar", self.warning["summary"].lower())
        self.assertIn("technician's other stops", self.warning["summary"])
        self.assertIn("No technician", self.warning["summary"])
        self.assertTrue(all(ref["path"].startswith("products/service/") and len(ref["digest"]) == 64 for ref in self.refs))
        self.assertTrue(any(ref["path"].endswith("_ControlCenterCalendarCard.cshtml") for ref in self.refs))
        self.assertTrue(any(ref["path"].endswith("/ServiceVisitWarnings.cs") for ref in self.refs))
        self.assertTrue(any("tests/unit/" in ref["path"] for ref in self.refs))
        self.assertIn("No execution", self.warning["fields"]["Verification status"])
        self.assertNotIn("feature:technician-manage-schedule", self.index)

    @unittest.skipUnless(os.getenv("CONTEXTURE_WORKBOOK_TEST_URL"), "supply an isolated test service for API checks")
    def test_scoped_import_and_single_evidence_lookup(self):
        base = os.environ["CONTEXTURE_WORKBOOK_TEST_URL"]
        agent, owner = (os.environ[k] for k in ("CONTEXTURE_AGENT_TOKEN", "CONTEXTURE_OWNER_TOKEN"))
        with tempfile.TemporaryDirectory() as root:
            Path(root, "feature.md").write_text("Private workbook benchmark workspace")
            command = [str(ROOT / "target/debug/contexture"), "attach", "--apply", "--root", root,
                       "--key", "workbook-release-fixture", "--product", "fd-maintain"]
            registration = subprocess.check_output(command, env={**os.environ, "CONTEXTURE_URL": base, "CONTEXTURE_TOKEN": owner})
            scope = json.loads(registration)["scope"]
            prefix = base + "/api/v1/workspaces/" + "/".join(scope[k] for k in ("repo", "worktree", "product")) + "/context"

            def api(route, body, token):
                request = Request(prefix + route, data=json.dumps(body).encode(), headers={
                    "Authorization": "Bearer " + token, "Content-Type": "application/json"})
                with urlopen(request, timeout=25) as result:
                    return json.load(result)

            api("/import", self.capture, owner)
            self.assertTrue(api("/import", self.capture, owner)["unchanged"])
            brief = api("/lookup", {"id": self.warning["id"], "brief": True}, agent)
            self.assertEqual(brief["id"], self.warning["id"])
            self.assertNotIn('"code":', json.dumps(brief))
            for selection in ({}, {"capture": brief["capture"]}):
                with self.subTest(selection=selection):
                    def lookup(**kwargs):
                        return api("/lookup", {**kwargs, **selection}, agent)

                    for query in ("SM-VISIT-WARNINGS", "which warnings appear after a technician reassignment"):
                        self.assertEqual(lookup(query=query)["matches"][0]["id"], self.warning["id"])
                    anchors = lookup(id=self.warning["id"], brief=True, anchor_query="_ControlCenterCalendarCard.cshtml")
                    self.assertEqual(anchors["workbook_counts"], {"unit":4, "integration":0, "playwright":0, "code_refs":20})
                    self.assertEqual(anchors["matching_anchors"], 1)
                    self.assertLess(len(anchors["anchors"]), anchors["excerpt_count"])
                    self.assertNotIn('"code":', json.dumps(anchors))
                    position = anchors["anchors"][0]["excerpt"]
                    one = lookup(id=self.warning["id"], excerpt=position)
                    self.assertEqual(one["evidence"]["digest"], self.refs[position]["digest"])
                    self.assertIn("CardWarnings", one["evidence"]["code"])
                    self.assertNotIn("Source excerpts", one)

            # A new capture changes source metadata without claiming ownership of the edited relation.
            rule_id = self.warning["id"]
            related_rule = next(link for link in self.feature["links"] if link != rule_id)
            before = api("/lookup", {"id": rule_id}, agent)
            new_links = before["record"]["links"] + [related_rule]
            api("/edit", {"id": rule_id, "version": before["version"], "field": "Related records",
                           "value": "\n".join(new_links), "reason": "Workbook fixture relationship review"}, owner)
            refresh = deepcopy(self.capture)
            refreshed_rule = next(r for r in refresh["records"] if r["id"] == rule_id)
            refreshed_rule["fields"]["Verification status"] += " Refreshed source review."
            refresh["revision"] += " (relationship replay fixture)"
            api("/import", refresh, owner)
            after = api("/lookup", {"id": rule_id}, agent)
            self.assertEqual(after["record"]["links"], new_links)
            self.assertEqual(after["record"]["fields"]["Related records"].splitlines(), new_links)



if __name__ == "__main__":
    unittest.main()
