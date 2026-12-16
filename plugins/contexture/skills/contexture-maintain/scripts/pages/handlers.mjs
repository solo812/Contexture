// Where a page's server code lives: line spans of its action, the branch that serves one tab,
// and the files declaring the app types that code uses directly (one hop).
import {close,lineOf} from './csharp.mjs';

const MAX_CALLS=12;

// Lines of a method, with its attributes and the comments directly above it.
export function methodSpan(ctx,lexed,path,method){
  return span(ctx,lexed,path,method.startAt,method.endAt);
}
function span(ctx,lexed,path,from,to){
  let start=lineOf(lexed,from);
  const lines=ctx.text(path).split('\n');
  while(start>1&&/^\s*(\/\/|\/\*|\*)/.test(lines[start-2]))start--;
  return {path,start,end:lineOf(lexed,to)};
}
export function merge(spans){
  const out=[];
  for(const s of [...spans].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:a.start-b.start)){
    const last=out[out.length-1];
    if(last&&last.path===s.path&&s.start<=last.end+1)last.end=Math.max(last.end,s.end);
    else out.push({...s});
  }
  return out;
}

// Pieces of `methods` that serve one literal value: switch cases (with the labels they share),
// switch-expression arms and if blocks whose condition names it, plus the helpers those pieces call.
export function branches(ctx,lexed,methods,family,value){
  const found=[];
  for(const {method,part} of methods){
    const lx=lexed.get(part.path),body=method.body,base=method.bodyAt;
    for(let n=0;n<lx.strings.length;n++){
      if(lx.strings[n]!==value||lx.interpolated[n])continue;
      for(let at=body.indexOf('\u0001'+n+'\u0002');at>=0;at=body.indexOf('\u0001'+n+'\u0002',at+1)){
        const piece=caseGroup(body,at)||arm(body,at)||ifBlock(body,at);
        if(piece)found.push({part,lx,from:base+piece[0],to:base+piece[1],code:body.slice(piece[0],piece[1]+1)});
      }
    }
  }
  const spans=found.map(f=>span(ctx,f.lx,f.part.path,f.from,f.to)),code=found.map(f=>f.code);
  for(const f of found)for(const h of helpers(f.code,family)){spans.push(methodSpan(ctx,lexed.get(h.part.path),h.part.path,h.method));code.push(h.method.body)}
  return {spans:merge(spans),code};
}
function caseGroup(body,at){
  const before=body.slice(Math.max(0,at-400),at);
  if(!/\bcase\s*$/.test(before))return;
  const labels=/(?:\bcase\s+[^:;{}]+:\s*)*\bcase\s*$/.exec(before);
  const start=at-before.length+labels.index;
  let i=body.indexOf(':',at),depth=0,statement=false;
  for(i++;i<body.length;i++){
    const c=body[i];
    if('({['.includes(c))depth++;
    else if(')}]'.includes(c)){if(depth===0)break;depth--}
    else if(c===';'&&depth===0)statement=true;
    else if(depth===0&&statement&&/^(case\b|default\s*:)/.test(body.slice(i,i+8))&&/\W/.test(body[i-1]))break;
  }
  i--;while(i>start&&/\s/.test(body[i]))i--;
  return [start,i];
}
function arm(body,at){
  const after=/^\u0001\d+\u0002\s*(?:or\s+\u0001\d+\u0002\s*)*=>/.exec(body.slice(at,at+200));
  if(!after)return;
  let i=at+after[0].length,depth=0;
  for(;i<body.length;i++){const c=body[i];if('({['.includes(c))depth++;else if(')}]'.includes(c)){if(depth===0)break;depth--}else if(c===','&&depth===0)break}
  return [at,i-1];
}
function ifBlock(body,at){
  const head=body.slice(0,at);
  for(let m,re=/\bif\s*\(/g,last;;){
    m=re.exec(head);
    if(!m){
      if(!last)return;
      const open=last.index+last[0].length-1,shut=close(body,open);
      if(shut<at)return;
      if(!/\b(is|==|!=|Equals|Contains)\b|==|!=/.test(body.slice(open,shut)))return;
      let k=shut+1;while(/\s/.test(body[k]))k++;
      if(body[k]==='{')return [last.index,close(body,k)];
      let depth=0;for(;k<body.length;k++){const c=body[k];if('({['.includes(c))depth++;else if(')}]'.includes(c))depth--;else if(c===';'&&depth<=0)break}
      return [last.index,k];
    }
    const open=m.index+m[0].length-1;
    if(close(body,open)>at)last=m;
  }
}
// Private helpers of the controller called in this code.
function helpers(code,family){
  const out=[];
  for(const m of code.matchAll(/(?<![\w.])(\w+)\s*\(/g))
    for(const part of family)for(const method of part.methods)
      if(method.name===m[1]&&!method.public&&!out.some(h=>h.method===method))out.push({part,method});
  return out;
}

// Every app type by name, with its file, namespace, kind and base list.
export function typeIndex(ctx){
  const index=new Map();
  for(const path of ctx.paths){
    if(!/\.cs$/i.test(path)||ctx.layer.get(path)==='tests')continue;
    const text=ctx.text(path),namespace=/\bnamespace\s+([\w.]+)/.exec(text)?.[1]||'';
    for(const m of text.matchAll(/\b(class|interface|record|struct)\s+([A-Z]\w*)(?:<[^>{;]*>)?\s*(?:\([^)]*\))?\s*(?::\s*([^{;]+))?/g)){
      const bases=(m[3]||'').split(',').map(b=>b.replace(/<[\s\S]*$/,'').replace(/\(.*$/,'').split('.').pop().trim()).filter(Boolean);
      const list=index.get(m[2])||index.set(m[2],[]).get(m[2]);
      if(!list.some(t=>t.path===path))list.push({path,name:m[2],namespace,kind:m[1],bases});
    }
  }
  const implementations=new Map();
  for(const list of index.values())for(const t of list)if(t.kind!=='interface')for(const b of t.bases)
    (implementations.get(b)||implementations.set(b,[]).get(b)).push(t);
  return {index,implementations};
}
// Services a controller receives: primary constructor, constructor and readonly fields.
export function injected(family){
  const names=new Map();
  const add=list=>{for(const p of list.split(',')){const m=/([A-Z][\w.]*)(?:<[^>]*>)?\??\s+(\w+)\s*(?:=.*)?$/.exec(p.replace(/\[[^\]]*\]/g,'').trim());if(m)names.set(m[2],m[1].split('.').pop())}};
  for(const part of family){
    add(part.ctor);
    for(const m of part.methods)if(/\bFromServices\b/.test(m.params))add(m.params.split(',').filter(p=>/FromServices/.test(p)).join(','));
  }
  return names;
}
export function fieldTypes(lexedCode,family){
  const names=new Map();
  for(const m of lexedCode.matchAll(/\b(?:private|protected|internal)\s+(?:static\s+)?readonly\s+([A-Z][\w.]*)(?:<[^;=>]*>)?\??\s+(\w+)\s*[;=]/g))names.set(m[2],m[1].split('.').pop());
  for(const part of family)for(const m of lexedCode.matchAll(new RegExp('\\bpublic\\s+'+part.name+'\\s*\\(([^)]*)\\)','g')))
    for(const p of m[1].split(',')){const q=/([A-Z][\w.]*)(?:<[^>]*>)?\??\s+(\w+)\s*$/.exec(p.trim());if(q)names.set(q[2],q[1].split('.').pop())}
  return names;
}
// Files declaring the app types used in `code`, nearest namespace first; an interface counts as its only implementation.
export function uses(code,services,types,namespace,skip){
  const names=[];
  const add=n=>{if(n&&!names.includes(n))names.push(n)};
  for(const m of code.matchAll(/(?<![\w.])(\w+)\s*(?:\?\s*)?\.\s*\w/g))add(services.get(m[1])||(/^[A-Z]/.test(m[1])?m[1]:null));
  for(const m of code.matchAll(/\bGet(?:Required)?Service\s*<\s*([\w.]+)/g))add(m[1].split('.').pop());
  const out=[];
  for(const name of names){
    let list=types.index.get(name);if(!list)continue;
    if(list.every(t=>t.kind==='interface')){
      const impl=types.implementations.get(name)||[];
      if(new Set(impl.map(t=>t.namespace+'.'+t.name)).size!==1)continue;
      list=impl;
    }
    const near=t=>{const a=t.namespace.split('.'),b=namespace.split('.');let i=0;while(i<a.length&&a[i]===b[i])i++;return i};
    const best=Math.max(...list.map(near)),top=list.filter(t=>near(t)===best);
    if(new Set(top.map(t=>t.namespace)).size!==1)continue;
    for(const t of top)if(!skip.has(t.path)&&!out.includes(t.path))out.push(t.path);
    if(out.length>=MAX_CALLS)break;
  }
  return out.slice(0,MAX_CALLS);
}
