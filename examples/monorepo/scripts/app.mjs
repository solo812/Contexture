import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { products } from './products.mjs';
import { saveVisit } from '../apps/dispatch/Features/Visits/api/save.mjs';
import { sendReceipt } from '../apps/billing/Features/Receipts/api/send.mjs';

import { consumeVisit } from '../apps/dispatch/Features/Visits/api/worker.mjs';
import { revision } from './build.mjs';

const build = revision(fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''));
// The sample handbook and its bundled inspector ship in the same release.
const inspectorVersion = JSON.parse(readFileSync(new URL('../contexture/manifest.json', import.meta.url))).schemaVersion + '.0';
const seen = new Set();
const inspector =
  process.env.INSPECTOR_ROOT ||
  fileURLToPath(new URL('../../../plugins/contexture/skills/setup/inspector/', import.meta.url));
const appPort = Number(process.env.FIELDWORK_APP_PORT || 24880);
const portal = 'http://127.0.0.1:' + Number(process.env.FIELDWORK_PORT || 24881);
const assets = {
  '/contexture-blade.js': 'text/javascript',
  '/contexture.css': 'text/css',
  '/contexture-inspect.svg': 'image/svg+xml',
};
function render(product, p) {
  const control = readFileSync(
    new URL('../apps/' + product + '/Features/' + p.feature + '/ui/index.html', import.meta.url),
    'utf8'
  );
  const href =
    portal +
    '/#atlas?' +
    new URLSearchParams({
      repo: 'fieldwork',
      worktree: 'example',
      product,
      section: 'operations',
      id: 'operation:' + p.operation,
    });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${p.name} · Fieldwork</title><style>
*{box-sizing:border-box}body{background:#f6f8fd;color:#172441;font:16px/1.55 system-ui;margin:0}main{max-width:700px;margin:7vh auto;padding:18px}
nav,header{display:flex;gap:20px;align-items:center;flex-wrap:wrap}header{justify-content:space-between}header b{font-size:23px}
a{color:#285DCD;text-underline-offset:5px}nav a[aria-current=true]{font-weight:700;text-decoration-thickness:3px}
section{background:white;border:1px solid #dbe3f0;border-radius:16px;padding:clamp(18px,5vw,40px);margin:24px 0}
h1{letter-spacing:-.05em;line-height:1.15;margin:0}fieldset{border:0;padding:0 0 20px}label{display:block;padding:6px 0}input{accent-color:#285DCD;width:18px;height:18px;vertical-align:middle}
button{background:#285DCD;color:white;border:none;border-radius:8px;font:600 16px system-ui;padding:12px 30px;cursor:pointer}
output{display:block;padding:16px;background:#e8efff;margin:22px 0 10px;border-radius:8px}
small{color:#50617d}footer{margin:20px 0 0}</style></head><body><main>
<header><b>Fieldwork</b><nav>${Object.entries(products)
    .map(([key, q]) => '<a aria-current="' + (key === product) + '" href="/' + key + '">' + q.name + '</a>')
    .join('')}</nav></header>
<section><fieldset><legend>Notification settings</legend>
<label><input id="enabled" type="checkbox" checked> Notifications enabled</label>
<label><input id="site" type="checkbox"> Site contact available</label>
<label><input id="billing" type="checkbox" checked> Verified billing contact available</label></fieldset>
${control}
${product === 'dispatch' ? '<button id="repeat" disabled>Repeat event</button>' : ''}
<output aria-live="polite" ${product === 'dispatch' ? 'tabindex="0" data-ctx-placement="sent-confirmation"' : ''}>Choose an action to see the delivery decision.</output>
<small>Synthetic order. No data is saved and no messages are sent.</small></section>
<a href="${href}">Inspect ${p.name} in Contexture →</a>
<footer>Hover over the action or focus it and press Alt + Shift + C to inspect the rule.</footer></main>
<script>
let previous;
const repeat=document.getElementById('repeat');
async function act(again){
 const flags=new URLSearchParams(['enabled','site','billing'].map(k=>[k,document.getElementById(k).checked?'1':'0']));
 if(!again){flags.set('event',crypto.randomUUID()); previous=flags;}
 const result=await (await fetch('/api/${product}?'+previous)).json();
 if(repeat)repeat.disabled=false;
 document.querySelector('output').textContent='${p.result} · '+({'queued':'Notification queued for the ${p.contact}.','missing-contact':'Warning — missing ${p.contact}. Nothing queued.','disabled':'Notifications disabled.'})[result.status]+(result.worker?' Worker · '+result.worker:'');
}
document.querySelector('button').onclick=()=>act(false);
if(repeat)repeat.onclick=()=>act(true);
</script>
<script defer src="/contexture-blade.js" data-ctx-version="${inspectorVersion}" data-ctx-portal="${portal}" data-ctx-origins="http://127.0.0.1:${appPort}" data-ctx-repo="fieldwork" data-ctx-worktree="example" data-ctx-product="${product}" data-ctx-map="/map/${product}"></script>
</body></html>`;
}
createServer((req, res) => {
  const { pathname, searchParams: params } = new URL(req.url, 'http://127.0.0.1');
  const [group, key] = pathname.slice(1).split('/');
  const send = (type, body) => {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  const json = (body) => send('application/json', JSON.stringify(body));
  if (pathname === '/build') return json({ revision: build });
  if (Object.hasOwn(assets, pathname))
    return send(assets[pathname], readFileSync(join(inspector, pathname.slice(1))));
  if (pathname === '/') {
    res.writeHead(302, { location: '/dispatch' });
    return res.end();
  }
  if (Object.hasOwn(products, group)) return send('text/html; charset=utf-8', render(group, products[group]));
  if (Object.hasOwn(products, key)) {
    const p = products[key];
    if (group === 'map')
      return json({
        routes: {
          ['/' + key]: [
            ...(key === 'dispatch'
              ? [
                  {
                    kind: 'operation',
                    id: 'operation:save-visit',
                    placement: 'sent-confirmation',
                    title: 'Visit confirmation',
                    note: p.rule,
                    trace: [
                      { layer: 'UI', step: 'Save visit' },
                      { layer: 'API', step: 'Create the visit event' },
                      { layer: 'Job', step: 'Confirmation worker checks the site contact' },
                    ],
                    coverage: [
                      { level: 'Integration', assertion: 'Skip a missing recipient and suppress a duplicate' },
                    ],
                  },
                ]
              : []),
            {
              kind: 'operation',
              id: 'operation:' + p.operation,
              title: p.title,
              placement: 'delivery',
              note: p.rule,
              trace: [
                { layer: 'UI', step: p.action },
                { layer: 'API', step: 'Use the ' + p.contact + ' for notifications' },
              ],
              coverage: [{ level: 'Unit', assertion: p.test }],
            },
            {
              kind: 'business-rule',
              id: 'business-rule:contact',
              placement: 'delivery',
              title: 'Recipient policy',
              note: p.rule,
            },
          ],
        },
      });
    if (group === 'api') {
      const input = {
        enabled: params.get('enabled') === '1',
        siteContact: params.get('site') === '1',
        verifiedBillingContact: params.get('billing') === '1',
      };
      if (key === 'billing') return json(sendReceipt(input));
      const id = params.get('event');
      const result = saveVisit(input);
      if (/^[0-9a-f-]{36}$/i.test(id || '')) {
        result.worker = consumeVisit({ ...input, id }, seen);
        if (seen.size > 1000) seen.delete(seen.values().next().value);
      }
      return json(result);
    }
  }
  res.writeHead(404);
  res.end();
}).listen(Number(process.env.PORT || appPort), process.env.HOST || '127.0.0.1');
