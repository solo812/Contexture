// What real use of the application found that the crawler did not. The inspector reports it,
// the local service stores it, and this module re-scans and lists what is left to profile.
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import blade from '../../setup/inspector/contexture-blade.js';
import {development,emit} from '../../setup/inspector/build.mjs';
import {placement} from '../../setup/scripts/hosting.mjs';
import {apply,digestOf,read,save,sha} from './apply.mjs';

const what={page:'Page',action:'Server action',link:'Server action used by this page',control:'Control',script:'Script',thin:'Page used, still missing its '};
const order=['page','action','script','control','link','thin'];
function folder(root,repo,product){
  const {key,state}=placement(root);
  return join(state,sha('/api/v1/workspaces/'+repo+'/local-'+key+'/'+product));
}
// The published map is the same index the browser used, so both always agree.
function current(root,product){
  const dir=join(root,'contexture/inspector',product);
  if(!existsSync(join(dir,'inspector.json')))return null;
  const dev=development(dir);
  if(!dev)return null;
  const {usage,routes}=JSON.parse(dev.files['contexture-map.json']);
  const ignoreCase=read(join(dir,'inspector.json')).routeCase==='insensitive';
  return usage?{dir,dev,index:blade.usageIndex(usage,routes,ignoreCase)}:null;
}
function known(index,{kind,page,shape}){
  if(index.excluded(shape))return true;
  const actions=kind==='action'||kind==='link'?index.action(shape):null;
  return kind==='page'?index.page(shape):kind==='action'?!!actions:kind==='link'?!!actions&&index.linked(page,actions):
    kind==='control'?index.control(shape):kind==='script'?index.script('/'+shape)==='':
    kind==='thin'?!shape.split(',').some(mark=>index.thin(page).includes(mark)):true;
}
function stored(dir){
  const file=join(dir,'usage.json'),stat=lstatSync(file,{throwIfNoEntry:false});
  if(!stat?.isFile()||stat.size>4_000_000)return [];
  const {format,items}=JSON.parse(readFileSync(file));
  return format==='contexture-usage/1'&&Array.isArray(items)?items:[];
}

// Still missing, most useful first. `tried` means a re-scan since the first visit did not find it.
export function missed(root,repo,product){
  const dir=folder(root,repo,product),items=stored(dir);
  if(!items.length)return [];
  const found=current(root,product);
  if(!found)return [];
  const at=read(join(dir,'usage-refresh.json'))?.at||'';
  return items.filter(item=>order.includes(item.kind)&&!known(found.index,item))
    .map(item=>({...item,tried:item.kind!=='thin'&&at>item.first}))
    // Both ends are known and a re-scan could not read the link, so use has settled it.
    .filter(item=>!(item.kind==='link'&&at>item.first))
    .sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||b.count-a.count||(a.shape<b.shape?-1:1));
}

// New code is usually the reason, and reading it again needs no agent. Runs only for something
// no earlier scan has seen, so a page the crawler cannot read does not cost a scan every session.
export function rescan(root,repo,product,now=new Date().toISOString()){
  const dir=folder(root,repo,product),mark=join(dir,'usage-refresh.json');
  const before=read(mark),open=missed(root,repo,product).filter(item=>item.kind!=='thin');
  if(!open.some(item=>item.first>(before?.at||'')))return false;
  apply({root,product,workingTree:true});
  const found=current(root,product);
  // Open pages pick up the new index on their next load.
  if(found&&existsSync(join(found.dir,'dev')))emit(found.dir,found.dev);
  save(mark,{at:now},before);
  return true;
}

export const line=({kind,page,shape,count,tried})=>(kind==='thin'?what.thin+shape.replace(/,/g,' and ')+': '+page:what[kind]+': '+shape+(page&&page!==shape?' on '+page:''))+
  ' ('+count+(count===1?' visit':' visits')+(tried?', not found in the source':'')+')';

// One short note for a new session. Empty when everything used so far is accounted for.
export function notice(root,repo,products){
  const parts=[];
  for(const product of products){
    try{
      rescan(root,repo,product);
      const items=missed(root,repo,product),lost=items.filter(item=>item.kind!=='thin');
      if(!items.length)continue;
      parts.push(product+': '+(lost.length?lost.length+' used but unknown':'')+(lost.length&&items.length>lost.length?', ':'')+
        (items.length>lost.length?(items.length-lost.length)+' used pages not fully described':'')+'. First: '+items.slice(0,3).map(line).join('. ')+'.');
    }catch(error){parts.push(product+': the usage check failed. '+error.message)}
  }
  return parts.length?'Real use found areas Contexture has not fully profiled. '+parts.join(' ')+
    ' Tell the owner in one line. List them with lookup --product PRODUCT --missed. Profile them first when you run Document product. Never write one into the generated reference by hand.':'';
}
