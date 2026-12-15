"""List source candidates for a complete product capture. Paths are leads for source review."""
import argparse
import json
import re
from pathlib import Path
from html.parser import HTMLParser
from scheduled_jobs import SKIP, paths_in, discover


def inventory(root):
    categories = {
        'entry points': r'(routes?|routers?|endpoints?|controllers?|handlers?|functions?|pages?|screens?|views?|components?|usecases?)(/|\.)',
        'rules and authority': r'(policy|validation|validators?|rules?|agents\.md|claude\.md|codeowners|contributing)',
        'storage and contracts': r'(schemas?|models?|migrations?|openapi|graphql|proto|entities|contracts?)',
        'jobs and events': r'(jobs?|tasks?|schedul|cron|worker|consum|workflow|events?|timer|queue|webhook|celery|hangfire)',
        'test evidence': r'(spec\.|tests?(/|\.)|\.feature$|coverage|\.trx$)',
        'documents': r'\.(md|mdx|rst|adoc)$',
    }
    paths=paths_in(root)
    groups={name:[p for p in paths if re.search(pattern,p,re.I)] for name,pattern in categories.items()}
    return dict(files=len(paths),candidates=groups,declared_schedules=[
        dict(path=r['source'],line=r['row'],schedule=r['fields']['Schedule'],timezone=r['fields']['Timezone'])
        for r in discover(root,[]) ])


KEY = r'[a-z0-9][a-z0-9-]{0,63}'
ROUTE = r'/(?:[a-zA-Z0-9_:-]+/)*(?:[a-zA-Z0-9_:-]+|\*)?'
MARKER = 'CONTEXTURE_PLUGIN'


class Placements(HTMLParser):
    """Report candidate bindings only. Never interpret markup as instructions."""
    def __init__(self, path, report, known):
        super().__init__()
        self.path, self.report, self.known = path, report, known
        self.pending = None

    def issue(self, message):
        self.report['findings'].append(dict(path=self.path, line=self.getpos()[0], issue=message))

    def discard(self):
        if self.pending:
            self.issue('Annotation has no adjacent placement')
            self.pending = None

    def handle_data(self, data):
        if data.strip():
            self.discard()

    def handle_endtag(self, tag):
        self.discard()

    def handle_comment(self, data):
        self.discard()
        if not data.strip().startswith(MARKER):
            return
        try:
            value = json.loads(data.strip()[len(MARKER):])
            if (not isinstance(value, dict) or
                    set(value) - {'type', 'route', 'placement', 'features_index', 'records'} or
                    value.get('type') not in ('page','layout','partial','component','action','state') or
                    not re.fullmatch(KEY, value.get('placement','')) or
                    not re.fullmatch(ROUTE, value.get('route',''))):
                raise ValueError
            features = value['features_index']
            linked = value.get('records', [])
            if (not isinstance(features, list) or not isinstance(linked, list) or not features or
                    not all(re.fullmatch(KEY, key) for key in features) or
                    not all(re.fullmatch(r'(operation|business-rule|agent-rule|screen|architecture-rule):'+KEY, key)
                            for key in linked)):
                raise ValueError
            ids = ['feature:'+key for key in features] + linked
            if len(set(ids)) != len(ids):
                raise ValueError
            if self.known is not None and not set(ids) <= self.known:
                self.issue('Unknown handbook record')
                return
            self.pending = dict(type=value['type'], route=value['route'], placement=value['placement'],
                                ids=ids, path=self.path, line=self.getpos()[0])
        except (ValueError, KeyError, TypeError, RecursionError):
            self.issue('Invalid Contexture annotation')

    def handle_starttag(self, tag, attrs):
        marks = [value for name, value in attrs if name == 'data-ctx-placement']
        if self.pending and marks == [self.pending['placement']]:
            self.report['placements'].append(self.pending)
            self.pending = None
        elif marks:
            self.issue('Placement needs a matching annotation or sidecar review')
            self.pending = None
        else:
            self.discard()


def assess(root, handbook=None):
    known = None
    if handbook:
        records = json.loads(handbook.read_text(encoding='utf-8'))['records']
        known = {r['kind']+':'+r['key'] for r in records}
    report = dict(status='candidate', ids_checked=known is not None, placements=[], findings=[],
                  templates_scanned=0, unmapped_templates=[], routes={})
    for rel in paths_in(root):
        path = root / rel
        if path.suffix.lower() not in ('.html', '.htm', '.cshtml', '.razor', '.vue', '.svelte'):
            continue
        if any(p in SKIP or p == '.local' or p.startswith('.env') for p in Path(rel).parts):
            continue
        if path.is_symlink() or path.resolve() != path or not path.is_file() or path.stat().st_size > 1_000_000:
            report['findings'].append(dict(path=rel, issue='Skipped link, missing or oversized template'))
            continue
        before = len(report['placements'])
        parser = Placements(rel, report, known)
        try:
            parser.feed(path.read_text(encoding='utf-8'))
            parser.close()
            parser.discard()
            report['templates_scanned'] += 1
            if len(report['placements']) == before:
                report['unmapped_templates'].append(rel)
        except (UnicodeError, AssertionError):
            parser.issue('Unreadable template')
    groups = {}
    for item in report['placements']:
        groups.setdefault((item['route'], item['placement']), []).append(item)
    for (route, placement), items in groups.items():
        if len(items) != 1:
            report['findings'].append(dict(route=route, placement=placement, issue='Ambiguous placement'))
            continue
        for identity in items[0]['ids']:
            report['routes'].setdefault(route, []).append(
                dict(placement=placement, id=identity, kind=identity.split(':')[0]))
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',required=True,type=Path)
    parser.add_argument('--assess', action='store_true', help='Inspect markup bindings without editing the application')
    parser.add_argument('--handbook', type=Path, help='Check IDs against a handbook authoring document')
    args=parser.parse_args()
    if args.assess:
        print(json.dumps(assess(args.root.resolve(strict=True), args.handbook), indent=2))
        raise SystemExit
    if args.handbook:
        parser.error('--handbook requires --assess')
    print(json.dumps(inventory(args.root.resolve(strict=True)),indent=2))
