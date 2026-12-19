// Only JSON goes to stdout. Keep the full report outside the inspected tree.
import {readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {auditProduct} from '../../contexture-maintain/scripts/product-audit.mjs';

try{
  const {values}=parseArgs({options:{inspect:{type:'boolean'},reviews:{type:'string'}}});
  let previous;
  if(values.reviews!==undefined){
    const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd());
    const file=realpathSync(values.reviews);
    if(!isAbsolute(values.reviews)||!relative(root,file).startsWith('..'+sep))
      throw Error('Choose an absolute review file outside this checkout.');
    previous=JSON.parse(readFileSync(file));
  }
  const report=auditProduct('.',previous);
  // Never return a successful result from an unstable scan.
  if(['reviewed','overridden'].includes(report.status)&&!isDeepStrictEqual(report,auditProduct('.',previous)))
    throw Error('The workspace or override changed during the audit. Run it again.');
  if(values.inspect)for(const p of report.products){
    if(p.status==='error')continue;
    p.findingCount=p.findings.length;
    p.findings=p.findings.slice(0,8);
    delete p.inputs;
    delete p.checks;
  }
  console.log(JSON.stringify(report,null,2));
  process.exitCode=report.status==='error'?1:report.status==='incomplete'?2:0;
}catch(error){
  console.error(error instanceof SyntaxError?'Invalid JSON. Check the manifest or review file.':error.message);
  process.exitCode=1;
}
