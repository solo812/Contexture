"""Server-rendered pages and a read API, sharing the Node app's HTTP contract."""
import html
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from authority import inventory
from retirement import current_path
from search import search
from tours import tour


def load(path):
    return json.loads(Path(path).read_text())


config = load("apps/python/runtime.json")
homes = inventory(load("shared/reviewed.json"), load("shared/feed.json"))
templates = {part: Path(f"shared/{part}.html").read_text() for part in ("page", "search", "card", "home")}
assets = {url: Path(url[1:]) for row in homes for url in row["photos"]}
for name in ("market.css", "market.mjs"):
    assets["/shared/"+name] = Path("shared", name)
for name in ("contexture-blade.js", "contexture.css", "contexture-inspect.svg", "contexture-map.json"):
    url = config["inspector"].replace("contexture-blade.js", name)
    assets[url] = Path(url.replace("/__contexture/", "contexture/inspector/python/dev/"))
types = {".jpg": "image/jpeg", ".css": "text/css", ".mjs": "text/javascript", ".js": "text/javascript",
         ".svg": "image/svg+xml", ".json": "application/json"}


def render(name, **values):
    def substitute(match):
        key = match.group(1)
        value = str(values[key])
        # Only already-rendered nested templates may contain markup.
        return value if key in ("cards", "content") else html.escape(value)
    return re.sub(r"{{(\w+)}}", substitute, templates[name])


def present(row):
    event, days = row["openHouse"], row["days"]
    badge = "New listing" if days <= 7 else row["type"]
    detail = "No open house scheduled. Private tours available."
    if event:
        day = "Saturday" if event["date"].endswith("13") else "Sunday"
        badge = "Open "+day
        detail = f"Open house · {day}, June {event['date'][-2:]} · {event['start']}–{event['end']} UTC"
    return dict(row, price=f"${row['price']:,}", area=f"{row['area']:,}",
                age=f"{days} day{'s' if days!=1 else ''} on market", badge=badge, openDetails=detail,
                photo=row["photos"][0], kitchen=row["photos"][1], living=row["photos"][2])


class Market(BaseHTTPRequestHandler):
    def reply(self, status, body, content_type="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type+"; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        path = current_path(url.path)
        query = {k: v[0] for k, v in parse_qs(url.query, keep_blank_values=True).items()}
        if path in assets:
            file = assets[path]
            return self.reply(200, file.read_bytes(), types[file.suffix])
        if path == "/api/listings":
            return self.reply(200, search(homes, query))
        if path == "/":
            view = query.get("view") or ("open" if "open" in query else "saved" if "saved" in query else "")
            title = "Classic listings" if url.path == "/classic" else {
                "open": "Open houses", "saved": "Saved homes"}.get(view, "Homes for sale")
            cards = "".join(render("card", **present(row)) for row in search(homes, query))
            content = render("search", title=title, cards=cards)
        else:
            match = re.fullmatch(r"/(api/listings|homes)/(H[0-9]{3})", path)
            home = match and next((row for row in homes if row["id"] == match[2]), None)
            if not home:
                return self.reply(404, {"message": "Not found."})
            if match[1] == "api/listings":
                return self.reply(200, home)
            content = render("home", **present(home))
        page = render("page", app="python", content=content, **config)
        self.reply(200, page.encode(), "text/html")

    def do_POST(self):
        if urlsplit(self.path).path != "/api/tours":
            return self.reply(404, {"message": "Not found."})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"message": "Use JSON."})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 <= size <= 1024:
                return self.reply(413, {"message": "Request too large."})
            request = json.loads(self.rfile.read(size))
        except (ValueError, UnicodeError):
            return self.reply(400, {"message": "Request unavailable."})
        status, message = tour(homes, request)
        self.reply(status, {"message": message})


if __name__ == "__main__":
    ThreadingHTTPServer((os.getenv("HOST", "127.0.0.1"), int(os.getenv("PORT", "24981"))), Market).serve_forever()
