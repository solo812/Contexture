// The same Git-backed product guide and agent read path used by consumers.
import {cpSync,existsSync,mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {guide} from '../plugins/contexture/skills/contexture-maintain/scripts/reference.mjs';
import {pathsOf} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';
import {guard} from '../plugins/contexture/skills/contexture-maintain/scripts/protection.mjs';
import {analyze,readTeam} from '../plugins/contexture/skills/contexture-maintain/scripts/ontology.mjs';
import {synchronize} from '../distribution/version.mjs';
import {syncGuidePages} from './guide-pages.mjs';
import {archiveOnBump} from '../web/docs/versions.mjs';
import {labIssue} from '../examples/real-estate/scripts/lab.mjs';

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const cli=join(root,'plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
const [action='check',...args]=process.argv.slice(2);
const product='contexture';
const options={root,product,workingTree:true};

if(action==='lookup'||action==='record'){
  if(!args.length)throw Error('Give a search phrase or record ID.');
  const input=['lookup','--product',product,action==='record'?'--id':'--query',args.join(' ')];
  const result=execFileSync(process.execPath,[cli,...input],{cwd:root,encoding:'utf8'});
  console.log(JSON.stringify(JSON.parse(result),null,2));
}else if(action==='guard'){
  if(!args.length)throw Error('Give one or more repository-relative paths.');
  const files=args.map(path=>{
    if(!path||path.startsWith('/')||path.includes('\\')||path.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Use exact Git-relative paths.');
    return path;
  });
  const blocked=guard(root,files);
  console.log(JSON.stringify({files,blocked},null,2));
  if(blocked.length)process.exitCode=2;
}else if(action==='decisions'){
  for(const item of guide(root,product).records.filter(r=>r.kind==='decision').sort((a,b)=>a.id.localeCompare(b.id))){
    console.log([item.id+' · '+item.title+' ('+item.fields.Status+')',item.summary,item.fields.Rationale,''].join('\n'));
  }
}else if(action==='refresh'){
  archiveOnBump(root);
  syncGuidePages({write:true});
  const result=apply(options);
  result.diagrams=JSON.parse(execFileSync(process.execPath,[cli,'diagrams'],{cwd:root,encoding:'utf8'}));
  console.log(JSON.stringify(result,null,2));
}else if(action==='check'){
  syncGuidePages();
  const {v:model}=synchronize(root);
  const scratch=realpathSync(mkdtempSync(join(tmpdir(),'ctx-self-')));
  try{
    const data=join(scratch,'contexture');
    cpSync(join(root,'contexture'),data,{recursive:true});
    const result=apply({...options,data});
    if(result.changed||result.review.length)throw Error('Guide drift. Review '+JSON.stringify(result.review)+' and run node tools/self.mjs refresh.');
    const rows=guide(root,product).records;
    const ids=new Set(rows.map(r=>r.id));
    const inventory=new Set(['frontend','backend','documentation','tests'].flatMap(layer=>
      JSON.parse(readFileSync(join(data,'products',product,layer+'.json'))).map(f=>f.path)));
    for(const row of rows){
      for(const id of row.links)if(!ids.has(id))throw Error(row.id+' has missing link '+id);
      if(row.kind==='test'&&!row.generated){
        const cases=JSON.parse(row.fields.Criteria||'[]');
        if(!cases.length)throw Error('No reviewed assertions in '+row.id);
        for(const c of cases){
          if(!inventory.has(c.path)||!row.links.includes(c.rule)||!c.then||!c.assertion)
            throw Error('Incomplete source mapping in '+row.id);
          const lines=readFileSync(join(root,c.path),'utf8').split('\n');
          if(lines.slice(c.line-1,c.end).join('\n').trim()!==c.assertion)
            throw Error('Recheck the assertion at '+c.path+':'+c.line+' in '+row.id);
        }
      }
      for(const path of row.kind==='business-rule'?pathsOf(row):[])
        if(!inventory.has(path))throw Error('Missing protected file '+path);
    }
    const relations=analyze(rows,readTeam(data));
    const broken=relations.findings.filter(f=>f.severity==='error');
    if(broken.length)throw Error('Invalid relations: '+broken.map(f=>f.id+' '+f.message).join('; '));
    for(const id of ['business-rule:human-review','business-rule:test-evidence','business-rule:workspace-privacy','decision:review-scope'])
      if(!ids.has(id))throw Error('Missing self-guide record '+id);
    const count=kind=>rows.filter(r=>r.kind===kind).length;
    console.log({model,rules:count('business-rule'),features:count('feature'),
      decisions:count('decision'),tests:count('test'),files:inventory.size,
      relationships:relations.edges.length,relationWarnings:relations.findings.length});
    // A prepared lab is local and outside Git, so it is worth a warning and never a failure.
    const lab=join(root,'examples/real-estate/.lab'),stale=existsSync(lab)&&labIssue(lab,root);
    if(stale)console.warn('Warning. '+stale);
  }finally{rmSync(scratch,{recursive:true,force:true})}
}else throw Error('Use check, refresh, guard, lookup, record or decisions.');
