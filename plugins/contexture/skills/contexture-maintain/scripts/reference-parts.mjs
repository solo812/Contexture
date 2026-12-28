// reference.json keeps the summary of a product. Its records and evidence are saved in small
// files under contexture/reference/<product>/, one for each test file, source folder, feature or bucket.
// Only this module and the service know the layout. Every other reader gets the whole.
import {lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import {basename,join} from 'node:path';
import {bucketOf,entry,folderOf,grouped,list,nameOf,order,pair,publish} from './saved-rows.mjs';

// The assembled form, which older releases also saved as one file.
export const format='contexture-reference/1',splitFormat='contexture-reference/2';
const partFormat='contexture-reference-part/1',partName=/^[a-z0-9][a-z0-9-]{0,99}\.json$/;
export const partsFolder=product=>'contexture/reference/'+product+'/';

function partOf(record){
  if(record.kind==='test'){
    const source=String(record.fields?.['Source location']??'').replace(/:\d+$/,'');
    if(source)return nameOf(source);
  }
  const feature=record.kind==='feature'?record.id:record.fields?.Feature||record.fields?.Scope||record.links?.find(id=>id.startsWith('feature:'));
  return 'feature-'+(/^feature:([a-z0-9-]{1,80})$/.exec(feature)?.[1]??'none');
}
// The summary, and the text of every part by file name.
export function split(reference){
  const {records,links,ruleEvidence,templates,surface,...rest}=reference;
  const rows=records.map(r=>({part:partOf(r),text:entry(r)}));
  const add=(type,values,place)=>{for(const [key,value] of Object.entries(values??{}))rows.push({part:place(key),text:pair(type,key,value)})};
  const bucket=key=>'index-'+bucketOf(key);
  add('link',links,bucket);
  add('rule',ruleEvidence,bucket);
  add('template',templates,path=>nameOf(folderOf(path)));
  add('page',surface?.pages,bucket);
  for(const {route,path,...action} of surface?.actions??[])
    rows.push({part:nameOf(folderOf(path??'')),text:pair('action',route+' '+path,{route,...action,path})});
  const parts=new Map([...grouped(rows,row=>row.part)].sort(([a],[b])=>order(a,b)).map(([part,items])=>
    [part+'.json',list({format:partFormat,product:reference.product,part},items.map(i=>i.text))+'\n']));
  const {actions,pages,...page}=surface??{};
  // Say which groups exist, so that a missing folder is not read as an empty product.
  return {head:{...rest,format:splitFormat,parts:parts.size>0,...(templates?{templates:true}:{}),...(ruleEvidence?{ruleEvidence:true}:{}),...(surface?{surface:page}:{})},parts};
}
// parts: the parsed part files. A saved file from an older release is already whole.
export function assemble(head,parts){
  if(head?.format!==splitFormat)return head;
  const {parts:some,templates,ruleEvidence,surface,...rest}=head;
  const records=[],found={link:[],rule:[],template:[],page:[],action:[]};
  if(some&&!parts.length)throw Error('contexture/reference/'+head.product+' is missing. Refresh the product and keep that folder with the rest of the guide.');
  for(const [header,...rows] of parts){
    if(header?.format!==partFormat||header.product!==head.product)throw Error('Unexpected reference part for '+head.product);
    for(const row of rows)if(Array.isArray(row))found[row[0]].push(row);else records.push(row);
  }
  const object=type=>Object.fromEntries(found[type].sort((a,b)=>order(a[1],b[1])).map(([,key,value])=>[key,value]));
  return {...rest,format,records:records.sort((a,b)=>order(a.id,b.id)),links:object('link'),
    ...(ruleEvidence?{ruleEvidence:object('rule')}:{}),...(templates?{templates:object('template')}:{}),
    ...(surface?{surface:{...surface,actions:found.action.map(row=>row[2]).sort((a,b)=>order(a.route,b.route)||order(a.path,b.path)),pages:object('page')}}:{})};
}

const folderFor=dir=>{
  // dir is <guide>/products/<product>.
  const product=basename(dir);
  return {product,guide:join(dir,'../..'),folder:join(dir,'../../reference',product)};
};
function partFiles(folder){
  const stat=lstatSync(folder,{throwIfNoEntry:false});
  if(!stat)return [];
  if(!stat.isDirectory()||realpathSync(folder)!==folder)throw Error('Unexpected link in Contexture data');
  return readdirSync(folder).filter(name=>partName.test(name)).sort();
}
const regular=path=>{
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(stat&&(!stat.isFile()||realpathSync(path)!==path))throw Error('Unexpected link in Contexture data');
  return stat;
};
// The whole reference from a product folder, or null if none was saved.
export function load(dir){
  const file=join(dir,'reference.json');
  if(!regular(file))return null;
  const head=JSON.parse(readFileSync(file));
  if(head?.format!==splitFormat)return head;
  const {folder}=folderFor(dir);
  return assemble(head,partFiles(folder).map(name=>regular(join(folder,name))&&JSON.parse(readFileSync(join(folder,name)))));
}
// Write only the parts that changed and remove those that no longer apply. The summary goes
// last through saveHead, which notices a concurrent edit.
export function store(dir,reference,saveHead){
  const {head,parts}=split(reference),{guide,folder}=folderFor(dir);
  let changed=0;
  for(const path of [join(guide,'reference'),folder]){
    if(!lstatSync(path,{throwIfNoEntry:false}))mkdirSync(path);
    if(!lstatSync(path).isDirectory())throw Error('Expected a directory without symbolic links');
  }
  for(const [name,text] of parts){
    const path=join(folder,name);
    if(regular(path)&&readFileSync(path,'utf8')===text)continue;
    publish(path,text);changed++;
  }
  for(const name of partFiles(folder))if(!parts.has(name)){rmSync(join(folder,name));changed++}
  return changed+saveHead(join(dir,'reference.json'),head);
}
// The same reference from saved text, for a commit or the index. text(paths) returns a Map.
export function loadSaved(names,text,product){
  const path='contexture/products/'+product+'/reference.json',folder=partsFolder(product);
  if(!names.includes(path))return null;
  const parts=names.filter(name=>name.startsWith(folder)&&partName.test(name.slice(folder.length))),found=text([path,...parts]);
  return assemble(JSON.parse(found.get(path)),parts.map(name=>JSON.parse(found.get(name))));
}
