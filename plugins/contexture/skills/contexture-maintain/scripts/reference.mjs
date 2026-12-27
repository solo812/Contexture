// Generated product knowledge: rule pages, features, screens and their evidence, read
// from what the host already has. The refresh writes reference.json; every reader merges
// it with the records people wrote. apply.mjs imports this module,
// so it must not import apply.mjs.
import {explainTests} from './test-explanations.mjs';
import {createHash} from 'node:crypto';
import {lstatSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {basename,join} from 'node:path';
import {pages,words} from './pages.mjs';
import {templateKeys} from './pages/surface.mjs';

export const format='contexture-reference/1';
const layerNames=['frontend','backend','tests','documentation'];
const order=(a,b)=>a<b?-1:a>b?1:0;
const unique=list=>[...new Set(list)];
const short=(text,limit=300)=>{
  const flat=text.replace(/\s+/g,' ').trim();
  if(flat.length<=limit)return flat;
  const head=flat.slice(0,limit+1);
  const end=Math.max(...[...head.matchAll(/[.!?](?=\s|$)/g)].map(m=>m.index+1),0);
  if(end>=limit/3)return head.slice(0,end);
  return head.slice(0,head.lastIndexOf(' ',limit-1)>0?head.lastIndexOf(' ',limit-1):limit-1)+'…';
};
// Keys stay readable and within the 64 characters record stores accept.
export function keyOf(text){
  const key=text.toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/^-+|-+$/g,'')||'item';
  return key.length<=64?key:key.slice(0,55).replace(/-+$/,'')+'-'+createHash('sha256').update(key).digest('hex').slice(0,8);
}
export const kebab=name=>name.replace(/([a-z0-9])([A-Z])/g,'$1-$2').replace(/([A-Z])([A-Z][a-z])/g,'$1-$2')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

// A Rule ID is upper case letters and digits joined by hyphens or underscores, with at
// least one letter. Headings also need a digit or a hyphen, so "NOTE: ..." is no rule.
const ruleShape=/^(?=[A-Z0-9_-]*[A-Z])[A-Z0-9]+(?:[-_]+[A-Z0-9]+)*$/;
export const isRuleId=id=>typeof id==='string'&&id.length<=120&&ruleShape.test(id);
const ruleHeading=/^([A-Z0-9]+(?:[-_]+[A-Z0-9]+)*)\s*(?::|—|–)\s*(\S.*)$/;
function headingRule(text){
  const match=ruleHeading.exec(text);
  return match&&isRuleId(match[1])&&/[-\d]/.test(match[1])?{id:match[1],title:match[2].trim()}:null;
}

// HTML entities without a library: the named ones rule pages use, and every numeric one.
const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',mdash:'—',ndash:'–',hellip:'…',rsquo:'’',lsquo:'‘',
  rdquo:'”',ldquo:'“',middot:'·',times:'×',rarr:'→',larr:'←',harr:'↔',copy:'©',reg:'®',trade:'™',deg:'°',plusmn:'±',
  le:'≤',ge:'≥',ne:'≠',bull:'•',laquo:'«',raquo:'»',minus:'−',frac12:'½',sect:'§',para:'¶',shy:'',zwj:'',zwnj:'',
  eacute:'é',egrave:'è',aacute:'á',agrave:'à',oacute:'ó',uuml:'ü',ouml:'ö',auml:'ä',szlig:'ß',ccedil:'ç',ntilde:'ñ',check:'✓',cross:'✗'};
export const decode=text=>text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,8});/gi,(all,name)=>{
  if(name[0]!=='#')return Object.hasOwn(named,name)?named[name]:Object.hasOwn(named,name.toLowerCase())?named[name.toLowerCase()]:all;
  const code=name[1]==='x'||name[1]==='X'?parseInt(name.slice(2),16):Number(name.slice(1));
  return code>0&&code<=0x10ffff?String.fromCodePoint(code):all;
});
const clean=text=>text.replace(/[\s ]+/g,' ').trim();
// Saved wording often carries the Touches line and drops list dashes; neither is drift.
const comparable=text=>clean(String(text??'').replace(/^[ \t]*[-*•][ \t]+/gm,'')).replace(/\s*Touches:[^.]*$/i,'');

// Collects a page's blocks into rules. HTML and Markdown both feed it.
function collector(){
  const page={key:null,keyText:null,title:null,summary:null,lead:null,rules:[]};
  let rule=null;
  const keyText=text=>/\bFeature ID\b\s*:?\s*`?([a-z0-9][a-z0-9-]*)`?/i.exec(text)?.[1];
  const close=()=>{
    if(!rule)return;
    const touches=rule.blocks.find(b=>/(^|\s)rule-touches(\s|$)/.test(b.cls)||/^Touches:/i.test(b.text));
    let text='';
    let previous=null;
    for(const b of rule.blocks){
      if(b===touches)continue;
      const line=b.tag==='li'?'- '+b.text:b.text;
      text+=text?(b.tag==='li'&&previous==='li'?'\n':'\n\n')+line:line;
      previous=b.tag;
    }
    page.rules.push({id:rule.id,title:rule.title||rule.id,text,touches:touches?touches.text.replace(/^Touches:\s*/i,''):''});
    rule=null;
  };
  return {page,close,
    open(id){close();rule={id,title:null,blocks:[],byElement:true}},
    get inElement(){return !!rule?.byElement},
    block(tag,cls,text){
      const level=/^h([1-6])$/.exec(tag)?.[1];
      if(rule?.byElement){
        if(level&&rule.title===null){
          const found=headingRule(text);
          rule.title=found?.id===rule.id?found.title:text.startsWith(rule.id)?text.slice(rule.id.length).replace(/^\s*[:—–-]\s*/,''):text;
        }else rule.blocks.push({tag,cls,text});
        return;
      }
      const found=level>=2&&level<=4?headingRule(text):null;
      if(found){close();rule={id:found.id,title:found.title,blocks:[],level:Number(level)};return}
      if(rule&&level&&Number(level)<=rule.level)close();
      if(rule){rule.blocks.push({tag,cls,text});return}
      const key=keyText(text);
      if(key&&!page.keyText){page.keyText=key;return}
      if(level==='1'&&page.title===null)page.title=text;
      else if(/(^|\s)page-summary(\s|$)/.test(cls)&&page.summary===null)page.summary=text;
      else if(!level&&!/(^|\s)page-key(\s|$)/.test(cls)&&page.lead===null&&!page.rules.length&&page.title!==null)page.lead=text;
    }};
}

const voids=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const blockTags=new Set(('address article aside blockquote caption dd details div dl dt fieldset figcaption figure footer form '+
  'h1 h2 h3 h4 h5 h6 header li main nav ol p pre section summary table tbody td tfoot th thead tr ul').split(' '));
const attributePattern=/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
function attributes(text){
  const attrs={};
  for(const m of text.matchAll(attributePattern)){
    const name=m[1].toLowerCase();
    if(!Object.hasOwn(attrs,name))attrs[name]=decode(m[2]??m[3]??m[4]??'');
  }
  return attrs;
}
// A small tokenizer: text, start and end tags. Comments, doctype, scripts and styles are skipped.
function* tokens(html){
  const lower=html.toLowerCase(),end=html.length;
  let i=0;
  while(i<end){
    const lt=html.indexOf('<',i);
    if(lt<0){yield {type:'text',text:html.slice(i)};return}
    if(lt>i)yield {type:'text',text:html.slice(i,lt)};
    if(html.startsWith('<!--',lt)){const stop=html.indexOf('-->',lt+4);i=stop<0?end:stop+3;continue}
    const name=/^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(html.slice(lt,lt+64));
    if(!name){
      if(html[lt+1]==='!'||html[lt+1]==='?'){const stop=html.indexOf('>',lt);i=stop<0?end:stop+1}
      else{yield {type:'text',text:'<'};i=lt+1}
      continue;
    }
    let j=lt+name[0].length,quote=null;
    for(;j<end;j++){
      const c=html[j];
      if(quote){if(c===quote)quote=null}
      else if(c==='"'||c==="'")quote=c;
      else if(c==='>')break;
    }
    const tag=name[2].toLowerCase(),inner=html.slice(lt+name[0].length,j);
    i=j+1;
    if(name[1]){yield {type:'end',tag};continue}
    yield {type:'start',tag,attrs:attributes(inner),closed:/\/\s*$/.test(inner)};
    if(tag==='script'||tag==='style'){
      const stop=lower.indexOf('</'+tag,i);
      i=stop<0?end:stop;
    }
  }
}

export function parseHtml(html){
  const c=collector();
  const stack=[];
  let parts=null,element=null;
  const flush=()=>{
    if(!parts)return;
    const text=clean(parts.join(''));
    const top=stack.at(-1)||{tag:'body',cls:''};
    parts=null;
    if(text)c.block(top.tag,top.cls,text);
  };
  for(const token of tokens(html)){
    if(token.type==='text'){
      (parts??=[]).push(decode(token.text));
      continue;
    }
    const {tag}=token;
    if(token.type==='start'){
      if(token.attrs['data-feature']&&!c.page.key)c.page.key=token.attrs['data-feature'];
      if(tag==='br'){flush();continue}
      const ruleId=token.attrs.id;
      const opens=!voids.has(tag)&&!token.closed&&isRuleId(ruleId)&&!c.inElement;
      if(blockTags.has(tag)||opens)flush();
      if(opens){c.open(ruleId);element={tag,depth:0}}
      if(element&&element.tag===tag&&!voids.has(tag)&&!token.closed)element.depth++;
      if(blockTags.has(tag)&&!token.closed)stack.push({tag,cls:token.attrs.class||''});
      continue;
    }
    if(blockTags.has(tag)||element?.tag===tag)flush();
    if(blockTags.has(tag)){
      const at=stack.findLastIndex(e=>e.tag===tag);
      if(at>=0)stack.length=at;
    }
    if(element?.tag===tag&&--element.depth===0){c.close();element=null}
  }
  flush();
  c.close();
  return c.page;
}

const markdownInline=text=>decode(text.replace(/<[^>]+>/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/`([^`]*)`/g,'$1')
  .replace(/\*\*([^*]+)\*\*/g,'$1').replace(/__([^_]+)__/g,'$1').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g,'$1$2'));
export function parseMarkdown(text){
  const c=collector();
  let lines=[],kind='p',fence=null;
  const flush=()=>{
    if(lines.length)c.block(kind,'',kind==='pre'?lines.join('\n').trim():clean(markdownInline(lines.join(' '))));
    lines=[];kind='p';
  };
  for(const raw of text.split(/\r?\n/)){
    const marker=/^\s*(```|~~~)/.exec(raw)?.[1];
    if(fence){
      if(marker===fence){flush();fence=null}else lines.push(raw);
      continue;
    }
    if(marker){flush();fence=marker;kind='pre';continue}
    const heading=/^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw);
    if(heading){
      flush();
      if(!c.page.keyText){const key=/\bFeature ID\b\s*:?\s*`([a-z0-9][a-z0-9-]*)`/i.exec(heading[2])?.[1];if(key)c.page.keyText=key}
      c.block('h'+heading[1].length,'',clean(markdownInline(heading[2])));
      continue;
    }
    if(!raw.trim()){flush();continue}
    const item=/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if(item){flush();kind='li';lines.push(item[1]);continue}
    if(/^Touches:/i.test(raw.trim()))flush();
    lines.push(raw.trim());
  }
  flush();
  c.close();
  return c.page;
}

export function parsePage(path,text){
  const parsed=/\.mdx?$/i.test(path)?parseMarkdown(text):parseHtml(text);
  const stem=basename(path).replace(/\.[^.]+$/,'');
  const raw=parsed.key||parsed.keyText||stem;
  return {path,key:keyOf(kebab(raw)),explicit:!!(parsed.key||parsed.keyText),title:parsed.title||words(stem),
    summary:parsed.summary||parsed.lead||'',rules:parsed.rules};
}

// Rule pages: the manifest's rule directories when set, otherwise any documentation
// page with at least two rule headings. Duplicate IDs keep the first page by path.
export function rulePages(docs,dirs){
  const pages=[],warnings=[],seen=new Map();
  for(const path of [...docs.keys()].sort(order)){
    if(dirs?.length&&!dirs.some(dir=>path.startsWith(dir.replace(/\/+$/,'')+'/')))continue;
    const page=parsePage(path,docs.get(path));
    if(dirs?.length?!page.rules.length&&!page.explicit:page.rules.length<2)continue;
    const rules=[];
    for(const rule of page.rules){
      const first=seen.get(rule.id.toUpperCase());
      if(first){warnings.push(rule.id+' appears in '+first+' and '+path+'. Kept the first.');continue}
      seen.set(rule.id.toUpperCase(),path);
      rules.push(rule);
    }
    pages.push({...page,rules});
  }
  return {pages,warnings};
}

// Rule IDs cited by a file, read once during the inventory. Test files also note the
// test that holds each citation, where a cheap per-language pattern finds it.
// Short identifiers are often ordinary symbols. Require a label for those.
const citation=/(?<![A-Za-z0-9_-])(?:[A-Z0-9][A-Z0-9_]*(?:-+[A-Z0-9_]+)+|Rules?:[ \t]+([A-Z0-9_]+))(?![A-Za-z0-9_]|-[A-Za-z0-9])/g;
function testDeclarations(text,path){
  const found=[];
  if(/\.cs$/i.test(path)){
    for(const m of text.matchAll(/\[(?:Fact|Theory|Test|TestMethod|TestCase|SkippableFact)\b[^\]\n]*\]/g)){
      const after=text.slice(m.index,m.index+600);
      const name=/\b(?:Task|ValueTask|void)(?:<[^>\n]*>)?\s+([A-Za-z_]\w*)\s*[(<]/.exec(after)?.[1];
      if(name&&!(found.at(-1)?.name===name&&m.index-found.at(-1).start<600))found.push({start:m.index,name});
    }
  }else if(/\.(?:[mc]?jsx?|tsx?)$/i.test(path)){
    for(const m of text.matchAll(/(?<![\w.$])(?:test|it)(?:\.(?:only|skip|todo))?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)){
      found.push({start:m.index,name:m[2]});
    }
  }
  return found;
}
const onlyCommentsBetween=text=>text.split('\n').every(line=>/^\s*(?:$|\/\/|\/\*|\*|\[|#)/.test(line));
export function cite(text,testPath){
  const found=new Map();
  if(!/[A-Z0-9]-[A-Z0-9]|Rules?:/.test(text))return found;
  let tests=null;
  for(const m of text.matchAll(citation)){
    const id=m[1]||m[0];
    if(!/[A-Z]/.test(id))continue;
    if(!found.has(id))found.set(id,new Set());
    if(!testPath)continue;
    tests??=testDeclarations(text,testPath);
    let name='';
    // A comment just above a test belongs to that test; anything else to the test around it.
    const lineStart=text.lastIndexOf('\n',m.index)+1,lineEnd=text.indexOf('\n',m.index);
    const next=tests.find(t=>t.start>=m.index);
    if(next&&lineEnd>=0&&lineEnd<=next.start&&/^\s*(?:\/\/|\/\*|\*|#)/.test(text.slice(lineStart,m.index))&&
      onlyCommentsBetween(text.slice(lineEnd+1,next.start)))name=next.name;
    else name=tests.findLast(t=>t.start<=m.index)?.name||'';
    found.get(id).add(name);
  }
  return found;
}
// Keeps each file's bytes for the page reader, so a committed refresh reads the same
// snapshot as the inventory and nothing is read twice.
export function scanner(){
  const docs=new Map(),citations=new Map(),contents=new Map();
  return {docs,citations,contents,visit(path,layer,bytes){
    contents.set(path,bytes);
    const text=bytes.toString('utf8');
    if(layer==='documentation'){
      if(/\.(?:html?|mdx?)$/i.test(path))docs.set(path,text);
      return;
    }
    const found=cite(text,layer==='tests'?path:null);
    if(found.size)citations.set(path,found);
  }};
}

// Routes compare without optional params, param names or case.
export function routeKey(route){
  if(typeof route!=='string')return '';
  const split=route.search(/\?[A-Za-z_][\w.-]*=/);
  const path=(split<0?route:route.slice(0,split)).split('/').filter(s=>s&&!/^:[^/]*\?$/.test(s))
    .map(s=>s.startsWith(':')?':':s.toLowerCase()).join('/');
  const query=split<0?'':route.slice(split+1).split('&').map(pair=>{
    const [name,value='']=pair.split('=');
    return name.toLowerCase()+'='+(value.startsWith(':')?':':value.toLowerCase());
  }).sort().join('&');
  return '/'+path+(query?'?'+query:'');
}

// Does a concrete address (/acme/Customers/Details/42?view=air-testing) or another
// template fall under a route template? Literal segments compare without case.
export function routeMatches(template,target){
  const parse=route=>{
    const split=route.search(/\?[A-Za-z_][\w.-]*=/);
    const path=(split<0?route:route.slice(0,split)).split('/').filter(Boolean);
    const query=new Map((split<0?'':route.slice(split+1)).split('&').filter(Boolean).map(pair=>{
      const at=pair.indexOf('=');return [pair.slice(0,at<0?pair.length:at).toLowerCase(),at<0?'':pair.slice(at+1)];
    }));
    return {path,query};
  };
  const t=parse(template),u=parse(String(target).split('#')[0]);
  const optional=t.path.length&&/^:[^/]*\?$/.test(t.path.at(-1))?1:0;
  if(u.path.length>t.path.length||u.path.length<t.path.length-optional)return false;
  for(let i=0;i<u.path.length;i++){
    const want=t.path[i];
    if(!want.startsWith(':')&&!u.path[i].startsWith(':')&&want.toLowerCase()!==u.path[i].toLowerCase())return false;
  }
  for(const [name,value] of t.query){
    if(!u.query.has(name))return false;
    if(!value.startsWith(':')&&!u.query.get(name).startsWith(':')&&value.toLowerCase()!==u.query.get(name).toLowerCase())return false;
  }
  return true;
}

const cap=(lines,limit=12)=>lines.length>limit?[...lines.slice(0,limit),'and '+(lines.length-limit)+' more']:lines;
const placeholderText=/^Source map for .+\. The feature behavior needs review\.$/;
export const isPlaceholder=record=>record?.managed===true&&placeholderText.test(record.summary||'')&&
  (record.history||[]).every(h=>h.actor==='Contexture');

function record(kind,key,title,summary,source,links,fields,summaryField){
  return {id:kind+':'+key,kind,key,title,summary,source,row:0,links,fields,
    // A rule's wording belongs to its page. Editing the others in the portal saves a written record.
    editable:kind==='business-rule'?[]:['Title',summaryField],
    title_field:'Title',summary_field:summaryField,version:1,history:[],generated:true};
}

// Files go to the most specific documented page or written feature: <feature>-<use case>, then the
// feature, each also tried with the root's name in front (core-, command-). A file
// outside any Features folder joins the feature most of its cited rules belong to.
function assign(files,roots,featureKeys,ruleFeature,citations){
  const ordered=[...roots].sort((a,b)=>b.length-a.length);
  const owner=new Map(),names=new Map();
  for(const {path} of files){
    const root=ordered.find(r=>r==='.'||path.startsWith(r+'/'));
    const prefix=!root||root==='.'?'':keyOf(kebab(root.split('/').at(-1)));
    const folder=/(?:^|\/)Features\/([^/]+)\//i.exec(path)?.[1];
    if(folder){
      const feature=kebab(folder),useCase=/\/UseCases\/([^/]+)\//i.exec(path)?.[1];
      const candidates=unique([...(useCase?[prefix&&prefix+'-'+feature+'-'+kebab(useCase),feature+'-'+kebab(useCase)]:[]),
        prefix&&prefix+'-'+feature,feature].filter(Boolean).map(keyOf));
      const key=candidates.find(k=>featureKeys.has(k))||keyOf(feature);
      owner.set(path,key);
      if(!names.has(key))names.set(key,words(folder));
      continue;
    }
    const counts=new Map();
    let total=0;
    for(const id of citations.get(path)?.keys()||[]){
      const feature=ruleFeature.get(id);
      if(!feature)continue;
      total++;
      counts.set(feature,(counts.get(feature)||0)+1);
    }
    const best=[...counts].sort((a,b)=>b[1]-a[1]||order(a[0],b[0]))[0];
    if(best&&best[1]*2>total){owner.set(path,best[0]);continue}
    const group=prefix||path.split('/').slice(0,-1)[0]||'application';
    const key=keyOf(kebab(group));
    owner.set(path,key);
    if(!names.has(key))names.set(key,words(group));
  }
  return {owner,names};
}

// Authored records: every JSON record under the product folder except placeholders
// the refresh used to write. Paths are checked so a link can never redirect a read.
export function authoredRecords(dir,{strict=false}={}){
  const records=[],managed=[];
  if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())return {records,managed};
  if(realpathSync(dir)!==dir)throw Error('Unexpected link in Contexture data');
  const entries=readdirSync(dir,{withFileTypes:true});
  if(strict&&entries.some(e=>e.isSymbolicLink()))throw Error('Unexpected link in Contexture data');
  for(const entry of entries.filter(e=>e.isDirectory()).sort((a,b)=>order(a.name,b.name))){
    const folder=join(dir,entry.name);
    for(const name of readdirSync(folder).filter(n=>n.endsWith('.json')).sort(order)){
      const file=join(folder,name);
      const stat=lstatSync(file);
      if(!stat.isFile())throw Error('Unexpected link in Contexture data');
      const value=JSON.parse(readFileSync(file));
      if(strict&&(value?.id!==value?.kind+':'+value?.key||entry.name!==value?.kind+'s'||name!==value?.key+'.json'||
        !Number.isInteger(value?.version)||value.version<1||!Array.isArray(value.editable)||
        !Array.isArray(value?.links)||!value.links.every(id=>typeof id==='string')||
        !value.fields||typeof value.fields!=='object'||Array.isArray(value.fields)))
        throw Error('Invalid record in '+entry.name+'/'+name);
      if(typeof value?.id!=='string'||typeof value.kind!=='string')continue;
      (value.managed?managed:records).push({record:value,file,folder:entry.name});
    }
  }
  return {records,managed};
}

function citationFields(found){
  const code=[...(found?.code||[])].sort(order);
  const tests=[...(found?.tests||[])].sort((a,b)=>order(a[0],b[0])).flatMap(([path,set])=>{
    const named=[...set].filter(Boolean).sort(order);
    return named.length?named.map(name=>path+' · '+name):[path];
  });
  return {'Implemented in':cap(code).join('\n'),Tests:cap(tests).join('\n')};
}

// A former page's copied lists are snapshots. An empty result must mask them too.
// Keep curated lists, subsequent edits and the owner's protection scope intact.
function writtenEvidence(rule,found){
  const snapshot=String(rule.fields['Verification status']||'').startsWith('Authored in Contexture from the former rule page ');
  const fields=citationFields(found);
  for(const name of Object.keys(fields)){
    const saved=String(rule.fields[name]||'').trim();
    const protectedFiles=name==='Implemented in'&&String(rule.fields['Protected paths']||'').trim();
    const edited=Array.isArray(rule.history)&&rule.history.some(row=>row?.field===name);
    if(protectedFiles||edited||(saved?!snapshot:!fields[name]))delete fields[name];
  }
  return fields;
}

export function withRuleEvidence(record,reference){
  const row=reference?.ruleEvidence?.[record.id];
  if(!row?.ruleId||record.generated||ruleIdOf(record)?.toUpperCase()!==row.ruleId)return record;
  const fields={...record.fields};
  for(const name of ['Implemented in','Tests']){
    if(name==='Implemented in'&&String(fields['Protected paths']||'').trim())continue;
    if(typeof row[name]==='string')fields[name]=row[name];
  }
  return {...record,fields};
}

export function build({repo,product,roots,layers,scan,rules:ruleDirs,authored=[],screens=[]}){
  const files=layerNames.flatMap(layer=>(layers[layer]||[]).map(f=>({path:f.path,layer})));
  const layerOf=new Map(files.map(f=>[f.path,f.layer]));
  const {pages,warnings}=rulePages(scan.docs,ruleDirs);
  const pageOf=new Map();
  for(const page of pages){
    if(pageOf.has(page.key)){
      warnings.push(page.path+' uses the feature key '+page.key+' of '+pageOf.get(page.key).path+'. Its rules join that feature.');
      pageOf.get(page.key).rules.push(...page.rules);
    }else pageOf.set(page.key,{...page,rules:[...page.rules]});
  }
  const ruleFeature=new Map();
  for(const page of pageOf.values())for(const rule of page.rules)ruleFeature.set(rule.id,page.key);
  // A written feature keeps its files after its page is removed.
  const written=new Map(authored.filter(r=>r.kind==='feature').map(r=>[r.id.slice('feature:'.length),r]));
  const {owner,names}=assign(files,roots,new Set([...pageOf.keys(),...written.keys()]),ruleFeature,scan.citations);
  for(const page of pages)owner.set(page.path,page.key);

  const authoredRules=new Map(),authoredRoutes=new Map(),authoredIds=new Set();
  for(const r of authored){
    authoredIds.add(r.id);
    const ruleId=ruleIdOf(r);
    if(ruleId)authoredRules.set(ruleId.toUpperCase(),r);
    if(r.kind==='screen'&&typeof r.fields?.Route==='string')authoredRoutes.set(routeKey(r.fields.Route),r);
  }
  // Evidence: exact, whole-token citations of known Rule IDs outside the docs.
  const evidence=new Map();
  for(const [path,found] of scan.citations){
    const layer=layerOf.get(path);
    if(!layer||layer==='documentation')continue;
    for(const [id,tests] of found){
      if(!ruleFeature.has(id)&&!authoredRules.has(id))continue;
      if(!evidence.has(id))evidence.set(id,{code:new Set(),tests:new Map()});
      if(layer==='tests'){
        const names=evidence.get(id).tests.get(path)||new Set();
        for(const name of tests)names.add(name);
        evidence.get(id).tests.set(path,names);
      }else evidence.get(id).code.add(path);
    }
  }
  const records=[],links=new Map(),drift=[];
  const link=(id,target)=>{if(!links.has(id))links.set(id,new Set());links.get(id).add(target)};

  // Features
  const members=new Map();
  for(const {path,layer} of files){
    const key=owner.get(path);
    if(!members.has(key))members.set(key,{frontend:[],backend:[],tests:[],documentation:[]});
    members.get(key)[layer].push(path);
  }
  for(const key of pageOf.keys())if(!members.has(key))members.set(key,{frontend:[],backend:[],tests:[],documentation:[]});
  const features=new Map();
  for(const [key,lists] of members){
    const page=pageOf.get(key);
    const title=page?.title||written.get(key)?.title||names.get(key)||words(key);
    const description=page?page.summary||'Documented on '+page.path+'.':'Not documented yet.';
    const fields={Title:title,Description:description};
    if(page)fields['Canonical source']=page.path;
    fields['Documentation status']=page?'Documented':'Undocumented';
    for(const layer of layerNames)fields[layer]=lists[layer].sort(order).join('\n');
    // A use-case page (customers-merge-customers) belongs to its feature's page (customers).
    const parent=page&&[...pageOf.keys()].filter(p=>p!==key&&key.startsWith(p+'-')).sort((a,b)=>b.length-a.length)[0];
    const feature=record('feature',key,title,short(description),page?'Rule page':'Source map',parent?['feature:'+parent]:[],fields,'Description');
    features.set(key,feature);
    records.push(feature);
  }

  // Rules
  const ruleEvidence=new Map();
  let implemented=0,tested=0,total=0;
  for(const page of pageOf.values())for(const rule of page.rules){
    total++;
    const citations=citationFields(evidence.get(rule.id));
    if(citations['Implemented in'])implemented++;
    if(citations.Tests)tested++;
    const feature='feature:'+page.key;
    const source=page.path+'#'+rule.id;
    const mine=authoredRules.get(rule.id.toUpperCase());
    if(mine){
      if(!mine.links?.includes(feature))link(mine.id,feature);
      if(comparable(mine.fields?.['Canonical text'])!==comparable(rule.text))drift.push({id:mine.id,rule:rule.id,source,text:rule.text});
      continue;
    }
    const fields={Title:rule.title,'Rule ID':rule.id,'Canonical text':rule.text,'Canonical source':source,Scope:feature};
    if(rule.touches)fields.Touches=rule.touches;
    Object.assign(fields,citations);
    fields['Verification status']='Approved wording from the rule page.';
    records.push(record('business-rule',keyOf(rule.id),rule.title,short(rule.text),'Rule page',[feature],fields,'Canonical text'));
  }

  // Count standalone written rules alongside rule pages, once per identity.
  // A pointer is traceability only. Never promote a link to a verified outcome.
  const linkedTests=new Set(authored.filter(r=>r.kind==='test'&&r.fields?.Criteria).flatMap(t=>t.links||[]));
  let standalone=0;
  for(const r of authored){
    const ruleId=ruleIdOf(r)?.toUpperCase();
    if(r.kind!=='business-rule'||ruleFeature.has(ruleId))continue;
    standalone++;
    total++;
    const citations=isRuleId(ruleId)?writtenEvidence(r,evidence.get(ruleId)):{};
    if(Object.keys(citations).length)ruleEvidence.set(r.id,{ruleId,...citations});
    const fields={...r.fields,...citations};
    const sourcePaths=[fields['Implemented in'],fields['Protected paths']]
      .flatMap(raw=>String(raw||'').split('\n')).concat((r.evidence||[]).map(e=>e.path));
    if(sourcePaths.some(path=>['frontend','backend'].includes(layerOf.get(path))))implemented++;
    if(linkedTests.has(r.id)||String(fields.Tests||'').split('\n')
      .some(row=>layerOf.get(row.split(' · ')[0])==='tests'))tested++;
  }

  // Static explanations are leads. A cited rule, test name or assertion never creates a runner receipt.
  const ruleByKey=new Map([...authored,...records].filter(r=>r.kind==='business-rule')
    .map(r=>[String(ruleIdOf(r)||r.key).toUpperCase(),r.id]));
  for(const {path} of layers.tests||[]){
    const text=scan.contents.get(path)?.toString('utf8');
    if(!text)continue;
    const cases=explainTests(path,text);
    if(!cases.length){
      warnings.push(path+' has no recognized test declarations. Inspect the runner or document cases manually.');
      continue;
    }
    for(const item of cases){
      const feature='feature:'+owner.get(path);
      const ids=[...(scan.citations.get(path)||[])].filter(([,names])=>names.has(item.title))
        .map(([code])=>ruleByKey.get(code)).filter(Boolean);
      const fields={Title:item.title,Description:item.summary,Scope:feature,...item.fields};
      const test=record('test',item.key,item.title,item.summary,'Test source',unique([feature,...ids]),fields,'Description');
      test.editable=[];
      records.push(test);
    }
  }

  // Screens: one per page and per tab or view, unless a person already described it.
  const used=new Set(records.map(r=>r.id));
  const screenRecords=[];
  const templates=new Map();
  const sortedScreens=[...screens].filter(s=>typeof s?.route==='string').map(s=>({...s,
    // The page reader's route already carries a tab's query condition; add it only when missing.
    full:/\?[A-Za-z_][\w.-]*=/.test(s.route)||!s.view?.name||s.view.value==null?s.route:s.route+'?'+s.view.name+'='+s.view.value}))
    .sort((a,b)=>order(a.full,b.full));
  const documented=key=>pageOf.has(key);
  const featureWords=new Map([...pageOf.keys()].map(key=>[key,new Set([...stems(features.get(key).title),...stems(key.replace(/-/g,' '))])]));
  const known=ids=>[...ids].filter(id=>ruleFeature.has(id));
  const spanRules=({path,start,end})=>{
    const bytes=scan.contents.get(path);
    if(!bytes||!Number.isInteger(start)||!Number.isInteger(end))return [];
    return known(cite(bytes.toString('utf8').split('\n').slice(Math.max(0,start-1),end).join('\n'),null).keys());
  };
  const tally=(ids,into=new Map())=>{for(const id of ids)into.set(ruleFeature.get(id),(into.get(ruleFeature.get(id))||0)+1);return into};
  const best=counts=>[...counts].sort((a,b)=>b[1]-a[1]||order(a[0],b[0]))[0];
  for(const screen of sortedScreens){
    const shadow=authoredRoutes.get(routeKey(screen.full));
    const paths=unique([...(screen.files||[]).map(f=>typeof f==='string'?f:f?.path),screen.template].filter(Boolean)).sort(order);
    // Retain the file provenance that would otherwise disappear when a page
    // combines its rules. Include uncited templates to detect ambiguous keys.
    for(const path of paths){
      if(templates.has(path)||!scan.contents.has(path)||!/\.(cshtml|razor|html?|[jt]sx|vue|svelte)$/i.test(path))continue;
      const keys=templateKeys(path,scan.contents.get(path).toString('utf8'));
      const rules=unique([...(scan.citations.get(path)?.keys()||[])].map(code=>ruleByKey.get(code)).filter(Boolean));
      templates.set(path,{keys,rules});
    }
    const primary=screen.primary?.length?screen.primary:paths;
    // A page's own rules: its own files and its handler's lines, never the whole controller.
    const spans=Array.isArray(screen.handler)?screen.handler.filter(h=>typeof h?.path==='string'):[];
    const spanFiles=new Set(spans.map(h=>h.path));
    const ownFiles=primary.filter(p=>!spanFiles.has(p)&&(spans.length||!/Controller(?:\.\w+)?\.cs$/i.test(p)));
    const own=unique([...ownFiles.flatMap(p=>known(scan.citations.get(p)?.keys()||[])),...spans.flatMap(spanRules)]);
    const votes=new Map();
    for(const path of primary){
      const key=owner.get(path);
      if(key)votes.set(key,(votes.get(key)||0)+1);
    }
    let featureKey=best(votes)?.[0];
    // A catch-all or undocumented folder hands the page to the documented feature most of its rules belong to.
    const ruleVotes=tally(own);
    const leading=best(ruleVotes);
    if((!featureKey||!documented(featureKey))&&leading&&leading[1]*2>own.length)featureKey=leading[0];
    const feature=featureKey?'feature:'+featureKey:null;
    if(shadow){
      if(feature&&!shadow.links?.includes(feature))link(shadow.id,feature);
      continue;
    }
    // Related features: the page title's words all in a documented feature's name, then the
    // features its own files, handler lines and calls cite most. At most three.
    const calls=Array.isArray(screen.calls)?screen.calls.filter(p=>typeof p==='string'):[];
    const cites=tally(calls.flatMap(p=>known(scan.citations.get(p)?.keys()||[])),new Map(ruleVotes));
    const significant=[...stems(screen.title||'')].filter(w=>w.length>1&&!genericTitle.has(w));
    // One word ("Contacts") is too loose to name a feature; a matched page's use-case children add nothing.
    const matched=significant.length>1?[...featureWords].filter(([key,set])=>key!==featureKey&&significant.every(w=>set.has(w))).map(([key])=>key):[];
    const named=matched.filter(key=>!matched.some(p=>p!==key&&key.startsWith(p+'-')));
    const related=unique([
      ...named.sort((a,b)=>(cites.get(b)||0)-(cites.get(a)||0)||a.length-b.length||order(a,b)),
      ...[...cites].filter(([key,n])=>key!==featureKey&&n>=2).sort((a,b)=>b[1]-a[1]||order(a[0],b[0])).map(([key])=>key)
    ]).slice(0,3);
    const ruleLinks=own.map(id=>({id,link:authoredRules.get(id.toUpperCase())?.id||'business-rule:'+keyOf(id),own:ruleFeature.get(id)===featureKey}))
      .filter(r=>used.has(r.link)||authoredRules.has(r.id.toUpperCase()))
      .sort((a,b)=>(b.own-a.own)||order(a.id,b.id)).map(r=>r.link);
    const routePart=screen.route.split(/\?[A-Za-z_][\w.-]*=/)[0].split('/').filter(s=>s&&!s.startsWith(':')).join('-');
    let key=keyOf(kebab(routePart||'home')+(screen.view?'-'+kebab(String(screen.view.value)):''));
    for(let n=2;used.has('screen:'+key);n++)key=keyOf(kebab(routePart||'home')+(screen.view?'-'+kebab(String(screen.view.value)):'')+'-'+n);
    const title=screen.title||words(routePart||'Home');
    const description=typeof screen.description==='string'?clean(screen.description):'';
    const home=featureKey&&features.get(featureKey);
    const summary=description?short(description):home&&documented(featureKey)?
      short('Part of '+home.title+'. '+(/^.*?[.!?](?=\s|$)/.exec(home.summary)?.[0]||home.summary)):'Not described yet.';
    const fields={Title:title,Description:description,Route:screen.full,Template:screen.template||'',Feature:feature||'',
      'Related features':related.map(k=>'feature:'+k).join('\n'),Files:paths.join('\n'),'Documentation status':description?'Described':'Not described'};
    const made=record('screen',key,title,summary,'Source map',unique([...(feature?[feature]:[]),...related.map(k=>'feature:'+k),...ruleLinks]),fields,'Description');
    used.add(made.id);
    screenRecords.push(made);
  }
  records.push(...screenRecords);
  records.sort((a,b)=>order(a.id,b.id));

  // Coverage counts what a person can rely on today.
  const generatedFeatures=records.filter(r=>r.kind==='feature'&&!authoredIds.has(r.id));
  const undocumented=generatedFeatures.filter(r=>r.fields['Documentation status']==='Undocumented')
    .map(r=>({id:r.id,size:layerNames.reduce((n,l)=>n+(r.fields[l]?r.fields[l].split('\n').length:0),0)}))
    .sort((a,b)=>b.size-a.size||order(a.id,b.id));
  const authoredFeatures=authored.filter(r=>r.kind==='feature').length;
  const authoredScreens=authored.filter(r=>r.kind==='screen');
  const allScreens=[...screenRecords,...authoredScreens];
  const coverage={
    features:{documented:generatedFeatures.length-undocumented.length+authoredFeatures,undocumented:undocumented.length},
    rules:{total,implemented,tested,...(standalone?{standalone}:{})},
    screens:{total:allScreens.length,described:screenRecords.filter(r=>r.fields['Documentation status']==='Described').length+
      authoredScreens.filter(r=>String(r.fields?.Description??r.summary??'').trim()).length,
      withRules:allScreens.filter(r=>(r.links||[]).some(l=>l.startsWith('business-rule:'))||
        (links.get(r.id)&&[...links.get(r.id)].some(l=>l.startsWith('business-rule:')))).length},
    undocumented:undocumented.map(u=>u.id)};
  const documentedFiles=files.filter(f=>pageOf.has(owner.get(f.path))||authoredIds.has('feature:'+owner.get(f.path))).length;
  const keyed=[...templates].filter(([,item])=>item.keys.length).sort(([a],[b])=>order(a,b));
  const reference={format,repo,product,
    pages:pages.map(p=>({path:p.path,feature:'feature:'+p.key,rules:p.rules.length})),
    records,
    links:Object.fromEntries([...links].sort((a,b)=>order(a[0],b[0])).map(([id,set])=>[id,[...set].sort(order)])),
    ...(ruleEvidence.size?{ruleEvidence:Object.fromEntries([...ruleEvidence].sort(([a],[b])=>order(a,b)))}:{}),
    drift:drift.sort((a,b)=>order(a.id,b.id)||order(a.rule,b.rule)),
    ...(keyed.some(([,item])=>item.rules.length)?{templates:Object.fromEntries(keyed)}:{}),
    coverage};
  // What a browser can meet, for the page check: actions, named controls, scripts, output and page links.
  if(screens.surface)reference.surface=screens.surface;
  return {reference,warnings,owner,titles:new Map([...features].map(([key,f])=>[key,f.title])),
    files:{total:files.length,documented:documentedFiles}};
}

// Trace work follows the same features, with each file's digest.
export function traceGroups(built,layers){
  const groups=new Map();
  for(const layer of layerNames)for(const file of layers[layer]||[]){
    const key=built.owner.get(file.path);
    if(!groups.has(key))groups.set(key,{name:built.titles.get(key)||key,files:[]});
    groups.get(key).files.push({...file,layer});
  }
  return groups;
}

export function screensFor(root,layers,roots,scan){
  const files=layerNames.flatMap(layer=>(layers[layer]||[]).map(f=>({path:f.path,layer})));
  return pages(root,files,{roots,bytes:path=>scan.contents.get(path)});
}

export function readReference(dir,product){
  const file=join(dir,'reference.json');
  const stat=lstatSync(file,{throwIfNoEntry:false});
  if(!stat)return null;
  if(!stat.isFile()||realpathSync(file)!==file)throw Error('Unexpected link in Contexture data');
  const value=JSON.parse(readFileSync(file));
  if(value?.format!==format||value.product!==product||!Array.isArray(value.records)||typeof value.links!=='object'||!value.coverage)
    throw Error('Malformed '+file+'. Refresh the product to rebuild it.');
  return value;
}

// The one read view every plugin reader uses: authored records win, generated records
// fill in, and reference.links adds the generated associations of authored records.
export function guide(root,product){
  const dir=join(root,'contexture','products',product);
  const reference=readReference(dir,product);
  const {records:mine,managed}=authoredRecords(dir);
  return {product,reference,records:mergeRecords(root,reference,mine,managed)};
}

// An audit uses the freshly rebuilt view even when the saved copy is missing or stale.
export function mergeRecords(root,reference,mine,managed=[]){
  const merged=new Map();
  for(const {record,file} of mine)merged.set(record.id,{...withRuleEvidence(record,reference),guidePath:file.slice(root.length+1)});
  // An older host without reference.json still shows its source-map features.
  if(!reference)for(const {record,file} of managed)if(!merged.has(record.id))merged.set(record.id,{...record,guidePath:file.slice(root.length+1)});
  const ruleIds=new Set(),routes=new Set();
  for(const r of merged.values()){
    if(r.kind==='business-rule'&&typeof r.fields?.['Rule ID']==='string')ruleIds.add(r.fields['Rule ID'].trim().toUpperCase());
    if(r.kind==='screen'&&typeof r.fields?.Route==='string')routes.add(routeKey(r.fields.Route));
  }
  for(const r of reference?.records||[]){
    const mine=merged.get(r.id);
    if(mine){
      // As in the service: a written record keeps its words; file lists and links stay generated.
      const fields={...mine.fields};
      for(const name of r.kind==='feature'?layerNames:r.kind==='screen'?['Files']:[])if(r.fields?.[name]!==undefined)fields[name]=r.fields[name];
      merged.set(r.id,{...mine,fields,links:unique([...(mine.links||[]),...r.links])});
      continue;
    }
    if(r.kind==='business-rule'&&ruleIds.has(String(r.fields['Rule ID']).toUpperCase()))continue;
    if(r.kind==='screen'&&routes.has(routeKey(r.fields.Route)))continue;
    merged.set(r.id,r);
  }
  for(const [id,extra] of Object.entries(reference?.links||{})){
    const r=merged.get(id);
    if(r&&!r.generated)merged.set(id,{...r,links:unique([...(r.links||[]),...extra])});
  }
  return [...merged.values()].sort((a,b)=>order(a.id,b.id));
}

export function ruleIdOf(record){
  return record.kind==='business-rule'?String(record.fields?.['Rule ID']||'').trim()||null:null;
}

// Plain-words coverage for people, from reference.json only.
export function describeCoverage(reference,product=reference?.product){
  if(!reference)return product+': no generated reference yet. Refresh this product to build it.';
  const {features,rules,screens,undocumented}=reference.coverage;
  const pct=(n,d)=>d?Math.round(100*n/d)+'%':'0%';
  const lines=[product+':',
    '- Features: '+features.documented+' of '+(features.documented+features.undocumented)+' documented ('+pct(features.documented,features.documented+features.undocumented)+').',
    rules.standalone?'- Rules: '+rules.total+' in the guide, '+rules.implemented+' linked to code, '+rules.tested+' linked to tests. Verify outcomes separately.':
    '- Rules: '+rules.total+' on rule pages; '+rules.implemented+' cited in code ('+pct(rules.implemented,rules.total)+'), '+rules.tested+' cited in tests ('+pct(rules.tested,rules.total)+').',
    '- Screens: '+screens.total+' found, '+screens.described+' described, '+screens.withRules+' tied to rules.'];
  if(reference.drift.length)lines.push('- Wording: '+reference.drift.length+' saved rules differ from their rule page.');
  if(undocumented.length)lines.push('- Largest undocumented features: '+undocumented.slice(0,5).map(id=>id.slice(8)).join(', ')+'.');
  return lines.join('\n');
}

// Links may point at generated records or at ones people wrote.
export function checkReference(reference,authored=[]){
  const ids=new Set([...reference.records,...authored].map(r=>r.id));
  for(const r of reference.records){
    if(typeof r.id!=='string'||r.id!==r.kind+':'+r.key||!r.fields||!Array.isArray(r.links))throw Error('Malformed record '+r.id);
    for(const target of r.links)if(!ids.has(target))throw Error(r.id+' links to missing '+target);
  }
  const c=reference.coverage;
  for(const [group,keys] of Object.entries({features:['documented','undocumented'],rules:['total','implemented','tested'],screens:['total','described','withRules']}))
    for(const key of keys)if(!Number.isInteger(c?.[group]?.[key])||c[group][key]<0)throw Error('Malformed coverage '+group+'.'+key);
  if(!Array.isArray(c.undocumented)||!Array.isArray(reference.drift)||!Array.isArray(reference.pages))throw Error('Malformed reference lists');
  return true;
}

// Plain questions: drop common words, match word stems by field, best first.
const stop=new Set(('a an and are as at be been but by can could did do does for from had has have how i if in into is it its '+
  'me my no not of on or our should so than that the their them then there these they this to too us was we were what '+
  'when where which who why will with would you your about after before any all please see show tell').split(' '));
// Words that say what kind of record is wanted rather than what it is about.
const hints={tab:'tab',tabs:'tab',page:'screen',pages:'screen',screen:'screen',screens:'screen',rule:'business-rule',rules:'business-rule',
  feature:'feature',features:'feature'};
const stem=word=>{
  let w=word.toLowerCase();
  if(w.length>5&&w.endsWith('ing'))w=w.slice(0,-3);
  else if(w.length>4&&w.endsWith('ies'))w=w.slice(0,-3)+'y';
  else if(w.length>4&&w.endsWith('ed'))w=w.slice(0,-2);
  else if(w.length>3&&w.endsWith('s')&&!w.endsWith('ss'))w=w.slice(0,-1);
  if(w.length>4&&w.endsWith('e'))w=w.slice(0,-1);
  return w;
};
// Words that name the kind of page rather than its subject.
const genericTitle=new Set(['detail','edit','new','creat','list','index','view','manag','page','home','add','overview','tab','show']);
const stems=text=>new Set(String(text||'').split(/[^A-Za-z0-9]+/).filter(Boolean).map(stem));
export function queryTerms(query){
  return unique(String(query||'').split(/[^A-Za-z0-9]+/).filter(w=>w&&!stop.has(w.toLowerCase())&&!hints[w.toLowerCase()]).map(stem));
}
const sequence=text=>String(text||'').split(/[^A-Za-z0-9]+/).filter(Boolean).map(stem);
export function search(records,query,{titles=new Map()}={}){
  const raw=String(query||'').trim();
  const terms=queryTerms(raw);
  const wanted=new Set(raw.split(/[^A-Za-z]+/).map(w=>hints[w.toLowerCase()]).filter(Boolean));
  const pairs=terms.slice(1).map((t,i)=>terms[i]+' '+t);
  const exact=raw.toUpperCase();
  const rows=[];
  for(const r of records){
    const ruleId=ruleIdOf(r);
    if(raw&&(r.id.toUpperCase()===exact||ruleId?.toUpperCase()===exact||r.key?.toUpperCase()===exact)){
      rows.push({record:r,score:1000,matched:terms.length,why:'ID matches'});continue;
    }
    if(!terms.length)continue;
    const fields=[
      ['ID',3,stems((ruleId||'')+' '+r.key)],
      ['title',3,stems(r.title)],
      ['route',2,stems(r.fields?.Route)],
      ['feature',1,stems(titles.get(r.fields?.Scope||r.fields?.Feature||r.links?.find(l=>l.startsWith('feature:')))||'')],
      ['text',1,stems([r.summary,r.fields?.Description,r.fields?.['Canonical text'],r.fields?.Touches].join(' '))]];
    let score=0,matched=0;
    const why=new Map();
    for(const t of terms){
      const hit=fields.find(([,,set])=>set.has(t));
      if(!hit)continue;
      matched++;score+=hit[1];
      if(!why.has(hit[0]))why.set(hit[0],[]);
      why.get(hit[0]).push(t);
    }
    if(!matched)continue;
    // Words in the same order as the title ("air testing") and the kind asked for count extra.
    const title=sequence(r.title),titlePairs=new Set(title.slice(1).map((t,i)=>title[i]+' '+t));
    const phrase=pairs.filter(p=>titlePairs.has(p)).length;
    if(phrase)why.set('phrase',['"'+r.title+'"']);
    const kindBonus=wanted.has(r.kind)||wanted.has('tab')&&r.kind==='screen'&&/\?[A-Za-z_][\w.-]*=/.test(r.fields?.Route||'')?3:
      wanted.has('screen')&&r.kind==='screen'?2:0;
    score+=2*phrase+kindBonus;
    rows.push({record:r,score:score+matched,matched,why:[...why].map(([f,ts])=>f+': '+ts.join(', ')).join('; ')});
  }
  const rank={screen:0,feature:1,'business-rule':2};
  return rows.sort((a,b)=>b.score-a.score||b.matched-a.matched||(rank[a.record.kind]??3)-(rank[b.record.kind]??3)||order(a.record.id,b.record.id));
}
