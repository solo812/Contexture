// Build only the project's public-facing guides. Never scan a host checkout.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import gfm from 'remark-gfm';
import { ArrowUpRight, Check, ChevronDown, Copy, Github, Languages, Terminal, MessageSquare } from 'lucide-react';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'target/docs');
const repo = 'https://github.com/solo812/Contexture';
const locales = {
  en: ['English', 'On this page', 'Copy', 'Copied', 'Your coding agent', 'Get started'],
  es: ['Español', 'En esta página', 'Copiar', 'Copiado', 'Tu asistente', 'Primeros pasos'],
  'pt-BR': ['Português (Brasil)', 'Nesta página', 'Copiar', 'Copiado', 'Seu assistente', 'Primeiros passos'],
  fr: ['Français', 'Sur cette page', 'Copier', 'Copié', 'Votre assistant', 'Premiers pas'],
  de: ['Deutsch', 'Auf dieser Seite', 'Kopieren', 'Kopiert', 'Dein Assistent', 'Erste Schritte'],
  ja: ['日本語', 'このページの内容', 'コピー', 'コピー済み', 'エージェント', 'はじめ方'],
  'zh-CN': ['简体中文', '本页目录', '复制', '已复制', '编程助手', '开始使用'],
};
const setup = id => 'docs/get-started/' + (id === 'en' ? 'README' : id) + '.md';
const pages = new Map(Object.keys(locales).map(id => [setup(id), id === 'en' ? 'get-started' : id + '/get-started']));
for (const name of ['showcases', 'community', 'releases', 'manual-install', 'operations']) pages.set('docs/' + name + '.md', name);
pages.set('docs/README.md', 'guides');
pages.set('examples/monorepo/README.md', 'fieldwork');

const icon = (symbol, size = 16) => h(symbol, { size, 'aria-hidden': true, strokeWidth: 1.8 });
const assets = ['assets/contexture.svg', ...['explorer-desktop','fieldwork-dispatch','fieldwork-billing']
  .map(name => 'assets/screenshots/' + name + '.png')];
for (const path of [...assets, 'web/docs/style.css', 'web/docs/navigation.js']) {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  copyFileSync(join(root, path), join(out, path));
}

function build(file, route) {
  const id = Object.keys(locales).find(key => setup(key) === file);
  const [language, onPage, copy, copied, agent, start] = locales[id || 'en'];
  const link = path => posix.relative(route, path + '/index.html');
  const local = path => posix.relative(route, path);
  const headings = [];
  function href(url) {
    if (/^(?:#|[a-z]+:)/i.test(url)) return defaultUrlTransform(url);
    const [path, hash] = url.split('#');
    const source = posix.join(posix.dirname(file), path);
    const target = pages.has(source) ? link(pages.get(source))
      : assets.includes(source) ? local(source)
      : repo + (source.endsWith('/') ? '/tree/HEAD/' : '/blob/HEAD/') + source;
    return hash ? target + '#' + hash : target;
  }
  function heading({ children }) {
    const text = String(children);
    const slug = text.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-');
    headings.push({ text, slug });
    const match = text.match(/^(\d+)\. (.+)$/);
    return h('h2', { id: slug }, match ? h('span', null, match[1]) : null, match ? match[2] : children);
  }
  function code({ children }) {
    const prompt = children.props.className === 'language-text';
    return h('div', { className: 'snippet' },
      h('div', { className: 'bar' }, icon(prompt ? MessageSquare : Terminal), prompt ? agent : 'Terminal',
        h('button', { type: 'button', 'data-copied': copied, 'aria-live': 'polite', hidden: true },
          icon(Copy), icon(Check), h('span', null, copy))),
      h('pre', { tabIndex: 0 }, children));
  }
  let source = readFileSync(join(root, file), 'utf8');
  // Replace GitHub's language and section link rows with the interactive navigation.
  if (id) source = source.replace(/^(?:\*\*English\*\*|\[English\]\(README\.md\)) · .*$/m, '')
    .replace(/^\[Prepare\]\(#1-.*$/m, '');
  const title = source.match(/^# (.+)$/m)[1];
  const content = render(h(Markdown, {
    remarkPlugins: [gfm], urlTransform: href,
    components: {
      h2: heading, pre: code,
      table: ({ children }) => h('div', { className: 'scroll' }, h('table', null, children)),
    },
  }, source));
  const navigation = { [pages.get(setup(id || 'en'))]: start, showcases: 'Showcases', guides: 'Guides',
    releases: 'Releases', community: 'Community' };
  const header = h('header', null, h('div', { className: 'wrap' },
    h('a', { className: 'brand', href: link('get-started') },
      h('img', { src: local(assets[0]), width: 32, height: 32, alt: '' }), 'Contexture'),
    h('nav', null, Object.entries(navigation).map(([path, label]) =>
      h('a', { href: link(path), key: path, 'aria-current': path === route ? 'page' : undefined }, label))),
    id && h('details', null, h('summary', null, icon(Languages, 18), language, icon(ChevronDown, 14)),
      h('div', { className: 'languages' }, Object.entries(locales).map(([lang, [name]]) =>
        h('a', { key: lang, href: link(pages.get(setup(lang))), lang, hrefLang: lang,
          'aria-current': lang === id ? 'page' : undefined }, name)))),
    h('a', { className: 'github', href: repo, 'aria-label': 'GitHub' }, icon(Github, 21))));
  const toc = h('aside', null, h('strong', null, onPage),
    headings.map(({ text, slug }) => h('a', { key: slug, href: '#' + slug }, text)));
  const body = h('body', null, header, h('main', { className: 'wrap' }, toc,
    h('article', { dangerouslySetInnerHTML: { __html: content } }),
    h('footer', null, h('a', { href: repo + '/blob/HEAD/' + file }, 'GitHub', icon(ArrowUpRight)), 'Contexture · All rights reserved')));
  const head = h('head', null, h('meta', { charSet: 'utf-8' }),
    h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
    h('title', null, title + ' · Contexture'),
    h('link', { rel: 'icon', href: local(assets[0]) }),
    h('link', { rel: 'stylesheet', href: local('web/docs/style.css') }),
    h('script', { src: local('web/docs/navigation.js'), defer: true }));
  mkdirSync(join(out, route), { recursive: true });
  writeFileSync(join(out, route, 'index.html'), '<!doctype html>\n' + render(h('html', { lang: id || 'en' }, head, body)));
}

for (const [file, route] of pages) build(file, route);
build(setup('en'), '');
console.log('Built ' + (pages.size + 1) + ' pages in ' + out);
