import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {waitForPackage} from '../distribution/await-npm.mjs';

const name='@scope/example',version='1.2.0',bytes=Buffer.from('candidate');
const integrity='sha512-'+createHash('sha512').update(bytes).digest('base64');
const published={ok:true,json:async()=>({name,version,dist:{integrity}})};
test('wait for the exact approved package, ignoring a missing version and transient errors',async()=>{
  const queue=[{status:404},{status:429},{status:503},published];
  await waitForPackage(name,version,bytes,{attempts:4,pause:async()=>{},request:async(url,options)=>{
    assert.equal(url,'https://registry.npmjs.org/%40scope%2Fexample/1.2.0');
    assert.equal(options.headers,undefined);
    return queue.shift();
  }});
  assert.equal(queue.length,0);
});
test('reject an unapproved, substituted or inaccessible npm candidate',async()=>{
  const check=(body,response)=>waitForPackage(name,version,body,{attempts:1,request:async()=>response});
  await assert.rejects(check(bytes,{status:404}),/Timed out/);
  await assert.rejects(check(bytes,{status:403}),/HTTP 403/);
  await assert.rejects(check(Buffer.from('other'),published),/does not match/);
});
