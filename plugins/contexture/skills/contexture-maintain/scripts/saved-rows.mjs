// The files a refresh writes are meant for Git. Each is a JSON list with a header and one
// entry per item, and the line that names an entry never changes. So two branches that change
// different entries, even neighbours, are joined by Git without a conflict.
import {createHash,randomUUID} from 'node:crypto';
import {renameSync,rmSync,writeFileSync} from 'node:fs';

const hash=text=>createHash('sha256').update(text).digest('hex');
export const order=(a,b)=>a<b?-1:a>b?1:0;
// The first property names the entry. The rest goes on the lines below it.
export function entry(value){
  const [[key,name],...rest]=Object.entries(value);
  return '{'+JSON.stringify(key)+':'+JSON.stringify(name)+(rest.length?',\n'+JSON.stringify(Object.fromEntries(rest)).slice(1):'}');
}
export const pair=(type,key,value)=>'['+JSON.stringify(type)+','+JSON.stringify(key)+',\n'+JSON.stringify(value)+']';
export const list=(header,entries)=>'['+JSON.stringify(header)+'\n'+entries.map(text=>','+text+'\n').join('')+']';
// Names stay readable, and the hash keeps folders apart that differ only in case or punctuation.
export function nameOf(text){
  const name=text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'root';
  return (name.length>60?name.slice(-60).replace(/^[^-]*-/,''):name)+'-'+hash(text).slice(0,8);
}
export const folderOf=path=>path.includes('/')?path.slice(0,path.lastIndexOf('/')):'.';
// Entries that belong to no folder are spread over sixteen files that never change place.
export const bucketOf=text=>hash(text)[0];
export const grouped=(items,keyOf)=>{
  const groups=new Map();
  for(const item of items){const key=keyOf(item);(groups.get(key)??groups.set(key,[]).get(key)).push(item)}
  return groups;
};
export function publish(path,bytes){
  const scratch=path+'.'+randomUUID()+'.tmp';
  try{
    writeFileSync(scratch,bytes,{flag:'wx'});
    renameSync(scratch,path);
  }finally{rmSync(scratch,{force:true})}
}
