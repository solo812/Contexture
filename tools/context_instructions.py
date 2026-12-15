"""Preview or apply scoped agent guidance to the managed block of a checkout's AGENTS.md."""
import argparse
import difflib
import os
import tempfile
from pathlib import Path

from context_site import parse_scoped_url, fetch_context

START = '<!-- Contexture instructions: begin -->'
END = '<!-- Contexture instructions: end -->'


def managed_text(original, payload, scope):
    if original.count(START) != original.count(END) or original.count(START) > 1:
        raise ValueError('ambiguous managed block boundaries')
    lines = [START, '## Product context', '', f'Product: {scope["product"]}', '']
    for record in payload['records']:
        fields = record['fields']
        if record['kind'] != 'agent-rule' or fields.get('Origin', '').lower() != 'explicit agent instruction':
            continue
        if any(fields.get(k,'').split('·')[0].strip().casefold() in
               {'draft','deleted','retired','pending review'} for k in ('Lifecycle','Status','Review status')):
            continue
        trigger = fields.get('Applies when')
        if trigger == 'Every request':
            summary=fields.get('Instruction') or record['summary']
            if START in summary or END in summary:
                raise ValueError('instruction contains a managed-block boundary')
            lines.append('- ' + summary)
        elif trigger:
            lines.append(f'- For {trigger}, load {record["id"]} through Contexture.')
    lines += ['', END]
    block = '\n'.join(lines)
    if START in original:
        left, _, rest = original.partition(START)
        _, marker, right = rest.partition(END)
        if not marker:
            raise ValueError('managed block end precedes the start')
        return left + block + right
    return original.rstrip('\n') + ('\n\n' if original else '') + block + '\n'


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,required=True)
    parser.add_argument('--url',required=True)
    parser.add_argument('--apply',action='store_true')
    args=parser.parse_args()
    import hashlib
    import json
    root=args.root.resolve(strict=True)
    origin,scope=parse_scoped_url(args.url)
    manifest=root/'contexture/manifest.json'
    if manifest.is_symlink() or manifest.parent.is_symlink():
        parser.error('expected the checkout product guide manifest')
    config=json.loads(manifest.read_text())
    worktree='local-'+hashlib.sha256(os.fsencode(root)).hexdigest()[:24]
    if (config.get('format')!='contexture/1' or scope['product'] not in config['products']
            or scope['repo']!=config['repo'] or scope['worktree']!=worktree):
        parser.error('the selected workspace must match this checkout')
    target=root/'AGENTS.md'
    if target.is_symlink():
        parser.error('the managed file must be a regular checkout file')
    original=target.read_bytes().decode() if target.exists() else ''
    payload=fetch_context(origin,scope,os.environ.get('CONTEXTURE_TOKEN'))
    updated=managed_text(original,payload,scope)
    print(''.join(difflib.unified_diff(original.splitlines(True),updated.splitlines(True),fromfile='AGENTS.md',tofile='AGENTS.md')),end='')
    if args.apply and original!=updated:
        with tempfile.NamedTemporaryFile(dir=root,delete=False) as out:
            tmp=Path(out.name)
            out.write(updated.encode())
        try:
            if (target.read_bytes().decode() if target.exists() else '')!=original:
                parser.error('AGENTS.md changed since preview')
            tmp.chmod(target.stat().st_mode & 0o777 if target.exists() else 0o644)
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)


if __name__=='__main__':
    main()
