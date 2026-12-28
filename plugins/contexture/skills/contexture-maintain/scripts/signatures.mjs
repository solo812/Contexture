// Shared record digests and the protected-file mapping. Only Node built-ins, so
// CI can run a trusted copy of this file beside audit.mjs. Nothing is signed.
import {createHash} from 'node:crypto';

// Read the real history. Replacement refs and grafts can show Git a different
// commit under the same name, and any command can create them.
export const honest={GIT_NO_REPLACE_OBJECTS:'1',GIT_GRAFT_FILE:'/dev/null/none'};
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
