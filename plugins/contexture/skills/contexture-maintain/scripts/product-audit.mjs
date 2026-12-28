// Read-only. Rebuild from the working tree before consulting any saved conclusions.
import {execFileSync} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {buildWork,digestOf,diskBytes,generate,sha,snapshot,summary,validRoots} from './apply.mjs';
import {localJson,mappedPaths} from './directory.mjs';
import {analyze,conflicts,readTeam} from './ontology.mjs';
import {checkAssertions} from './merge.mjs';
import {authoredRecords,mergeRecords,ruleIdOf} from './reference.mjs';
import {load as loadReference} from './reference-parts.mjs';
import {pathsOf} from './signatures.mjs';
import {expireClaims} from './trace.mjs';
import {placement} from '../../setup/scripts/hosting.mjs';
import {missed} from './usage.mjs';
import {reviewPages} from '../../setup/scripts/workflows.mjs';

const format='contexture-product-audit/1';
const text=value=>typeof value==='string'&&value.trim().length>0;
const slug=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
const ensure=(condition,message)=>{if(!condition)throw Error(message)};
function count(rows,key){
  const totals=new Map();
  for(const row of rows)totals.set(key(row),(totals.get(key(row))??0)+1);
  return Object.fromEntries([...totals].sort(([a],[b])=>a.localeCompare(b)));
}

function unique(rows,key){
  const index=new Map(rows.map(row=>[key(row),row]));
  ensure(index.size===rows.length,'Duplicate identity in the guide or review file.');
  return index;
}

// The handbook compiler also stores evidence inside serialized fields. A current
// top-level digest cannot repair a stale quotation or a moved scenario.
function captures({id,fields},byId,inputs,tests,lines,assertions,scenarios,issue){
  const paths=new Set();
  const list=key=>{
    if(fields[key]===undefined)return [];
    try{
      const rows=JSON.parse(fields[key]);
      if(Array.isArray(rows)&&rows.every(row=>row&&typeof row==='object'))return rows;
    }catch{}
    issue('invalid-capture',{id,field:key});
    return [];
  };
  const clips=list('Source excerpts');
  const testClips=new Map();
  for(const [index,clip] of clips.entries()){
    const {path,start,end,line,code,digest,quote}=clip;
    const body=lines(path);
    if(inputs.has(path))paths.add(path);
    if(!inputs.has(path)||digest!==inputs.get(path)||!Number.isInteger(start)||!Number.isInteger(end)||
        start<1||end<start||end>body.length||!Number.isInteger(line)||line<start||line>end||
        !text(code)||code!==body.slice(start-1,end).join('\n')||
        (quote!=null&&(!text(quote)||!code.includes(quote)||!body.slice(line-1,end).join('\n').includes(quote)))){
      issue('stale-excerpt',{id,index});
      continue;
    }
    const targets=clip.applies_to??[id];
    if(!Array.isArray(targets)||!targets.length||targets.some(key=>!byId.has(key))){
      issue('invalid-excerpt-scope',{id,index});
      continue;
    }
    if(clip.kind==='test'&&tests.has(path)){
      if(!testClips.has(path))testClips.set(path,[]);
      testClips.get(path).push(clip);
      if(text(clip.outcome)&&text(quote))for(const target of targets)assertions.add(target);
    }
  }
  for(const [index,item] of list('Behavior scenarios').entries()){
    const match=typeof item.test==='string'&&item.test.match(/^(.+):([1-9]\d*)$/);
    const path=match?.[1],line=Number(match?.[2]);
    if(!text(item.assertion)||!text(item.id)||!text(item.target)||!text(item.state)||
        !['Unit','Integration','UI'].includes(item.level)||!Array.isArray(item.scope)||!item.scope.length||
        item.scope.some(key=>!byId.has(key))){
      issue('invalid-scenario',{id,index});
      continue;
    }
    if(item.test){
      // An operation and a rule can carry the same scenario while only one
      // holds its excerpt. Never transfer coverage by name or test path alone.
      const key=digestOf([item.id,item.target,item.level,item.assertion,item.test,[...item.scope].sort()]);
      if(!scenarios.has(key))scenarios.set(key,{subjects:[],targets:new Set()});
      const group=scenarios.get(key);
      group.subjects.push({id,index});
      if(tests.has(path))paths.add(path);
      for(const clip of testClips.get(path)??[]){
        if(line<clip.start||line>clip.end||!text(lines(path)[line-1]))continue;
        for(const target of item.scope)
          if(!clip.applies_to||clip.applies_to.includes(target))group.targets.add(target);
      }
    }
  }
  for(const [index,item] of list('Entry paths').entries()){
    if(!Array.isArray(item.steps)||!item.steps.length||!item.steps.every(step=>Number.isInteger(step.line)&&
      clips.some(c=>c.path===step.path&&step.line>=c.start&&step.line<=c.end)))
      issue('missing-entry-evidence',{id,index});
  }
  return paths;
}

function criteria(record,scan,tests,issue){
  const {id,fields,links}=record;
  let rows;
  try{rows=JSON.parse(fields.Criteria)}catch{}
  if(!Array.isArray(rows)||!rows.length||new Set(rows.map(c=>c?.key)).size!==rows.length){
    issue('missing-or-invalid-criteria',{id});
    return [];
  }
  const rules=links.filter(l=>l.startsWith('business-rule:'));
  const stale=[];
  for(const row of rows){
    const rule=row?.rule??(rules.length===1?rules[0]:null);
    if(!text(row?.key)||!text(row.setup)||!text(row.then)||!text(row.assertion)||
        !['Unit','Integration','Browser'].includes(row.level)||row.end-row.line>=500||
        (rule&&!rules.includes(rule))||(!rule&&rules.length>1))
      issue('incomplete-criterion',{id,key:row?.key});
  }
  checkAssertions({blob:(_,path)=>scan.contents.get(path)},record.guidePath,record,tests,stale);
  for(const {key} of stale)issue('stale-assertion',{id,key});
  return rows.map(row=>row.rule??(rules.length===1?rules[0]:null)).filter(Boolean);
}

// Review files are notes, never authority. Recompute the plan, ignore saved totals
// and verdicts, and invalidate both changed subjects and changed supporting bytes.
function reconcile(checks,previous,inputs,lines,issue){
  const prior=unique(previous?.checks??[],r=>r.id);
  const hashes=new Map((previous?.inputs??[]).map(f=>[f.path,f.digest]));
  for(const row of checks){
    const old=prior.get(row.id);
    prior.delete(row.id);
    const review=old?.review;
    if(!review)continue;
    ensure(['checked','gap','blocked'].includes(review.status)&&text(review.basis),'Invalid review for '+row.id);
    if(old.fingerprint!==row.fingerprint){
      row.recheck='subject changed';
      continue;
    }
    if(review.status==='checked'){
      const cited=new Set();
      const valid=Array.isArray(review.citations)&&review.citations.length&&review.citations.every(location=>{
        const match=typeof location==='string'&&location.match(/^(.+):([1-9]\d*)$/);
        if(!match)return false;
        const [,path,line]=match;
        cited.add(path);
        return inputs.has(path)&&inputs.get(path)===hashes.get(path)&&text(lines(path)[Number(line)-1]);
      });
      if(!valid||(row.paths?.length&&!row.paths.some(p=>cited.has(p)))||
          (row.task&&!row.paths.every(p=>cited.has(p)))){
        row.recheck='missing, unrelated or changed citation';
        continue;
      }
    }else issue('review-'+review.status,{id:row.id});
    row.review=review;
  }
  for(const [id,row] of prior)if(row.review)issue('removed-review-subject',{id});
}

function inspect(root,manifest,product,previous){
  const {repo}=manifest,roots=manifest.roots[product];
  const prefix='contexture/products/'+product+'/';
  const dir=join(root,'contexture/products',product);
  ensure(lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()&&realpathSync(dir)===dir,
    'Missing or redirected product directory.');
  const load=file=>localJson(root,prefix+file+'.json');
  const findings=[],checks=[];
  const issue=(code,detail={})=>findings.push({code,...detail});
  const {records:mine,managed}=authoredRecords(dir,{strict:true});
  const authored=[...mine,...managed].map(row=>row.record);
  unique(authored,r=>r.id.toLowerCase());
  const original=new Map(authored.map(r=>[r.id,r]));
  for(const {record} of managed)issue('legacy-source-map',{id:record.id});
  const skipped=[];
  const {layers,scan,providers}=snapshot(root,{roots,workingTree:true,skipped:(reason,path)=>skipped.push([reason,path])});
  const files=Object.values(layers).flat();
  const source=new Map(files.map(f=>[f.path,f.digest]));
  const inputs=new Map([...files,...providers].map(f=>[f.path,f.digest]));
  const types=new Map(Object.entries(layers).flatMap(([layer,rows])=>rows.map(f=>[f.path,layer])));
  const cache=new Map();
  function lines(path){
    if(!inputs.has(path))return [];
    if(!cache.has(path)){
      const bytes=scan.contents.get(path)??diskBytes(root,path);
      ensure(bytes&&sha(bytes)===inputs.get(path),'Source changed while checking evidence.');
      cache.set(path,bytes.toString().split(/\r?\n/));
    }
    return cache.get(path);
  }
  const {reference,groups,warnings}=generate(root,{repo,product,roots,manifest,layers,scan,stagedRecords:authored});
  unique(reference.records,r=>r.id);
  const records=mergeRecords(root,reference,mine);
  const byId=unique(records,r=>r.id);
  const savedIndex=load('index');
  if(!savedIndex||savedIndex.fingerprint!==undefined&&savedIndex.fingerprint!==digestOf(layers))issue('stale-index',{file:'index.json'});
  for(const [layer,rows] of Object.entries(layers)){
    const old=load(layer);
    if(same(old,rows))continue;
    issue('stale-index',{file:layer+'.json'});
    const before=unique(old??[],f=>f.path);
    for(const {path,digest} of rows){
      if(before.get(path)?.digest!==digest)issue(before.has(path)?'changed-file':'new-file',{path});
      before.delete(path);
    }
    for(const path of before.keys())issue('removed-file',{path});
  }
  if(!same(loadReference(dir),reference))issue('stale-index',{file:'reference.json'});
  for(const {id,source} of reference.drift)issue('rule-wording-drift',{id,source});
  for(const message of warnings)issue('scanner-warning',{message});
  for(const id of reference.coverage.undocumented)issue('undocumented-feature',{id});
  const tests=new Set(layers.tests.map(f=>f.path));
  const rules=new Map(),assertions=new Set(),scenarios=new Map(),areas=new Map(),edges=new Map();
  const signatures=new Map(),paths=new Map(),cases=new Map();
  for(const record of records){
    const {id,fields,links,kind,generated}=record;
    if(!text(record.title)||!text(record.summary)||/^(?:Not documented yet|Not described yet|Source map for .+\. The feature behavior needs review)\.$/.test(record.summary)||
       (record.summary_field&&!text(fields[record.summary_field]))||fields['Documentation status']==='Not described')
      issue('missing-description',{id});
    const area=fields['Business area']?.trim();
    if(area)areas.set(id,area);
    for(const target of links){
      if(!byId.has(target))issue('broken-link',{id,target});
      for(const [a,b] of [[id,target],[target,id]]){
        if(!edges.has(a))edges.set(a,new Set());
        edges.get(a).add(b);
      }
    }
    const references=mappedPaths(record);
    if(!generated)for(const path of captures(record,byId,inputs,tests,lines,assertions,scenarios,issue))references.add(path);
    const mapped=[...references].filter(p=>inputs.has(p));
    paths.set(id,mapped);
    signatures.set(id,digestOf([record,mapped.map(p=>inputs.get(p))]));
    if(kind==='test'&&generated){
      const path=mapped.find(p=>tests.has(p));
      if(!path)issue('unmapped-test',{id});
      else{
        if(!cases.has(path))cases.set(path,[]);
        cases.get(path).push(id);
      }
    }
    if(kind==='test'&&!generated)
      for(const rule of criteria(record,scan,tests,issue))assertions.add(rule);
    if(kind==='business-rule'){
      const code=ruleIdOf(record)?.toUpperCase();
      if(!code||!text(fields['Canonical text']))issue('missing-rule-identity-or-wording',{id});
      if(code&&rules.has(code))issue('duplicate-rule',{id,target:rules.get(code)});
      if(code)rules.set(code,id);
      for(const path of pathsOf(record))if(!source.has(path))issue('missing-protected-path',{id});
    }
    for(const item of record.evidence??[]){
      if(!source.has(item.path)||source.get(item.path)!==item.sha256)issue('stale-evidence',{id,...(source.has(item.path)?{path:item.path}:{})});
      if(item.start!=null||item.end!=null||item.quote!=null){
        const body=lines(item.path);
        if(!Number.isInteger(item.start)||!Number.isInteger(item.end)||item.start<1||item.end<item.start||item.end>body.length||
          (item.quote!=null&&(!text(item.quote)||!body.slice(item.start-1,item.end).join('\n').includes(item.quote))))
          issue('stale-excerpt',{id});
      }
    }
    if(!generated){
      const missing=[...references].filter(p=>!inputs.has(p)&&!p.startsWith('!')&&/\.[a-z0-9]+$/i.test(p)&&!p.includes('://'));
      if(missing.length)issue('unavailable-mapping',{id,count:missing.length});
    }
  }

  for(const {subjects,targets} of scenarios.values()){
    for(const target of targets)assertions.add(target);
    for(const row of subjects)if(!targets.has(row.id))issue('unverified-scenario',row);
  }

  // Include both directions. A link is a reason to read a neighbor, never
  // proof that a test enforces every rule that happens to share its feature.
  const areaOf=id=>{
    if(areas.has(id))return areas.get(id);
    const names=new Set([...(edges.get(id)??[])].filter(x=>x.startsWith('feature:')||x.startsWith('operation:'))
      .map(x=>areas.get(x)).filter(Boolean));
    return names.size>1?'Shared':[...names][0]??'Unassigned';
  };
  const scope=digestOf([format,root,manifest,product]);
  function add(row,dependencies){
    checks.push({...row,fingerprint:digestOf([scope,row,dependencies])});
  }
  const citations=new Map();
  for(const [path,found] of scan.citations)for(const code of found.keys()){
    if(!rules.has(code))continue;
    if(!citations.has(code))citations.set(code,[]);
    citations.get(code).push(path);
  }
  for(const record of records){
    const {id,kind,fields,generated,guidePath}=record;
    if(kind==='test'&&generated)continue; // every static case is in its test file's batch
    const related=[...(edges.get(id)??[])].sort();
    const files=paths.get(id);
    if(kind==='business-rule'){
      const cited=citations.get(ruleIdOf(record)?.toUpperCase())??[];
      for(const path of cited)if(!files.includes(path))files.push(path);
      if(!files.some(p=>['frontend','backend'].includes(types.get(p))))issue('no-implementation',{id});
      if(!assertions.has(id))issue('no-mapped-assertion',{id});
      if(text(fields['Where the product differs'])||/product differs/i.test(fields['Verification status']))
        issue('product-disagrees',{id});
    }
    if(text(fields['Coverage gap']))issue('coverage-gap',{id});
    if(['operation','business-rule','screen'].includes(kind)&&!related.some(link=>link.startsWith('feature:')))
      issue('missing-feature-link',{id});
    if(['operation','document','feature','screen'].includes(kind)&&!files.length&&!related.length)
      issue('unmapped-record',{id});
    add({id,kind,area:areaOf(id),guidePath,paths:files,links:related},
      [signatures.get(id),related.map(id=>signatures.get(id)),files.map(p=>inputs.get(p))]);
  }

  // Relations must be valid. Base expectations are advisory and appear in the
  // relationship view; team constraints and glossary wording are explicit asks.
  const team=readTeam(join(root,'contexture'));
  for(const f of analyze(records,team).findings)
    if(f.severity==='error'||f.team||f.code==='avoided-wording')
      issue(f.code==='constraint'?'relation-constraint':f.code,{id:f.id,message:f.message,
        ...(f.constraint?{constraint:f.constraint}:{}),...(f.term?{term:f.term,word:f.word,field:f.field}:{})});

  // Never take the saved task list (or the first preview) as the denominator.
  const old=load('trace-work');
  // Trace submissions pin the file on disk, before the read view adds links and guidePath.
  const work=buildWork(repo,product,layers,providers,groups,old,key=>original.get('operation:'+key));
  if(!same(old,work))issue('stale-index',{file:'trace-work.json'});
  const planned=buildWork(repo,product,layers,providers,groups,null);
  const tasks=unique(expireClaims(work.items),t=>t.id);
  const hints=new Map(providers.map(f=>[f.path,f.hints]));
  const accounted=new Set();
  for(const task of planned.items){
    const {id,layer,feature,paths}=task;
    const actual=tasks.get(id);
    ensure(actual&&same(actual.paths,paths)&&actual.layer===layer&&actual.feature===feature,'Trace paths do not match '+id);
    const state=actual.state;
    if(state!=='traced')issue('open-trace',{id,state});
    else{
      const result=actual.results?.at(-1);
      if(!result||!text(result.finding)||!text(result.context)||!text(result.gaps)||
         result.external?.some(e=>e.status==='unavailable')||
         (['frontend','backend'].includes(layer)&&!result.key)||
         !paths.every(path=>result.refs.some(r=>r.path===path&&r.digest===inputs.get(path))&&
           result.evidence.some(e=>e.path===path&&Number.isInteger(e.start)&&Number.isInteger(e.end)&&
             e.start>=1&&e.end>=e.start&&e.end<=lines(path).length&&text(e.role)&&(layer!=='tests'||text(e.assertion)))))
        issue('incomplete-trace',{id});
    }
    for(const path of paths)accounted.add(path);
    const record=feature?'feature:'+feature:null;
    const generatedTests=paths.flatMap(p=>cases.get(p)??[]);
    add({id:'map:'+id,kind:layer,task:id,state,area:record?areaOf(record):'Guidance',feature:record,paths,
      ...(generatedTests.length?{generatedTests}:{}),providers:paths.flatMap(p=>hints.get(p)??[])},
      [actual,signatures.get(record),generatedTests.map(id=>signatures.get(id))]);
  }
  for(const path of inputs.keys())if(!accounted.has(path))issue('unmapped-file',{path});
  for(const task of work.items)if(task.state==='removed')
    add({id:'removed:'+task.id,kind:'removed',area:'Unassigned'},task);

  const inspector=localJson(root,'contexture/inspector/'+product+'/inspector.json');
  if(inspector){
    for(const {id,route,stale} of reviewPages(inspector,files))if(stale)issue('stale-workflow',{id,route});
    for(const [route,entries] of Object.entries(inspector.routes??{})){
      for(const {id} of entries)if(!byId.has(id))issue('missing-placement-record',{id,route});
      add({id:'route:'+route,kind:'inspector',area:areaOf(entries[0]?.id),links:entries.map(e=>e.id)},
        [entries,entries.map(e=>signatures.get(e.id))]);
    }
  }
  const usage=missed(root,repo,product);
  for(const {kind,page,shape} of usage)issue('used-but-unprofiled',{kind,page,shape});
  const migration=load('migration-tasks')??[];
  for(const {entity,field,action,fields,status,version} of migration)
    if(status!=='completed'&&manifest.schemaVersion?.localeCompare(version,'en',{numeric:true})>=0)
      issue('migration-gap',{id:entity,...(action==='drop-and-regenerate'?{action,fields}:{field})});

  // The final reconciliation covers things the parser cannot infer, including
  // missing entry points, exclusions, indirect consumers and live authorities.
  const catalog=load('catalog');
  const fingerprint=digestOf([scope,layers,skipped,providers,authored,reference,work,inspector,migration,catalog,usage,savedIndex?.rule_locks,...(team.length?[team]:[])]);
  add({id:'scope',kind:'scope',area:'Whole product',workbook:!!manifest.agent?.workbooks?.[product],
    catalog:!!catalog},fingerprint);
  unique(checks,c=>c.id);
  reconcile(checks,previous,inputs,lines,issue);
  const priority=new Set(['rule-wording-drift','product-disagrees','stale-assertion','broken-link','review-blocked','review-gap']);
  const rank=({code})=>priority.has(code)?0:code==='open-trace'?3:code==='scanner-warning'?2:1;
  findings.sort((a,b)=>rank(a)-rank(b));
  const checked=checks.filter(c=>c.review?.status==='checked').length;
  const override=policy(root,repo,product);
  const incomplete=!!findings.length||checked!==checks.length;
  const status=incomplete?(override.enabled?'overridden':'incomplete'):'reviewed';
  return {product,roots,status,override,fingerprint,
    counts:{files:files.length,skipped:count(skipped,([reason])=>reason),providers:providers.length,records:count(records,r=>r.kind),
      traces:summary(work.items),areas:count(checks,r=>r.area),checkedByArea:count(checks.filter(c=>c.review?.status==='checked'),r=>r.area),
      findings:count(findings,r=>r.code),
      checks:checks.length,checked,remaining:checks.length-checked},
    findings,checks,inputs:[...inputs].map(([path,digest])=>({path,digest,layer:types.get(path)??'provider'}))};
}

function policy(root,repo,product){
  const {state,key}=placement(root);
  const scope='/api/v1/workspaces/'+repo+'/local-'+key+'/'+product;
  const value=localJson(state,sha(scope)+'/documentation-override.json');
  if(!value)return {enabled:false,sequence:0};
  ensure(value.format==='contexture-documentation-override/1'&&value.scope===scope&&
    Array.isArray(value.history)&&value.history.every((row,i)=>row.enabled===(i%2===0)&&text(row.at)&&typeof row.reason==='string'),
    'Invalid documentation override. Check the private workspace state.');
  const last=value.history.at(-1);
  return {enabled:last?.enabled??false,sequence:value.history.length,at:last?.at};
}

export function auditProduct(root,previous){
  root=realpathSync(execFileSync('git',['-C',root,'rev-parse','--show-toplevel'],{encoding:'utf8',stdio:'pipe'}).trimEnd());
  const manifest=localJson(root,'contexture/manifest.json');
  const keys=manifest?.products;
  ensure(manifest?.format==='contexture/1'&&slug(manifest.repo)&&Array.isArray(keys)&&keys.length&&
    new Set(keys).size===keys.length&&keys.every(p=>slug(p)&&validRoots(manifest.roots?.[p])),
    'Open a registered checkout with distinct products and valid source roots.');
  const checkout=sha(root).slice(0,24);
  if(previous!==undefined)ensure(previous?.format===format&&previous.checkout===checkout&&previous.repo===manifest.repo&&
    Array.isArray(previous.products)&&previous.products.every(p=>keys.includes(p.product)&&
      (p.status==='error'||Array.isArray(p.checks)&&Array.isArray(p.inputs))),
    'Use a detailed audit of this checkout. Reconcile any removed products first.');
  const prior=unique((previous?.products??[]).filter(p=>p.status!=='error'),p=>p.product);
  const products=keys.map(product=>{
    try{return inspect(root,manifest,product,prior.get(product))}
    catch(error){return {product,status:'error',error:error instanceof SyntaxError?'Invalid JSON in this product.':error.message}}
  });
  const status=['error','incomplete','overridden','reviewed'].find(s=>products.some(p=>p.status===s));
  // Advisory: one word defined differently by two products of the same checkout.
  const terms=Object.fromEntries(keys.map(product=>{
    try{return [product,authoredRecords(join(root,'contexture/products',product)).records.map(r=>r.record)]}
    catch{return [product,[]]}
  }));
  return {format,repo:manifest.repo,checkout,status,products,termConflicts:conflicts(terms)};
}
