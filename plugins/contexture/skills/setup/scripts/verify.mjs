// Prove where the inspector is, whatever the application is built with or hosted on:
// on every development page, and nowhere in what ships. No dependencies.
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {extname,join,relative} from 'node:path';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';

const signs=['contexture-'+'blade','__'+'contexture','contexture-'+'map.json'];
const needles=signs.flatMap(sign=>[Buffer.from(sign),Buffer.from(sign,'utf16le')]);
const limit=256*1024*1024;

// A compiled program holds its text as UTF-16, and web output often holds compressed copies.
export function release(dir){
  const root=lstatSync(dir,{throwIfNoEntry:false});
  if(!root?.isDirectory()&&!root?.isFile())throw Error('Choose the folder or file your production build writes.');
  const found=[],unread=[];
  let files=0;
  const look=path=>{
    const stat=lstatSync(path);
    if(stat.isSymbolicLink())return;
    if(stat.isDirectory()){for(const name of readdirSync(path).sort())look(join(path,name));return}
    if(!stat.isFile())return;
    files++;
    const name=relative(dir,path)||path;
    if(signs.some(sign=>name.includes(sign))){found.push(name);return}
    if(stat.size>limit){unread.push(name);return}
    let bytes=readFileSync(path);
    try{
      if(extname(path)==='.gz')bytes=gunzipSync(bytes,{maxOutputLength:limit});
      if(extname(path)==='.br')bytes=brotliDecompressSync(bytes,{maxOutputLength:limit});
    }catch{unread.push(name);return}
    // An archive hides its contents from a text search.
    if(/\.(zip|jar|war|ear|tar|tgz|nupkg|whl|7z)$/i.test(path))unread.push(name);
    if(needles.some(needle=>bytes.includes(needle)))found.push(name);
  };
  look(dir);
  if(!files)throw Error('The production output is empty. Build it first.');
  return {clean:!found.length&&!unread.length,files,found,unread};
}

// The address of a running development page. Follow no redirect: the page a visitor gets is the one to check.
export async function development(urls){
  const pages=[];
  for(const value of urls){
    const url=new URL(value);
    if(!['http:','https:'].includes(url.protocol)||!/^(localhost|127\.0\.0\.1|\[::1\]|[\w.-]+\.(localhost|test))$/.test(url.hostname))
      throw Error('Use a page of a development server on this computer.');
    const response=await fetch(url,{headers:{accept:'text/html'},redirect:'manual',signal:AbortSignal.timeout(15000)});
    const tags=((await response.text()).match(/<script\b[^>]*contexture-blade\.js[^>]*>/gi)||[]).length;
    pages.push({page:url.origin+url.pathname,status:response.status,scripts:tags,
      ok:tags===1,...(response.status>=300&&response.status<400?{redirects:true,ok:null}:{})});
  }
  return pages;
}
