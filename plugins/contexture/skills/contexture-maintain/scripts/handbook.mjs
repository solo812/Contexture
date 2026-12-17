import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {parseArgs,isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';

import {buildWork,generate,snapshot as source} from './apply.mjs';
import {privateReviews,stagedProtection} from './protection.mjs';
import {reviewPages} from '../../setup/scripts/workflows.mjs';

const digest = data => createHash('sha256').update(data).digest('hex');
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const manifest = 'contexture/manifest.json';
const recordPath = /^contexture\/products\/([a-z0-9-]+)\/([a-z-]+)\/([A-Za-z0-9_-]+)\.json$/;
function requireValue(ok,message) {
  if (!ok) throw Error(message);
}
function sourcePath(path) {
  requireValue(typeof path === 'string' && path.split('/').every(segment =>
    /^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(segment)) &&
    !/(^|\/)(contexture|secrets?|keyvault|credentials)([./]|$)/i.test(path) &&
    /\.(jsx?|tsx?|cs(html)?|html|css|vue|svelte|rs|md|go|py|mjs)$/i.test(path),
    'Expected a relative application source, test or documentation path.');
}
function git(root) {
  const run = (...args) => execFileSync('git',['--literal-pathspecs','-C',root,...args],
    {stdio:['ignore','pipe','pipe'],maxBuffer:8*1024*1024});
  const text = (...args) => run(...args).toString().trimEnd();
  requireValue(text('rev-parse','--show-prefix') === '', 'Choose the Git checkout root.');
  const head = text('rev-parse','--verify','HEAD');
  return {head, text, blob:(rev,path)=>run('cat-file','blob',rev+':'+path)};
}

function validateFeature(record) {
  requireValue(typeof record.id==='string' && slug.test(record.id) && record.title?.trim() &&
    record.summary?.trim() && Array.isArray(record.evidence) && record.evidence.length,
    'A feature needs an ID, title, summary and evidence.');
  for (const item of record.evidence) {
    sourcePath(item.path);
    requireValue(item.role?.trim(),'Give each source a role.');
  }
}

// Read only committed bytes. Paths come from a deliberate, narrowly scoped mapping.
export function scan(root,feature,staged=false) {
  validateFeature(feature);
  const {head,text,blob} = git(root);
  const evidence = feature.evidence.map(item=>({...item,sha256:digest(blob(staged?'':head,item.path))}));
  const changes = text('log','-12','--format=%H %cI',head,'--',...evidence.map(e=>e.path))
    .split('\n').filter(Boolean).map(row=>{
      const [commit,date]=row.split(' ');
      return {commit,date};
    });
  return {revision:head,source:staged?'index':'HEAD',feature:{...feature,evidence},sourceHistory:changes,
    changed:feature.evidence.filter((e,i)=>e.sha256 && e.sha256!==evidence[i].sha256).map(e=>e.path)};
}

function parse(bytes) {
  try {return JSON.parse(bytes);} catch {throw Error('Invalid handbook JSON.');}
}
function snapshot(repo,rev) {
  const names = repo.text(...(rev ? ['ls-tree','-rz','--name-only',rev] : ['ls-files','-z']),
    '--','contexture/').split('\0').filter(Boolean);
  const read = path => parse(repo.blob(rev,path));
  const records = new Map();
  if (rev && !names.length) return records;
  requireValue(names.includes(manifest),'Missing staged or baseline contexture/manifest.json.');
  const {format,products,roots} = read(manifest);
  requireValue(format==='contexture/1' && Array.isArray(products) && products.length &&
    products.every(p=>typeof p==='string' && slug.test(p)) && new Set(products).size===products.length,
    'Expected contexture/1 and distinct product keys.');
  // Generated records in reference.json are valid link targets for written records.
  const generated=new Map(products.map(p=>{
    const path='contexture/products/'+p+'/reference.json';
    return [p,new Set(names.includes(path)?read(path).records?.map(r=>r.id)||[]:[])];
  }));
  for (const path of names) {
    // Inspector assets are not product records. Review the scoped map below
    // using the same staged snapshot as the rest of the product guide.
    if (path===manifest||path.startsWith('contexture/inspector/')) continue;
    const index=path.match(/^contexture\/products\/([a-z0-9-]+)\/(frontend|backend|tests|documentation|catalog|trace-work|index|reference)\.json$/);
    if(index && products.includes(index[1])){read(path);continue}
    const match=recordPath.exec(path);
    requireValue(match && products.includes(match[1]) && match[3],'Unsupported record path or product.');
    const [,product,kind,id]=match;
    const record=read(path);
    if(roots){
      const native=kind.slice(0,-1);
      requireValue(record.id===native+':'+id && record.key===id && record.kind===native &&
        record.title?.trim() && Array.isArray(record.links) && record.links.every(link=>{
          const [type,key]=link.split(':');
          return generated.get(product).has(link)||names.includes('contexture/products/'+product+'/'+type+'s/'+key+'.json');
        }),'Invalid record or missing link in '+path);
      if(kind==='business-rules')requireValue(record.summary?.trim(),'Missing rule wording');
      records.set(path,record);
      continue;
    }
    requireValue(record.id===id,'The ID must match the filename.');
    if (kind==='features') validateFeature(record);
    else requireValue(record.text?.trim() && record.feature && typeof record.feature==='string' &&
      slug.test(record.feature) && names.includes('contexture/products/'+product+'/features/'+record.feature+'.json'),
      'Each rule must have wording and a feature in the same product.');
    records.set(path,record);
  }
  return records;
}

export function check(root) {
  root=realpathSync(root);
  const repo=git(root);
  const before=snapshot(repo,repo.head), after=snapshot(repo,'');
  const stale=[], confirmations=[], features=[];
  const config=parse(repo.blob('',manifest));
  const staged=new Map(),reviews=new Map();
  const tracked=new Set(repo.text('ls-files','-z','--','contexture/products').split('\0'));
  const maps=new Set(repo.text('ls-files','-z','--','contexture/inspector').split('\0'));
  if(config.roots)for(const product of config.products){
    const roots=config.roots[product];
    requireValue(Array.isArray(roots)&&roots.length&&roots.every(r=>r==='.'||/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(r)),'Invalid roots');
    const {layers,scan,providers}=source(root,{revision:repo.head,roots,staged:true});
    // The staged reference must be what a staged refresh would write.
    const built=generate(root,{repo:config.repo,product,roots,manifest:config,layers,scan});
    const referencePath='contexture/products/'+product+'/reference.json';
    if(tracked.has(referencePath)){
      // A portal edit turns a generated record into a written one. The next refresh drops the
      // generated copy, so that alone does not block a commit.
      const source=({pages,records,drift})=>({pages,drift,records:records.filter(r=>!tracked.has('contexture/products/'+product+'/'+r.kind+'s/'+r.key+'.json'))});
      if(!isDeepStrictEqual(source(parse(repo.blob('',referencePath))),source(built.reference)))stale.push({path:referencePath,reason:'reference changed'});
    }
    const workPath='contexture/products/'+product+'/trace-work.json';
    if(tracked.has(workPath)){
      const previous=parse(repo.blob('',workPath));
      const expected=buildWork(config.repo,product,layers,providers,
        built.groups,previous,key=>after.get('contexture/products/'+product+'/operations/'+key+'.json'));
      if(!isDeepStrictEqual(previous,expected))stale.push({path:workPath,reason:'tracing inputs changed'});
    }else if(repo.text('ls-tree','--name-only',repo.head,'--',workPath)){
      stale.push({path:workPath,reason:'tracing index removed'});
    }
    const files=Object.values(layers).flat().sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
    const map='contexture/inspector/'+product+'/inspector.json';
    if(maps.has(map)){
      for(const page of reviewPages(parse(repo.blob('',map)),files)){
        if(page.stale)stale.push({path:map,route:page.route,reason:'workflow evidence needs review'});
      }
    }
    staged.set(product,new Map(files.map(f=>[f.path,f.digest])));
    const inventoryDigest=digest(JSON.stringify({files}));
    const {decisions,protections}=privateReviews(root,config.repo,product);
    reviews.set(product,{decisions,protections,inventoryDigest});
    for(const [key,files] of Object.entries(layers)){
      const path='contexture/products/'+product+'/'+key+'.json';
      if(!isDeepStrictEqual(files,parse(repo.blob('',path))))stale.push({path,reason:'inventory changed'});
    }
  }
  const protection=stagedProtection(repo,before,after,reviews);
  for (const path of new Set([...before.keys(),...after.keys()])) {
    const old=before.get(path)??null, next=after.get(path)??null;
    const product=path.split('/')[2];
    for(const e of next?.evidence||[]){
      let sha;
      if(config.roots)sha=staged.get(product)?.get(e.path);
      else try {sourcePath(e.path);sha=digest(repo.blob('',e.path));} catch {sha=null;}
      if(!sha||sha!==e.sha256)stale.push({path,source:e.path,reason:sha?'changed':'missing'});
    }
    if(isDeepStrictEqual(old,next))continue;
    // A reviewed evidence SHA refresh leaves the business decision intact.
    // Its exact new digest was checked against the index above.
    if(old?.evidence&&next?.evidence&&isDeepStrictEqual(old,{...next,evidence:next.evidence.map((e,i)=>
      ({...e,sha256:old.evidence[i]?.sha256}))}) && old.evidence.every(e=>e.sha256===digest(repo.blob(repo.head,e.path))))continue;
    if(path.includes('/features/'))features.push(path);
    if(!path.includes('/business-rules/')||protection.approved.has(path))continue;
    const review=reviews.get(product);
    const stored=review?.decisions?.[next?.id];
    requireValue(stored===undefined||Array.isArray(stored),'Invalid rule decision list');
    const receipts=stored??[];
    let cursor=next;
    for(const receipt of receipts.slice().reverse()){
      if(receipt.inventory!==review.inventoryDigest||!isDeepStrictEqual(cursor,receipt.after))break;
      cursor=receipt.before;
      if(isDeepStrictEqual(cursor,old))break;
    }
    if(isDeepStrictEqual(cursor,old))continue;
    const change={base:repo.head,path,before:old,after:next};
    confirmations.push({...change,decisionKey:digest(JSON.stringify(change))});
  }
  return {base:repo.head,features,stale,confirmations,protection:protection.blocked,
    blocked:!!(stale.length||confirmations.length||protection.blocked.length)};
}

export function history(root,product,id) {
  requireValue(typeof product==='string' && slug.test(product) && typeof id==='string' && slug.test(id),
    'Choose a product and feature ID.');
  const {head,text,blob}=git(root);
  const dir='contexture/products/'+product+'/';
  const path=dir+'features/'+id+'.json';
  const commits=text('log','--format=%H %cI',head,'--',path,dir+'business-rules/');
  const versions=[];
  for (const row of commits.split('\n').filter(Boolean).reverse()) {
    const [commit,date]=row.split(' ');
    const names=text('ls-tree','-rz','--name-only',commit,'--',path,dir+'business-rules/').split('\0').filter(Boolean);
    const rules=names.filter(n=>recordPath.test(n)&&n!==path).map(n=>parse(blob(commit,n))).filter(r=>r.feature===id||r.links?.includes('feature:'+id));
    const state={feature:names.includes(path)?parse(blob(commit,path)):null,rules};
    const previous=versions.at(-1)?.state??{feature:null,rules:[]};
    if (!isDeepStrictEqual(previous,state)) versions.push({commit,date,state});
  }
  return versions.reverse();
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const {values:v,positionals:[command]}=parseArgs({allowPositionals:true,
      options:{staged:{type:'boolean'},...Object.fromEntries(['root','map','product','feature'].map(k=>[k,{type:'string'}]))}});
    requireValue(v.root && ['scan','check','history'].includes(command),'Choose scan, check or history and --root.');
    const result=command==='scan'?scan(v.root,parse(readFileSync(v.map)),v.staged):
      command==='check'?check(v.root):history(v.root,v.product,v.feature);
    console.log(JSON.stringify(result,null,2));
    if(result.blocked) process.exitCode=2;
  } catch (error) {
    console.error(error.code || error.stderr ? 'Cannot read the selected mapping or Git revision.' : error.message);
    process.exitCode=1;
  }
}
