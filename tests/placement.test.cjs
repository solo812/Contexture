const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const blade = require('../tools/contexture-blade.js');
const config = blade.normalizeConfig({
  portal: 'http://localhost:4780', repo:'air', product:'air', worktree:'main',
  origins: ['http://localhost:3000'],
  routes: {
    '/profiles/:id': [
      {id:'operation:open', kind:'operation'},
      {placement:'name', id:'feature:name', kind:'feature'},
      {placement:'save', id:'feature:save', kind:'feature'},
      {placement:'save', id:'business-rule:valid', kind:'business-rule'}
    ],
    '/items/:a': [], '/items/:b': []
  }
});
const select = (path, placement, origin='http://localhost:3000') =>
  blade.selection(config, origin, path, placement)?.map(item=>item.id) ?? null;

test('one placement and only its related records', () => {
  assert.deepEqual(select('/profiles/7?next=/other','save'), ['feature:save','business-rule:valid']);
  assert.deepEqual(select('/profiles/7',''), ['operation:open']);
  assert.deepEqual(select('/profiles/7','unknown'), []);
});
test('different port, missing route, ambiguous route and absent approval fail closed', () => {
  assert.equal(select('/profiles/7','save','http://localhost:3010'), null);
  assert.equal(select('/other','save'), null);
  assert.equal(select('/items/7',''), null);
  assert.equal(blade.selection({...config,origins:[]},'http://localhost:3000','/profiles/1',''), null);
});
test('reject credentials, external approvals and attempted cross-scope entries', () => {
  for (const origin of ['https://example.org','http://localhost:3000/path','http://user@localhost:3000']) {
    assert.throws(()=>blade.normalizeConfig({...config.scope,portal:config.portal,origins:[origin]}));
  }
  assert.throws(()=>blade.normalizeEntry({id:'x',kind:'feature',coverage:[{token:'invalid'}]}));
  assert.throws(()=>blade.normalizeEntry({id:'x',kind:'feature',worktree:'other'}));
});

function assess(root) {
  return JSON.parse(execFileSync('python3', [
    'plugins/contexture/skills/contexture/scripts/discover_product.py', '--assess',
    '--root',root,'--handbook','tests/fixtures/contoso-real-estate.json'
  ],{cwd:path.resolve(__dirname,'..'),encoding:'utf8'}));
}
test('markup binds only the adjacent placement and resolves actual sample record IDs',()=>{
  const report = assess('tests/fixtures/inspector');
  assert.equal(report.ids_checked,true);
  assert.deepEqual(report.findings,[]);
  assert.deepEqual(report.routes['/'].map(e=>e.id), [
    'feature:user-profile','operation:open-profile','business-rule:profile-requires-sign-in',
    'feature:payment-records','operation:review-payment-history']);
});
test('unknown, malformed, duplicate, mismatched and script literals never produce routes', t=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'placement-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const marker = '<!--CONTEXTURE_PLUGIN {"type":"component","route":"/","placement":"name","features_index":["user-profile"]}-->';
  const button = '<button data-ctx-placement="name">View</button>';
  const input = [marker+button,marker+button,marker.replace('user-profile','unknown')+button,
    marker+button.replace('name','other'),'<!--CONTEXTURE_PLUGIN {-->',
    '<script>let example = '+JSON.stringify(marker+button)+'</script>'].join('\n');
  const file = path.join(root,'example.html');
  fs.writeFileSync(file,input);
  const report = assess(root);
  assert.equal(report.placements.length,2);
  assert.deepEqual(report.routes,{});
  assert.equal(report.findings.length,5);
  assert.equal(fs.readFileSync(file,'utf8'),input);
});

test('P06.2 boundary evaluation stays local, actor-specific and cent-exact',()=>{
  const item=blade.normalizeEntry({placement:'amount',id:'feature:amount',kind:'feature',
    boundary:{actor:'support',cents:50000,approved:'>',implemented:'>='},
    trace:[{layer:'UI',step:'Enter amount'},{layer:'Job',step:'Queue review',branch:'yes'}]});
  const check=(v,actor='support')=>blade.compare(item.boundary,v,actor);
  assert.deepEqual(check('499.99'),{approved:false,implemented:false,mismatch:false});
  assert.deepEqual(check('500'),{approved:false,implemented:true,mismatch:true});
  assert.deepEqual(check('500.01'),{approved:true,implemented:true,mismatch:false});
  assert.equal(check('500.00','manager'),null);
  for(const invalid of ['','-5','500.001','5e2'])assert.equal(check(invalid),null);
  assert.throws(()=>blade.normalizeEntry({...item,boundary:{...item.boundary,approved:'() => true'}}));
  const url=blade.reportUrl(config,item);
  assert.equal(url,'http://localhost:4780/#atlas?repo=air&worktree=main&product=air&section=cases&id=feature%3Aamount&path=amount');
});
