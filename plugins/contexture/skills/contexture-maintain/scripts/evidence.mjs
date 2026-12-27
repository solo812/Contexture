// Preview affected claims first. A confirmation only binds unchanged evidence
// pointers to reviewed bytes and records why. It cannot edit a claim, path, quote or rule.
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {join,relative,sep} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {authoredRecords} from './reference.mjs';
import {digestOf,diskBytes,read,save,sha,withLock} from './apply.mjs';
import {guard} from './protection.mjs';
import {checkReason,noted,ownerHeld} from './upkeep.mjs';

export function reviewEvidence(root,{product,path,confirm,reason}){
  if(confirm)reason=checkReason(reason);
  root=realpathSync(root);
  return withLock(root,()=>{
    const manifest=read(join(root,'contexture/manifest.json'));
    if(!/^[a-z0-9-]+$/.test(product)||!manifest.products.includes(product)||
      !manifest.roots[product].some(p=>p==='.'||path.startsWith(p+'/')))throw Error('Select a registered product and source file.');
    const bytes=diskBytes(root,path);
    if(!bytes)throw Error('Review an existing regular source file.');
    const after=sha(bytes);
    const before=sha(execFileSync('git',['-C',root,'cat-file','blob','HEAD:'+path]));
    if(before===after)throw Error('The file has not changed from HEAD.');
    const folder=join(root,'contexture/products',product);
    if(realpathSync(folder)!==folder)throw Error('Unexpected product link');
    const {records}=authoredRecords(folder);
    const matches=records.filter(({record:r})=>r.evidence?.some(e=>e.path===path&&e.sha256!==after));
    const claims=matches.map(({record:r})=>{
      const anchors=r.evidence.filter(e=>e.path===path);
      if(anchors.some(e=>e.sha256!==before))throw Error('Review already stale evidence in '+r.id+' separately.');
      return {id:r.id,title:r.title,summary:r.summary,anchors,recordDigest:digestOf(r)};
    });
    const fingerprint=digestOf({product,path,before,after,claims});
    if(!confirm)return {product,path,before,after,claims,fingerprint};
    if(fingerprint!==confirm)throw Error('The file or guide changed. Review the updated claims.');
    if(guard(root,[path]).length)throw Error('A protected change still needs human review.');
    if(sha(diskBytes(root,path))!==after)throw Error('File changed during review.');
    // An owner's rule keeps its version and history. Only the hash follows the code.
    const held=ownerHeld(root,matches.map(({file,record:r})=>({product,id:r.id,guidePath:relative(root,file).split(sep).join('/')})));
    for(const {file,record:r} of matches){
      const evidence=r.evidence.map(e=>e.path===path?{...e,sha256:after}:e);
      save(file,held.has(relative(root,file).split(sep).join('/'))?{...r,evidence}:noted({...r,evidence},reason,{[path]:after}),r);
    }
    return {product,path,verified:claims.map(c=>c.id),fingerprint};
  },'evidence');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values}=parseArgs({options:{root:{type:'string',default:'.'},product:{type:'string'},path:{type:'string'},confirm:{type:'string'},reason:{type:'string'}}});
  console.log(JSON.stringify(reviewEvidence(values.root,values),null,2));
}
