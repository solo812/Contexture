// Private discovery. A route, symbol or rule mention is a lead to inspect,
// never permission to publish prose, mark a test passed or approve a rule.
import {basename} from 'node:path';
import {digestOf} from '../../contexture-maintain/scripts/apply.mjs';

const signals={
  Access:/permission|authoriz|access|forbidden|can[A-Z]|\b403\b/,
  AI:/\bAI\b|OpenAi|OpenAI|[Cc]onfidence|[Ee]xtract|[Pp]rompt|[Ss]imulated|[Ll]abel[Rr]eading/,
  Matching:/[Mm]atch|[Ss]imilarity|[Cc]losest|[Aa]lias|[Cc]atalog|[Dd]uplicate/,
  Eligibility:/[Ee]ligib|[Aa]ppl(y|icab)|[Rr]equirement|[Ee]nroll|[Tt]racking/,
  Validation:/[Vv]alid|[Rr]equired|[Rr]efus|[Ll]imit|[Mm]aximum|[Rr]eject/,
  Recovery:/[Rr]etry|[Tt]imeout|[Pp]oll|[Ff]ail|\bcatch\b/,
  Persistence:/[Ss]ave|[Pp]ersist|[Ss]tore|[Cc]ommit|[Tt]ransaction|[Ee]nqueue|[Ss]endAsync/,
  Choice:/[Cc]hoose|[Ss]elect|[Cc]onfirm|[Dd]efault|[Cc]hoice/
};
const categories=text=>Object.entries(signals).filter(([,re])=>re.test(text)).map(([name])=>name);
export function ruleIds(text){
  return [...new Set([...text.matchAll(/\bRules?\s*:\s*([A-Z][A-Z0-9_-]*(?:\s*,\s*[A-Z][A-Z0-9_-]*)*)/g)]
    .flatMap(m=>m[1].split(/\s*,\s*/)))];
}

// Resolve literal controller constants and concatenation only. Leave dynamic
// expressions unresolved. Constraints can contain parentheses, e.g. length(2).
export function controllerRoutes(source){
  const strings=new Map();
  function resolve(expr){
    let value='';
    for(const token of expr.split('+').map(s=>s.trim())){
      const part=token.match(/^"([\w/.:{}()*?-]*)"$/)?.[1]??strings.get(token);
      if(part===undefined)return;
      value+=part;
    }
    return '/'+value.replace(/^\/+/, '').replace(/\{(\w+)[^}]*\}/g,':$1');
  }
  for(const m of source.matchAll(/\bconst\s+string\s+(\w+)\s*=\s*([^;\n]+);/g)){
    const value=resolve(m[2]);
    if(value)strings.set(m[1],value.slice(1));
  }
  return prefix=>{
    const expr=prefix.match(/\b(?:Http(?:Get|Post|Put|Patch|Delete)|Route)\(\s*((?:"[^"]*"|\w+)(?:\s*\+\s*(?:"[^"]*"|\w+))*)\s*\)/)?.[1];
    return expr&&resolve(expr);
  };
}

export function workflowFile(path,source,html){
  const steps=[],scripts=[],targets=[],references=[],leads=[];
  const lines=source.split('\n');
  for(const [i,text] of lines.entries()){
    const line=i+1;
    for(const id of ruleIds(text))references.push({id,line});
    if(html){
      for(const m of text.matchAll(/\bdata-(?:[\w-]+-)?step=["']([\w-]+)["']/gi))
        steps.push({key:m[1],line});
      for(const m of text.matchAll(/<script\b[^>]*\bsrc=["']([^"'?]+\.[cm]?js)\b/gi))
        scripts.push(basename(m[1]));
      for(const m of text.matchAll(/\b(action|data-[\w-]+)=["'](?:@[\w.]+)?(\/[\w/-]+)["']/gi))
        targets.push({attribute:m[1],suffix:m[2],line});
    }
    if(!/^\s*(?:\/\/|\*|#|<!--|@\*)/.test(text)){
      for(const category of categories(text))if(!leads.some(l=>l.category===category))leads.push({category,line});
    }
  }
  return {path,steps,scripts,targets,references,leads};
}

export function workflows(files,endpoints){
  return files.filter(f=>f.steps.length>1).map(page=>{
    const matches=new Set([page.path]);
    const requests=page.targets.map(({attribute,suffix,line})=>{
      const routes=[...endpoints.keys()].filter(route=>route.endsWith(suffix));
      for(const route of routes)for(const fn of endpoints.get(route))matches.add(fn.path);
      return {attribute,suffix,line,routes};
    });
    const scripts=files.filter(f=>page.scripts.includes(basename(f.path)));
    for(const f of scripts)matches.add(f.path);
    const ids=new Set(files.filter(f=>matches.has(f.path)).flatMap(f=>f.references.map(r=>r.id)));
    const sources=files.filter(f=>matches.has(f.path)||f.references.some(r=>ids.has(r.id)))
      .map(({path,references,leads})=>({path,via:matches.has(path)?'page, script or endpoint':'shared rule',references,leads}));
    return {path:page.path,steps:page.steps,requests,sources,
      unresolvedScripts:page.scripts.filter(script=>!scripts.some(f=>basename(f.path)===script))};
  });
}

// Scope is deliberately authored. Directory prefixes include newly added files.
// The inspector build never copies these paths or their fingerprints to the page.
export function reviewPages(config,files){
  const results=[];
  for(const [route,entries] of Object.entries(config?.routes||{})){
    for(const entry of entries){
      if(!entry.review)continue;
      const {paths,digest}=entry.review;
      if(entry.kind!=='screen'||entry.placement||!Array.isArray(paths)||!paths.length||
          !paths.every(p=>typeof p==='string'&&/^[\w.-]+(?:\/[\w. -]+)*\/?$/.test(p)&&!p.split('/').includes('..')))
        throw Error('Expected a page screen with relative review paths');
      const covers=(p,file)=>p.endsWith('/')?file.path.startsWith(p):file.path===p;
      const inputs=files.filter(f=>paths.some(p=>covers(p,f))).map(f=>[f.path,f.digest])
        .sort(([a],[b])=>a<b?-1:a>b?1:0);
      const missing=paths.filter(p=>!files.some(f=>covers(p,f)));
      const fingerprint=digestOf(inputs);
      results.push({route,id:entry.id,fingerprint,missing,inputs:inputs.length,
        decisions:entry.decisions?.length||0,
        stale:!!missing.length||digest!==fingerprint||!entry.decisions?.length});
    }
  }
  return results;
}
