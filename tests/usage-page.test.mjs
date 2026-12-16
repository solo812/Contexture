import test from 'node:test';
import assert from 'node:assert/strict';
import blade from '../plugins/contexture/skills/setup/inspector/contexture-blade.js';

const hash=list=>list.map(blade.fingerprint);
const routes={'/:tenant/Customers/:id??view=contacts':[],'/:tenant/Customers/:id?':[]};
const usage={digest:'0123456789abcdef',actions:['/:tenant/Customers/:id?','/:tenant/api/labels/:id/print','/files/*'],
  links:{'*':[2],'/:tenant/Customers/:id?':[0]},controls:hash(['#save','@Login']),patterns:['#row-*'],scripts:hash(['js/site.js']),
  outputs:['/dist/'],thin:{'/:tenant/Customers/:id?':['rules']},notOurs:['/vendor/*']};
const index=blade.usageIndex(usage,routes,true);

test('a page knows its own addresses, requests, controls and scripts',()=>{
  assert.equal(index.page('/acme/customers/7'),true);
  assert.equal(index.page('/acme/customers'),true);
  assert.equal(index.page('/acme/Reports'),false);
  assert.deepEqual(index.action('/acme/API/labels/9/print'),[1]);
  assert.deepEqual(index.action('/files/a/b/c'),[2]);
  assert.equal(index.action('/acme/api/labels/9/void'),null);
  assert.equal(index.linked('/:tenant/Customers/:id?',[0]),true);
  assert.equal(index.linked('/:tenant/Customers/:id?',[1]),false);
  // A tab inherits from its page, and every page has the shared links.
  assert.equal(index.linked('/:tenant/Customers/:id??view=contacts',[0]),true);
  assert.equal(index.linked('/:tenant/Customers/:id??view=contacts',[2]),true);
  assert.deepEqual(index.thin('/:tenant/Customers/:id??view=contacts'),['rules']);
  assert.deepEqual(['#save','#row-12','@login','#other'].map(index.control),[true,true,false,false]);
  // A published copy carries a fingerprint. Bundler output has no source file of its own.
  assert.deepEqual(['/js/site.js','/js/site.k3x9c1a2bf.js','/dist/main.js','/lib/other.js'].map(index.script),['','','','lib/other.js']);
  assert.equal(index.excluded('/vendor/widget/:value'),true);
});

test('a reported shape never holds a customer, record, file or encoded text',()=>{
  const shapes={
    '/acme-fire-department/api/labels/9/void':'/:value/api/labels/:value/void',
    '/acme/Reports/jane-doe':'/:value/Reports/:value',
    '/acme/api/Jane%20Doe':'/:value/api/:value',
    '/acme/api/2024':'/:value/api/:value',
    '/acme/Customers/9/Merge/jane-doe':'/:value/Customers/:value/Merge/:value',
    '/acme/api/%E0%A4%A':'/:value/api/:value'
  };
  for(const [address,shape] of Object.entries(shapes))assert.equal(index.mask(address),shape,address);
});

test('a masked shape still matches once the crawler finds it',()=>{
  const next=blade.usageIndex({...usage,actions:[...usage.actions,'/:tenant/api/labels/:id/void']},routes,true);
  assert.deepEqual(next.action('/:value/api/labels/:value/void'),[3]);
  // A masked part stands for a value, never for text.
  assert.equal(index.action('/:value/:value/labels/:value/print'),null);
});

test('one check of a large catalog takes far less than ten milliseconds',()=>{
  const actions=Array.from({length:5000},(_,i)=>'/:tenant/Area'+i%50+'/Controller'+i+'/Action/:id?');
  const large=blade.usageIndex({...usage,actions},routes,true);
  large.action('/acme/Area1/Controller1/Action/5');
  const times=Array.from({length:500},(_,i)=>{const start=performance.now();large.action('/acme/Area'+i%50+'/Controller'+i+'/Action/5');return performance.now()-start}).sort((a,b)=>a-b);
  assert(times[475]<1,'95th percentile '+times[475]+' ms');
});
