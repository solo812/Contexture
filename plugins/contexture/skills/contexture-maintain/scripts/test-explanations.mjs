// Static observations only. No host code, discovery commands or test runners execute.
// Hide comments and literals before looking for calls. Keep offsets for line references.
import {createHash} from 'node:crypto';

const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
function masked(source,python){
  const pattern=python?/#[^\n]*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g:
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g;
  return source.replace(pattern,s=>s.replace(/[^\n]/g,/^[/#]/.test(s)?' ':'~'));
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
      const start=code.indexOf('{',m.index+m[0].length);
      const end=start<0?-1:close(code,start,'{','}');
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
  const s=value.trim().replace(/~+/g,'the fixture text').replace(/\s+/g,' ')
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

function assertions(body,python){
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
    const verb=single[op]??(relation[op]&&expected?relation[op]+' '+label(expected):null);
    if(verb)result.push({index:m.index,check:(invert?'It must be false that ':'')+(observation(actual,expected,op)??(label(actual)+' '+verb))});
  }
  if(python)for(const m of body.matchAll(/^\s*assert[ \t]+([^\n]+)/gm)){
    const check=m[1].replace(/==/g,' equals ').replace(/!=/g,' differs from ');
    result.push({index:m.index,check:label(check)});
  }
  return result.sort((a,b)=>a.index-b.index);
}

// Keep the case ID stable when the body moves. Duplicate titles have separate ordinals.
export function explainTests(path,source){
  const python=/\.py$/i.test(path);
  const code=masked(source,python);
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
    const checks=assertions(body,python).map(({index,check})=>({line:line(start+index),check}));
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
