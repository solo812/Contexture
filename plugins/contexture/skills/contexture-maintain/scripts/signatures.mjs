// Who may approve, and proof that they did. Only Node built-ins, so CI can run
// a trusted copy of this file beside audit.mjs.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

// Read the real history. Replacement refs and grafts can show Git a different
// commit under the same name, and any command can create them.
export const honest={GIT_NO_REPLACE_OBJECTS:'1',GIT_GRAFT_FILE:'/dev/null/none'};
export const approversPath='contexture/approvers.json';
export const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']':
  value&&typeof value==='object'?'{'+Object.keys(value).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
    .map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}':JSON.stringify(value);
export const digest=value=>createHash('sha256').update(stable(value)).digest('hex');

// Trim the same characters as the server. Other blank characters stay in the
// path, where they match no file, instead of meaning different things here and there.
const tidy=v=>v.replace(/^[ \t\r]+|[ \t\r]+$/g,'');
const list=value=>typeof value==='string'?value.split('\n').map(tidy).filter(Boolean):[];
const isFile=p=>!p.startsWith('/')&&!p.includes('://')&&p.split('/').every(s=>s&&s!=='.'&&s!=='..')&&
  p.split('/').at(-1).replace(/^\.+|\.+$/g,'').includes('.');

// Preserve an older, deliberate file protection until the first owner toggle.
// Malformed entries fail closed. The staged and deployment checks also report them.
export function ruleLocked(record,lock){
  if(!record)return false;
  if(lock===undefined)return pathsOf(record).length>0;
  return lock?.digest!==null || !Array.isArray(lock.history) || lock.history.at(-1)?.locked!==false;
}

// A protected rule covers the files an owner named plus every file listed as
// implementing it. A reviewed "!path" line leaves one open.
// Keep in step with `covered` in src/api/protection.rs.
export function pathsOf(record){
  const value=record?.fields?.['Protected paths']??'';
  if(typeof value!=='string')throw Error('Invalid protected paths');
  const rows=list(value),open=new Set(rows.filter(p=>p[0]==='!').map(p=>tidy(p.slice(1))));
  const named=rows.filter(p=>p[0]!=='!');
  if(!named.length)return [];
  const implementing=list(record.fields['Implemented in']).map(row=>tidy(row.split(' · ')[0])).filter(isFile);
  return [...new Set([...named,...implementing])].filter(p=>!open.has(p));
}

function signed(label,value,key,signature){
  if(!/^[a-f0-9]{64}$/.test(key??'')||!/^[a-f0-9]{128}$/.test(signature??''))return false;
  const der=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(key,'hex')]);
  try{
    return verify(null,Buffer.from(label+'\n'+digest(value)),
      createPublicKey({key:der,format:'der',type:'spki'}),Buffer.from(signature,'hex'));
  }catch{return false}
}

export function approvers(register){
  if(!register)return [];
  const rows=register.approvers;
  if(register.format!=='contexture-approvers/1'||!Array.isArray(rows)||
    rows.some(a=>typeof a?.name!=='string'||!/^[a-f0-9]{64}$/.test(a.key)))throw Error('Invalid approvers');
  return rows;
}
const known=(rows,name,key)=>rows.some(a=>a.name===name&&a.key===key);

// The permanent record in rule history.
export function approved(rows,{repo,product,id},event){
  const {signature,...body}=event;
  return known(rows,event.actor,event.key)&&
    signed('contexture-approval/1',{repo,product,id,event:body},event.key,signature);
}
// The private receipt that opens files for a limited time.
export function granted(rows,scope,row){
  const {signature,...body}=row;
  return known(rows,row.reviewer,row.key)&&signed('contexture-grant/1',{...scope,row:body},row.key,signature);
}
// Existing approvers stay. Each addition carries a current approver's signature.
export function extended(repo,before,after){
  const old=approvers(before),next=approvers(after);
  if(!isDeepStrictEqual(next.slice(0,old.length),old))return false;
  return next.slice(old.length).every((entry,i)=>{
    const {signature,...body}=entry;
    const current=next.slice(0,old.length+i);
    const sponsor=current.find(a=>a.name===entry.sponsor);
    return !!sponsor&&!current.some(a=>a.name.toLowerCase()===entry.name.toLowerCase())&&
      signed('contexture-approver/1',{repo,approver:body},sponsor.key,signature);
  });
}
