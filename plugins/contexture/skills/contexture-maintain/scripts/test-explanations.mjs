// Static observations only. No host code, discovery commands or test runners execute.
// Hide comments and literals before looking for calls. Keep offsets for line references.
import {createHash} from 'node:crypto';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
function masked(source,python,csharp){
  if(csharp)return maskedCSharp(source);
  const pattern=python?/#[^\n]*|"{3}[\s\S]*?(?:"{3}|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g:
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g;
  return source.replace(pattern,s=>s.replace(/[^\n]/g,/^[/#]/.test(s)?' ':'~'));
}
// C# verbatim and raw strings span lines and hold plain quotes. An interpolated string can hold
// further strings inside its braces: $"{(one ? "row" : "rows")}". Mask the outer string whole.
function maskedCSharp(source){
  const start=/\/\/|\/\*|([$@]*)("{3,}|")|'/g;
  const plain=/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/y;
  // The end of the literal or comment whose opening is m.
  function endOf(m,depth){
    const at=m.index,open=at+m[0].length;
    const before=(text)=>{const i=source.indexOf(text,open);return i<0?source.length:i};
    if(m[0]==='//')return before('\n');
    if(m[0]==='/*')return Math.min(source.length,before('*/')+2);
    if(m[2]?.length>2){
      const shut=before(m[2]);
      return Math.min(source.length,shut+m[2].length);
    }
    const mark=m[1]||'',verbatim=mark.includes('@');
    if(m[0]!=="'"&&(verbatim||mark.includes('$'))){
      const holes=mark.includes('$')&&depth<20;
      for(let i=open,hole=0;i<source.length;i++){
        const c=source[i];
        if(hole){
          if(c==='{')hole++;
          else if(c==='}')hole--;
          else if(/["'$@/]/.test(c)){
            const inner=new RegExp(start.source,'y');
            inner.lastIndex=i;
            const next=inner.exec(source);
            if(next)i=Math.max(i,endOf(next,depth+1)-1);
          }
        }else if(holes&&(c==='{'||c==='}')){if(source[i+1]===c)i++;else if(c==='{')hole=1}
        else if(c==='\\'&&!verbatim)i++;
        else if(c==='"'){if(verbatim&&source[i+1]==='"')i++;else return i+1}
        else if(c==='\n'&&!verbatim)return i;
      }
      return source.length;
    }
    plain.lastIndex=open-1;
    return plain.exec(source)?plain.lastIndex:open;
  }
  let out='',from=0;
  for(let m;m=start.exec(source);){
    const at=m.index+(m[1]?.length||0),end=endOf(m,0);
    out+=source.slice(from,at)+(end-at<2?source.slice(at,end):source.slice(at,end).replace(/[^\n]/g,m[0][0]==='/'?' ':'~'));
    from=start.lastIndex=Math.max(end,at+1);
  }
  return out+source.slice(from);
}

function close(code,start,left,right,limit=code.length){
  let depth=0;
  for(let i=start;i<limit;i++){
    if(code[i]===left)depth++;
    if(code[i]===right&&!--depth)return i;
  }
  return -1;
}

function cases(path,source,code){
  const list=[];
  if(/\.[cm]?[jt]sx?$/i.test(path)){
    for(const m of code.matchAll(/(?<![\w.$])(?:test|it)(?:\.(skip|todo|only))?\s*\(\s*(~+)/g)){
      const offset=m.index+m[0].length-m[2].length;
      const name=source.slice(offset+1,offset+m[2].length-1);
      const end=close(code,m.index+m[0].indexOf('('),'(',')');
      list.push({start:m.index,end:end<0?m.index:end,name,skip:!!m[1]&&m[1]!=='only'});
    }
  }else if(/\.py$/i.test(path)){
    for(const m of code.matchAll(/^([ \t]*)(?:async\s+)?def\s+(test\w*)\s*\(/gm)){
      const next=new RegExp('^[ \\t]{0,'+m[1].length+'}\\S','gm');
      next.lastIndex=m.index+m[0].length;
      const end=next.exec(code)?.index??code.length;
      list.push({start:m.index,end,name:m[2],skip:/@(?:pytest\.mark\.)?skip\w*.*\n\s*$/.test(code.slice(Math.max(0,m.index-250),m.index))});
    }
  }else{
    const pattern=/\.cs$/i.test(path)?/\[(?:Fact|Theory|Test|TestMethod|TestCase|SkippableFact)\b[^\]]*\][^{};]{0,500}?\b(?:Task|ValueTask|void)(?:<[^>\n]*>)?\s+(\w+)\s*[(<]/g:
      /\.rs$/i.test(path)?/#\[(?:\w+::)?test\][^{};]{0,150}\bfn\s+(\w+)\s*\(/g:
      /\.go$/i.test(path)?/\bfunc\s+(Test[A-Z_]\w*)\s*\(/g:
      /\.(?:java|kt)$/i.test(path)?/@(?:ParameterizedTest|Test)\b[^{};]{0,300}?\b(?:void|fun)\s+(\w+)\s*\(/g:null;
    if(pattern)for(const m of code.matchAll(pattern)){
      let start=code.indexOf('{',m.index+m[0].length);
      let end=start<0?-1:close(code,start,'{','}');
      // public void Closes() => door.Should().BeClosed();
      const shut=m[0].endsWith('(')?close(code,m.index+m[0].length-1,'(',')'):-1;
      const arrow=shut<0?null:/^\s*=>/.exec(code.slice(shut+1,shut+200));
      if(arrow){
        start=shut+1;end=start;
        for(let depth=0;end<code.length&&end-start<16384;end++){
          if('({['.includes(code[end]))depth++;
          if(')}]'.includes(code[end]))depth--;
          if(code[end]===';'&&!depth)break;
        }
        end++;
      }
      list.push({start:m.index,end:end<0?m.index:end,name:m[1],skip:/\b(?:Skip|Ignore|Disabled|ignore)\b/.test(m[0])});
    }
  }
  return list;
}

// Retain a closed vocabulary of outcomes. A string from a customer fixture must
// never become evidence merely because it occurs in an assertion.
const statuses=new Set(('ok none active inactive enabled disabled denied allowed approved rejected stale pending '+
  'queued missing-contact site duplicate paid unpaid missing open closed new ready complete completed hidden visible '+
  'confirmed canceled cancelled available reserved sold archived invalid valid failed passed success error conflict '+
  'forbidden unauthorized expired required draft published accepted declined blocked scheduled unavailable').split(' '));
function outcomes(code,source){
  return code.replace(/~+/g,(s,i)=>{
    const key=source.slice(i+1,i+s.length-1);
    return statuses.has(key)?'“'+key+'”':s;
  });
}
function label(value){
  if(!value)return 'the expected value';
  const s=value.trim().replace(/[$@]*~[~\s]*(?=$|[^~\s])/g,m=>'the fixture text'+(/\s$/.test(m)?' ':'')).replace(/\s+/g,' ')
    .replace(/\b\d{7,}\b/g,'the fixture number').replace(/\b(?:await|this\.)\s*/g,'')
    .replace(/([a-z])([A-Z])/g,(_,a,b)=>a+' '+b.toLowerCase()).replace(/_/g,' ')
    .replace(/\b(\w+)\.(\w+)/g,(_,subject,attribute)=>subject+' '+attribute)
    .replace(/\{\s*([^{}]*)\s*\}/g,(_,fields)=>fields.trim().replace(/: /g,' is '))
    .replace(/\(\)/g,'').replace(/\.\.\.(\w+), /g,'$1 with ').replace(/\)\.(\w+)/g,') $1');
  return s.length>105?s.slice(0,102)+'…':s;
}
function params(body,start){
  const end=close(body,start,'(',')',Math.min(body.length,start+4096));
  if(end<0)return [];
  const args=[];
  let last=start+1,depth=0;
  for(let i=last;i<end;i++){
    if('([{'.includes(body[i]))depth++;
    if(')]}'.includes(body[i]))depth--;
    if(body[i]===','&&!depth){args.push(body.slice(last,i));last=i+1}
  }
  return [...args,body.slice(last,end)].map(s=>s.trim());
}

const relation={
  equal:'equals', deepequal:'matches', strictequal:'equals', deepstrictequal:'matches', eq:'equals', equals:'equals',
  notequal:'differs from', notstrictequal:'differs from', ne:'differs from', notequals:'differs from',
  contains:'includes', includes:'includes', match:'matches', doesnotmatch:'does not match', is:'equals',
  tobe:'equals', toequal:'matches', tostrictequal:'matches', tocontain:'includes', tomatch:'matches',
  tohavevalue:'has value', tohavecount:'has count', tohavetext:'has text', tobegreaterthan:'is greater than', tobelessthan:'is less than'
};
const single={
  true:'is true',false:'is false',ok:'is truthy',tobetruthy:'is truthy',tobefalsy:'is falsy',
  null:'is null', isnull:'is null',isnotnull:'is present',notnull:'is present', empty:'is empty',notempty:'is not empty',
  catch:'throws an error', catchasync:'throws an error', doesnotthrowasync:'does not throw',
  throws:'throws an error', throwsasync:'throws an error', rejects:'rejects',doesnotthrow:'does not throw',
  tothrow:'throws an error',tobevisible:'is visible',tobehidden:'is hidden',tobedisabled:'is disabled',
  tobeenabled:'is enabled', tobenull:'is null', tobedefined:'is defined'
};
function observation(actual,expected,op){
  if(!['equal','deepequal','strictequal','deepstrictequal','toequal','tobe'].includes(op))return;
  const count=/^new Set\((\w+)\.map\(\w+\s*=>\s*\w+\.(\w+)\)\)\.size$/.exec(actual);
  if(count)return label(count[1])+' contain '+label(expected)+' distinct '+label(count[2])+' values';
  const sorted=/^(\w+)\.toSorted\(\(\w+,\s*\w+\)\s*=>\s*\w+\s*-\s*\w+\)$/.exec(expected);
  if(sorted&&sorted[1]===actual)return label(actual)+' match the numeric order specified by the comparator';
  const mapped=/^(\w+)\.map\(\w+\s*=>\s*\w+\.(\w+)\)$/.exec(actual);
  if(mapped&&/^\[(?:~+,\s*)*~+\]$/.test(expected))
    return label(mapped[1])+' have the '+expected.split(',').length+' expected '+label(mapped[2])+' values in fixture order';
  const any=/^(\w+)\.some\(\w+\s*=>\s*\w+\.(\w+)\s*===?\s*~+\)$/.exec(actual);
  if(any&&expected==='false')return 'no entry in '+label(any[1])+' has the excluded '+label(any[2]);
  const all=/^(?:(\w+)\.length\s*===?\s*(\d+)\s*&&\s*)?(\w+)\.every\(\w+\s*=>\s*(!{0,2})\w+\.(\w+)(?:\.length\s*===?\s*(\d+))?\)$/.exec(actual);
  if(all&&expected==='true'&&(all[4]==='!!'||all[6])&&all[4]!=='!')
    return (all[1]?label(all[1])+' contain '+all[2]+' items and ':'')+'each entry in '+label(all[3])+' has '+(all[6]?all[6]+' ':'a value for ')+label(all[5]);
  if(/^await json\(~+\)$/.test(expected))return label(actual)+' matches the complete JSON response from the comparison endpoint';
}

// NUnit constraints and FluentAssertions read as words: Has.Count.EqualTo(2), Should().BeEmpty().
// Method names come from the framework or the project's code. Arguments pass through label().
const words=name=>name.replace(/Async$/,'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase();
const phrases={
  'equal to':'equals','is equal to':'equals','is not equal to':'differs from','is same as':'is the same object as','is equivalent to':'matches',
  'does contain':'includes','does not contain':'does not include','contains item':'includes','contains substring':'includes','has member':'includes',
  'does match':'matches','does start with':'starts with','does end with':'ends with','has count equal to':'has count','has length equal to':'has length',
  'throws nothing':'does not throw','is not null':'is present','is not empty':'is not empty'
};
function constraint(text,first=true){
  text=text.replace(/^NUnit\s*\.\s*Framework\s*\.\s*/,'');
  if(first&&!/^(?:Is|Has|Does|Contains|Throws)\s*\./.test(text))return;
  const parts=[];
  let last,rest='',i=0;
  while(i<text.length){
    const m=/^\s*\.?\s*(\w+)\s*(?:<[\w.,<>?\[\] ]+>)?\s*/.exec(text.slice(i,i+400));
    if(!m)break;
    parts.push(words(m[1]));i+=m[0].length;
    if(text[i]!=='(')continue;
    const args=params(text,i),end=close(text,i,'(',')');
    if(end<0)return;
    i=end+1;
    // Modifiers such as .IgnoreCase or .Within(1) refine the check already named.
    if(args[0]){
      const op=parts.at(-1);
      last=several(op,args);
      const more=/^(?:\s*\.\s*(?!Or\b|And\b)\w+(?:\([^()]*\))?){0,6}\s*\.\s*(Or|And)\s*\.\s*/.exec(text.slice(i,i+400));
      if(more){
        const next=constraint(text.slice(i+more[0].length),false);
        if(!next)return;
        rest=' '+more[1].toLowerCase()+' '+next;
      }
      break;
    }
  }
  const phrase=parts.join(' ');
  return (phrases[phrase]||phrase)+(last===undefined?'':' '+last)+rest;
}
// A range or a choice needs all its values. Other checks compare with the first.
function several(op,args){
  if(/^(?:be )?(?:not )?(?:be )?in range$/.test(op)&&args[1])return label(args[0])+' to '+label(args[1]);
  if(/^(?:be )?(?:any|one) of$/.test(op))return args.map(label).join(' or ');
  return label(args[0]);
}
const fluent={
  be:'equals',notbe:'differs from',equal:'equals',notequal:'differs from',beequivalentto:'matches',notbeequivalentto:'differs from',
  contain:'includes',notcontain:'does not include',containsingle:'has a single match',containkey:'includes the key',notcontainkey:'does not include the key',
  containequivalentof:'includes',notcontainequivalentof:'does not include',onlycontain:'has only items matching',
  havecount:'has count',havelength:'has length',betrue:'is true',befalse:'is false',benull:'is null',notbenull:'is present',
  beempty:'is empty',notbeempty:'is not empty',matchregex:'matches',match:'matches',startwith:'starts with',endwith:'ends with',
  throw:'throws an error',throwexactly:'throws an error',notthrow:'does not throw'
};
// These take no expected value. An argument is only the reason given for the check.
const bare=new Set('betrue befalse benull notbenull beempty notbeempty throw throwexactly notthrow'.split(' '));
// The expression before .Should(), read backwards to where its statement or argument starts.
function subject(code,dot){
  let i=dot;
  while(i>0){
    if(dot-i>4096)return;
    const c=code[i-1];
    if(')]}'.includes(c)){
      const open=back(code,i-1);
      if(c==='}'&&!/[\w)\]>]\s*$/.test(code.slice(Math.max(0,open-200),Math.max(0,open))))break;
      if(open<0)return;
      i=open;continue;
    }
    if(c==='>'){
      const generic=/<[\w.,<>?\[\] ]+>$/.exec(code.slice(Math.max(0,i-120),i));
      if(!generic)break;
      i-=generic[0].length;continue;
    }
    if(/\s/.test(c)){
      let before=i;
      while(before>0&&/\s/.test(code[before-1]))before--;
      if(!/^\??\./.test(code.slice(i,i+2))&&code[before-1]!=='.')break;
      i=before;continue;
    }
    if(!/[\w.~!?$@]/.test(c))break;
    i--;
  }
  return code.slice(i,dot).trim();
}
function back(code,at){
  const pair={')':'(',']':'[','}':'{'}[code[at]];
  for(let i=at,depth=0;i>=0&&at-i<8192;i--){
    if(code[i]===code[at])depth++;
    if(code[i]===pair&&!--depth)return i;
  }
  return -1;
}
function fluentChecks(body){
  const result=[];
  for(const m of body.matchAll(/\.\s*Should\s*\(\s*\)/g)){
    const actual=subject(body,m.index);
    if(!actual)continue;
    let i=m.index+m[0].length;
    for(;;){
      const call=/^\s*\.\s*(\w+)\s*(?:<([\w.,<>?\[\] ]+)>)?\s*\(/.exec(body.slice(i,i+400));
      if(!call)break;
      const open=i+call[0].length-1,end=close(body,open,'(',')');
      if(end<0)break;
      const name=call[1].replace(/Async$/,''),op=name.toLowerCase(),args=params(body,open),expected=args[0];
      const verb=fluent[op]??'should '+words(name)+(call[2]?' '+label(call[2]):'');
      result.push({index:m.index,check:label(actual)+' '+verb+(expected&&!bare.has(op)?' '+several(words(name),args):'')});
      const and=/^\s*\.\s*And\b(?=\s*\.)/.exec(body.slice(end+1,end+200));
      if(!and)break;
      i=end+1+and[0].length;
    }
  }
  return result;
}

function assertions(body,python,csharp){
  const result=[];
  const calls=/\b(assert(?:\.\w+|[A-Z]\w*)?|Assert\.\w+|assert_(?:eq|ne)!|assert!|expect)(?:<[\w.]+>)?\s*\(/g;
  for(const m of body.matchAll(calls)){
    const start=m.index+m[0].length-1;
    const args=params(body,start);
    if(!args[0])continue;
    let [actual,expected]=args;
    let op=m[1].replace(/^assert[._]?/i,'').replace('!','').toLowerCase()||'ok';
    let invert=false;
    if(op==='expect'){
      const rest=body.slice(close(body,start,'(',')')+1);
      const matcher=/^\s*\.(not\.)?(\w+)\s*\(/.exec(rest);
      if(!matcher)continue;
      invert=!!matcher[1];
      op=matcher[2].toLowerCase();
      expected=params(rest,matcher[0].length-1)[0];
    }else if((m[1].startsWith('Assert.')||/^assert[A-Z]/.test(m[1])&&!python)&&relation[op]){
      [actual,expected]=[expected,actual];
    }
    if(!actual)continue;
    // A second argument is a constraint or the message. An unknown constraint is not a pass.
    const that=op!=='that'?null:m[1]!=='Assert.That'?undefined:!expected||/^[$@]*[~“][^,]*$/.test(expected)?'is true':constraint(expected);
    if(that===undefined)continue;
    const verb=that??single[op]??(relation[op]&&expected?relation[op]+' '+label(expected):null);
    if(verb)result.push({index:m.index,check:(invert?'It must be false that ':'')+(observation(actual,expected,op)??(label(actual)+' '+verb))});
  }
  if(csharp)result.push(...fluentChecks(body));
  if(python)for(const m of body.matchAll(/^\s*assert[ \t]+([^\n]+)/gm)){
    const check=m[1].replace(/==/g,' equals ').replace(/!=/g,' differs from ');
    result.push({index:m.index,check:label(check)});
  }
  return result.sort((a,b)=>a.index-b.index);
}

// Keep the case ID stable when the body moves. Duplicate titles have separate ordinals.
export function explainTests(path,source){
  const python=/\.py$/i.test(path);
  const csharp=/\.cs$/i.test(path);
  const code=masked(source,python,csharp);
  const list=cases(path,source,code);
  const result=[],seen=new Map();
  const breaks=[-1,...Array.from(code.matchAll(/\n/g),m=>m.index)];
  function line(pos){
    let low=0,high=breaks.length;
    while(low<high){const i=(low+high)>>1;if(breaks[i]<pos)low=i+1;else high=i}
    return low;
  }
  for(const [index,item] of list.entries()){
    const title=item.name.trim().replace(/\s+/g,' ').slice(0,200)||'Unnamed case';
    const ordinal=(seen.get(title)||0)+1;
    seen.set(title,ordinal);
    const start=item.start;
    const end=Math.min(item.end,list[index+1]?.start??code.length);
    const body=outcomes(code.slice(start,end),source.slice(start,end));
    const checks=assertions(body,python,csharp).map(({index,check})=>({line:line(start+index),check}));
    const given=label(title.replace(/^test[_ ]/i,''));
    const inputs=[...body.matchAll(/(?:^|\n)\s*(?:(?:const|var|let|val)\s+)?(\w+)\s*=\s*([^;\n]{1,180})[;\n]/g)]
      .slice(0,4).map(m=>{
        if(/^await json\(~+\)$/.test(m[2]))return 'Read the '+label(m[1])+' data from the API response.';
        if(/\bfetch\(/.test(m[2]))return 'Request the page or endpoint and inspect its response.';
        return label(m[1])+' uses '+label(m[2]);
      });
    const first=checks[0];
    const expected=first?.check??'';
    const mismatch=expected.match(/^(.{1,110}?) (equals|matches|is true|is false) (.+)$/);
    const failure=mismatch?'The observed '+mismatch[1]+' differs from '+mismatch[3]+'. Check the fixture and the implementation before changing the rule.':
      'A failed assertion contradicts the corresponding expectation above for this scenario. A setup error leaves it untested.';
    const summary=first?'Checks that '+first.check+'.'+(checks.length>1?' '+(checks.length-1)+' more checks follow.':''):
      'No direct assertion was recognized. Inspect helper calls or add an explicit expected outcome.';
    result.push({key:'case-'+hash(JSON.stringify([path,title,ordinal])),title,summary,
      line:line(start),end:line(end),checks,
      fields:{Scenario:[given,...inputs].join('\n'),'Source location':path+':'+line(start),'Test analysis':'Static source review',
        'Expected outcomes':checks.map(c=>'Line '+c.line+' · '+c.check).join('\n')||summary,
        'Failure means':checks.length===1?failure:first?'A failed assertion contradicts the corresponding expectation above for this scenario. A setup error leaves it untested.':
          'A failure cannot be tied to a specific expectation from this source alone.',
        'Limits':'Only direct checks are described. Other inputs, helpers and side effects need separate evidence.',
        Execution:item.skip?'Marked skipped or pending in source.':'No run evidence from source analysis.'}});
  }
  return result;
}
