// Bundle a file://-friendly demo using the portal's existing dependencies.
import { build, transform } from '../../web/node_modules/esbuild/lib/main.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(process.argv[2] || resolve(here, '../../target/contexture-atlas/index.html'));
const read = (name) => readFile(resolve(here, name), 'utf8');
const { outputFiles } = await build({
  entryPoints: [resolve(here, 'main.jsx')],
  nodePaths: [resolve(here, '../../web/node_modules')],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2021',
  jsx: 'automatic',
  loader: { '.svg': 'dataurl' },
  minify: true,
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const data = JSON.parse(await read('workspace.json'));
const research = JSON.parse(await read('research.json'));
const scale = JSON.parse(await read('scale.json'));
const library = JSON.parse(await read('library.json'));
const workflow = JSON.parse(await read('workflow.json'));
const payload = JSON.stringify({ ...data, research, scale, library, workflow }).replaceAll('<', '\\u003c');
const css = (await read('../../web/src/theme.css')) + '\n' + (await read('atlas.css')) + '\n' + (await read('studio.css')) + '\n' + (await read('workflow.css'));
// Escape multi-line template strings before embedding the library. Stripping
// whitespace from their source directly would change Mermaid's parsers.
const { code: mermaid } = await transform(await read('../../web/node_modules/mermaid/dist/mermaid.min.js'), {
  minifyWhitespace: true,
  supported: { 'template-literal': false },
  legalComments: 'inline',
  charset: 'utf8',
});
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir(dirname(target), { recursive: true });
await writeFile(
  target,
  [
    '<!doctype html><html lang="en"' +
      (process.argv[3] === 'visit' ? ' data-start="visit"' : '') +
      '><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>Contexture · Northstar</title><style>',
    css,
    '</style></head>',
    '<body><div id="root"></div><script type="application/json" id="workspace">',
    payload,
    '</script><script>',
    mermaid.replace(/<\/script/gi, '<\\/script'),
    '</script><script>',
    js,
    '</script></body></html>',
  ].join(''),
);
console.log(target);
