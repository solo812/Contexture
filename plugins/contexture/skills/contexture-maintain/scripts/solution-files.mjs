// What one source file says about itself, and the graph that follows from all of them.
// The saved diagram parts hold only the first. Each reader links them, so a change to one
// file never rewrites what is saved about another. The offline page and the portal both
// run this file, so it must not import anything.
const extension=path=>/\.[^./]*$/.exec(path)?.[0]??'';
const language=path=>/\.[cm]?[jt]sx?$|\.(vue|svelte)$/i.test(path)?'js':extension(path);
export const group=(file,name)=>/controller|endpoint|routes?\b/i.test(file+' '+name)?'API':
  /worker|consumer|listener|job|scheduler|processor/i.test(file+name)?'Worker':
  /repository|dbcontext|storage|database|store\b/i.test(file+name)?'Data access':
  /\.(?:tsx|jsx|vue|svelte|cshtml|razor)$/i.test(file)||/\b(?:ui|frontend|client|views?|screens?)\//i.test(file)?'Interface':'Application';

export const format='contexture-diagrams/2';
const marks={call:'',await:'*',render:'<',retry:'%',spawn:'&',publish:'>'},kinds={'Data store':'!','External service':'@'};
const named=table=>Object.fromEntries(Object.entries(table).map(([name,mark])=>[mark,name]));
const modeOf=named(marks),kindOf=named(kinds);
const call=/^(-?\d*)([*<%&>]?)(\??)([!@]?)(?:([\w$]*)\.)?([\w$]+)(?:#(\d+))?(?:=(\S+))?$/;
const base=path=>path.slice(path.lastIndexOf('/')+1,path.length-extension(path).length);

// One call is one word: lines since the previous call, how it is called, receiver and name.
// Counting lines from the previous entry keeps the rest of a file unchanged when code above it moves.
function pack(calls,line){
  const groups=[];
  return calls.map(c=>{
    const step=c.line-line,target=c.topic??c.route?.replace(' ','|')??c.host;
    line=c.line;
    if(c.parallel&&!groups.includes(c.parallel))groups.push(c.parallel);
    return (step||'')+marks[c.mode]+(c.conditional?'?':'')+(kinds[c.kind]??'')+(c.member?(c.receiver??'')+'.':'')+c.name+
      (c.parallel?'#'+(groups.indexOf(c.parallel)+1):'')+(target?'='+target:'');
  }).join(' ');
}
function unpack(text,line){
  return text?text.split(' ').map(word=>{
    const [,step,mark,conditional,kind,receiver,name,parallel,target]=call.exec(word);
    line+=Number(step);
    const row={name,line,mode:modeOf[mark]};
    if(receiver!==undefined)row.member=true;
    if(receiver)row.receiver=receiver;
    if(conditional)row.conditional=true;
    if(kind)row.kind=kindOf[kind];
    if(parallel)row.parallel=parallel;
    if(target)row[row.mode==='publish'?'topic':target.includes('|')?'route':'host']=target.replace('|',' ');
    return row;
  }):[];
}
// The saved form of one analyzed file. Leave out everything a reader can work out from the path.
export function encode({path,test,unsupported,functions,bindings,rules,imports,module}){
  if(unsupported)return {path,unsupported};
  let line=0,at=0;
  return {path,...(test?{test}:{}),...(module?{module}:{}),...(imports?.length?{imports}:{}),...(rules?.length?{rules}:{}),
    ...(bindings.length?{bindings:bindings.map(({line:own,...b})=>{const step=own-at;at=own;return {step,...b}})}:{}),
    functions:functions.map(f=>{
      const step=f.line-line,extra={};
      line=f.line;
      if(f.owner!==base(path))extra.owner=f.owner;
      if(f.kind!==group(path,f.owner))extra.kind=f.kind;
      if(f.route)extra.route=f.route;
      if(f.topic)extra.topic=f.topic;
      return [f.name,step,pack(f.calls,f.line),...(Object.keys(extra).length?[extra]:[])];
    })};
}
export function decode({path,test=false,unsupported,functions=[],bindings=[],rules=[],imports=[],module=false}){
  if(unsupported)return {path,test,unsupported,functions:[],bindings:[]};
  let line=0,at=0;
  return {path,test,module,rules,imports,bindings:bindings.map(({step,...b})=>({...b,line:at+=step})),
    functions:functions.map(([name,step,calls,extra])=>{
      line+=step;
      const owner=extra?.owner??base(path);
      return {name,line,owner,kind:group(path,owner),calls:unpack(calls,line),...extra};
    })};
}
export const within=(path,roots)=>roots.some(root=>root==='.'||path.startsWith(root+'/'));
// The graph for a set of saved files. roots maps each product to its folders.
export function linkFiles({repo,products,roots,files,records}){
  const own=Array.isArray(roots)?{[products[0]]:roots}:roots;
  return buildGraph(files.map(file=>({...decode(file),products:products.filter(p=>within(file.path,own[p]))})),{repo,products,roots,records});
}

function add(map,key,value){
  if(!key)return;
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(value);
}
const normalize=x=>x?.replace(/^_+|^I(?=[A-Z])/g,'').toLowerCase();
export const stem=path=>path.replace(/\.(?:[cm]?[jt]sx?|vue|svelte)$/,'').replace(/\/index$/,'');
// Which modules each file imports, with folder aliases resolved when only one file fits.
export function importsOf(files){
  const stems=[...new Set(files.map(f=>stem(f.path)))];
  return new Map(files.map(f=>[f.path,new Set((f.imports??[]).flatMap(name=>{
    if(name[0]!=='*')return [stem(name)];
    const found=stems.filter(s=>s.endsWith(name.slice(1)));
    return found.length===1?found:[];
  }))]));
}
export function buildGraph(files,scope,{candidates=false}={}){
  const nodes=[],defs=new Map(),routes=new Map(),listeners=new Map(),interfaces=[],resources=new Map();
  const gaps=[],tests=[];
  function node(value){
    const item={id:nodes.length,...value,edges:[]};
    nodes.push(item);return item;
  }
  function bind(n,b){
    if(b.route){add(routes,b.route,n);n.route??=b.route;n.kind='API'}
    if(b.topic){add(listeners,b.topic,n);n.topic??=b.topic;if(n.kind!=='Interface')n.kind='Worker'}
    interfaces.push({route:b.route||b.topic,path:b.path,line:b.line,target:n.id});
  }
  for(const f of files){
    if(f.unsupported){gaps.push({path:f.path,reason:'No call parser'});continue}
    if(f.test){tests.push(f);continue}
    for(const {calls,...fn} of f.functions){
      const n=node({...fn,path:f.path,products:f.products,rules:f.rules});
      add(defs,fn.name,n);
      if(fn.route||fn.topic)bind(n,n);
    }
  }
  const imports=importsOf(files);
  const modules=new Set(files.filter(f=>f.module).map(f=>f.path));
  function resolve(call,path){
    const list=(defs.get(call.name)||[]).filter(n=>language(n.path)===language(path));
    if(language(path)==='js'){
      const local=list.filter(n=>n.path===path);
      if(local.length&&!call.receiver)return local;
      const imported=list.filter(n=>imports.get(path).has(stem(n.path)));
      if(imported.length)return imported;
      if(modules.has(path)){
        if(call.receiver)return list.filter(n=>normalize(n.owner)===normalize(call.receiver));
        return local;
      }
    }
    if(call.member&&['map','filter','push','get','set','join','find','test','read','write','add','split','slice','replace','then','includes','sort','forEach','at','isFile','matches'].includes(call.name))
      return list.filter(n=>normalize(n.owner)===normalize(call.receiver));
    if(list.length<2)return list;
    const owned=call.receiver&&list.filter(n=>normalize(n.owner)===normalize(call.receiver));
    if(owned?.length)return owned;
    const local=list.filter(n=>n.path===path);
    return local.length&&!call.receiver?local:list;
  }
  for(const f of files)if(!f.test)for(const b of f.bindings){
    const targets=b.module?(defs.get(b.handler)||[]).filter(n=>n.path.endsWith('/'+b.module+'.rs')||n.path.endsWith('/'+b.module+'/mod.rs')):resolve({name:b.handler},f.path);
    if(targets.length===1)bind(targets[0],{...b,path:f.path});
    else gaps.push({path:f.path,line:b.line,reason:'Check handler '+b.handler});
  }
  const resource=(kind,name,f,call)=>{
    const key=JSON.stringify([kind,name,call.topic?'':f.path]);
    if(!resources.has(key))resources.set(key,node({kind,name,owner:name,path:f.path,products:f.products,line:call.line,resource:true}));
    return resources.get(key);
  };
  let cursor=0;
  for(const f of files)if(!f.test)for(const fn of f.functions){
    const from=nodes[cursor++];
    for(const call of fn.calls){
      const {receiver,topic,route,line,name}=call;
      const edge={line,name,mode:call.mode,parallel:call.parallel,conditional:call.conditional};
      if(call.mode==='publish'){
        const q=resource('Queue',topic||receiver||name,f,call);
        edge.to=q.id;
        if(!q.edges.length)for(const dest of listeners.get(topic)||[]){
          q.edges.push({name:dest.name,line:dest.line,to:dest.id,mode:'delivery',conditional:true});
        }
        if(!q.edges.length)q.unresolved='No matching literal subscription';
      }else{
        const matches=route?(routes.get(route)||[]):call.kind?[]:resolve(call,f.path);
        if(matches.length===1)edge.to=matches[0].id;
        else if(matches.length>1){edge.unresolved=matches.length+' possible targets';if(candidates&&matches.length<=8)edge.maybe=matches.map(n=>n.id)}
        else if(call.kind){
          edge.to=resource(call.kind,call.host||route||receiver||name,f,call).id;
        }else edge.unresolved='Unresolved call';
      }
      from.edges.push(edge);
    }
  }
  for(const f of tests)for(const fn of f.functions)for(const call of fn.calls){
    const matches=resolve(call,f.path);
    if(matches.length===1)(matches[0].tests??=[]).push({path:f.path,line:call.line});
  }
  interfaces.sort((a,b)=>Number(!a.route.includes(' '))-Number(!b.route.includes(' ')));
  return {format:'contexture-diagrams/1',...scope,files:files.length,gaps,interfaces,nodes};
}
