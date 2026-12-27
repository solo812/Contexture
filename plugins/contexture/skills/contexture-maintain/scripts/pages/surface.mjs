// What a browser can meet in the product: server actions, named controls, scripts, bundler
// output, and the actions each page reaches. Read statically, like the page inventory.
const templateFile=/\.(cshtml|razor|html?|[jt]sx|vue|svelte)$/i;
const scriptFile=/\.[mc]?[jt]sx?$/i;
const byText=(a,b)=>a<b?-1:a>b?1:0;
const served=/(?:^|\/)(?:wwwroot|public|static|www|site)\//i;
// Literal words of an action closer than this, in order, link it.
const WINDOW=80;

// pages: finished page records; meta: Map record -> {controller,parent}; actions: [{route,methods,path,controller?,action?,area?}].
export function surface(ctx,pages,meta,actions){
  const list=normalize(actions,pages);
  const sources=ctx.paths.filter(p=>(templateFile.test(p)||scriptFile.test(p))&&!['tests','documentation'].includes(ctx.layer.get(p)));
  const {scripts,outputs}=assets(ctx,sources);
  return {actions:list.map(({route,methods,path})=>({route,methods,path})),
    controls:controls(ctx,sources),scripts,outputs,pages:compact(links(ctx,pages,meta,list))};
}

// A shared layout gives every page the same links. Those at least half the pages have are kept
// once under "*", and a tab is listed only when it differs from its page.
export function compact(pages){
  const routes=Object.keys(pages),count=new Map(),out={};
  for(const route of routes)for(const action of pages[route].actions)count.set(action,(count.get(action)||0)+1);
  const shared=new Set(routes.length>=4?[...count].filter(([,n])=>n*2>=routes.length).map(([action])=>action):[]);
  if(shared.size)out['*']={actions:[...shared].sort(byText)};
  const own=route=>pages[route]?.actions.filter(action=>!shared.has(action))||[];
  for(const route of routes){
    const page=route.replace(/\?(?=[A-Za-z_][\w.-]*=).*$/,''),actions=own(route);
    if(page!==route&&page in pages?actions.join('\n')!==own(page).join('\n'):actions.length)out[route]={actions};
  }
  return out;
}

function normalize(actions,pages){
  const merged=new Map();
  const add=a=>{
    if(typeof a.route!=='string'||!a.route.startsWith('/')||/\s/.test(a.route))return;
    const key=a.route+'\n'+a.path,prior=merged.get(key);
    if(!prior){merged.set(key,{...a,methods:[...a.methods],names:a.controller?[a]:[]});return}
    prior.methods=prior.methods.includes('*')||a.methods.includes('*')?['*']:[...new Set([...prior.methods,...a.methods])].sort();
    if(a.controller)prior.names.push(a);
  };
  actions.forEach(add);
  // Pages are actions too; a page already served by an action adds nothing.
  const known=new Set([...merged.values()].map(a=>a.route.toLowerCase()));
  for(const page of pages){
    if(page.view)continue;
    const route=page.route.split(/\?(?=[A-Za-z_][\w.-]*=)/)[0];
    if(known.has(route.toLowerCase()))continue;
    known.add(route.toLowerCase());
    add({route,methods:['GET'],path:page.handler?.[0]?.path||page.template});
  }
  return [...merged.values()].sort((a,b)=>byText(a.route,b.route)||byText(a.path,b.path));
}

// ---- Controls ----
const controlTag=/^(form|button|input|select|textarea|a|dialog)$/;
const razor=path=>/\.(cshtml|razor)$/i.test(path);
export function controls(ctx,sources){
  const found=new Set(),identified=identifiedModels(ctx);
  for(const path of sources){
    const text=ctx.text(path);
    if(!text.includes('<')&&!/\.id\s*=|getElementById|[qQ]uerySelector|\$\(|closest\(/.test(text))continue;
    // Code that looks an element up by a fixed name accounts for it, whoever writes the element.
    if(scriptFile.test(path)||razor(path)||text.includes('<script'))for(const m of text.matchAll(/getElementById\(\s*(["'`])([\w:.-]+)\1|(["'`])[^"'`\n]*?#([A-Za-z][\w-]*)[^"'`\n]*\3|\[name=\\?["']?([\w.[\]-]+)/g)){
      if(m[5])found.add('@'+m[5].replace(/\]$/,x=>m[5].includes('[')?x:''));else found.add('#'+(m[2]||m[4]));
    }
    // Razor code passes an id to a helper: new { id = "orderForm" }.
    if(razor(path))for(const m of text.matchAll(/\b(id|name)\s*=\s*"([A-Za-z][\w.-]*)"\s*[,}]/g))found.add((m[1]==='id'?'#':'@')+m[2]);
    if(razor(path)){
      // A component model takes its id first: new FilterPanelModel("orderFilters", ...), new PillGroup(Model.Id + "-size").
      for(const m of text.matchAll(/\bnew\s+(?:\w+\.)*([A-Z]\w*)\s*\(\s*((?:[\w.]+\s*\+\s*)?\$?"[^"\n]*")/g))if(identified.has(m[1]))componentKey(found,m[2]);
      // So does a tag helper named for the component: app-filter-panel="orderFilters".
      for(const m of text.matchAll(/\s[a-z]+(?:-[a-z]+)*-(?:panel|dialog|modal|drawer|sheet)\s*=\s*"([A-Za-z][\w-]*)"/g))componentKey(found,'"'+m[1]+'"');
      // An id worked out just above its element: var id = $"{Model.Id}-{option.Value}";
      const assigned=new Map();
      for(const m of text.matchAll(/\bvar\s+(\w*[iI]d)\s*=\s*(\$?"[^"\n]*"|[\w.]+\s*\+\s*"[^"\n]*")\s*;/g))
        (assigned.get(m[1])||assigned.set(m[1],new Set()).get(m[1])).add(m[2]);
      for(const m of text.matchAll(/(?<![\w-])id\s*=\s*"@(\w+)"|\bnew\s+(?:\w+\.)*([A-Z]\w*)\s*\(\s*(\w+)\s*,/g))
        if(m[1]||identified.has(m[2]))for(const value of assigned.get(m[1]||m[3])||[])componentKey(found,value,!m[1]);
    }
    for(const tag of tagsIn(text)){
      const attrs=attributes(tag.attrs);
      const role=(attrs.role||'').toLowerCase(),cls=(attrs.class||attrs.className||'').split(/\s+/);
      // Another element refers to what it opens or switches.
      for(const name of ['data-bs-target','data-target','aria-controls','popovertarget','commandfor']){
        const v=attrs[name]!==undefined?keyText(attrs[name].replace(/^#/,'')):undefined;
        if(v&&/^[\w*-]+$/.test(v))found.add('#'+v);
      }
      // A custom tag can render any control. Its own name says nothing about which.
      if(!controlTag.test(tag.name)&&!tag.name.includes('-')&&!/^(button|dialog|tab)$/.test(role)&&!cls.includes('modal'))continue;
      for(const [attr,mark] of [['id','#'],['name','@'],['data-ctx-placement','ctx:']]){
        const v=attrs[attr]!==undefined?keyText(attrs[attr]):undefined;
        if(v)found.add(mark+v);
      }
      // A Razor tag helper writes the id and name the browser sees.
      if(razor(path)&&attrs['asp-for']!==undefined)modelControl(found,attrs['asp-for'].replace(/^@/,'').replace(/^Model\./,''),attrs);
    }
    // So do the HTML helpers: Html.TextBoxFor(m => m.Name), Html.Hidden("Name").
    if(razor(path))for(const m of text.matchAll(/\bHtml\.(?:TextBox|Hidden|DropDownList|ListBox|CheckBox|TextArea|Password|RadioButton|Editor)(?:For\s*\(\s*\(?\s*\w+\s*\)?\s*=>\s*\w+\.([\w.[\]]+)|\s*\(\s*"([\w.[\]]+)")/g))
      modelControl(found,m[1]||m[2],{});
    if(scriptFile.test(path))for(const m of text.matchAll(/\.id\s*=\s*(["'`])((?:\\.|(?!\1)[^\\\n])*)\1|setAttribute\s*\(\s*["']id["']\s*,\s*(["'`])((?:\\.|(?!\3)[^\\\n])*)\3/g)){
      const v=keyText(m[2]??m[4]);if(v)found.add('#'+v);
    }
  }
  return [...found].sort(byText);
}
// A C# string that names a control. Holes and joined values become one `*`. Text with
// spaces is a label, a path or an address is not an id, and one plain word is too common to trust.
// Component models whose first value is the id or name of what they render:
// record PillGroup(string Name, ...). An icon or a title comes first in others.
function identifiedModels(ctx){
  const out=new Set();
  for(const path of ctx.paths){
    if(!/\.cs$/i.test(path)||ctx.layer.get(path)==='tests')continue;
    for(const m of ctx.text(path).matchAll(/\b(?:record(?:\s+class)?|class|public)\s+([A-Z]\w*)\s*\(\s*string\??\s+(\w+)/g))
      if(/^(?:(?:element|component|control|input|field|group|panel|dialog|modal|drawer|sheet|form|tab|target|html|dom)_?)?(?:id|name)$/i.test(m[2]))out.add(m[1]);
  }
  return out;
}
function componentKey(found,expr,name=true){
  const literal=/"([^"]*)"\s*$/.exec(expr)?.[1]??'';
  let v=expr.includes('$"')?literal.replace(/\{[^{}]*\}/g,'*'):literal;
  if(/\+/.test(expr))v='*'+v;
  v=v.replace(/\*+/g,'*');
  if(!/^[A-Za-z*][\w*-]*$/.test(v)||!/[a-z][A-Z]|[-_]/.test(v)||(v.replace(/[^A-Za-z]/g,'').length<3))return;
  found.add('#'+v);
  if(name)found.add('@'+v);
}
// An index other than a number is a value at run time.
function modelControl(found,expr,attrs){
  const model=keyText(expr.replace(/\[(?!\d+\])[^\]]*\]/g,'[*]'));
  if(!model)return;
  if(attrs.name===undefined)found.add('@'+model);
  if(attrs.id===undefined)found.add('#'+model.replace(/[.[\]]/g,'_'));
}
// Start tags in templates and in HTML written inside scripts.
function* tagsIn(text){
  for(const m of text.matchAll(/<([a-z][\w-]*)((?:[^>"'{`]|"[^"]*"|'[^']*'|`[^`]*`|\{(?:[^{}]|\{[^{}]*\})*\})*)\/?>/g))yield {name:m[1],attrs:m[2]};
}
// Literal identifiers for a rendered view or partial. Never index text, field
// values, data values, expressions or CSS selectors supplied by the application.
export function templateKeys(path,text){
  const keys=new Set();
  const body=uncommented(path,text).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  for(const tag of tagsIn(body)){
    const attrs=attributes(tag.attrs);
    for(const [name,prefix] of [['id','#'],['name','@']]){
      if(/^[a-zA-Z][\w.-]{0,79}$/.test(attrs[name]||''))keys.add(tag.name+prefix+attrs[name]);
    }
    // Presence only, including boolean attributes such as <div data-results>.
    const names=tag.attrs.replace(/"[^"]*"|'[^']*'|\{[^{}]*\}/g,'');
    for(const m of names.matchAll(/\s(data-(?!ctx-|bs-)[a-z][\w-]{0,79})(?=[\s=/]|$)/g))
      keys.add(tag.name+'['+m[1]+']');
  }
  return [...keys].sort(byText);
}
function attributes(text){
  const out={};
  for(const m of text.matchAll(/(?:^|\s)([:@]?[\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{((?:[^{}]|\{[^{}]*\})*)\})/g)){
    const name=m[1];
    if(/^[:@]|^v-bind:/.test(name))continue;
    if(out[name]!==undefined)continue;
    out[name]=m[4]!==undefined?braces(m[4]):m[2]??m[3];
  }
  return out;
}
// A JSX value: a string, a template literal, or an expression.
function braces(expr){
  const e=expr.trim(),s=/^(["'])(.*)\1$/s.exec(e);
  if(s)return s[2];
  if(/^`[^`]*`$/.test(e))return e.slice(1,-1);
  return '{}';
}
// Static parts kept, each expression one `*`. No letters left: no stable name.
export function keyText(value){
  let v=String(value).replace(/@@/g,'\u0000');
  v=v.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g,'*').replace(/\{\{[\s\S]*?\}\}/g,'*').replace(/\{(?:[^{}]|\{[^{}]*\})*\}/g,'*');
  v=v.replace(/(["'`])\s*\+[\s\S]*?\+\s*\1/g,'*').replace(/(["'`])\s*\+[\s\S]*$/,'*').replace(/^[\s\S]*?\+\s*(["'`])/,'*');
  v=razorHoles(v).replace(/\u0000/g,'@').replace(/\*+/g,'*').trim();
  if(!v||/[\s"'<>`]/.test(v)||v.length>120||!/[A-Za-z]/.test(v.replace(/\*/g,'')))return undefined;
  return v;
}
function razorHoles(v){
  let out='';
  for(let i=0;i<v.length;){
    if(v[i]!=='@'){out+=v[i++];continue}
    let j=i+1;
    if(v[j]==='('){let d=0;for(;j<v.length;j++){if(v[j]==='(')d++;else if(v[j]===')'&&!--d){j++;break}}}
    else{
      const m=/^[A-Za-z_][\w]*(?:(?:\.[A-Za-z_]\w*)|(?:\([^()]*\))|(?:\[[^\]]*\]))*/.exec(v.slice(j));
      if(!m){out+='@';i++;continue}
      j+=m[0].length;
    }
    out+='*';i=j;
  }
  return out;
}

// ---- Scripts and bundler output ----
const key=p=>p.split('/').filter(Boolean).slice(-2).join('/').toLowerCase();
function assets(ctx,sources){
  const scripts=new Set(),outputs=new Set();
  // Scripts a browser loads itself: in a served folder or named by a template, and what they import.
  // Bundled sources reach the browser as output instead.
  const queue=sources.filter(p=>scriptFile.test(p)&&served.test(p));
  for(const p of sources)if(templateFile.test(p))queue.push(...ctx.refs(p).scripts,...named(ctx,p));
  const seen=new Set();
  while(queue.length){
    const p=queue.pop();
    if(seen.has(p)||!scriptFile.test(p)||/\.(test|spec)\.[mc]?[jt]sx?$/i.test(p)||['tests','documentation'].includes(ctx.layer.get(p)))continue;
    seen.add(p);scripts.add(key(p));
    queue.push(...ctx.refs(p).scripts,...named(ctx,p));
  }
  // A local script a template names that is not in the source is built: its folder is bundler output,
  // unless that folder also serves written scripts, when only the file itself is known.
  for(const p of sources){
    if(!templateFile.test(p))continue;
    for(const m of ctx.text(p).matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']([^"'@{}$]+)["']/g)){
      const url=m[1].split(/[?#]/)[0];
      if(/^(https?:)?\/\//i.test(url)||!/^~?\//.test(url)||!scriptFile.test(url))continue;
      const clean=url.replace(/^~?\//,'');
      if(ctx.find(clean,p)||ctx.findLoose(clean,p))continue;
      const dir='/'+clean.slice(0,clean.lastIndexOf('/')+1);
      if(dir==='/'||servedFolder(sources,dir))scripts.add(key(clean));else outputs.add(dir);
    }
  }
  for(const p of sources){
    if(!/(?:^|\/)(?:vite|webpack|rollup)\.config\.[mc]?[jt]s$/.test(p))continue;
    const text=ctx.text(p);
    for(const m of text.matchAll(/\b(?:outDir|path)\s*:\s*(?:[\w.]+\s*\(\s*)*(?:new\s+URL\s*\(\s*)?["'`]([^"'`]+)["'`]/g)){
      const at=served.exec(m[1]);
      if(at)outputs.add('/'+m[1].slice(at.index+at[0].length).replace(/^\/+|\/+$/g,'')+'/');
    }
    for(const m of text.matchAll(/\bpublicPath\s*:\s*["'`](\/[^"'`]*)["'`]/g))if(m[1]!=='/')outputs.add(m[1].replace(/\/?$/,'/'));
  }
  return {scripts:[...scripts].sort(byText),outputs:[...outputs].filter(o=>o!=='//').sort(byText)};
}
// Scripts a script loads by address: import('/x.js'), a script element's src, a worker.
function named(ctx,path){
  const out=[];
  for(const m of ctx.text(path).matchAll(/["'`]((?:~|\.{1,2})?\/[\w./-]+\.[mc]?js)["'`]/g)){
    const url=m[1];
    const hit=url.startsWith('.')?ctx.has(normal(path.slice(0,path.lastIndexOf('/')+1)+url)):ctx.find(url.replace(/^~?\//,''),path);
    if(hit)out.push(hit);
  }
  return out;
}
const normal=p=>{const out=[];for(const s of p.split('/')){if(s==='..')out.pop();else if(s&&s!=='.')out.push(s)}return out.join('/')};
const folderCache=new WeakMap();
function servedFolder(sources,dir){
  let set=folderCache.get(sources);
  if(!set){
    set=new Set();
    for(const p of sources)if(scriptFile.test(p)){const at=served.exec(p);if(at)set.add('/'+p.slice(at.index+at[0].length,p.lastIndexOf('/')+1).toLowerCase())}
    folderCache.set(sources,set);
  }
  return set.has(dir.toLowerCase());
}

// ---- Page to action links ----
// A script that keeps the start of an address in a variable (base + "/Save", `${root}/Save`) names
// the whole address: each use is written out again after the text with the variable's literal parts.
function withBases(text){
  const bases=new Map();
  for(const m of text.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]{0,200})/g)){
    const parts=[...m[2].matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map(x=>x[2].replace(/\$\{[^}]*\}/g,'/v/')).join('');
    if(parts.includes('/')&&/[A-Za-z]/.test(parts)&&!/\s/.test(parts))bases.set(m[1],parts);
  }
  if(!bases.size)return text;
  const names=[...bases.keys()].map(n=>n.replace(/\$/g,'\\$')).join('|');
  let extra='';
  for(const m of text.matchAll(new RegExp('\\$\\{\\s*('+names+')\\s*\\}([^\\n]{0,80})|(?<![\\w$.])('+names+')\\s*\\+\\s*([^\\n]{0,80})','g')))
    extra+='\n'+bases.get(m[1]||m[3])+(m[2]??m[4]);
  return text+extra;
}
// Comments name addresses no request uses. Lengths stay, so positions stay.
const blank=m=>m.replace(/[^\n]/g,' ');
// A route a server file declares is a definition, not a reference: its attributes and Map calls are left out.
function uncommented(path,text){
  if(/\.cs$/i.test(path))return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,blank)
    .replace(/\[\s*(?:Http\w+|Route|AcceptVerbs)\b(?:[^\]"]|"[^"]*")*\]|\.\s*Map\w*\s*(?:<[^<>()]*>)?\s*\(\s*\$?@?"[^"]*"/g,blank);
  if(scriptFile.test(path))return text.replace(/\/\*[\s\S]*?\*\/|(^|[^:\\'"`])\/\/[^\n]*/g,(m,lead)=>lead!==undefined&&!m.startsWith('/*')?lead+blank(m.slice(lead.length)):blank(m));
  return text.replace(/@\*[\s\S]*?\*@|<!--[\s\S]*?-->/g,blank);
}
// Text between two words of one address: a path separator, and only parameters, quotes and joins besides.
// An escaped slash or an alternative belongs to a pattern that tests addresses, not to a request.
const addressBetween=between=>between.includes('/')&&!/[\n;<>\\|]/.test(between)&&!/\s/.test(between.replace(/["'`]\s*\+[^"'`]*\+\s*["'`]|\$\{[^}]*\}|@\([^)]*\)/g,''));
// An action is linked when its last two literal words appear, in order and close together,
// in text the page reaches, or when a tag helper or URL helper there names it.
// A tab lists its links only when they differ from its page's.
function links(ctx,pages,meta,actions){
  const pairs=new Map(),singles=new Map(),named=new Map(),tails=new Map();
  actions.forEach((a,i)=>{
    const words=a.route.split('?')[0].split('/').filter(s=>s&&!s.startsWith(':')&&s!=='*').flatMap(s=>s.toLowerCase().split('.')).filter(Boolean);
    if(words.length>=2){const k=words.at(-2)+' '+words.at(-1);(pairs.get(k)||pairs.set(k,[]).get(k)).push(i)}
    else if(words.length===1){
      // "/Account" names /:tenant/Account; "/Account/Presence" names another action, unless a parameter follows.
      const k=words[0]+(/\/[^/:*]+$/.test(a.route.split('?')[0])?' end':'');
      (singles.get(k)||singles.set(k,[]).get(k)).push(i);
    }
    if(words.length>=2)(tails.get(words.at(-1))||tails.set(words.at(-1),[]).get(words.at(-1))).push(i);
    for(const n of a.names){const k=(n.controller+'/'+n.action).toLowerCase();(named.get(k)||named.set(k,[]).get(k)).push(i)}
  });
  const textLinks=new Map(),reachCache=new Map();
  const fileLinks=path=>{
    if(textLinks.has(path))return textLinks.get(path);
    const text=withBases(uncommented(path,ctx.text(path))),pos=new Map(),out=new Set();
    for(const m of text.matchAll(/[A-Za-z0-9_-]+/g)){const w=m[0].toLowerCase();(pos.get(w)||pos.set(w,[]).get(w)).push(m.index)}
    for(const [k,list] of pairs){
      const [a,b]=k.split(' '),pa=pos.get(a),pb=pa&&pos.get(b);
      if(!pb)continue;
      if(pa.some(x=>pb.some(y=>y>x&&y<=x+a.length+WINDOW&&addressBetween(text.slice(x+a.length,y)))))list.forEach(i=>out.add(i));
    }
    // An address an app helper completes ("/ServiceRequests"): a last word only one action ends with,
    // written as the end of an address.
    for(const [w,list] of tails){
      const pw=list.length===1&&!singles.has(w)&&!singles.has(w+' end')&&pos.get(w);
      if(pw&&pw.some(x=>text[x-1]==='/'&&text[x-2]!=='\\'&&/^["'`?]/.test(text[x+w.length]||'')))out.add(list[0]);
    }
    for(const [k,list] of singles){
      const [w,end]=k.split(' '),pw=pos.get(w);
      if(pw?.some(x=>text[x-1]==='/'&&text[x-2]!=='\\'&&!(end&&/^\/\w/.test(text.slice(x+w.length,x+w.length+2)))))list.forEach(i=>out.add(i));
    }
    textLinks.set(path,out);
    return out;
  };
  const helperLinks=(path,controller)=>{
    const out=new Set();
    if(!/\.(cshtml|razor)$/i.test(path))return out;
    const add=(action,ctl)=>{const c=ctl||controller;if(c&&action)for(const i of named.get((c+'/'+action).toLowerCase())||[])out.add(i)};
    const text=ctx.text(path);
    for(const m of text.matchAll(/<[a-z][\w-]*\b[^>]*\basp-action\s*=\s*"([^"@]+)"[^>]*>/gi))add(m[1],/\basp-controller\s*=\s*"([^"@]+)"/i.exec(m[0])?.[1]);
    for(const m of text.matchAll(/\b(?:Url\.Action|Html\.BeginForm|Html\.ActionLink|Url\.ActionLink)\s*\(\s*((?:[^()]|\([^()]*\))*)\)/g)){
      const list=[...m[1].matchAll(/"([^"]*)"|nameof\s*\(\s*([\w.]+)\s*\)/g)].map(x=>x[1]??x[2].split('.').pop());
      const strings=/^Html\.ActionLink/.test(m[0])?list.slice(1):list;
      add(strings[0],strings[1]?.replace(/Controller$/,''));
    }
    return out;
  };
  // Everything a file reaches: partials, components, scripts and their imports.
  const reach=path=>{
    if(reachCache.has(path))return reachCache.get(path);
    const seen=new Set([path]),queue=[path];
    while(queue.length){
      const p=queue.shift();
      const {partials,scripts}=ctx.refs(p);
      for(const q of [...partials,...scripts])if(!seen.has(q)){seen.add(q);queue.push(q)}
    }
    reachCache.set(path,seen);
    return seen;
  };
  const out={};
  const ownLinks=new Map();
  const linksOf=page=>{
    if(ownLinks.has(page))return ownLinks.get(page);
    const info=meta.get(page)||{},files=new Set();
    for(const f of [page.template,...page.files,page.layout].filter(Boolean))for(const p of reach(f))files.add(p);
    const set=new Set();
    for(const f of files){fileLinks(f).forEach(i=>set.add(i));helperLinks(f,info.controller).forEach(i=>set.add(i))}
    if(info.parent)linksOf(info.parent).forEach(i=>set.add(i));
    ownLinks.set(page,set);
    return set;
  };
  for(const page of pages){
    const set=linksOf(page),parent=meta.get(page)?.parent;
    if(!set.size||parent&&set.size===linksOf(parent).size)continue;
    out[page.route]={actions:[...new Set([...set].map(i=>actions[i].route))].sort(byText)};
  }
  return out;
}
