import {execFileSync} from 'node:child_process';
import {chmodSync,copyFileSync,existsSync,lstatSync,mkdtempSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {directory,read,inspectProduct} from '../../contexture-maintain/scripts/apply.mjs';
import {setupStatus,placement} from './hosting.mjs';
import blade from '../inspector/contexture-blade.js';
import {analyze,prepare} from './analyze.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const version=read(join(here,'../../../.codex-plugin/plugin.json')).version.split('-')[0];
const assets=['contexture.css','contexture-blade.js','contexture-inspect.svg','build.mjs'];
function run(){
  const {values:{product,origin,portal},positionals:[action,...extra]}=parseArgs({allowPositionals:true,
    options:{product:{type:'string'},origin:{type:'string',multiple:true},portal:{type:'string'}}});
  if(extra.length||!['prepare','analyze','install'].includes(action))throw Error('Choose prepare, analyze or install.');
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd());
  const data=join(root,'contexture');
  if(!lstatSync(data).isDirectory())throw Error('Expected a registered handbook');
  const {repo,products,roots}=read(join(data,'manifest.json'));
  if(setupStatus(root,repo).inspector!=='enable')throw Error('Complete setup and explicitly opt in to the inspector first.');
  if(action==='prepare')return prepare(root);
  if(!product||!products.includes(product))throw Error('Choose one registered --product');
  const queue=inspectProduct(root,product);
  if(action==='analyze'){
    const report=analyze(root,product,roots[product]);
    // Reuse only current, traced sources. inspectProduct reopens stale items.
    report.traces=queue.items.filter(item=>item.state==='traced').flatMap(item=>
      (item.results||[]).map(({key,evidence,gaps})=>({operation:key && 'operation:'+key,evidence,gaps})));
    return report;
  }
  const parent=join(data,'inspector'),dest=join(parent,product);
  const origins=(origin||[]).map(value=>blade.portalOrigin(value,'origin'));
  if(!origins.length)throw Error('Supply an exact loopback --origin for the consuming application.');
  const config={enabled:true,repo,product,origins,portal:blade.portalOrigin(portal||'http://127.0.0.1:'+placement(root).port),routes:{}};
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
    next:'Add reviewed routes, wire the development build and verify the host. Installation alone does not display controls.'};
}
try{console.log(JSON.stringify(run(),null,2))}catch(error){console.error(error.message);process.exitCode=1}
