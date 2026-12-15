"""Reconcile handbook records with paths tracked at the selected Git revision."""
import hashlib
import json
import re
import subprocess
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote
from scheduled_jobs import paths_in


def reconcile(root, records, decisions=None):
    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args])

    head = subprocess.run(['git','-C',str(root),'rev-parse','--verify','HEAD'],capture_output=True,text=True)
    revision=head.stdout.strip() if head.returncode==0 else ''
    prefix=git('rev-parse','--show-prefix').decode().rstrip('\n') if revision else ''
    paths = sorted(git('ls-tree', '-rz', '--name-only', revision,'--','.').decode().split('\0')[:-1]) if revision else paths_in(root)
    tracked = set(paths)
    origin = subprocess.run(['git', '-C', str(root), 'remote', 'get-url', 'origin'],
                            capture_output=True, text=True).stdout.strip().removesuffix('.git')
    remote = re.fullmatch(r'(?:https://github\.com/|git@github\.com:)([\w.-]+/[\w.-]+)', origin)
    direct, cited = defaultdict(list), defaultdict(list)
    blob_hashes = {}
    for record in records:
        direct[record['source']].append(record)
        evidence = json.loads(record['fields'].get('Source excerpts', '[]'))
        for ref in evidence:
            path = ref['path']
            cited[path].append(record)
            if not revision or path not in tracked:
                continue
            if path not in blob_hashes:
                blob_hashes[path] = hashlib.sha256(git('show', revision + ':' + prefix + path)).hexdigest()
            if ref.get('digest') == blob_hashes[path]:
                ref['revision'] = revision
                if remote:
                    ref['url'] = (f'https://github.com/{remote[1]}/blob/{revision}/{quote(prefix+path)}'
                                  f'#L{ref["start"]}-L{ref.get("end",ref["start"])}')
        record['fields']['Source excerpts'] = json.dumps(evidence, ensure_ascii=False)
    decisions = decisions or {}
    rows = []
    for path in paths:
        workflow = re.fullmatch(r'\.github/workflows/[^/]+\.ya?ml', path)
        markdown = path.lower().endswith('.md')
        kind = 'job' if workflow else 'document' if markdown else None
        matches = [r for r in direct[path] if r['kind'] == kind]
        ids = sorted({r['id'] for r in matches or direct[path] + cited[path]})
        status = ('Mapped' if len(matches) == 1 else 'Multiple records' if matches else
                  'Cited' if ids else 'Unmapped')
        reason = ''
        if path in decisions:
            decision = decisions[path]
            status, reason = decision['status'], decision['reason']
            if status not in ('Grouped', 'Duplicate', 'Excluded', 'Failed') or not reason.strip():
                raise ValueError('invalid discovery decision for ' + path)
        category = 'Other tracked files'
        if workflow: category = 'Workflows'
        elif markdown: category = 'Markdown'
        elif re.search(r'\.(spec|test)\.[cm]?[jt]sx?$', path): category = 'Test files'
        elif path.endswith(('.html','.razor','.tsx')): category = 'UI source candidates'
        elif re.search(r'/(functions|controllers)/', path, re.I): category = 'API source candidates'
        elif re.search(r'/(models|migrations)/', path, re.I): category = 'Data source candidates'
        rows.append(dict(path=path, category=category,
                         status=status, records=ids, reason=reason))
    if decisions.keys() - set(paths):
        raise ValueError('discovery decision refers to a path outside the selected revision')
    dirty = bool(git('status','--porcelain','--untracked-files=normal','--','.').strip()) if revision else None
    return dict(revision=revision, dirty=dirty, rows=rows, inclusion=('Every path tracked in the selected Git tree.' if revision else 'Working directory inventory. No committed Git revision available.')+' Markdown and GitHub workflows are counted separately.')
