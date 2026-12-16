// Static C# reading for the page inventory: comments out, string literals as tokens, classes, methods and constants.
// Nothing is compiled or run.
// Comments become spaces and each string literal becomes \u0001n\u0002, its value in strings[n].
// An interpolated value keeps its holes as {expression}; interpolated[n] marks it.
// Line breaks inside a literal follow its token, so every line of the code is the same line of the file.
export function lex(text){
  const strings=[],interpolated=[];let out='',i=0;
  const push=(value,holes,from,to)=>{strings.push(value);interpolated.push(holes);
    return '\u0001'+(strings.length-1)+'\u0002'+'\n'.repeat(text.slice(from,to).split('\n').length-1)};
  const special=/[\/'"$@]/g;
  while(i<text.length){
    const c=text[i],n=text[i+1];
    if(!'/\'"$@'.includes(c)){special.lastIndex=i;const next=special.exec(text);const stop=next?next.index:text.length;out+=text.slice(i,stop);i=stop;continue}
    if(c==='/'&&n==='/'){const end=text.indexOf('\n',i);i=end<0?text.length:end;continue}
    if(c==='/'&&n==='*'){const end=text.indexOf('*/',i+2);const stop=end<0?text.length:end+2;out+=text.slice(i,stop).replace(/[^\n]/g,' ');i=stop;continue}
    if(c==="'"){const m=/^'(?:\\.|[^'\\\n]){1,8}'/.exec(text.slice(i,i+12));if(m){out+="' '";i+=m[0].length;continue}}
    const prefix=/^(\$?@|@\$|\$+)?("""+|")/.exec(text.slice(i,i+12));
    if(prefix&&(c==='"'||c==='$'||c==='@')&&!/[\w]/.test(text[i-1]||'')){
      const mark=prefix[1]||'',quotes=prefix[2],holes=mark.includes('$'),verbatim=mark.includes('@');
      const start=i;let j=i+mark.length+quotes.length,value='';
      if(quotes.length>=3){
        const end=text.indexOf(quotes,j);const stop=end<0?text.length:end;
        value=text.slice(j,stop);i=stop+quotes.length;
        value=value.replace(/^[ \t]*\n/,'').replace(/\n[ \t]*$/,'');
        out+=push(value,holes,start,i);continue;
      }
      while(j<text.length){
        const d=text[j];
        if(holes&&d==='{'){
          if(text[j+1]==='{'){value+='{';j+=2;continue}
          let depth=1,k=j+1;
          while(k<text.length&&depth){
            const e=text[k];
            if(e==='"'){k++;while(k<text.length&&text[k]!=='"'){if(text[k]==='\\')k++;k++}}
            else if(e==='{')depth++;else if(e==='}')depth--;
            k++;
          }
          value+=text.slice(j,k);j=k;continue;
        }
        if(holes&&d==='}'&&text[j+1]==='}'){value+='}';j+=2;continue}
        if(verbatim&&d==='"'&&text[j+1]==='"'){value+='"';j+=2;continue}
        if(d==='"'){j++;break}
        if(!verbatim&&d==='\\'){value+=unescape(text[j+1]);j+=2;continue}
        if(!verbatim&&d==='\n')break;
        value+=d;j++;
      }
      out+=push(value,holes,start,j);i=j;continue;
    }
    out+=c;i++;
  }
  return {code:out,strings,interpolated};
}
// 1-based line of an offset in lexed code.
export function lineOf(lexed,offset){
  if(!lexed.breaks){lexed.breaks=[];for(let k=lexed.code.indexOf('\n');k>=0;k=lexed.code.indexOf('\n',k+1))lexed.breaks.push(k)}
  let lo=0,hi=lexed.breaks.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(lexed.breaks[mid]<offset)lo=mid+1;else hi=mid}
  return lo+1;
}
const unescape=c=>({n:'\n',t:'\t',r:'\r','0':''})[c]??c;

// Index of the bracket closing the one at `open`, or -1.
export function close(code,open){
  const pair={'(':')','{':'}','[':']'}[code[open]];let depth=0;
  for(let i=open;i<code.length;i++){
    const c=code[i];
    if(c===code[open])depth++;else if(c===pair&&--depth===0)return i;
  }
  return -1;
}
// Split at top-level commas.
export function args(text,angles=false){
  const out=[];let depth=0,start=0;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if('([{'.includes(c)||angles&&c==='<')depth++;else if(')]}'.includes(c)||angles&&c==='>'&&text[i-1]!=='=')depth--;
    else if(c===','&&depth===0){out.push(text.slice(start,i).trim());start=i+1}
  }
  if(text.slice(start).trim())out.push(text.slice(start).trim());
  return out;
}
// Attribute blocks written just before `at`, skipping modifiers.
function attributesBefore(code,at){
  const list=[];let i=at,first=at;
  for(;;){
    while(i>0&&/\s/.test(code[i-1]))i--;
    const word=/(public|private|protected|internal|static|sealed|abstract|partial|async|virtual|override|new|readonly|unsafe|extern|required)$/.exec(code.slice(Math.max(0,i-12),i));
    if(word&&!/\w/.test(code[i-word[0].length-1]||'')){i-=word[0].length;continue}
    if(code[i-1]!==']')break;
    let depth=0,j=i-1;
    for(;j>=0;j--){if(code[j]===']')depth++;else if(code[j]==='['&&--depth===0)break}
    if(j<0)break;
    list.unshift(code.slice(j+1,i-1));i=first=j;
  }
  const out=parseAttributes(list.join(','));
  out.start=first;
  return out;
}
// [Name(args), Other] -> [{name,args:[...]}], name without the Attribute suffix.
export function parseAttributes(text){
  return args(text).map(item=>{
    const m=/^([\w.]+)\s*(?:\(([\s\S]*)\))?$/.exec(item.trim());
    return m?{name:m[1].split('.').pop().replace(/Attribute$/,''),args:m[2]?args(m[2]):[]}:null;
  }).filter(Boolean);
}

// Classes with attributes, base types, body and methods. Partial classes stay separate entries; the caller merges them.
export function classes(path,lexed){
  const {code}=lexed,found=[];
  const namespace=/\bnamespace\s+([\w.]+)/.exec(code)?.[1]||'';
  const re=/\b(class|record)\s+(\w+)/g;let m;
  while((m=re.exec(code))){
    if(m[1]==='record'&&/\brecord\s+struct\b/.test(code.slice(m.index,m.index+15)))continue;
    let i=m.index+m[0].length,depth=0,colon=-1;
    for(;i<code.length;i++){
      const c=code[i];
      if(c==='('||c==='<'||c==='[')depth++;else if(c===')'||c==='>'||c===']')depth--;
      else if(depth===0&&c===':'&&colon<0)colon=i;
      else if(depth===0&&(c==='{'||c===';'))break;
    }
    // A class with a primary constructor may end at ";" without a body.
    const end=code[i]==='{'?close(code,i):code[i]===';'?i:-1;if(end<0)continue;
    const header=code.slice(m.index,m.index+m[0].length+40);
    const bases=colon<0?[]:args(code.slice(colon+1,i).replace(/\bwhere\b[\s\S]*$/,'')).map(b=>b.replace(/[<(][\s\S]*$/,'').split('.').pop().trim());
    const ctorParen=code.slice(m.index+m[0].length,colon<0?i:colon).match(/^\s*(?:<[^>]*>)?\s*\(([\s\S]*)\)\s*$/);
    found.push({path,namespace,name:m[2],start:i,end,bases,attributes:attributesBefore(code,m.index),
      modifiers:code.slice(Math.max(0,m.index-80),m.index),ctor:ctorParen?.[1]||'',header,methods:[]});
  }
  // Methods directly inside each class body.
  for(const cls of found){
    if(cls.start===cls.end)continue;
    const body=cls.start+1;let depth=0;const top=[];
    for(let i=body;i<cls.end;i++){
      const c=code[i];
      if(c==='{'){if(depth===0)top.push(i);depth++}
      else if(c==='}')depth--;
    }
    // Text of the class body with nested blocks blanked keeps the scan at member level.
    let flat=code.slice(body,cls.end).split('');
    for(const open of top){const shut=close(code,open);for(let k=open+1;k<shut;k++)flat[k-body]=' '}
    flat=flat.join('');
    const mre=/(?:^|[;}\]\s])((?:(?:public|private|protected|internal|static|async|virtual|override|new|sealed|abstract)\s+)+)([\w<>\[\],.?\s()]+?)\s+(\w+)\s*(?:<[^>()]*>)?\s*\(/g;let mm;
    while((mm=mre.exec(flat))){
      const at=body+mm.index+mm[0].length-1;
      const shut=close(code,at);if(shut<0)continue;
      const name=mm[3],mods=mm[1];
      if(name===cls.name||/\b(class|record|struct|interface|delegate|event|operator)\b/.test(mm[2]))continue;
      let k=shut+1;while(/\s/.test(code[k]))k++;
      let bodyStart,bodyEnd;
      const rest=code.slice(k,k+400);
      if(code[k]==='{'||/^where\b/.test(rest)){bodyStart=code.indexOf('{',k);bodyEnd=close(code,bodyStart)}
      else if(code.startsWith('=>',k)){bodyStart=k;bodyEnd=k;let d=0;for(;bodyEnd<cls.end;bodyEnd++){const c=code[bodyEnd];if('({['.includes(c))d++;else if(')}]'.includes(c))d--;else if(c===';'&&d<=0)break}}
      else continue;
      let start=body+mm.index+(/^[;}\]]/.test(mm[0])?1:0);while(/\s/.test(code[start]))start++;
      const attributes=attributesBefore(code,start);
      cls.methods.push({name,modifiers:mods,returns:mm[2].trim(),params:code.slice(at+1,shut),body:code.slice(bodyStart,bodyEnd+1),
        attributes,startAt:attributes.start,bodyAt:bodyStart,endAt:bodyEnd,public:/\bpublic\b/.test(mods),static:/\bstatic\b/.test(mods)});
      mre.lastIndex=bodyEnd>0?bodyEnd-body:mre.lastIndex;
    }
  }
  return found;
}

// String constants by "Class.Name"; reading them waits for evaluate().
export function constants(path,lexed,list,table){
  const {code}=lexed;
  const re=/\b(?:const\s+string|static\s+readonly\s+string|static\s+string)\s+(\w+)\s*(=>|=)\s*([^;]+);/g;let m;
  while((m=re.exec(code))){
    const owner=list.filter(c=>c.start<m.index&&c.end>m.index).sort((a,b)=>b.start-a.start)[0];
    if(!owner)continue;
    const entry={owner:owner.name,expr:m[3],lexed};
    table.set(owner.name+'.'+m[1],entry);
    (table.get('.'+m[1])||table.set('.'+m[1],[]).get('.'+m[1])).push(entry);
  }
}

// Evaluate a string expression made of literals, constants, nameof() and +. Returns undefined when unknown.
export function evaluate(expr,lexed,table,owner,seen=new Set()){
  const parts=args(expr.replace(/\+/g,',')).map(p=>p.trim());
  if(!parts.length)return undefined;
  let out='';
  for(const part of parts){
    let value;
    const str=/^\u0001(\d+)\u0002$/.exec(part);
    const name=/^nameof\s*\(\s*([\w.]+)\s*\)$/.exec(part);
    if(str){
      value=lexed.strings[+str[1]];
      if(lexed.interpolated[+str[1]]){
        let failed=false;
        value=value.replace(/\{([^{}]+)\}/g,(_,hole)=>{const v=/^[\w.]+$/.test(hole.trim())?lookup(hole.trim(),table,owner,seen):undefined;if(v===undefined)failed=true;return v??''});
        if(failed)return undefined;
      }
    }else if(name)value=name[1].split('.').pop();
    else if(/^[A-Za-z_][\w.]*$/.test(part))value=lookup(part,table,owner,seen);
    if(value===undefined)return undefined;
    out+=value;
  }
  return out;
}
function lookup(name,table,owner,seen){
  const parts=name.split('.');
  let entry;
  if(parts.length===1){
    for(const o of [].concat(owner))entry||=table.get(o+'.'+name);
    entry||=table.get('.'+name)?.length===1?table.get('.'+name)[0]:undefined;
  }
  else entry=table.get(parts.slice(-2).join('.'));
  if(!entry||seen.has(entry))return undefined;
  seen.add(entry);
  const value=evaluate(entry.expr,entry.lexed,table,entry.owner,seen);
  seen.delete(entry);
  return value;
}
// A literal argument value, or the evaluated constant expression.
export const literal=(expr,lexed,table,owner)=>expr==null?undefined:evaluate(expr,lexed,table,owner);
