// Run this file from a trusted Contexture installation, outside the candidate.
// No application code, hooks, private reviews or working-tree indexes are loaded.
import {readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {audit} from './audit.mjs';
import {buildWork,digestOf,generate,snapshot as sources,sourceCandidate} from './apply.mjs';
import {savedReference,snapshot as recordsAt} from './handbook.mjs';
import {git,checkAssertions,mergeScope,sourceOverlaps} from './merge.mjs';
import {pathsOf,ruleLocked} from './signatures.mjs';
import {reviewPages} from '../../setup/scripts/workflows.mjs';

const manifest='contexture/manifest.json';
const text=value=>typeof value==='string'&&value.trim().length>0;
const ensure=(condition,message)=>{if(!condition)throw Error(message)};
const full=/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const scope=product=>'contexture/products/'+product+'/';
const read=(repo,revision,path)=>JSON.parse(repo.blob(revision,path));

function configAt(repo,revision){
  const config=read(repo,revision,manifest);
  ensure(config.format==='contexture/1'&&text(config.repo)&&config.products?.length&&config.roots,'Expected an applied Contexture guide.');
  for(const product of config.products){
    const roots=config.roots[product];
    ensure(Array.isArray(roots)&&roots.length&&roots.every(r=>typeof r==='string'&&
      (r==='.'||/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(r))),'Invalid product roots.');
  }
  return config;
}

// Match the studio's explicit criteria. A generated test explanation is not a
// behavioral outcome. A moved assertion is fine if its new range still matches.
function outcomes(records){
  const result=new Map();
  for(const [file,record] of records){
    if(record.kind!=='test'||record.fields?.Criteria===undefined)continue;
    const list=JSON.parse(record.fields.Criteria);
    ensure(Array.isArray(list)&&list.length&&list.length<=50,'Invalid criteria in '+file);
    const linked=record.links.filter(id=>id.startsWith('business-rule:'));
    for(const item of list){
      const {key,then,level,setup,assertion,path,rule}=item;
      const product=file.split('/')[2];
      const id=JSON.stringify([product,record.id,key]);
      ensure(text(key)&&!result.has(id)&&text(then)&&['Unit','Integration','Browser'].includes(level),
        'Invalid or duplicate outcome in '+file);
      const mapping=rule||(linked.length===1?linked[0]:null);
      result.set(id,{product,test:record.id,criterion:key,file,
        contract:{then,level,setup,assertion,path,rule:mapping,given:record.fields.Given,when:record.fields.When},
        mapped:text(setup)&&text(assertion)&&text(path)&&item.end-item.line<500&&
          (!rule||linked.includes(rule))&&(linked.length<2||!!rule)});
    }
  }
  return result;
}

function checkReport(root,path,head,expected,issues){
  ensure(isAbsolute(path),'Use an absolute runner report path outside the checkout.');
  const location=relative(root,realpathSync(path));
  ensure(location.startsWith('..'+sep)||isAbsolute(location),'The runner report must come from outside the checkout.');
  const report=JSON.parse(readFileSync(path));
  ensure(report.format==='contexture-outcomes/1'&&Array.isArray(report.results),'Invalid runner report.');
  if(report.revision!==head){issues.push({code:'wrong-test-revision'});return}
  if(!expected.size)issues.push({code:'no-authored-outcomes'});
  const seen=new Set();
  for(const {product,test,criterion,status} of report.results){
    const key=JSON.stringify([product,test,criterion]);
    if(!expected.has(key)||seen.has(key)){issues.push({code:'unexpected-or-duplicate-result'});continue}
    seen.add(key);
    if(status!=='passed')issues.push({code:'outcome-not-passed',product,test,criterion});
  }
  for(const [key,{product,test,criterion}] of expected)if(!seen.has(key))
    issues.push({code:'missing-result',product,test,criterion});
}

function verifyProduct(root,repo,config,product,tree,records,issues){
  const prefix=scope(product),roots=config.roots[product],revision=repo.head;
  const authored=[...records].filter(([file])=>file.startsWith(prefix)).map(([,value])=>value);
  const {layers,scan,providers}=sources(root,{revision,roots});
  const {reference,groups}=generate(root,{repo:config.repo,product,roots,manifest:config,layers,scan,stagedRecords:authored});
  const files=Object.values(layers).flat();
  const inventory=new Map(files.map(f=>[f.path,f.digest]));
  const load=path=>tree.has(path)?read(repo,revision,path):null;
  const check=(file,ok)=>{if(!ok)issues.push({code:'stale-index',product,file})};
  for(const [layer,rows] of Object.entries(layers)){
    const path=prefix+layer+'.json';
    check(path,isDeepStrictEqual(rows,load(path)));
  }
  const index=load(prefix+'index.json');
  check(prefix+'index.json',!!index&&(index.fingerprint===undefined||index.fingerprint===digestOf(layers)));
  check(prefix+'reference.json',isDeepStrictEqual(reference,savedReference(repo,revision,[...tree],product)));
  for(const {id,source} of reference.drift)issues.push({code:'rule-wording-drift',product,id,source});
  const queue=prefix+'trace-work.json',previous=load(queue);
  check(queue,previous&&isDeepStrictEqual(previous,buildWork(config.repo,product,layers,providers,groups,previous,
    key=>records.get(prefix+'operations/'+key+'.json'))));
  const inspector='contexture/inspector/'+product+'/inspector.json';
  if(tree.has(inspector))for(const page of reviewPages(load(inspector),files)){
    if(page.stale)issues.push({code:'stale-workflow',product,file:inspector});
  }
  let rules=0,locked=0;
  for(const record of authored){
    const id=record.id;
    if(record.kind==='business-rule'){
      rules++;
      if(ruleLocked(record)){
        locked++;
        for(const path of pathsOf(record))if(!tree.has(path))issues.push({code:'missing-protected-file',product,id,path});
      }
    }
    for(const item of record.evidence??[]){
      if(!inventory.has(item.path)||inventory.get(item.path)!==item.sha256)
        issues.push({code:'stale-evidence',product,id,path:item.path});
    }
    if(record.kind==='test'&&record.fields?.Criteria){
      const stale=[];
      checkAssertions(repo,prefix+'tests/'+record.key+'.json',record,inventory,stale,revision);
      for(const {key,source} of stale)issues.push({code:'stale-assertion',product,id,criterion:key,source});
    }
  }
  return {product,roots,files:files.length,rules,locked};
}

export function deployment({root='.',base,head,results}={}){
  root=realpathSync(root);
  const repo=git(root);
  ensure(full.test(base)&&base!==repo.head,'Supply a distinct, trusted full --base commit SHA.');
  ensure(head===undefined||head===repo.head,'The requested candidate must match the full checked-out HEAD SHA.');
  ensure(repo.text('rev-parse','--is-shallow-repository')==='false','Fetch full Git history.');
  const {from,to,findings}=audit(root,base,repo.head);
  ensure(from===base,'The baseline must identify a commit directly.');
  const issues=[];
  const prior=configAt(repo,from),config=configAt(repo,to);
  const before=recordsAt(repo,from),after=recordsAt(repo,to);
  if(prior.repo!==config.repo)issues.push({code:'repository-changed'});
  for(const product of prior.products){
    if(!config.products.includes(product)||prior.roots[product].some(old=>
      !config.roots[product].some(root=>root==='.'||old===root||old.startsWith(root+'/'))))
      issues.push({code:'scope-reduced',product});
  }
  // Report who is recorded as deciding. A locked rule changed without an approval is a
  // warning for the reviewer of the pull request, never a failure.
  const decisions=[],warnings=[];
  for(const {file,id,commit,edits,recorded,reviewer,email,identity,note} of findings){
    if(!recorded)warnings.push({code:'unapproved-change',commit,file,id,edits});
    else decisions.push({commit,id,reviewer,...(email?{email}:{}),...(identity?{identity}:{}),...(note?{note}:{})});
  }
  const tree=new Set();
  for(const row of repo.text('ls-tree','-rz',to).split('\0').filter(Boolean)){
    const file=row.slice(row.indexOf('\t')+1);
    if(/^100(?:644|755) blob /.test(row))tree.add(file);
    else if(file.startsWith('contexture/'))issues.push({code:'nonregular-guide-file',file});
  }
  const products=config.products.map(p=>verifyProduct(root,repo,config,p,tree,after,issues));
  const expected=outcomes(after);
  if(!products.some(p=>p.rules)&&!expected.size)issues.push({code:'no-authored-rules-or-outcomes'});
  for(const [file,record] of before){
    if(record.kind==='business-rule'&&!after.has(file))issues.push({code:'removed-rule',file});
  }
  for(const [key,old] of outcomes(before)){
    const row=expected.get(key);
    if(!row||!isDeepStrictEqual(old.contract,row.contract))
      issues.push({code:row?'changed-outcome':'removed-outcome',product:old.product,test:old.test,criterion:old.criterion});
  }
  for(const {mapped,product,test,criterion} of expected.values()){
    if(!mapped)issues.push({code:'unmapped-outcome',product,test,criterion});
  }
  if(results!==undefined)checkReport(root,results,to,expected,issues);

  // A clean Git merge can still discard one branch's intent. No workstation
  // acknowledgement is available in CI. Surface these for independent review.
  const roots=config.products.flatMap(product=>config.roots[product]);
  for(const merge of repo.text('rev-list','--first-parent','--merges',from+'..'+to).split('\n').filter(Boolean)){
    const overlap=mergeScope(repo,{merge});
    const paths=overlap.paths.filter(path=>/^contexture\/products\/[^/]+\/[^/]+\/[^/]+\.json$/.test(path));
    for(const {path} of sourceOverlaps(overlap,roots))paths.push(path);
    if(paths.length)issues.push({code:'merge-review',commit:merge,paths});
  }
  if(repo.text('diff','--no-ext-diff','--no-textconv','--name-only','-z',to,'--')||
    repo.text('ls-files','--others','--exclude-standard','-z').split('\0').some(p=>p.startsWith('contexture/')||sourceCandidate(p)))
    issues.push({code:'dirty-checkout'});
  ensure(repo.text('rev-parse','HEAD')===to,'Candidate changed during audit.');
  return {ok:!issues.length,from,to,products,outcomes:expected.size,runnerReport:results!==undefined,decisions,warnings,issues};
}

// Escape command markers in untrusted paths before writing to hosted CI logs.
const print=value=>console.log(JSON.stringify(value).replaceAll('#','\\u0023'));
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const {values}=parseArgs({options:{root:{type:'string'},base:{type:'string'},head:{type:'string'},results:{type:'string'}}});
    const report=deployment(values);
    print(report);
    // A warning for the pull request's reviewer. It never holds the deployment.
    if(report.warnings.length)console.error(('Contexture warning: '+report.warnings.length+' change(s) to a locked rule have no recorded approval. Check them in the pull request:\n'+
      report.warnings.map(w=>'  '+w.id+' in '+w.commit.slice(0,12)+': '+(w.edits?.length?w.edits:[w.file]).join(', ')).join('\n')).replaceAll('#','\\u0023'));
    if(!report.ok)process.exitCode=2;
  }catch(error){
    print({ok:false,error:error.code||error instanceof SyntaxError?'Cannot read the Git range, guide or runner input.':error.message});
    process.exitCode=1;
  }
}
