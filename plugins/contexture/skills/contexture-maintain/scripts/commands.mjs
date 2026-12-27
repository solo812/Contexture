// Read a shell command without running it: which folders it visits and what a
// "git commit" in it would include. Whatever this misses, such as a script that
// commits, is judged from the new commit afterwards.
import {realpathSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {isAbsolute,relative,resolve,sep} from 'node:path';

// The real path of an existing folder, so a link compares with its checkout.
const folder=path=>{try{return statSync(path).isDirectory()&&realpathSync(path)}catch{return false}};
// Text fed to another program is data. Keep the rest of the line it starts on.
const heredoc=/<<-?[ \t]*(?:'([\w.-]+)'|"([\w.-]+)"|\\?([\w.-]+))([^\n]*)\n(?:[\s\S]*?\n)??[ \t]*(?:\1\2\3)(?=[\s)"'`;]|$)/g;

// A name such as [user-id] is not a valid set of characters. It still matches itself.
const regex=text=>{try{return new RegExp(text)}catch{return null}};

// Split into simple commands of plain words. A word that depends on a variable or
// another command is null, because its value is unknown.
export function* parse(text,vars=new Map(),targets=[]){
  const source=text.replace(heredoc,(_,a,b,c,rest)=>' '+rest+'\n'),commands=[];
  let words=[],word='',open=false,known=true,drop=false;
  // An assignment before a command keeps its name even when its value is unknown.
  const push=()=>{
    if(open&&!drop)words.push(known?word:/^\w+=/.test(word)&&words.every(w=>/^\w+=/.test(w??''))?word.split('=')[0]+'=\0':null);
    if(open&&drop&&known)targets.push(word);
    if(open)drop=false;
    word='';open=false;known=true;
  };
  const end=()=>{push();drop=false;if(words.length)commands.push(words);words=[]};
  // $NAME or ${NAME}, when the same command gave it a plain value.
  const variable=i=>{const [all,a,b]=/^\$(?:(\w+)|\{(\w+)\})/.exec(source.slice(i,i+80))??[];return all&&vars.has(a??b)?{length:all.length,value:vars.get(a??b)}:null};
  // Step over $(...) or `...`, including quotes inside it.
  const skip=i=>{
    if(source[i]==='`'){const to=source.indexOf('`',i+1);return to<0?source.length:to}
    let depth=0;
    for(;i<source.length;i++){
      if(source[i]==='\\')i++;
      else if(source[i]==="'"){const to=source.indexOf("'",i+1);if(to<0)return source.length;i=to}
      else if(source[i]==='(')depth++;
      else if(source[i]===')'&&!--depth)return i;
    }
    return i;
  };
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(c==='\\'){if(source[i+1]==='\n')i++;else{word+=source[++i]??'';open=true}}
    else if(c==="'"){const to=source.indexOf("'",i+1);word+=source.slice(i+1,to<0?undefined:to);open=true;i=to<0?source.length:to}
    else if(c==='"'){
      open=true;
      for(i++;i<source.length&&source[i]!=='"';i++){
        if(source[i]==='\\'&&/["\\$`\n]/.test(source[i+1]??''))word+=source[++i];
        else if(source[i]==='`'||source[i]==='$'&&source[i+1]==='('){known=false;i=skip(source[i]==='`'?i:i+1)}
        else if(source[i]==='$'&&variable(i)){const v=variable(i);word+=v.value;i+=v.length-1}
        else{if(source[i]==='$'&&/[\w{]/.test(source[i+1]??''))known=false;word+=source[i]}
      }
    }
    else if(c==='`'||c==='$'&&source[i+1]==='('){known=false;open=true;i=skip(c==='`'?i:i+1)}
    else if(c==='$'&&source[i+1]==="'"){
      open=true;
      for(i+=2;i<source.length&&source[i]!=="'";i++)word+=source[i]==='\\'?source[++i]??'':source[i];
    }
    else if(c==='$'&&variable(i)){const v=variable(i);word+=v.value;open||=!!v.value;i+=v.length-1}
    else if(c==='$'&&/[\w{]/.test(source[i+1]??'')){known=false;open=true;word+=c}
    else if(c==='#'&&!open){const to=source.indexOf('\n',i);i=to<0?source.length:to-1}
    else if(/[<>]/.test(c)&&source[i+1]==='('){known=false;open=true;i=skip(i+1)}
    // A redirection is not an argument. Leave out its number, operator and target.
    else if(/[<>]/.test(c)||c==='&'&&source[i+1]==='>'){
      if(/^\d+$/.test(word)){word='';open=false}
      push();
      while(/[<>&|]/.test(source[i+1]??''))i++;
      drop=true;
    }
    else if(/[;&|()\n]/.test(c)){end();if(/[()]/.test(c))commands.push(c);yield* commands.splice(0)}
    else if(/\s/.test(c))push();
    else{word+=c;open=true}
  }
  end();
  yield* commands;
}

const lead=new Set(['then','do','else','elif','if','while','until','!','{','time','command','exec','env','sudo','nohup','nice','builtin']);
const shells=/(?:^|\/)(?:ba|z|da|k)?sh$/;
const gitName=/(?:^|[\\/])git(?:\.exe)?$/;
// Git Bash writes C:\repo as /c/repo.
const expand=path=>process.platform==='win32'&&/^\/[a-z](?=\/|$)/i.test(path)?path[1]+':'+(path.slice(2)||'/'):path.replace(/^~(?=\/|$)/,homedir());
const creates=/\bgit(?:\s+-[cC]\s+\S+)*\s+(?:init|clone)\b/;
// cwd is null while the folder cannot be known, for example one made by this command.
function read(text,cwd,found,depth){
  const vars=new Map([['PWD',cwd??''],['HOME',homedir()]]),saved=[],stack=[],targets=[],fresh=creates.test(text);
  let last=cwd;
  const target=(from,to)=>{
    if(to===null)return fresh?null:from;
    const path=expand(to);
    return from===null&&!isAbsolute(path)?null:folder(resolve(from??'/',path))||null;
  };
  const go=to=>{last=cwd;cwd=to;vars.set('PWD',cwd??'');if(cwd===null)vars.delete('PWD');else found.folders.add(cwd)};
  for(let words of parse(text,vars,targets)){
    // The files it names can be in another checkout than the one it runs in.
    for(const w of [...words,...targets.splice(0)])if(w&&/[\\/]/.test(w)&&(cwd!==null||isAbsolute(expand(w))))found.paths.add(resolve(cwd??'/',expand(w)));
    if(words==='('){saved.push([cwd,last,[...stack]]);continue}
    if(words===')'){const was=saved.pop();if(was){[cwd,last]=was;stack.splice(0,stack.length,...was[2]);if(cwd!==null)vars.set('PWD',cwd)}continue}
    const all=words[0]==='export'?words.slice(1):words;
    if(all.every(w=>/^\w+=/.test(w??'')))for(const w of all){const i=w.indexOf('='),v=w.slice(i+1);if(v==='\0')vars.delete(w.slice(0,i));else vars.set(w.slice(0,i),v)}
    while(words.length&&(lead.has(words[0])||/^\w+=/.test(words[0]??'')))words=words.slice(1);
    // PowerShell needs no ';' before a closing brace.
    if(words.length>1&&words.at(-1)==='}')words=words.slice(0,-1);
    const [name,...rest]=words;
    if(!name)continue;
    if(['cd','pushd','Set-Location'].includes(name)){
      const to=rest.find(w=>w===null||!w.startsWith('-'));
      if(name==='pushd')stack.push(cwd);
      if(rest.includes('-'))go(last);
      else go(target(cwd,to===undefined?homedir():to));
    }else if(name==='popd'){if(stack.length)go(stack.pop());
    }else if(rest.some(w=>/(?:^|[\\/])agent\.mjs$/.test(w??''))&&(rest.includes('resolve')||rest.includes('merged'))){
      const i=rest.indexOf('--id'),id=i>=0?rest[i+1]:rest.find(w=>w?.startsWith('--id='))?.slice(5);
      if(id)found.resolved.add(id);
    }else if(shells.test(name)&&depth<3){
      const flag=rest.findIndex(w=>/^-[a-z]*c$/.test(w??''));
      if(flag>=0&&rest[flag+1])read(rest[flag+1],cwd,found,depth+1);
    }else if(gitName.test(name)){
      let at=cwd,i=0;
      for(;i<rest.length&&(rest[i]===null||rest[i].startsWith('-'));i++){
        if(rest[i]==='-C'){const to=rest[++i];if(to!==undefined)at=target(at,to)}
        else if(['-c','--git-dir','--work-tree','--namespace','--exec-path','--config-env'].includes(rest[i]))i++;
      }
      if(at===null)continue;
      if(at!==cwd)found.folders.add(at);
      // Only a record resolved before a commit is settled in it.
      // Continuing a merge commits it.
      const saves=rest[i]==='commit'||rest[i]==='merge'&&rest.includes('--continue');
      if(saves)for(const id of found.resolved)found.settled.add(id);
      const cut=rest.indexOf('--',i);
      // 'git checkout -- file' does what 'git restore file' does.
      if(rest[i]==='checkout'&&cut>0&&rest.slice(i+1,cut).every(w=>w?.startsWith('-')))found.git.push({name:'restore',args:rest.slice(cut),cwd:at});
      if(rest[i]==='merge'&&rest.includes('--squash'))for(const ref of rest.slice(i+1))if(ref&&!ref.startsWith('-'))found.squashed.push({ref,cwd:at});
      if(saves&&rest[i]==='merge')found.git.push({name:'commit',args:[],cwd:at});
      if(['add','stage','commit','reset','restore'].includes(rest[i]))found.git.push({name:rest[i]==='stage'?'add':rest[i],args:rest.slice(i+1),cwd:at});
    }
  }
  return cwd;
}
// The folder a client runs a command in, then what the command itself does.
export function commandOf(event){
  const input=event.tool_input??{},base=resolve(event.cwd||process.cwd());
  const named=[input.dir_path,input.directory,input.workdir,input.cwd].find(p=>typeof p==='string'&&p&&folder(resolve(base,p)));
  const cwd=folder(named?resolve(base,named):base)||base,found={cwd,folders:new Set([cwd]),paths:new Set(),git:[],resolved:new Set(),settled:new Set(),squashed:[]};
  const raw=input.command??input.cmd,text=!Array.isArray(raw)?raw:
    gitName.test(raw[0])?raw.map(w=>"'"+String(w).replaceAll("'","'\\''")+"'").join(' '):raw.at(-1);
  // PowerShell keeps a backslash as it is.
  if(typeof text==='string')read(event.tool_name==='PowerShell'?text.replaceAll('\\','\\\\'):text,cwd,found,0);
  found.git=found.git.filter(g=>g.name!=='commit'||!g.args.some(a=>a==='--dry-run'||a==='--help'||a==='-h'));
  return {...found,folders:[...found.folders],commits:found.git.filter(g=>g.name==='commit')};
}

const valued=new Set(['--message','--file','--reuse-message','--reedit-message','--template','--author','--date','--cleanup','--fixup','--squash','--trailer','--pathspec-from-file','--chmod']);
// Separate flags from paths, stepping over the values that some flags take.
function options(args,short){
  const flags=new Set(),paths=[];
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg===null)continue;
    if(arg==='--'){paths.push(...args.slice(i+1).filter(p=>p!==null));break}
    if(arg.startsWith('--')){flags.add(arg.split('=')[0]);if(valued.has(arg))i++}
    else if(/^-./.test(arg)){
      for(let j=1;j<arg.length;j++){
        if(short.includes(arg[j])){if(j===arg.length-1)i++;break}
        flags.add('-'+arg[j]);
        if('Su'.includes(arg[j])&&short)break;
      }
    }else paths.push(arg);
  }
  return {flags,paths};
}
export function commitFiles(root,{git},{staged,dirty,untracked}){
  const files=new Set();
  const under=(cwd,paths)=>{
    const wanted=[],left=[];
    for(const p of paths){
      const magic=/^:(?:\(([^)]*)\)|([!^/]+):?)/.exec(p),said=magic?.[1]?.split(',')??[...magic?.[2]??''];
      const path=p.slice(magic?.[0].length??0),top=said.includes('top')||said.includes('/');
      const full=relative(root,resolve(top?root:cwd,path||'.')).split(sep).join('/');
      // As in Git, a wildcard can cross folders. A name can also hold these characters.
      const pattern=/[*?[]/.test(full)?regex('^'+full.replace(/\[!?[^\]]+\]|[^]/g,m=>m==='*'?'.*':m==='?'?'.':m.length>1?m.replace('[!','[^').replaceAll('\\','\\\\'):m.replace(/[\\^$.|+()[\]{}]/,'\\$&'))+'(?:/|$)'):null;
      (['exclude','!','^'].some(m=>said.includes(m))?left:wanted).push(path=>!full||path===full||path.startsWith(full+'/')||!!pattern?.test(path));
    }
    return path=>(!wanted.length||wanted.some(test=>test(path)))&&!left.some(test=>test(path));
  };
  const add=(paths,match=()=>true)=>{for(const path of paths)if(match(path))files.add(path)};
  let pending=new Set();
  [staged,dirty]=[new Set(staged),new Set(dirty)];
  for(const {name,args,cwd} of git){
    const {flags,paths}=options(args,name==='commit'?'mFCct':'');
    const inside=relative(root,cwd).split(sep)[0]!=='..';
    if(!inside)continue;
    const match=under(cwd,paths);
    if(name==='reset'||name==='restore'){
      if(['--hard','--soft','--merge','--keep'].some(f=>flags.has(f)))continue;
      const from=paths[0]==='HEAD'&&name==='reset'?paths.slice(1):paths,hit=from.length?under(cwd,from):()=>name==='reset';
      const index=name==='reset'||flags.has('--staged')||flags.has('-S'),tree=name==='restore'&&(!index||flags.has('--worktree')||flags.has('-W'));
      for(const path of [...staged,...pending])if(index&&hit(path)){staged.delete(path);pending.delete(path);if(!untracked.includes(path))dirty.add(path)}
      if(tree)for(const path of [...dirty])if(hit(path))dirty.delete(path);
    }else if(name==='add'){
      if(!paths.length&&!['-A','--all','-u','--update'].some(f=>flags.has(f)))continue;
      const pool=flags.has('-u')||flags.has('--update')?dirty:[...dirty,...untracked];
      for(const path of pool)if(!paths.length||match(path))pending.add(path);
    }else if(paths.length&&!flags.has('-i')&&!flags.has('--include')){
      add([...staged,...dirty,...pending],match);
    }else{
      add(staged);add(pending);
      if(flags.has('-a')||flags.has('--all'))add(dirty);
      if(paths.length)add([...dirty,...untracked],match);
    }
  }
  return files;
}
