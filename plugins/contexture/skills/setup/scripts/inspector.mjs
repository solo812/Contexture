import {execFileSync} from 'node:child_process';
import {chmodSync,copyFileSync,existsSync,lstatSync,mkdtempSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {directory,read,inspectProduct} from '../../contexture-maintain/scripts/apply.mjs';
import {setupStatus,placement} from './hosting.mjs';
import blade from '../inspector/contexture-blade.js';
import {analyze,prepare} from './analyze.mjs';
import {assets,upgrade} from './upgrade.mjs';
import {embed} from './embed.mjs';
import {development,release} from './verify.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const version=read(join(here,'../../../.codex-plugin/plugin.json')).version.split('-')[0];
async function run(){
  const {values:{product,origin,portal,accept,into,check,page,release:output},positionals:[action,...extra]}=parseArgs({allowPositionals:true,
    options:{product:{type:'string'},origin:{type:'string',multiple:true},portal:{type:'string'},accept:{type:'string',multiple:true},
      into:{type:'string'},check:{type:'boolean'},page:{type:'string',multiple:true},release:{type:'string'}}});
  // Needs no registered product, so a release pipeline can run it alone.
  if(action==='verify'&&!extra.length){
    if(!page&&!output)throw Error('Give --page ADDRESS of a running development page, --release FOLDER of a production build, or both.');
    const result={...(output?{release:release(output)}:{}),...(page?{development:await development(page)}:{})};
    if(result.release?.clean===false||result.development?.some(item=>item.ok===false))process.exitCode=1;
    return result;
  }
  if(extra.length||!['prepare','analyze','install','embed','upgrade'].includes(action))throw Error('Choose prepare, analyze, install, embed, verify or upgrade.');
  if(accept&&!['upgrade','embed'].includes(action))throw Error('--accept belongs to embed and upgrade only.');
  if((into||check)&&action!=='embed')throw Error('--into and --check belong to embed only.');
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd());
  const data=join(root,'contexture');
  if(!lstatSync(data).isDirectory())throw Error('Expected a registered handbook');
  const {repo,products,roots}=read(join(data,'manifest.json'));
  // An existing integration was already opted in. Its own inspector.json stays in charge.
  const existing=product&&products.includes(product)&&existsSync(join(data,'inspector',product,'inspector.json'));
  if(action!=='upgrade'&&!(action==='embed'&&existing)&&setupStatus(root,repo).inspector!=='enable')throw Error('Complete setup and explicitly opt in to the inspector first.');
  if(action==='prepare')return prepare(root);
  if(!product||!products.includes(product))throw Error('Choose one registered --product');
  const connect=options=>embed(root,product,roots[product],options);
  if(action==='embed'){
    if(!existing)throw Error('Use install first.');
    if(read(join(data,'inspector',product,'inspector.json')).enabled===false)throw Error('The host switched this integration off.');
    return connect({into,accept:accept||[],dry:check});
  }
  if(action==='upgrade'){
    const result=upgrade(join(data,'inspector',product),product,{accept:accept||[]});
    const {connected,notConnected,perPage,shipsToProduction,steps}=connect({dry:true});
    return {...result,embedding:{connected,notConnected,perPage,shipsToProduction,steps}};
  }
  const queue=inspectProduct(root,product);
  if(action==='analyze'){
    const report=analyze(root,product,roots[product]);
    // Reuse only current, traced sources. inspectProduct reopens stale items.
    report.traces=queue.items.filter(item=>item.state==='traced').flatMap(item=>
      (item.results||[]).map(({key,evidence,gaps})=>({operation:key && 'operation:'+key,evidence,gaps})));
    return report;
  }
  const parent=join(data,'inspector'),dest=join(parent,product);
  const origins=(origin||[]).map(value=>blade.portalOrigin(value,'--origin'));
  if(!origins.length)throw Error('Supply an exact loopback --origin for the consuming application.');
  const config={enabled:true,repo,product,origins,portal:blade.portalOrigin(portal||'http://127.0.0.1:'+placement(root).port,'--portal'),routes:{}};
  directory(parent);
  if(lstatSync(dest,{throwIfNoEntry:false})){
    if(!lstatSync(dest).isDirectory())throw Error('Invalid inspector directory');
    throw Error('Host owns the existing integration. Review changes in '+dest+' instead of replacing it.');
  }
  const temp=mkdtempSync(join(parent,'.install-'));
  try{
    for(const file of assets)copyFileSync(join(here,'../inspector',file),join(temp,file));
    const save=(file,value)=>writeFileSync(join(temp,file),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    save('package.json',{name:'contexture-inspector-'+product,private:true,version,type:'commonjs'});
    save('inspector.json',config);
    writeFileSync(join(temp,'.gitignore'),'/dev/\n');
    // mkdtemp is owner only. Development containers read this folder as another user.
    chmodSync(temp,0o777&~process.umask());
    renameSync(temp,dest);
  }finally{if(existsSync(temp))rmSync(temp,{recursive:true,force:true})}
  return {version,directory:dest,src:'/__contexture/'+version+'/contexture-blade.js',
    next:'Run embed to connect the whole application once, then run build.mjs --development and read its coverage. Pages come from the product guide. Add routes only for control details.'};
}
try{console.log(JSON.stringify(await run(),null,2))}catch(error){console.error(error.message);process.exitCode=1}
