#!/usr/bin/env python3
"""Regression tests for tools/context_site.py and tools/contexture-blade.js.

Synthetic data only. The one network use is a throwaway server on 127.0.0.1.
Run: python3 tests/context_site_test.py
"""

import hashlib
import importlib.util
import json
import os
import re
import runpy
from io import BytesIO
import shutil
import subprocess
import tempfile
import threading
import unittest
import sys
from unittest.mock import patch
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1] / "tools"
spec = importlib.util.spec_from_file_location("context_site", TOOLS / "context_site.py")
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)

ORIGIN = "http://127.0.0.1:4780"
SCOPE = {"repo": "acme", "worktree": "main", "product": "air"}
TOKEN = "t" * 40
BODY = "line one\n```\n</pre><script>alert('field')</script>\n````inner fence\n  indented & kept"
PAYLOAD = {
    "source": "synthetic <b>fixture</b>",
    "revision": "rev-\"1\"",
    "records": [
        {"id": "../../../etc/passwd", "kind": "feature", "key": "..\\..\\evil",
         "title": "<script>alert(1)</script>", "summary": "</style><img src=x onerror=alert(2)>",
         "source": "sheet \"A\" <a href=javascript:alert(5)>", "row": 7,
         "fields": {"Body": BODY, "<img onerror=1>": "javascript:alert(3)", "Count": 3},
         "links": ["rule/1", "missing-<id>", "../../../etc/passwd"], "version": 3,
         "history": [{"note": "<svg onload=1>"}], "editable": ["Body"]},
        {"id": "rule/1", "kind": "business-rule", "key": "BR-1", "title": "[x](javascript:alert(4))",
         "summary": "plain", "source": "s", "row": 1, "fields": {}, "links": [], "version": 1,
         "history": [], "editable": []},
        {"id": "C:\\con\u0000\ud800", "kind": "../weird kind", "key": "", "title": "", "summary": "",
         "source": "", "row": None, "fields": {}, "links": ["rule/1"], "version": 1,
         "history": [], "editable": []},
    ],
}
ALLOWED_TAGS = {"html", "head", "meta", "title", "style", "body", "p", "nav", "a", "h1", "h2", "h3",
                "pre", "dl", "dt", "dd", "ul", "li", "span", "code"}


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tags, self.attrs, self.hrefs, self.text = set(), set(), [], []
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        for name, value in attrs:
            self.attrs.add(name)
            if name == "href":
                self.hrefs.append(value)

    def handle_data(self, data):
        self.text.append(data)


class ExportTest(unittest.TestCase):
    def setUp(self):
        self.temp = Path(tempfile.mkdtemp(prefix="contexture-site-test-")).resolve()
        self.addCleanup(shutil.rmtree, self.temp, True)

    def export(self, name="export", payload=PAYLOAD, token=TOKEN):
        return site.write_export(site.build(payload, ORIGIN, SCOPE), self.temp / name, token)

    def test_paths_stay_inside_the_private_directory(self):
        out = self.export()
        files = [path for path in out.rglob("*") if path.is_file()]
        self.assertEqual(len(files), 5 + 2 * len(PAYLOAD["records"]))
        for path in files:
            self.assertIn(out, path.resolve().parents)
            self.assertRegex(path.name, r"^\.?[a-z0-9][a-z0-9.-]*$")
            self.assertEqual(path.stat().st_mode & 0o077, 0, path)
        self.assertEqual(out.stat().st_mode & 0o077, 0)
        self.assertEqual(sorted(path.name for path in self.temp.iterdir()), ["export"])
        self.assertIn("*", (out / ".gitignore").read_text())

    def test_html_is_inert_and_traversable_offline(self):
        out = self.export()
        pages = sorted((out / "site").rglob("*.html"))
        self.assertEqual(len(pages), 1 + len(PAYLOAD["records"]))
        text = ""
        for path in pages:
            raw = path.read_text()
            page = Page(raw)
            self.assertLessEqual(page.tags, ALLOWED_TAGS, path)
            self.assertFalse({name for name in page.attrs if name.startswith("on") or name in ("src", "srcset", "style")})
            self.assertIn("default-src 'none'", raw)
            self.assertIn("PRIVATE internal engineering context", raw)
            self.assertEqual(raw.count("<style>"), 1)
            for href in page.hrefs:
                if href.startswith("#"):
                    continue
                if href.startswith(ORIGIN):
                    self.assertTrue(href.startswith(ORIGIN + "/#guide?repo=acme&worktree=main&product=air"), href)
                    continue
                self.assertNotRegex(href, r"^[a-zA-Z][a-zA-Z0-9+.-]*:")
                target = (path.parent / href).resolve()
                self.assertIn(out / "site", target.parents)
                self.assertTrue(target.is_file(), href)
            text += "".join(page.text)
        # Hostile values survive as visible text, in full.
        for value in ("<script>alert(1)</script>", "</style><img src=x onerror=alert(2)>", BODY,
                      "<img onerror=1>", "javascript:alert(3)", "<svg onload=1>", "missing-<id>",
                      "../../../etc/passwd", "sheet \"A\" <a href=javascript:alert(5)>"):
            self.assertIn(value, text)

    def test_markdown_and_json_keep_full_content_and_links(self):
        out = self.export()
        manifest = json.loads((out / "manifest.json").read_text())
        self.assertIs(manifest["customer_publication"], False)
        self.assertEqual(manifest["audience"], "private-internal")
        self.assertEqual(json.loads((out / "context.json").read_text()), PAYLOAD)
        first, rule = manifest["records"][0], manifest["records"][1]
        self.assertEqual(first["portal"], ORIGIN + "/#guide?repo=acme&worktree=main&product=air"
                         "&section=features&id=..%2F..%2F..%2Fetc%2Fpasswd")
        self.assertIn("section=business-rules&id=rule%2F1", rule["portal"])
        note = (out / first["markdown"]).read_text()
        self.assertIn("`````text\n" + BODY + "\n`````", note)
        self.assertIn(f"]({Path(rule['markdown']).name})", note)
        self.assertIn("(not in this export)", note)
        self.assertIn("sheet \"A\"", note)
        self.assertNotIn("<script>alert(1)</script>\n", note.split("## Fields")[0])
        self.assertIn("## Referenced by", (out / rule["markdown"]).read_text())
        index = (out / "markdown" / "index.md").read_text()
        self.assertIn("not a customer publication", index)
        self.assertIn(r"\[x\](javascript:alert(4))", index)
        for target in re.findall(r"\]\((records/[^)]+)\)", index):
            self.assertTrue((out / "markdown" / target).is_file())

    def test_refuses_to_overwrite(self):
        out = self.export()
        before = (out / "context.json").read_bytes()
        with self.assertRaises(site.ExportError):
            self.export(payload={"records": []})
        self.assertEqual((out / "context.json").read_bytes(), before)
        (self.temp / "empty").mkdir()
        self.export("empty")
        (self.temp / "link").symlink_to(self.temp / "elsewhere")
        for name in ("link", "missing-parent/child", "..", "."):
            with self.assertRaises(site.ExportError):
                self.export(name)
        self.assertFalse((self.temp / "elsewhere").exists())
        self.assertFalse([path for path in self.temp.iterdir() if path.name.startswith(".contexture-export-")])

    def test_refuses_unsafe_paths_and_leaked_tokens(self):
        for relative in ("../x", "/abs", "a/../../x", "a\\b", "A.md", ""):
            with self.assertRaises(site.ExportError, msg=relative):
                site.write_export({relative: "x"}, self.temp / "unsafe")
        leaky = {"records": [{"id": "a", "kind": "note", "fields": {"Body": "see " + TOKEN}}]}
        with self.assertRaises(site.ExportError):
            self.export("leak", leaky)
        self.assertEqual(list(self.temp.iterdir()), [])

    def test_only_scoped_loopback_portals(self):
        origin, scope = site.parse_scoped_url(ORIGIN + "/#guide?repo=acme&worktree=main&product=air&section=features&id=x")
        self.assertEqual((origin, scope), (ORIGIN, SCOPE))
        self.assertEqual(site.local_origin("http://[::1]:4780/"), "http://[::1]:4780")
        for url in ("https://contexture.example.com/#guide?repo=acme&worktree=main&product=air",
                    "http://127.0.0.1@evil.example/#guide?repo=acme&worktree=main&product=air",
                    "http://user:pw@127.0.0.1:4780/#guide?repo=acme&worktree=main&product=air",
                    "http://127.0.0.1:4780/?token=abc#guide?repo=acme&worktree=main&product=air",
                    "http://127.0.0.1:4780/#guide?repo=acme&worktree=main&product=air&access_token=abc",
                    "http://127.0.0.1:4780/#guide?repo=../x&worktree=main&product=air",
                    "http://127.0.0.1:4780/#guide?repo=acme&worktree=main",
                    "file:///etc/passwd", "http://127.0.0.1:4780/other/path"):
            with self.assertRaises(site.ExportError, msg=url):
                site.parse_scoped_url(url)

    def test_fetch_sends_the_token_in_a_header_only(self):
        seen = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append((self.path, self.headers.get("Authorization")))
                if "/redirect/" in self.path:
                    self.send_response(302)
                    self.send_header("Location", "/api/v1/workspaces/acme/main/air/context")
                    self.end_headers()
                    return
                body = json.dumps(PAYLOAD).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        origin = f"http://127.0.0.1:{server.server_port}"
        self.assertEqual(site.fetch_context(origin, SCOPE, TOKEN), PAYLOAD)
        self.assertEqual(seen, [("/api/v1/workspaces/acme/main/air/context", "Bearer " + TOKEN)])
        with self.assertRaises(site.ExportError) as refused:
            site.fetch_context(origin, {**SCOPE, "repo": "redirect"}, TOKEN)
        self.assertNotIn(TOKEN, str(refused.exception))
        self.assertEqual(len(seen), 2)
        with self.assertRaises(site.ExportError):
            site.fetch_context(origin, SCOPE, "short")

    def test_cli_rebuilds_from_a_saved_payload_without_a_token(self):
        saved = self.temp / "saved.json"
        saved.write_text(json.dumps(PAYLOAD))
        env = {key: value for key, value in os.environ.items() if key != "CONTEXTURE_TOKEN"}
        command = ["python3", str(TOOLS / "context_site.py"), "--input", str(saved), "--out", str(self.temp / "cli")]
        scoped = [*command, "--repo", "acme", "--worktree", "main", "--product", "air"]
        done = subprocess.run(scoped, env=env, text=True, capture_output=True, timeout=30)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("not a customer publication", done.stdout)
        self.assertTrue((self.temp / "cli" / "site" / "index.html").is_file())
        again = subprocess.run(scoped, env=env, text=True, capture_output=True, timeout=30)
        self.assertEqual(again.returncode, 1)
        self.assertIn("refusing to overwrite", again.stderr)
        remote = subprocess.run([*command, "--url", "https://example.com/#guide?repo=a&worktree=b&product=c"],
                                env=env, text=True, capture_output=True, timeout=30)
        self.assertEqual(remote.returncode, 1)
        self.assertIn("loopback", remote.stderr)


BLADE_CHECK = r"""
const assert = require('assert');
const blade = require(process.argv[1]);
const config = blade.normalizeConfig({
  portal: 'http://127.0.0.1:4780', repo: 'acme', worktree: 'main', product: 'air',
  routes: { '/orders/:id': [{ id: 'rule/1 <b>', kind: 'business-rule', title: '<img onerror=1>' }],
            '/orders/new': [{ id: 'f1', kind: 'feature' }], '/admin/*': [{ id: 'a1', section: 'architecture-rules' }] },
});
assert.strictEqual(blade.recordUrl(config, config.routes['/orders/:id'][0]),
  'http://127.0.0.1:4780/#guide?repo=acme&worktree=main&product=air&section=business-rules&id=rule%2F1+%3Cb%3E');
assert.strictEqual(blade.recordUrl(config), 'http://127.0.0.1:4780/#guide?repo=acme&worktree=main&product=air');
assert.deepStrictEqual(blade.matchRoute(config.routes, '/orders/new?x=1#y').patterns, ['/orders/new']);
assert.deepStrictEqual(blade.matchRoute(config.routes, '/orders/42/').patterns, ['/orders/:id']);
assert.deepStrictEqual(blade.matchRoute(config.routes, '/admin/users/7').entries.map(e => e.id), ['a1']);
assert.deepStrictEqual(blade.matchRoute(config.routes, '/elsewhere').entries, []);
const base = { portal: 'http://localhost:4780', repo: 'acme', worktree: 'main', product: 'air' };
for (const bad of [
  { ...base, portal: 'https://contexture.example.com' },
  { ...base, portal: 'http://127.0.0.1@evil.example' },
  { ...base, portal: 'http://127.0.0.1:4780/?token=abc' },
  { ...base, portal: 'javascript:alert(1)' },
  { ...base, repo: '../x' },
  { ...base, token: 'abc' },
  { ...base, routes: { '/a': [{ id: 'x', kind: 'feature', accessToken: 'abc' }] } },
  { ...base, routes: { '/a': [{ id: 'x', kind: 'feature', product: 'other' }] } },
  { ...base, routes: { '/a': [{ id: 'x', kind: '<script>' }] } },
  { ...base, routes: { '/a': [{ id: '' , kind: 'feature' }] } },
]) assert.throws(() => blade.normalizeConfig(bad), /Contexture blade/, JSON.stringify(bad));
assert.strictEqual(blade.isLoopbackHost('localhost.evil.example'), false);
"""


class DesktopLauncherTest(unittest.TestCase):
    def test_launches_only_the_selected_product_or_a_choice(self):
        def launch(products, selected=None):
            scopes = [{"scope": {**SCOPE, "product": key}} for key in products]
            replies = [BytesIO(json.dumps({"workspaces": scopes}).encode())]
            settings = {"CONTEXTURE_PORT": "4780"}
            if selected:
                settings["CONTEXTURE_PRODUCT"] = selected
            with patch.dict(os.environ, settings, clear=True), patch("urllib.request.urlopen", side_effect=replies), \
                    patch("webbrowser.open") as opened:
                runpy.run_path(str(TOOLS / "open_contexture.py"))
                opened.assert_called_once()
                url = opened.call_args.args[0]
                self.assertNotIn(TOKEN, url)
                return url

        self.assertEqual(launch(["air", "travel"]), ORIGIN + "/")
        expected = ORIGIN + "/#atlas?repo=acme&worktree=main&product=air&section=operations"
        self.assertEqual(launch(["air"]), expected)
        self.assertEqual(launch(["travel", "air"], "air"), expected)
        with self.assertRaises(SystemExit):
            launch(["air"], "unknown")


class ManagedInstructionsTest(unittest.TestCase):
    def test_product_selection_and_reviewed_guidance(self):
        spec = importlib.util.spec_from_file_location("instructions", TOOLS / "context_instructions.py")
        instructions = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"context_site": site}):
            spec.loader.exec_module(instructions)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            (root / "contexture").mkdir()
            (root / "contexture/manifest.json").write_text(json.dumps({
                "repo": "acme", "format": "contexture/1", "products": ["air", "travel"],
                "roots": {"air": ["air"], "travel": ["travel"]}}))
            tree = "local-" + hashlib.sha256(os.fsencode(root)).hexdigest()[:24]
            url = ORIGIN + "/#guide?repo=acme&worktree=" + tree + "&product=travel"
            def rule(status):
                return {"kind": "agent-rule", "fields": {"Origin": "Explicit agent instruction",
                        "Applies when": "Every request", "Status": status}, "summary": status + " instruction"}
            data = {"records": [rule(s) for s in ("Active", "Draft · Approved", "Pending review", "Retired")]}
            args = ["instructions", "--root", str(root), "--url", url]
            with patch.object(instructions, "fetch_context", return_value=data) as read, patch("builtins.print"):
                with patch.object(sys, "argv", args):
                    instructions.main()
                target = root / "AGENTS.md"
                self.assertFalse(target.exists())
                with patch.object(sys, "argv", args + ["--apply"]):
                    instructions.main()
                self.assertEqual(read.call_args.args[1]["product"], "travel")
                self.assertIn("Active instruction", target.read_text())
                self.assertNotRegex(target.read_text(), "Draft|Pending review|Retired")
                with patch.object(sys, "argv", args[:-1] + [url.replace("travel", "another")]):
                    with self.assertRaises(SystemExit):
                        instructions.main()
                self.assertEqual(read.call_count, 2)


class BladeTest(unittest.TestCase):
    source = (TOOLS / "contexture-blade.js").read_text()

    def test_only_configured_usage_can_post_and_store_session_keys(self):
        code = re.sub(r"/\*.*?\*/", "", self.source, flags=re.S)
        for sink in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval(", "Function(",
                     "localStorage", "postMessage", "XMLHttpRequest", "iframe"):
            self.assertNotIn(sink, code)
        self.assertEqual(code.count("cookie"), 2)
        self.assertIn("doc.cookie.split('; ').find(c=>c.startsWith(preference))", code)
        self.assertIn("doc.cookie = preference + [Number(enabled),x,y].join(',')", code)
        # The development map and optional usage reporter have distinct boundaries.
        start = code.index("function watchUsage(config, usage)")
        end = code.index("function selection(", start)
        usage = code[start:end]
        inspector = code[:start] + code[end:]
        self.assertNotIn("sessionStorage", inspector)
        self.assertEqual(inspector.count("fetch("), 1)
        self.assertIn("root.fetch(mapUrl.href, { credentials: 'omit'", inspector)
        self.assertIn("if (!usage || config.workspace === 'unknown' || !root.fetch) return null", usage)
        self.assertIn("config.portal+'/api/v1/usage/'", usage)
        self.assertEqual(usage.count("fetch("), 1)
        self.assertIn("root.fetch(address,{method:'POST',mode:'no-cors',credentials:'omit'", usage)
        self.assertIn("JSON.stringify({format:'contexture-usage/1',index:index.digest,items})", usage)
        self.assertEqual(usage.count("sessionStorage"), 4)
        self.assertIn("sessionStorage.setItem(memory,JSON.stringify([...told].slice(-500)))", usage)
        self.assertIn("sessionStorage.setItem(resting,String(Date.now()+600000))", usage)
        self.assertNotIn("/context/feedback", code)
        self.assertIn("credentials: 'omit'", code)
        self.assertIn("noopener noreferrer", code)
        self.assertIn("if (!isLoopbackHost(loc.hostname)) return null", code)
        self.assertIn("if (!config.origins.includes(loc.origin)) return null", code)
        self.assertIn("mapUrl.origin !== root.location.origin", code)
        self.assertIn("redirect: 'error'", code)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_scoped_links_and_refusals(self):
        done = subprocess.run(["node", "-e", BLADE_CHECK, str(TOOLS / "contexture-blade.js")],
                              text=True, capture_output=True, timeout=30)
        self.assertEqual(done.returncode, 0, done.stderr)


if __name__ == "__main__":
    unittest.main()
