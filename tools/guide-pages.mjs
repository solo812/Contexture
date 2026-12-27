// Build offline explanations from the developer guide with just Node. No host data.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {pages,section,demo} from '../web/docs/guide-content.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(join(root,path),'utf8');
export const logoFile='plugins/contexture/skills/setup/inspector/contexture-inspect.svg';
export const themeFile='web/src/theme.css';
export const guideFiles=pages.map(p=>'docs/'+p.file);

function render(page,manual){
  const {lead,sections}=section(manual,page.heading);
  const scripts=['apply','agent','directory','handbook','reference',...page.scripts];
  const revision=sha(scripts.map(s=>read('plugins/contexture/skills/contexture-maintain/scripts/'+s+'.mjs')).join('\0'));
  const link=p=>'<a href="'+p.file+'"'+(p===page?' aria-current="page"':'')+'>'+p.label+'</a>';
  return `<!doctype html>
<!-- Generated from contexture-developer-guide.md by tools/guide-pages.mjs. Implementation SHA-256 ${revision} -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title} · Contexture</title>
<style>${read(themeFile)}${read('web/docs/guide-pages.css')}</style>
</head>
<body>
<header><div class="wrap"><div class="brand">${read(logoFile)}Contexture</div>
<nav aria-label="Guides">${pages.map(link).join('')}</nav></div></header>
<main class="wrap">
<article>
<h1>${page.title}</h1>
<p class="lead">${lead}</p>
${demo(page.file==='merge-review.html')}
${sections.map(s=>'<section><h2 id="'+s.id+'">'+s.title+'</h2>\n'+s.body+'</section>').join('\n')}
</article>
<aside><strong>On this page</strong>${sections.map(s=>'<a href="#'+s.id+'">'+s.title+'</a>').join('')}</aside>
</main>
<footer class="wrap">Contexture developer guide <span>Related guide &nbsp; ${link(pages.find(p=>p!==page))}</span></footer>
<script>${read('web/docs/guide-pages.js')}</script>
</body>
</html>
`;
}

export function syncGuidePages({write=false,folder=root,manual=read('contexture-developer-guide.md')}={}){
  // The web image builds from web/ alone. Keep its bundled copy byte-identical.
  const mark=join(root,'web/src/contexture-mark.svg');
  if(!existsSync(mark)||readFileSync(mark,'utf8')!==read(logoFile)){
    if(!write)throw Error('Portal logo is out of sync. Run node tools/self.mjs refresh.');
    writeFileSync(mark,read(logoFile));
  }
  const theme=join(root,'plugins/contexture/skills/contexture-maintain/scripts/theme.css');
  if(!existsSync(theme)||readFileSync(theme,'utf8')!==read(themeFile)){
    if(!write)throw Error('Diagram theme is out of sync. Run node tools/self.mjs refresh.');
    writeFileSync(theme,read(themeFile));
  }
  for(const page of pages){
    const path=join(folder,'docs',page.file);
    const expected=render(page,manual);
    if(existsSync(path)&&readFileSync(path,'utf8')===expected)continue;
    if(!write)throw Error('Outdated or missing '+page.file+'. Review the manual and run node tools/self.mjs refresh.');
    writeFileSync(path,expected);
  }
}
