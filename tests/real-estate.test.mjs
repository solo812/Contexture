// Real Git fixture, two HTTP stacks and the compiled local Contexture server. No model or Docker dependency.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {cpSync,mkdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {prepare,environment,agentPath} from '../examples/real-estate/scripts/prepare.mjs';
import {verify} from '../examples/real-estate/scripts/verify.mjs';
import {labIssue} from '../examples/real-estate/scripts/lab.mjs';

const binary=resolve(process.env.CONTEXTURE_TEST_BIN||'target/debug/contexture');

async function freePorts(){
  const sockets=await Promise.all(['node','python','portal'].map(async key=>{
    const socket=createServer().listen(0,'127.0.0.1');
    await once(socket,'listening');
    return {key,socket};
  }));
  const ports=Object.fromEntries(sockets.map(({key,socket})=>[key,socket.address().port]));
  await Promise.all(sockets.map(({socket})=>new Promise(done=>socket.close(done))));
  return ports;
}

test('a lab from another version stops every way to resume it, with both versions and the next step',async t=>{
  const sandbox=mkdtempSync(join(tmpdir(),'oceanside-realty version '));
  t.after(()=>rmSync(sandbox,{recursive:true,force:true}));
  const lab=join(sandbox,'lab'),{version}=JSON.parse(readFileSync('manifest.json')),old=/prepared with Contexture 1\.4 and the software is now /;
  const stamp=value=>writeFileSync(join(lab,'lab.json'),JSON.stringify({host:lab,ports:{},version:value}));
  mkdirSync(lab);stamp(version);
  assert.equal(labIssue(lab),'');
  assert.throws(()=>prepare(lab),/already exists/);
  stamp('1.4');
  assert.ok(labIssue(lab).includes('now '+version+'. '));
  assert.throws(()=>prepare(lab),old);
  await assert.rejects(verify(lab),old);
  assert.match(labIssue(join(sandbox,'none')),/No sample lab is prepared/);
  writeFileSync(join(lab,'lab.json'),'{');
  assert.match(labIssue(lab),/an unknown version/);
  // Compose runs the file alone, before the service starts.
  const copy=join(sandbox,'repo'),at=join(copy,'examples/real-estate');
  mkdirSync(join(at,'scripts'),{recursive:true});mkdirSync(join(at,'.lab'));
  cpSync('manifest.json',join(copy,'manifest.json'));
  cpSync('examples/real-estate/scripts/lab.mjs',join(at,'scripts/lab.mjs'));
  const run=()=>spawnSync(process.execPath,[join(at,'scripts/lab.mjs')],{encoding:'utf8'});
  writeFileSync(join(at,'.lab/lab.json'),JSON.stringify({version:'1.4'}));
  assert.deepEqual([run().status,old.test(run().stderr)],[1,true]);
  writeFileSync(join(at,'.lab/lab.json'),JSON.stringify({version}));
  assert.equal(run().status,0);
  const compose=readFileSync('examples/real-estate/compose.yaml','utf8');
  assert.match(compose,/api:\n    depends_on:\n      lab:\n        condition: service_completed_successfully/);
});

test('Oceanside Realty · both implementations agree with the live portal, inspector, agent and protected rules',{timeout:60000},async t=>{
  const sandbox=mkdtempSync(join(tmpdir(),'oceanside-realty demo '));
  const lab=join(sandbox,'lab');
  const ports=await freePorts();
  const processes=[];
  t.after(async()=>{
    for(const child of processes){
      if(child.exitCode===null && !child.signalCode){
        const exit=once(child,'exit');
        child.kill();
        await exit;
      }
    }
    rmSync(sandbox,{recursive:true,force:true});
  });
  const {host,worktree}=prepare(lab,ports);
  assert.throws(()=>prepare(lab,ports),/already exists/);
  const env=environment(lab);
  const run=(command,args,port)=>spawn(command,args,{cwd:host,
    env:{PATH:process.env.PATH,PORT:String(port),CONTEXTURE_STATE_DIR:env.CONTEXTURE_STATE_DIR,
      CONTEXTURE_DATA_DIR:join(host,'contexture'),CONTEXTURE_WORKTREE:worktree},
    stdio:['ignore','ignore','pipe']});
  await Promise.all([
    [process.execPath,['apps/node/server.mjs'],ports.node,'/'],
    ['python3',['-B','apps/python/server.py'],ports.python,'/'],
    [binary,['serve','--bind','127.0.0.1:'+ports.portal],ports.portal,'/health/ready']
  ].map(async ([command,args,port,path])=>{
    const child=run(command,args,port);
    let log='';
    child.stderr.on('data',chunk=>log+=chunk.toString());
    processes.push(child);
    for(let i=0;i<100&&child.exitCode===null;i++){
      if(await fetch('http://127.0.0.1:'+port+path).then(r=>r.ok).catch(()=>false))return;
      await sleep(50);
    }
    assert.fail(command+' failed to start. '+log);
  }));
  // Exercise MCP, including the relationship view, through the compiled binary.
  const reports=await verify(lab,{compose:false,quiet:true,
    server:{command:binary,args:['mcp'],env:{CONTEXTURE_URL:'http://127.0.0.1:'+ports.portal}}});
  assert.equal(reports.length,2);
  const product='node', id='business-rule:tour-01';
  const call=(action,...args)=>JSON.parse(execFileSync(process.execPath,[agentPath,action,'--product',product,...args],{env,cwd:host}));
  const status=call('protection','--id',id);
  // The caller and the form can change the rule too. Shared presentation is left open on purpose.
  assert.deepEqual(status.paths,['apps/node/api/tours.mjs','apps/node/api/server.mjs','shared/home.html']);
  assert.deepEqual(status.open,['shared/market.mjs']);
  const row=JSON.parse(readFileSync(join(host,'contexture/products/node/business-rules/tour-01.json')));
  assert.equal(status.version,row.version);
  assert.equal(call('lookup','--id',id).results[0].fields['Canonical text'],row.summary);
  assert.deepEqual(call('feedback','--record',id).threads,[]);
  assert.deepEqual(execFileSync('git',['status','--porcelain'],{cwd:host,env,encoding:'utf8'}),'');
});
