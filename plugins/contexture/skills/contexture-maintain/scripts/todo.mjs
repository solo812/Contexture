// An explicit agent action. Never infer an instruction from a raw hook event.
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {digestOf,directory,entry,save,withLock,workspacePortal} from './apply.mjs';
import {localJson} from './directory.mjs';
import {guide} from './reference.mjs';
import blade from '../../setup/inspector/contexture-blade.js';
import {belongsTo,development,emit} from '../../setup/inspector/build.mjs';

function refreshBlade(root,repo,product,id){
  const base='contexture/inspector/'+product;
  const config=localJson(root,base+'/inspector.json');
  if(!config?.enabled||process.env.CONTEXTURE_INSPECTOR==='0'||process.env.NODE_ENV==='production')return 'disabled';
  if(config.repo!==repo||config.product!==product)return 'check scope';
  const version=localJson(root,base+'/package.json')?.version;
  if(!/^\d+\.\d+\.\d+$/.test(version))return 'check installation';
  // Do not execute checkout code or replace a customized or older integration.
  const dir=join(root,base);
  for(const file of ['contexture-blade.js','build.mjs']){
    const path=join(dir,file);
    if(realpathSync(path)!==path||!lstatSync(path).isFile()||
       !readFileSync(path).equals(readFileSync(new URL('../../setup/inspector/'+file,import.meta.url))))return 'update inspector';
  }
  const dev=development(dir);
  if(!dev)return 'disabled';
  const mapped=Object.values(JSON.parse(dev.files['contexture-map.json']).routes).flat()
    .some(e=>e.todos?.some(item=>item.id===id));
  // Only refresh pre-existing static builds. Vite serves from memory.
  if(lstatSync(join(dir,'dev',version,'contexture-map.json'),{throwIfNoEntry:false}))emit(dir,dev);
  return mapped?'reload page':'no open mapped item';
}

// A handoff needs the problem, the work and how to check it. Keep line breaks,
// refuse other control characters.
const LONGEST=4000;
function wording(value,flag,purpose){
  const text=value?.replace(/\r\n?/g,'\n').trim();
  if(!text||text.length>LONGEST||/[\x00-\x09\x0b-\x1f\x7f]/.test(text))
    throw Error('Use '+flag+' for '+purpose+', in at most '+LONGEST+' characters. Line breaks are fine, other control characters are not');
  return text;
}

export function defer(root,{repo},{product,feature,title,summary:proposal,id,'next-action':action,verification}){
  if(!/^feature:[\w-]{1,150}$/.test(feature))throw Error('Specify --feature feature:KEY');
  if(!blade.todoLabel(title))throw Error('Use a short blade-safe --title without private information');
  const summary=wording(proposal,'--summary','the problem or proposed change');
  const handoff={...(action===undefined?{}:{'Next action':wording(action,'--next-action','the work to do next')}),
    ...(verification===undefined?{}:{Verification:wording(verification,'--verification','how to check the result')})};
  return withLock(root,()=>{
    const dir=join(root,'contexture/products',product);
    // Written and generated records alike: a to-do can belong to a feature the refresh found.
    const records=new Map(guide(root,product).records.map(r=>[r.id,r]));
    const get=id=>{
      const record=/^(feature|operation|screen|todo):[\w-]{1,150}$/.test(id||'')&&records.get(id);
      const fields=record?.fields||{};
      if(!record||!Array.isArray(record.links)||(fields.Lifecycle&&fields.Lifecycle!=='Active')||
        [fields.Access,fields['Source access']].some(v=>/^(owner|private)$/i.test(String(v).trim())))return null;
      return record;
    };
    const parent=get(feature);
    if(!parent)throw Error('Choose an existing active, shareable feature in this product');
    if(id!==undefined&&(!/^(operation|screen):/.test(id)||!belongsTo(parent,get(id),get)))
      throw Error('Choose a linked operation or screen for --id');
    const links=id?[feature,id]:[feature];
    const key='deferred-'+digestOf([feature,title.toLowerCase().replace(/\s+/g,' ')]).slice(0,24);
    const guidePath='contexture/products/'+product+'/todos/'+key+'.json';
    const todo=entry('todo',key,title,summary,links,{
      'Studio schema':'1',Lifecycle:'Active',Scope:feature,Type:'Task',Status:'Requested','Blade title':title,...handoff
    });
    todo.editable.push('Status','Next action','Verification','Completion reason');
    todo.history.push({version:1,action:'create',actor:'Agent',field:'Created',previous:'',value:title,at:new Date().toISOString(),reason:'Deferred at user request'});
    const portal=workspacePortal(root,repo,product,{section:'work',id:todo.id});
    directory(join(dir,'todos'));
    const old=localJson(root,guidePath);
    if(old){
      if(old.id!==todo.id||old.kind!=='todo'||old.fields?.Scope!==feature||!old.links?.includes(feature)||
         old.summary!==todo.summary||old.title?.toLowerCase()!==title.toLowerCase()||!!id&&!old.links.includes(id)||
         Object.entries(handoff).some(([name,value])=>old.fields[name]!==value))
        throw Error('A different or edited to-do exists. Review '+guidePath+' before saving');
    }else save(join(root,guidePath),todo,null);
    const saved=localJson(root,guidePath);
    if(saved?.id!==todo.id)throw Error('Could not verify the saved to-do');
    const result={product,feature,id:todo.id,created:!old,status:saved.fields.Status,guidePath,...portal};
    try{result.blade=refreshBlade(root,repo,product,todo.id)}
    catch{result.blade='refresh failed, check the development inspector build'}
    return result;
  },'to-do');
}
