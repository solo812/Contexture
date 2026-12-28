// Static candidates only. No dependency installation or execution of checkout code.
// Keep call sites even when a target cannot be determined. Never follow an
// arbitrary overload or turn an event publication into a worker invocation.
import {basename,extname,posix} from 'node:path';
import {group} from './solution-files.mjs';
export {buildGraph,importsOf,stem} from './solution-files.mjs';

const supported=/\.(?:[cm]?[jt]sx?|cs|java|kt|go|rs|py|php|rb|vue|svelte|razor|cshtml)$/i;
const testFile=/(^|\/)(tests?|specs?|e2e|__tests__)(\/|\.)|\.(spec|test)\.|tests?\.(cs|java|kt)$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$/i;
const identifier=/^[a-zA-Z_$][\w$]*$/;
const ignore=new Set('async await for if while catch switch when using lock typeof sizeof nameof checked unchecked foreach match with assert super function return new from import require constructor default throw'.split(' '));
const parallel=/^(?:all|allSettled|WhenAll|waitAll|gather|join|try_join|ParallelForEachAsync)$/;
const spawn=/^(?:spawn|create_task|run_async|setTimeout|setImmediate|queueMicrotask|StartNew|Run)$/;
const send=/^(?:publish|emit|dispatch|enqueue|sendMessage|sendToQueue|produce)(?:Async)?$/i;
const listen=/^(?:subscribe|consume|on|addEventListener|process|registerHandler)(?:Async)?$/i;
const storage=/^(?:SaveChanges|ExecuteSql|Query|ExecuteReader|ExecuteNonQuery|Commit|insertOne|findOne|updateOne|deleteOne|ToList|FirstOrDefault|ExecuteUpdate)(?:Async)?$/i;
const http=/^(?:get|post|put|delete|patch|fetch|request|getFromJson|postAsJson|send)(?:Async)?$/i;
const verbs=/^(?:Map|Http)?(Get|Post|Put|Delete|Patch|Head|Options)(?:Mapping)?$/i;
// Retain only literal route shapes and short event identifiers. Discard other
// strings, including URI credentials, query parameters and interpolations.
function literal(value){
  const s=value.slice(1,-1);
  if(/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/|$)/i.test(s)){
    try{return new URL(s).hostname}catch{return ''}
  }
  if(!/^[\w/.:{}*-]{1,140}$/.test(s)||/[\w-]{32}/.test(s))return '';
  return s;
}
function tokens(source,python){
  const re=python
    ? /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[\w$]+|=>|::|->|\S/g
    : /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|[\w$]+|=>|::|->|\S/g;
  const out=[],stack=[],pairs={'(':')','[':']','{':'}'};
  let line=1,start=0,offset=0;
  for(const m of source.matchAll(re)){
    const raw=m[0];
    for(;offset<m.index;offset++)if(source[offset]==='\n'){line++;start=offset+1}
    if(python?raw.startsWith('#')||raw.startsWith('"""')||raw.startsWith("'''"):raw.startsWith('//')||raw.startsWith('/*'))continue;
    const str=/^["'`]/.test(raw),v=str?'':raw;
    const t={v,line,col:m.index-start,at:m.index};
    if(str)t.literal=literal(raw);
    if(Object.hasOwn(pairs,v))stack.push(out.length);
    else if(stack.length&&pairs[out[stack.at(-1)].v]===v){t.open=stack.pop();out[t.open].end=out.length}
    out.push(t);
  }
  return out;
}

export function analyzeSource(path,source){
  const test=testFile.test(path),file=basename(path,extname(path));
  if(!supported.test(path))return {path,test,unsupported:true,functions:[],bindings:[]};
  const markup=/\.(?:[jt]sx|mdx|vue|svelte|astro)$/i.test(path);
  const python=/\.(py|rb)$/i.test(path),ts=/\.[mc]?[jt]sx?$/i.test(path);
  const t=tokens(source,python),v=i=>t[i]?.v;
  const functions=[],bindings=[],declared=new Set(),classes=[];
  const make=(i,start,end,name=v(i))=>{
    declared.add(i);
    const owner=classes.findLast(c=>c.start<start&&c.end>=end)?.name||file;
    const fn={name,line:t[i].line,owner,kind:group(path,owner),calls:[],start,end};
    const prefix=source.slice(Math.max(0,t[i].at-450),t[i].at).split(/[;}]/).at(-1);
    const route=prefix.match(/(?:\[Http|@(?:\w+\.)?)(Get|Post|Put|Patch|Delete)(?:Mapping)?\s*(?:\(\s*["']([\w/.:*-]+)["'])?[^\n]*\n?[^\n]*$/i);
    if(route){
      const parent=source.slice(Math.max(0,t[i].at-4000),t[i].at).match(/\[Route\("([\w/.:{}[\]*-]+)"\)\][^{}]*class\s+\w+/);
      const base=(parent?.[1]||'').replace('[controller]',owner.replace(/Controller$/,''));
      const local=route[2]||'';
      fn.route=route[1].toUpperCase()+' '+(local.startsWith('/')?local:'/'+[base,local].filter(Boolean).join('/')||name);
    }
    const trigger=source.slice(t[i].at,t[start]?.at??t[i].at).match(/\[(?:ServiceBus|Queue)Trigger\(\s*["']([\w.-]{1,64})["']/);
    if(trigger)fn.topic=trigger[1];
    const queue=prefix.match(/\[(?:ServiceBus|Queue)Trigger\(\s*["']([\w.-]{1,64})["']/);
    if(queue)fn.topic=queue[1];
    functions.push(fn);
  };
  // First pass indexes declarations with matched delimiters. The second pass
  // assigns calls to their innermost lexical owner, including nested functions.
  for(let i=0;i<t.length;i++){
    const name=v(i);
    if(!identifier.test(name)||ignore.has(name))continue;
    if(['class','struct','impl','record','object'].includes(v(i-1))){
      let k=i+1;
      while(k<i+80&&k<t.length&&!['{',';'].includes(v(k)))k++;
      if(v(k)==='{'&&t[k].end)classes.push({name,start:k,end:t[k].end});
    }
    if(v(i+1)==='='&&ts){
      let k=i+2;
      if(v(k)==='async')k++;
      if(v(k)==='function')k++;
      if(v(k)==='('&&t[k].end)k=t[k].end+1;
      else if(identifier.test(v(k)||''))k++;
      if(v(k)==='=>'){
        k++;
        let end=t[k]?.end;
        if(!end){end=k;while(end<t.length&&v(end)!==';'&&t[end].line===t[k]?.line)end++}
        make(i,k,end);
      }
    }
    if(v(i+1)!=='('||!t[i+1].end)continue;
    const close=t[i+1].end;
    let k=close+1;
    if(python&&v(i-1)==='def'){
      while(k<t.length&&v(k)!==':'&&v(k)!=='\n')k++;
      let end=k+1;
      const indent=t[i-2]?.v==='async'?t[i-2].col:t[i-1].col;
      while(end<t.length&&(t[end].line===t[k]?.line||t[end].col>indent))end++;
      make(i,k+1,end);
      continue;
    }
    if(['.', '::','new','@'].includes(v(i-1)))continue;
    if(v(k)===':'&&ts&& !['function','async','public','private','protected','static','{','}'].includes(v(i-1)))continue;
    if([':', '->','throws'].includes(v(k))||v(i-1)==='func'){
      while(k<t.length&&k<close+32&&!['{',';','=>','='].includes(v(k)))k++;
    }
    if(v(k)==='{'&&t[k].end)make(i,k+1,t[k].end);
    else if(v(k)==='=>'&&!ts){
      let end=k+1;while(end<t.length&&v(end)!==';')end++;
      make(i,k+1,end);
    }
  }
  const top={name:file,line:1,owner:file,kind:group(path,file),calls:[]};
  const scopes=[],groups=[],ordered=[...functions].sort((a,b)=>a.start-b.start);
  let cursor=0;
  for(let i=0;i<t.length;i++){
    while(cursor<ordered.length&&ordered[cursor].start<=i)scopes.push(ordered[cursor++]);
    while(scopes.length&&scopes.at(-1).end<=i)scopes.pop();
    while(groups.length&&groups.at(-1).end<=i)groups.pop();
    const fn=scopes.at(-1)||top,name=v(i);
    if(!identifier.test(name)||ignore.has(name)||declared.has(i))continue;
    // <Cart .../> uses a component. After a name, "<" opens a type argument instead.
    if(markup&&/^[A-Z]/.test(name)&&v(i-1)==='<'&&(!identifier.test(v(i-2)||'')||['return','default','case'].includes(v(i-2)))&&![')',']'].includes(v(i-2))){
      fn.calls.push({name,line:t[i].line,mode:'render'});continue;
    }
    let open=i+1;
    if(v(open)==='<'){
      let next=open+1;
      while(next<open+14&&next<t.length&&/^[\w$.,?]+$/.test(v(next)))next++;
      if(v(next)==='>')open=next+1;
    }
    if(v(open)==='!')open++;
    if(v(open)!=='('||!t[open].end)continue;
    const end=t[open].end,receiver=['.','::','->'].includes(v(i-1))?v(i-2):'';
    const arg=t[open+1]?.literal||'',verb=name.match(verbs)?.[1]?.toUpperCase();
    const route=arg.startsWith('/')?arg:undefined;
    const handler=v(end-1);
    if(name==='route'&&path.endsWith('.rs')){
      const args=t.slice(open+1,Math.min(end,open+80));
      const literal=args.find(a=>a.literal?.startsWith('/')||a.literal?.startsWith('{workspace}')||a.literal?.startsWith('{base}'))?.literal;
      if(literal)for(let j=0;j<args.length;j++){
        const method=args[j].v.match(verbs)?.[1];
        if(!method||args[j+1]?.v!=='(')continue;
        let k=j+2;
        while(args[k+1]?.v==='::')k+=2;
        if(identifier.test(args[k]?.v||''))bindings.push({route:method.toUpperCase()+' '+literal.replace(/^\{(?:workspace|base)\}/,''),handler:args[k].v,module:k>j+2?args[k-2].v:undefined,line:t[i].line});
      }
      continue;
    }
    if(route&&verb&&(/^(app|router|server|routes|api)$/i.test(receiver)||name.startsWith('Map'))){
      const label=verb+' '+route;
      if(identifier.test(handler||''))bindings.push({route:label,handler,line:t[i].line});
      else if(t.slice(open+2,Math.min(end,open+22)).some(x=>x.v==='=>')){
        const start=open+2;
        const entry={name:label,route:label,owner:file,kind:'API',line:t[i].line,calls:[],start,end};
        functions.push(entry);scopes.push(entry);
      }
      continue;
    }
    if(listen.test(name)&&arg){
      if(identifier.test(handler||''))bindings.push({topic:arg,handler,line:t[i].line});
      else if(t.slice(open+2,Math.min(end,open+22)).some(x=>x.v==='=>')){
        const entry={name:'Handle '+arg,topic:arg,owner:file,kind:'Worker',line:t[i].line,calls:[],start:open+2,end};
        functions.push(entry);scopes.push(entry);
      }
      continue;
    }
    if(parallel.test(name)&&(/^(Promise|Task|asyncio|tokio|futures)$/i.test(receiver)||name==='gather')){
      groups.push({end,key:t[i].line+'.'+i});continue;
    }
    if(/^(?:retry|retryAsync|withRetry|retryWithBackoff)$/i.test(name)){
      groups.push({end,retry:true});
      if(identifier.test(v(open+1)||'')&&[',',')'].includes(v(open+2)))fn.calls.push({name:v(open+1),line:t[i].line,mode:'retry'});
      continue;
    }
    if(spawn.test(name)&&(name!=='Run'||receiver==='Task')){
      groups.push({end,spawn:true});
      if(identifier.test(v(open+1)||'')&&[',',')'].includes(v(open+2)))fn.calls.push({name:v(open+1),line:t[i].line,mode:'spawn'});
      continue;
    }
    if(['HttpGet','HttpPost','HttpPut','HttpDelete','Route','ServiceBusTrigger','QueueTrigger'].includes(name)||v(i-1)==='@')continue;
    const prefix=t.slice(Math.max(0,i-7),i).map(x=>x.v);
    const call={name,line:t[i].line,receiver:identifier.test(receiver||'')?receiver:undefined};
    if(['.','::','->'].includes(v(i-1)))call.member=true;
    if(groups.at(-1)?.key)call.parallel=groups.at(-1).key;
    if(send.test(name)&&(receiver||arg||/^enqueue|^sendMessage/i.test(name))){
      call.mode='publish';call.topic=arg||undefined;
    }else if(storage.test(name)&&(!/^(commit|query)$/i.test(name)||/db|sql|repo|transaction/i.test(receiver))||/^(?:db|database|sql|prisma|mongo|redis|_?dbContext)$/i.test(receiver)&&/^(?:query|execute|save|insert|update|delete|select|read|write|find)/i.test(name))call.kind='Data store';
    else if(http.test(name)&&(name==='fetch'||route||/http|axios|client/i.test(receiver))){
      call.kind='External service';
      if(route){
        const options=t.slice(open+2,Math.min(end,open+28)),method=options.findIndex(x=>x.v==='method'||x.literal==='method');
        const explicit=method<0?null:options[method+2]?.literal?.match(verbs)?.[1]?.toUpperCase();
        call.route=(explicit||verb||(name==='fetch'?'GET':name.replace(/Async$/,'').toUpperCase()))+' '+route;
      }
      else if(arg.includes('.'))call.host=arg;
    }
    if(!call.mode)call.mode=groups.at(-1)?.retry?'retry':groups.at(-1)?.spawn||v(i-1)==='go'?'spawn':
      prefix.slice(prefix.lastIndexOf(';')+1).includes('await')||v(end+2)==='await'?'await':'call';
    if(prefix.includes('if')||prefix.includes('catch'))call.conditional=true;
    fn.calls.push(call);
  }
  if(top.calls.length||!functions.length)functions.unshift(top);
  for(const f of functions){if(f.end!==undefined)f.last=(t[f.end]??t.at(-1)).line;delete f.start;delete f.end}
  const rules=[...new Set([...source.matchAll(/\bRule:\s*([A-Z][A-Z0-9_-]{1,79})\b/g)].map(m=>m[1]))];
  const imports=[];
  const module=ts&&/^\s*(?:import|export)\s/m.test(source);
  if(ts)for(const match of source.matchAll(/(?:\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(\s*)['"]((?:\.\.?|[@~])\/[\w./-]+)['"]/g)){
    // A folder alias such as @/ is matched by the end of the path.
    imports.push((match[1][0]==='.'?posix.join(posix.dirname(path),match[1]):'*'+match[1].slice(1)).replace(/\.[cm]?[jt]sx?$/,''));
  }
  return {path,test,functions,bindings,rules,imports,module};
}
