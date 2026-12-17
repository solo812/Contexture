import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {inventory} from './authority.mjs';
import {tour} from './tours.mjs';
import {search} from './search.mjs';
import {currentPath} from './retirement.mjs';

const load = path => JSON.parse(readFileSync(path));
const {guide, inspector}=load('apps/node/runtime.json');
const homes = inventory(load('shared/reviewed.json'),load('shared/feed.json'));
const page = readFileSync('shared/page.html','utf8').replace('{{content}}','<p role="status">Loading listings…</p>')
  .replace('{{guide}}',guide).replace('{{inspector}}',inspector).replaceAll('{{app}}','node');
const types = {jpg:'image/jpeg',css:'text/css',html:'text/html',js:'text/javascript',
  mjs:'text/javascript',svg:'image/svg+xml',json:'application/json'};
const assets = new Map(['/shared/market.css','/shared/market.mjs','/shared/card.html',
  '/shared/search.html','/shared/home.html', ...homes.flatMap(h=>h.photos)].map(url=>[url,url.slice(1)]));
for(const file of ['contexture-blade.js','contexture.css','contexture-inspect.svg','contexture-map.json']){
  const url=inspector.replace('contexture-blade.js',file);
  assets.set(url,url.replace('/__contexture/','contexture/inspector/node/dev/'));
}
createServer(async (req,res)=>{
  const reply = (status,body,type='application/json')=>{
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});
    res.end(type==='application/json'&&!Buffer.isBuffer(body)?JSON.stringify(body):body);
  };
  try {
    const url = new URL(req.url,'http://localhost');
    const path = currentPath(url.pathname);
    if (req.method==='POST' && path==='/api/tours') {
      if (!req.headers['content-type']?.startsWith('application/json')) return reply(415,{message:'Use JSON.'});
      const chunks=[];
      let size=0;
      for await (const chunk of req) {
        if ((size+=chunk.length)>1024) return reply(413,{message:'Request too large.'});
        chunks.push(chunk);
      }
      const [status,message]=tour(homes,JSON.parse(Buffer.concat(chunks)));
      return reply(status,{message});
    }
    if(req.method==='GET') {
      if(assets.has(path)) return reply(200,readFileSync(assets.get(path)),types[path.split('.').at(-1)]);
      if(path==='/api/listings')return reply(200,search(homes,url.searchParams));
      const match=path.match(/^\/(api\/listings|homes)\/(H\d{3})$/);
      const home=match&&homes.find(h=>h.id===match[2]);
      if(home && match[1]==='api/listings') return reply(200,home);
      if(path==='/' || home) return reply(200,page,'text/html');
    }
    reply(404,{message:'Not found.'});
  } catch(error) {
    reply(error instanceof SyntaxError ? 400 : 500,{message:'Request unavailable.'});
  }
}).listen(Number(process.env.PORT||24980),process.env.HOST||'127.0.0.1');
