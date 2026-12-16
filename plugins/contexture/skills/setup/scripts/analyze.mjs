// Candidate evidence only. Parse source as data, never import the host or
// execute its build. The agent resolves overloads, routes and policy in review.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,renameSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {basename,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {diskBytes,inventory} from '../../contexture-maintain/scripts/apply.mjs';
import {controllerRoutes,workflowFile,workflows} from './workflows.mjs';

const lock=fileURLToPath(new URL('../analysis/',import.meta.url));
const hash=value=>createHash('sha256').update(value).digest('hex');
const languages={cs:'csharp',java:'java',rs:'rust',py:'python',js:'Tsx',jsx:'Tsx',tsx:'Tsx',
  mjs:'JavaScript',cjs:'JavaScript',ts:'TypeScript',html:'Html',htm:'Html',cshtml:'Html',razor:'Html',vue:'Html',svelte:'Html'};
function cache(root){
  const base=resolve(process.env.XDG_CACHE_HOME||join(homedir(),'.cache'),'contexture','analysis');
  let parent=base;
  while(!existsSync(parent))parent=resolve(parent,'..');
  const physical=resolve(realpathSync(parent),'.'+base.slice(parent.length));
  if(physical===root||physical.startsWith(root+sep))throw Error('Choose an analysis cache outside the host checkout.');
  return join(base,process.platform+'-'+process.arch+'-'+hash(readFileSync(join(lock,'package-lock.json'))).slice(0,16));
}
export function prepare(root){
  const dest=cache(root);
  if(!existsSync(dest)){
    const parent=resolve(dest,'..');
    mkdirSync(parent,{recursive:true,mode:0o700});
    const tmp=mkdtempSync(join(parent,'install-'));
    try{
      for(const file of ['package.json','package-lock.json'])copyFileSync(join(lock,file),join(tmp,file));
      execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:tmp,stdio:['ignore','ignore','inherit']});
      renameSync(tmp,dest);
    }finally{rmSync(tmp,{recursive:true,force:true})}
  }
  return {cache:dest,languages:[...new Set(Object.values(languages))]};
}
function parsers(root){
  const dir=cache(root);
  if(!existsSync(dir))throw Error('Run inspector.mjs prepare first to install the locked parsers outside the host.');
  const load=createRequire(join(dir,'package.json'));
  const ag=load('@ast-grep/napi');
  const extra={};
  for(const lang of ['csharp','java','rust','python']){
    const grammar=load('@ast-grep/lang-'+lang);
    if(grammar.libraryPath)extra[lang]=grammar;
  }
  ag.registerDynamicLanguage(extra);
  return ag;
}

const defs={
  csharp:['method_declaration','local_function_statement'],java:['method_declaration'],
  rust:['function_item'],python:['function_definition'],
  js:['function_declaration','method_definition','variable_declarator']
};
const line=node=>node.range().start.line+1;
const simple=text=>text?.match(/[\w$]+$/)?.[0];
const literalRoute=text=>text.match(/\(\s*(?:(?:value|path)\s*=\s*)?["'](\/[\w/.:{}*-]*)["']/)?.[1];
const add=(index,key,value)=>{
  if(!key)return;
  if(!index.has(key))index.set(key,[]);
  index.get(key).push(value);
};
// Razor is HTML with C# inside attributes and between tags. Blank the C# with
// same-length filler so the HTML grammar sees the real tags at their positions.
function closing(source,start){
  const pairs={'(':')','[':']','{':'}'},stack=[pairs[source[start]]];
  for(let i=start+1;i<source.length;i++){
    const c=source[i];
    if(c==='"'){
      const verbatim=/@\$?$/.test(source.slice(i-2,i));
      for(i++;i<source.length&&source[i]!==c;i++)if(source[i]==='\\'&&!verbatim)i++;
    }else if(c==="'")i+=(source.slice(i,i+8).match(/^'(?:\\[^']+|[^\\'])'/)?.[0].length||1)-1;
    else if(c==='/'&&source[i+1]==='/'&&source[i-1]!==':'){
      const end=source.indexOf('\n',i);if(end<0)return -1;i=end;
    }else if(pairs[c])stack.push(pairs[c]);
    else if(c===stack.at(-1)){stack.pop();if(!stack.length)return i+1}
  }
  return -1;
}
export function maskRazor(source){
  const out=source.split('');
  const fill=(from,to,char)=>{for(let i=from;i<to;i++)if(!/\s/.test(out[i]))out[i]=char};
  for(let i=0;i<source.length;i++){
    if(source[i]!=='@')continue;
    const rest=source.slice(i+1,i+200);
    if(rest[0]==='@'){i++;continue}
    if(rest[0]==='*'){
      const end=source.indexOf('*@',i+2);
      const to=end<0?source.length:end+2;
      fill(i,to,' ');i=to-1;continue;
    }
    if(/\w/.test(source[i-1]||''))continue;
    if(/^(?:model|using|inject|inherits|implements|namespace|addTagHelper|removeTagHelper|layout|page)\b(?!\s*\()/.test(rest)){
      const end=source.indexOf('\n',i);
      const to=end<0?source.length:end;
      fill(i,to,' ');i=to;continue;
    }
    if(/^(?:functions|code)?\s*\{/.test(rest)){
      const to=closing(source,source.indexOf('{',i));
      // Pure C# only. A block that also renders markup is handled line by line.
      if(to>0&&!/<\/?(?!(?:string|int|bool|decimal|object|dynamic|long|double|byte|char)\b)[a-z][\w-]*[\s/>]/.test(source.slice(i,to))){fill(i,to,' ');i=to-1}
      continue;
    }
    let end=i+1+(rest.match(/^(?:await\s+)?[A-Za-z_]\w*/)?.[0].length||0);
    if(/^(?:if|for|foreach|while|switch|using|lock)\s*\(/.test(rest))end=source.indexOf('(',i);
    if(end===i+1&&source[end]!=='(')continue;
    while(end<source.length){
      const more=source.slice(end,end+80).match(/^(?:[?!]?\.[A-Za-z_]\w*|!(?=[.[(])|<[\w., ?]+>(?=\())/);
      if(more){end+=more[0].length;continue}
      if(source[end]!=='('&&source[end]!=='[')break;
      const to=closing(source,end);
      // A template argument such as @<a>…</a> holds real markup. Keep it.
      if(to<0||/@<[a-z]/i.test(source.slice(end,to)))break;
      end=to;
    }
    fill(i,end,'x');i=end-1;
  }
  // Remaining C# statement lines inside code blocks, never a line with a tag.
  let offset=0;
  for(const text of out.join('').split('\n')){
    if(!/<\/?[a-z][\w-]*[\s/>]/.test(text)&&/^\s*(?:[{}]|(?:var|if|else|for|foreach|while|switch|case|return|await|string|int|bool|decimal|[\w.]+\s*\??=[^>])).*/.test(text)&&/[<>]/.test(text)&&/[;{}(),]\s*$/.test(text))
      fill(offset,offset+text.length,' ');
    offset+=text.length+1;
  }
  return out.join('');
}
// Server helpers render a control without a literal tag.
const helpers={TextBox:'input',CheckBox:'input',Password:'input',RadioButton:'input',Editor:'input',
  TextArea:'textarea',DropDownList:'select',ListBox:'select'};
function parseFile(ag,path,source,test,index){
  const lang=languages[extname(path).slice(1).toLowerCase()];
  const razor=/\.(cshtml|razor)$/i.test(path);
  const tree=ag.parse(lang,razor?maskRazor(source):source).root();
  const html=lang==='Html',js=['Tsx','JavaScript','TypeScript'].includes(lang);
  const resolveRoute=lang==='csharp'?controllerRoutes(source):literalRoute;
  if(!test)index.files.push(workflowFile(path,source,html||lang==='Tsx'));
  const declarations=html?[]:defs[js?'js':lang];
  const calls={java:'method_invocation',csharp:'invocation_expression',python:'call'};
  const kinds=html?['start_tag','self_closing_tag']:[...declarations,calls[lang]||'call_expression'];
  if(lang==='Tsx')kinds.push('jsx_opening_element','jsx_self_closing_element');
  const nodes=tree.findAll({rule:{any:[...kinds,'ERROR'].map(kind=>({kind}))}});
  const functions=new Map(),seen=new Map();
  const loc=node=>({path,line:line(node)});
  const enclosing=node=>node.ancestors().map(parent=>functions.get(parent.id())).find(Boolean);
  if(html)for(const match of source.matchAll(/\b(?:Partial|RenderPartial)(?:Async)?\(\s*["']([\w./-]+)["']/g))
    add(index.uses,basename(match[1],'.cshtml'),{path,line:source.slice(0,match.index).split('\n').length});
  for(const node of nodes){
    const kind=node.kind();
    if(kind==='ERROR'){index.gaps.push({...loc(node),reason:'Check syntax or template expressions'});continue}
    if(declarations.includes(kind)){
      if(kind==='variable_declarator'&&!['arrow_function','function_expression'].includes(node.field('value')?.kind()))continue;
      const name=node.field('name')?.text();
      if(!name)continue;
      const fn={...loc(node),name,calls:[]};
      functions.set(node.id(),fn);
      if(test||/^test_|Test(s)?$/.test(name))continue;
      add(index.defs,name,fn);
      const prefix=lang==='python'&&node.parent()?.kind()==='decorated_definition'?node.parent().children()[0].text():
        lang==='rust'&&node.prev()?.kind()==='attribute_item'?node.prev().text():
        node.namedChildren().filter(n=>['attribute_list','modifiers'].includes(n.kind())).map(n=>n.text()).join(' ');
      if(/\b(?:Http(?:Get|Post|Put|Patch|Delete)|Route|(?:Get|Post|Put|Patch|Delete|Request)Mapping|get|post|put|patch|delete|route)\b/.test(prefix))
        add(index.endpoints,resolveRoute(prefix),fn);
    }else if(kind.includes('tag')||kind.startsWith('jsx_')){
      const tag=node.field('name')?.text()||node.namedChildren()[0]?.text();
      if(!tag||/^(script|style|meta|link|head|title|html|body)$/i.test(tag))continue;
      const {start,end}=node.range();
      const attrs=razor?source.slice(start.index,end.index):node.text();
      const attr=key=>attrs.match(new RegExp('(?:^|\\s)'+key+'\\s*=\\s*["\']([\\w./:-]+)["\']','i'))?.[1];
      const component=tag==='partial'?basename(attr('name')||'','.cshtml'):/^[A-Z]/.test(tag)?tag:undefined;
      const owner=enclosing(node)?.name||basename(path,extname(path));
      if(component)add(index.uses,component,{...loc(node),owner});
      if(test){if(component)add(index.tests,component,loc(node));continue}
      const handlers=[...attrs.matchAll(/(?:^|\s)(?:@?on[\w:-]+|asp-action|asp-page-handler)\s*=\s*["'{]\s*(?:\(\)\s*=>\s*)?([\w$.]+)/gi)].map(m=>simple(m[1]));
      const key=[path,owner,tag,attr('id'),...handlers].join('/');
      const ordinal=(seen.get(key)||0)+1;
      seen.set(key,ordinal);
      const placement=attr('data-ctx-placement');
      if(!placement&&/\sdata-ctx-placement\s*=/i.test(attrs))index.gaps.push({...loc(node),reason:'Placement is computed. Review its possible values'});
      index.elements.push({...loc(node),tag,owner,component,handlers,action:attr('action'),
        placement,suggested:'ui-'+hash(key+'/'+ordinal).slice(0,12)});
    }else{
      const name=simple((node.field('function')||node.field('name'))?.text());
      if(!name)continue;
      const fn=enclosing(node);
      if(test||/^test_|Test(s)?$/.test(fn?.name||'')){
        add(index.tests,name,loc(node));continue;
      }
      const route=/^(?:fetch|get|post|put|delete|patch|route|MapGet|MapPost|MapPut|MapDelete|MapPatch)$/.test(name)?literalRoute(node.text()):undefined;
      if(route&&name!=='fetch'){
        const last=node.field('arguments')?.namedChildren().at(-1)?.text();
        if(last&&/^[\w$.]+$/.test(last))add(index.bindings,route,simple(last));
      }
      fn?.calls.push({name,line:line(node),route});
    }
  }
  if(razor&&!test)for(const match of source.replace(/@\*[\s\S]*?\*@/g,text=>text.replace(/\S/g,' '))
    .matchAll(/\bHtml\.(TextBox|CheckBox|Password|RadioButton|Editor|TextArea|DropDownList|ListBox)(?:For)?\(/g)){
    const end=closing(source,match.index+match[0].length-1);
    const call=source.slice(match.index,end<0?match.index+match[0].length:end);
    const field=call.match(/\(\s*(?:\w+\s*=>\s*\w+\.([\w.]+)|"([\w.]+)")/);
    const name=field?.[1]||field?.[2],owner=basename(path,extname(path));
    const key=[path,owner,helpers[match[1]],name].join('/'),ordinal=(seen.get(key)||0)+1;
    seen.set(key,ordinal);
    index.elements.push({path,line:source.slice(0,match.index).split('\n').length,tag:helpers[match[1]],owner,handlers:[],field:name,
      placement:call.match(/\bdata_ctx_placement\s*=\s*"([\w./:-]+)"/)?.[1],suggested:'ui-'+hash(key+'/'+ordinal).slice(0,12)});
  }
}

// Return a compact graph. Multiple matches are leads, never a chosen overload.
// The keys join handlers -> definitions -> calls -> routes and back to tests.
export function analyze(root,product,roots){
  const ag=parsers(root);
  const layers=inventory(root,'HEAD',roots,false,true);
  const index={defs:new Map(),uses:new Map(),tests:new Map(),endpoints:new Map(),bindings:new Map(),elements:[],files:[],gaps:[]};
  let parsed=0;
  for(const layer of ['frontend','backend','tests'])for(const {path,digest} of layers[layer]){
    if(!languages[extname(path).slice(1).toLowerCase()]){
      if(!/\.(css|scss)$/i.test(path))index.gaps.push({path,reason:'Unsupported grammar'});
      continue;
    }
    const bytes=diskBytes(root,path);
    if(!bytes||hash(bytes)!==digest)throw Error('Source changed during analysis. Retry.');
    const test=layer==='tests'||/(?:^|\/)test_|(?:Tests?|_test)\./.test(path);
    parseFile(ag,path,bytes.toString(),test,index);
    parsed++;
  }
  for(const [route,names] of index.bindings)for(const name of names)
    for(const fn of index.defs.get(name)||[])add(index.endpoints,route,fn);
  const references=new Map();
  for(const [name,fns] of index.defs)for(const fn of fns)for(const call of fn.calls)
    if(index.defs.has(call.name))add(references,call.name,{path:fn.path,line:call.line,caller:name});
  return {status:'candidates',product,parsed,elements:index.elements,unmarked:index.elements.filter(e=>!e.placement).length,
    workflows:workflows(index.files,index.endpoints),
    usages:Object.fromEntries(index.uses),definitions:Object.fromEntries(index.defs),callers:Object.fromEntries(references),
    endpoints:Object.fromEntries(index.endpoints),tests:Object.fromEntries(index.tests),gaps:index.gaps};
}
