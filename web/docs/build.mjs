// Build only the project's public-facing guides. Never scan a host checkout.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import Markdown, { defaultUrlTransform } from 'react-markdown';
import gfm from 'remark-gfm';
import { TourRule } from './tour-rule.mjs';
import {logoFile,themeFile,syncGuidePages} from '../../tools/guide-pages.mjs';
import {editions,setup,interactive} from './versions.mjs';
import {pages as guides,section,demo} from './guide-content.mjs';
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
const versions=editions(root);
const preview=process.argv.includes('--preview');
const icon = (symbol, size = 16) => h(symbol, { size, 'aria-hidden': true, strokeWidth: 1.8 });
syncGuidePages();
// Use an explicit list of public assets and a fresh publication directory.
rmSync(out,{recursive:true,force:true});
const logo = 'assets/contexture-inspect.svg';
const tourImage = 'assets/screenshots/oceanside-real-estate-backend.png';
const assets = ['explorer-desktop','fieldwork-dispatch','fieldwork-billing']
  .map(name => 'assets/screenshots/' + name + '.png');
assets.push(tourImage);
for (const path of [...assets, 'web/docs/navigation.js','web/docs/guide-pages.js']) {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  copyFileSync(join(root, path), join(out, path));
}
copyFileSync(join(root,logoFile),join(out,logo));
const read = file => readFileSync(join(root,file),'utf8');
writeFileSync(join(out,'web/docs/style.css'),[themeFile,'web/docs/style.css'].map(read).join('\n'));
const guideCSS=read('web/docs/guide-pages.css');
const list = [
  ['Set up', [[setup('en'),'Get started'],['docs/mcp/README.md','Connect via MCP'],['docs/manual-install.md','Manual install'],['docs/operations.md','Operations'],['docs/deployment.md','Deployment audit']]],
  ['Guides', [['docs/README.md','All guides'],['docs/change-approvals.md','Rule approvals'],['docs/file-fingerprints.html','File fingerprints'],['docs/merge-review.html','Merge review']]],
  ['Examples', [['examples/monorepo/README.md','Fieldwork'],['docs/showcases.md','Showcases']]],
  ['Project', [['docs/releases.md','Releases'],['docs/community.md','Community']]]
];
function build(edition, file, base, target) {
  const {prefix,version,files,revision,live}=edition;
  const special=interactive.has(file);
  const sourcePath=prefix+(special?(live?'contexture-developer-guide.md':file.replace(/\.html$/,'.md')):file);
  const id = Object.keys(locales).find(key => setup(key) === file);
  const [language, onPage, copy, copied, agent, start] = locales[id || 'en'];
  const local = path => posix.relative(posix.dirname(target), path);
  const link = key => local(base+files.get(key));
  const headings = [];
  function href(url) {
    if (/^(?:#|[a-z]+:)/i.test(url)) return defaultUrlTransform(url);
    const [path, hash] = url.split('#');
    const source = posix.join(posix.dirname(file),path);
    const dest = files.has(source) ? link(source)
      : assets.includes(source) ? local(source)
      : repo + (source.endsWith('/') ? '/tree/' : '/blob/') + revision + '/' + source;
    return hash ? dest + '#' + hash : dest;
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
  let source=read(sourcePath);
  let title,content;
  if(special){
    const guide=guides.find(g=>'docs/'+g.file===file);
    title=guide.title;
    const {lead,sections}=section(source,guide.heading);
    for(const s of sections)headings.push({text:s.title,slug:s.id});
    content='<h1>'+title+'</h1><p class="lead">'+lead+'</p>'+demo(file==='docs/merge-review.html')+
      sections.map(s=>'<section><h2 id="'+s.id+'">'+s.title+'</h2>'+s.body+'</section>').join('\n');
  }else{
    if(id)source=source.replace(/^(?:\*\*English\*\*|\[English\]\(README\.md\)) · .*$/m,'')
      .replace(/^\[Prepare\]\(#1-.*$/m,'');
    title=source.match(/^# (.+)$/m)[1];
    content=render(h(Markdown,{
      remarkPlugins:[gfm],urlTransform:href,
      components:{
        h2:heading,pre:code,
        img:({node,...props})=>live && file==='docs/showcases.md' && props.src===local(tourImage)
          ? h(TourRule) : h('img',props),
        table:({children})=>h('div',{className:'scroll'},h('table',null,children)),
      },
    },source));
  }
  const edit=repo+'/edit/main/'+sourcePath;
  const picker=h('label',{className:'picker'},'Documentation version',
    h('select',{defaultValue:version,'aria-label':'Documentation version'},versions.map(item=>{
      const route=item.files.get(file);
      const dest='v/'+item.version+'/'+(route||item.files.get('docs/README.md'));
      return h('option',{key:item.version,value:item.version,'data-url':local(dest)},
        item.version+(item.live?(preview?' · Preview':' · Latest'):'')+(route?'':' · All guides'));
    })));
  const sidebar=h('nav',{className:'sidebar','aria-label':'Documentation'},
    picker,...list.map(([group,items])=>h('div',{className:'group'},h('strong',null,group),...items.map(([key,label])=>{
      if(id&&key===setup('en')){key=file;label=start}
      if(!files.has(key))return null;
      return h('a',{href:link(key),'aria-current':key===file?'page':undefined},label);
    }))),
    h('a',{className:'edit',href:edit,title:'Propose a change in a pull request'},icon(Github),'Edit this page',icon(ArrowUpRight,14)));
  const header = h('header',null,h('div',{className:'wrap'},
    h('a',{className:'brand',href:link(setup('en'))},h('img',{src:local(logo),width:32,height:32,alt:''}),'Contexture'),
    h('span',{className:'section-name'},'Documentation'),
    id&&h('details',null,h('summary',null,icon(Languages,18),language,icon(ChevronDown,14)),
      h('div',{className:'languages'},Object.entries(locales).filter(([lang])=>files.has(setup(lang))).map(([lang,[name]])=>
        h('a',{key:lang,href:link(setup(lang)),lang,hrefLang:lang,'aria-current':lang===id?'page':undefined},name)))),
    h('a',{className:'github',href:repo,'aria-label':'GitHub'},icon(Github,21))));
  const toc = h('aside', null, h('strong', null, onPage),
    headings.map(({ text, slug }) => h('a', { key:slug,href: '#' + slug }, text)));
  const body=h('body',null,header,h('main',{className:'wrap'},sidebar,toc,
    h('article',{className:special?'interactive':undefined,dangerouslySetInnerHTML:{__html:content}}),
    h('footer',null,h('a',{href:edit},'Propose a change on GitHub',icon(ArrowUpRight)),
      h('a',{href:repo+'/blob/main/'+sourcePath},'Source · '+version))));
  const head=h('head',null,h('meta',{charSet:'utf-8'}),
    h('meta',{name:'viewport',content:'width=device-width, initial-scale=1'}),
    h('title',null,title+' · Contexture '+version),
    live && file==='docs/showcases.md' && h('style',{dangerouslySetInnerHTML:{__html:read('web/docs/tour-rule.css')}}),
    h('link',{rel:'icon',href:local(logo)}),
    h('link',{rel:'stylesheet',href:local('web/docs/style.css')}),
    special&&h('style',{dangerouslySetInnerHTML:{__html:'@scope (article.interactive) {\n'+guideCSS+'\n}'}}),
    special&&h('script',{src:local('web/docs/guide-pages.js'),defer:true}),
    h('script',{src:local('web/docs/navigation.js'),defer:true}));
  mkdirSync(dirname(join(out,target)),{recursive:true});
  writeFileSync(join(out,target),'<!doctype html>\n'+render(h('html',{lang:id||'en'},head,body)));
}

let count=0;
for(const edition of versions){
  for(const base of [ ...(edition.live?['']:[]), 'v/'+edition.version+'/' ]){
    for(const [file,route] of edition.files)build(edition,file,base,base+route);
    build(edition,setup('en'),base,base+'index.html');
    count+=edition.files.size+1;
  }
}
console.log('Built '+count+' pages for '+versions.map(v=>v.version).join(', ')+' in '+out);
