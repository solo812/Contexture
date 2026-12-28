// From one changed line to everything that uses it, across languages and layers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {codeMap,dependents} from '../plugins/contexture/skills/contexture-maintain/scripts/codemap.mjs';

function project(t,files){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'contexture map ')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const write=(path,text)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),text)};
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=F','-c','user.email=f@example.invalid','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args],{stdio:'pipe'});
  const manifest={format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['web','api']}};
  write('contexture/manifest.json',JSON.stringify(manifest));
  for(const [path,text] of Object.entries(files))write(path,text);
  git('init','-q','-b','main');git('add','.');git('commit','-qm','Base');
  const from=(paths,options)=>dependents(codeMap(root,manifest),paths,options),names=found=>found.callers.map(c=>c.path.split('/').pop()+'#'+c.name.split('.').pop()).sort();
  return {root,write,from,names};
}

test('a changed constant is followed through its function, endpoint, API call and screen',t=>{
  const {write,from,names}=project(t,{
    'api/fee.js':'export const FEE = 100;\nexport const LIMIT = 9;\nexport function unrelated() {\n  return 1;\n}\n',
    'api/charge.js':"import {FEE} from './fee.js';\nexport function charge(order) {\n  return order.total + FEE;\n}\nexport function other() {\n  return 2;\n}\n",
    'api/routes.js':"import {charge} from './charge.js';\nfunction pay(req) {\n  return charge(req.body);\n}\napp.post('/api/pay', pay);\n",
    'web/usePay.ts':"export function usePay() {\n  return fetch('/api/pay', {method: 'POST'});\n}\n",
    'web/PayButton.tsx':"import {usePay} from '@/usePay';\nexport function PayButton() {\n  const pay = usePay();\n  return <button>Pay</button>;\n}\n",
    'web/Checkout.tsx':"import {PayButton} from './PayButton';\nexport function Checkout() {\n  return <PayButton/>;\n}\n",
    'web/About.tsx':'export function About() {\n  return <p>Hi</p>;\n}\n',
  });
  write('api/fee.js','export const FEE = 200;\nexport const LIMIT = 9;\nexport function unrelated() {\n  return 1;\n}\n');
  const found=from(['api/fee.js']);
  assert.deepEqual(names(found),['Checkout.tsx#Checkout','PayButton.tsx#PayButton','charge.js#charge','routes.js#pay','usePay.ts#usePay']);
  assert(found.callers.every(c=>c.sure));
  assert.deepEqual(found.endpoints,['POST /api/pay']);
  assert(found.screens.includes('web/Checkout.tsx'));
});

test('typed back ends, removed functions and calls that cannot be settled are handled honestly',t=>{
  const {write,from,names}=project(t,{
    'api/Rates.cs':'public static class Rates {\n  public const decimal Fee = 1m;\n}\n',
    'api/Billing.cs':'public class Billing {\n  public decimal Total(decimal x) {\n    return x + Rates.Fee;\n  }\n}\n',
    'api/BillController.cs':'public class BillController {\n  [HttpGet("/bill")]\n  public decimal Show() {\n    return billing.Total(1);\n  }\n}\n',
    'api/rules.py':'def limit():\n    return 5\n\ndef check(n):\n    return n < limit()\n',
    'api/a.go':'func Save() {\n  one()\n}\n','api/b.go':'func Save() {\n  two()\n}\n','api/c.go':'func Run() {\n  Save()\n}\n',
    'api/old.js':'export function gone() {\n  return 1;\n}\n','api/uses.js':"import {gone} from './old.js';\nexport function caller() {\n  return gone();\n}\n",
  });
  write('api/Rates.cs','public static class Rates {\n  public const decimal Fee = 2m;\n}\n');
  const bill=from(['api/Rates.cs']);
  assert.deepEqual(names(bill),['BillController.cs#Show','Billing.cs#Total']);
  assert.deepEqual(bill.endpoints,['GET /bill']);
  // The same name in another file could be a different thing, and this says so.
  assert(bill.callers.every(c=>!c.sure));
  write('api/rules.py','def limit():\n    return 6\n\ndef check(n):\n    return n < limit()\n');
  assert.deepEqual(names(from(['api/rules.py'])),['rules.py#check']);
  write('api/a.go','func Save() {\n  three()\n}\n');
  assert.deepEqual(from(['api/a.go']).callers.map(c=>[c.name,c.sure]),[['c.Run',false]]);
  write('api/old.js','export function renamed() {\n  return 1;\n}\n');
  assert.deepEqual(names(from(['api/old.js'])),['uses.js#caller']);
});

test('planned files show who uses them before anything changes',t=>{
  const {from,names}=project(t,{'api/fee.js':'export const fee = () => {\n  return 1;\n};\n','api/pay.js':"import {fee} from './fee.js';\nexport function pay() {\n  return fee();\n}\n"});
  assert.deepEqual(names(from(['api/fee.js'],{whole:true})),['pay.js#pay']);
  assert.deepEqual(from(['api/fee.js']).callers,[]);
});
