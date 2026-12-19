// Build an offline, read-only case walkthrough from the scripted prototype captures.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const [directory, destination] = process.argv.slice(2);
if (!directory || !destination)
  throw new Error('Use node design/atlas/tour.mjs <capture-directory> <output.html>');
const frames = JSON.parse(await readFile(new URL('./tour.json', import.meta.url)));
const slides = await Promise.all(
  frames.map(async ({ id, role, title, caption }) => ({
    role,
    title,
    caption,
    image: 'data:image/png;base64,' + (await readFile(resolve(directory, id + '.png'))).toString('base64'),
  })),
);
const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const [layout, theme, logo] = await Promise.all([
  read('./tour.html'),
  read('../../web/src/theme.css'),
  read('../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg'),
]);
const template = layout.replace('/*theme*/', theme).replace('<!--mark-->', logo);
const html =
  process.argv[4] === '--offline'
    ? template.replace('http://127.0.0.1:24794/index.html#visit', 'Contexture.html#visit')
    : template;
await writeFile(
  destination,
  html.replace('/*CAPTURES*/', () => JSON.stringify(slides).replaceAll('<', '\\u003c')),
);
