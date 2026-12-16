"""Open the local private workspace without typing a long-lived credential."""
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import webbrowser

config = Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config')) / 'contexture'
host = next((p for p in (Path.cwd(), *Path.cwd().parents) if (p/'contexture/manifest.json').is_file()), None)
if os.environ.get('CONTEXTURE_HOST_ROOT'):
    host = Path(os.environ['CONTEXTURE_HOST_ROOT']).resolve()
port = os.environ.get('CONTEXTURE_PORT')
if not port and (host or Path.cwd().parent.parent == config / 'marketplaces'):
    key = hashlib.sha256(os.fsencode(host)).hexdigest()[:24] if host else Path.cwd().parent.name
    registered = config / 'ports' / key
    if registered.is_file():
        port = registered.read_text().strip()
base = 'http://127.0.0.1:' + str(int(port or '4780'))
workspaces = json.load(urlopen(base+'/api/v1/workspaces', timeout=5))['workspaces']
product = os.environ.get('CONTEXTURE_PRODUCT')
if not workspaces:
    raise SystemExit('Apply a Git product before opening its workspace.')
matches = [w['scope'] for w in workspaces if not product or w['scope']['product'] == product]
if not matches or (product and len(matches) != 1):
    raise SystemExit('Select a registered CONTEXTURE_PRODUCT for this checkout.')
if len(matches) == 1:
    params = {**matches[0], 'section': 'operations'}
    webbrowser.open(base + '/#atlas?' + urlencode(params))
else:
    webbrowser.open(base + '/')
