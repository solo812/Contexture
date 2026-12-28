// Walk the code map backwards: from the lines that changed to every function,
// component, endpoint and screen that uses them. Static analysis cannot see a
// call built at run time, so each result says whether it is certain.
import {execFileSync} from 'node:child_process';
import {lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {diskBytes} from './apply.mjs';
import {workingState} from './drift.mjs';
import {analyzeSource,buildGraph,importsOf,stem} from './solution-graph.mjs';
import {attempt,blobs,git,headOf} from './upkeep.mjs';

const family=path=>/\.(?:[cm]?[jt]sx?|vue|svelte)$/i.test(path)?'js':path.split('.').pop().toLowerCase();
const skipped=/\.(mdx?|rst|adoc|scss|css|json|ya?ml|svg|html?)$/i;

// Reuse what the diagrams already parsed. A file is read again only when it changed.
function analyses(root){
  const file=join(execFileSync('git',['-C',root,'rev-parse','--absolute-git-dir'],{encoding:'utf8',stdio:'pipe'}).trimEnd(),'contexture-diagrams/sources.json');
  return attempt(()=>lstatSync(file).isFile()?JSON.parse(readFileSync(file,'utf8')):{},{});
}
export function codeMap(root,manifest,snapshots=workingState(root,manifest,manifest.products).snapshots){
  const saved=analyses(root),files=new Map();
  for(const product of manifest.products)for(const [path,digest] of Object.entries(snapshots[product].inputs)){
    if(skipped.test(path))continue;
    if(files.has(path)){files.get(path).products.push(product);continue}
    const known=Object.hasOwn(saved,path)&&saved[path]?.digest===digest&&saved[path].file?.functions.every(f=>f.line===1||f.last)?saved[path].file:
      attempt(()=>analyzeSource(path,diskBytes(root,path).toString()),null);
    if(known)files.set(path,{...known,products:[product]});
  }
  const list=[...files.values()],graph=buildGraph(list,{repo:manifest.repo},{candidates:true}),imports=importsOf(list);
  const users=new Map(),byFile=new Map(),importers=new Map();
  const use=(to,from,sure)=>(users.get(to)??users.set(to,[]).get(to)).push({from,sure});
  for(const node of graph.nodes){
    if(!node.resource)(byFile.get(node.path)??byFile.set(node.path,[]).get(node.path)).push(node);
    for(const edge of node.edges)if(edge.to!==undefined)use(edge.to,node.id,true);
    else for(const to of edge.maybe??[])use(to,node.id,false);
  }
  for(const [path,names] of imports)for(const name of names)(importers.get(name)??importers.set(name,[]).get(name)).push(path);
  return {root,nodes:graph.nodes,users,byFile,importers,files,gaps:graph.gaps};
}

// The lines a change touched, on both sides of the diff.
function hunks(root,path,base='HEAD'){
  const now=[],then=[],text=attempt(()=>git(root,'diff','--no-ext-diff','--no-renames','-U0',base,'--',path),'');
  for(const [,a,b='1',c,d='1'] of text.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)){
    if(+b)then.push([+a,+a+ +b-1]);
    now.push(+d?[+c,+c+ +d-1]:[+c,+c+1]);
  }
  return {now,then};
}
const innermost=(functions,line)=>functions.filter(f=>f.last&&f.line<=line&&f.last>=line).sort((a,b)=>(a.last-a.line)-(b.last-b.line))[0];
// The name a line outside every function gives to a value: "export const FEE = 100".
const declares=text=>/^\s*(?:[{}(),;*/#]|import\b|from\b|using\b|package\b)/.test(text)?undefined:/([A-Za-z_$][\w$]*)\s*$/.exec(text.split(/[=:({;]/)[0].replace(/<[^>]*>\s*$/,''))?.[1];
const escape=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// Everything that uses the changed lines of these files. With whole, everything
// that uses the files at all, for work that has not started.
export function dependents(map,paths,{whole=false,depth=8}={}){
  const {root,nodes,users,byFile,importers,files}=map,head=headOf(root),found=new Map(),queue=[];
  const text=new Map(),linesOf=path=>text.get(path)??text.set(path,attempt(()=>diskBytes(root,path).toString('utf8').split('\n'),[])).get(path);
  const reach=(node,sure,level,origin)=>{
    const prior=found.get(node.id);
    if(prior&&(prior.sure||!sure)||level>depth)return;
    found.set(node.id,{node,sure,level,origin});
    queue.push(node.id);
  };
  const seenNames=new Set();
  // A constant, type or setting has no callers. Look for its name where it can be used.
  const follow=(path,name,level,origin,sure=true)=>{
    if(!name||name.length<2||seenNames.has(path+'\0'+name)||level>depth)return;
    seenNames.add(path+'\0'+name);
    const js=family(path)==='js',places=js?[path,...importers.get(stem(path))??[]]:[...files.keys()].filter(p=>family(p)===family(path));
    const word=new RegExp('(?<![\\w$])'+escape(name)+'(?![\\w$])');
    for(const place of new Set(places))linesOf(place).forEach((line,i)=>{
      if(!word.test(line)||place===path&&declares(line)===name)return;
      const at=innermost(byFile.get(place)??[],i+1);
      if(at)reach(at,sure&&(js||place===path),level,origin);
      else if(/^\s*export\s*(?:\*|\{)/.test(line))follow(place,name,level+1,origin,sure);
      else if(!/^\s*(?:import|from|using|package)\b/.test(line)){const next=declares(line);if(next&&next!==name)follow(place,next,level+1,origin,sure)}
    });
  };
  for(const path of paths){
    const mine=byFile.get(path)??[],{now,then}=whole?{now:[],then:[]}:hunks(root,path);
    if(whole||!head){
      for(const node of mine)reach(node,true,0,path);
      linesOf(path).forEach((line,i)=>{if(!innermost(mine,i+1)&&/^\S/.test(line)&&/=|\b(?:class|interface|type|enum|struct)\b/.test(line))follow(path,declares(line),1,path)});
      continue;
    }
    for(const [from,to] of now)for(let line=from;line<=to;line++){
      const at=innermost(mine,line);
      if(at)reach(at,true,0,path);
      else follow(path,declares(linesOf(path)[line-1]??''),1,path);
    }
    // A function that was removed or renamed still has its old callers.
    const old=then.length?blobs(root,head,[path]).get(path)?.toString('utf8'):undefined;
    if(!old)continue;
    const before=attempt(()=>analyzeSource(path,old),null)?.functions??[],lines=old.split('\n'),kept=new Set(mine.map(n=>n.name));
    for(const [from,to] of then)for(let line=from;line<=to;line++){
      const gone=innermost(before,line)?.name??declares(lines[line-1]??'');
      if(!gone||kept.has(gone))continue;
      for(const node of nodes)if(node.path!==path&&family(node.path)===family(path)&&node.edges.some(e=>e.name===gone&&e.to===undefined))reach(node,importers.get(stem(path))?.includes(node.path)??false,1,path);
      follow(path,gone,1,path);
    }
  }
  while(queue.length){
    const {node,sure,level,origin}=found.get(queue.shift());
    for(const {from,sure:certain} of users.get(node.id)??[])reach(nodes[from],sure&&certain,level+1,origin);
  }
  const rows=[...found.values()].filter(({node})=>!node.resource).sort((a,b)=>a.level-b.level||(a.node.path<b.node.path?-1:1));
  const callers=rows.filter(r=>r.level>0).map(({node,sure,level,origin})=>({name:node.owner&&node.owner!==node.name?node.owner+'.'+node.name:node.name,path:node.path,line:node.line,last:node.last,kind:node.kind,...(node.route?{route:node.route}:{}),steps:level,sure,from:origin}));
  // A test that calls a changed function is worth running.
  const tests=[...new Set(rows.flatMap(({node})=>(node.tests??[]).map(t=>t.path)))];
  return {callers,tests,endpoints:[...new Set(rows.map(r=>r.node.route).filter(Boolean))],
    screens:[...new Set(rows.filter(r=>r.node.kind==='Interface'&&r.level>0).map(r=>r.node.path))],
    unread:paths.filter(path=>map.gaps.some(g=>g.path===path&&g.reason==='No call parser'))};
}
