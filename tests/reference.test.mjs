import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {apply,withLock} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {build,cite,guide,parseHtml,parseMarkdown,routeKey,routeMatches,rulePages,scanner,search} from '../plugins/contexture/skills/contexture-maintain/scripts/reference.mjs';
import {changes,directory,governs} from '../plugins/contexture/skills/contexture-maintain/scripts/directory.mjs';
import {drift} from '../plugins/contexture/skills/contexture-maintain/scripts/drift.mjs';

const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/apply.mjs');

test('HTML rule pages give clean text, titles, touches and the feature key', () => {
  const page = parseHtml(`<!DOCTYPE html><html><head><title>x</title><script>var a="<h3>NO-001: hidden</h3>"</script></head>
<body><main data-feature="customers-merge-customers"><header><h1>Customers: merging &amp; more</h1>
<p class="page-summary">Moves a duplicate&nbsp;customer.</p><p class="page-key">Feature ID <code>ignored-key</code></p></header>
<section class="rule" id="CUS-MERGE-001"><h3>CUS-MERGE-001: Merge parts</h3>
<p class="rule-text">Type <code>Merge &lt;source&gt;</code> exactly.</p><ul><li>First</li><li>Second &#8212; last</li></ul>
<p class="rule-touches">Touches: portal, worker</p></section>
<section class="rule" id="D5"><h3>D5: Script gate</h3><p>Plan first.</p></section>
<h3>LOOSE-002 — Heading rule</h3><p>Outside a section.</p><h2>Elsewhere</h2><p>Not part of it.</p></main></body></html>`);
  assert.equal(page.key, 'customers-merge-customers');
  assert.equal(page.title, 'Customers: merging & more');
  assert.equal(page.summary, 'Moves a duplicate customer.');
  assert.deepEqual(page.rules.map(r => r.id), ['CUS-MERGE-001', 'D5', 'LOOSE-002']);
  assert.deepEqual(page.rules[0], {id: 'CUS-MERGE-001', title: 'Merge parts', touches: 'portal, worker',
    text: 'Type Merge <source> exactly.\n\n- First\n- Second — last'});
  assert.equal(page.rules[1].title, 'Script gate');
  assert.equal(page.rules[2].text, 'Outside a section.');
});

test('Markdown rule pages use headings, keep paragraphs and take the key from the file stem', () => {
  const [page] = rulePages(new Map([['docs/rules/command-access.md', `# FD Command Access

Department access.
Second line.

## Rules

### CMD-ACCESS-001: Independent realm
Uses its own **session**; see [the page](x.html).
Touches: Command portal

\`\`\`
### NOT-001: inside a fence
\`\`\`

### CMD-ACCESS-002 — Scope
- Owners keep \`service\` permissions
- Viewers read

## Notes
Not a rule.`]]), ['docs/rules']).pages;
  assert.equal(page.key, 'command-access');
  assert.equal(page.title, 'FD Command Access');
  assert.equal(page.summary, 'Department access. Second line.');
  assert.deepEqual(page.rules.map(r => [r.id, r.title, r.touches]),
    [['CMD-ACCESS-001', 'Independent realm', 'Command portal'], ['CMD-ACCESS-002', 'Scope', '']]);
  assert.equal(page.rules[0].text, 'Uses its own session; see the page.\n\n### NOT-001: inside a fence');
  assert.equal(page.rules[1].text, '- Owners keep service permissions\n- Viewers read');
  assert.equal(parseMarkdown('### NOTE: not a rule\ntext').rules.length, 0);
});

test('duplicates keep the first page and are reported; detection needs two rule headings', () => {
  const docs = new Map([['a/one.md', '### PAY-001: First\nA.\n### PAY-002: Second\nB.'], ['b/two.md', '### PAY-001: Copy\nC.\n### PAY-003: Third\nD.'],
    ['c/notes.md', '### ONE-001: Alone\nA single heading is not a rule page.']]);
  const {pages, warnings} = rulePages(docs);
  assert.deepEqual(pages.map(p => [p.path, p.rules.map(r => r.id)]), [['a/one.md', ['PAY-001', 'PAY-002']], ['b/two.md', ['PAY-003']]]);
  assert.match(warnings[0], /PAY-001 appears in a\/one\.md and b\/two\.md/);
});

test('citations are whole tokens and tests are named per language', () => {
  const cs = cite(`// Rules: PAY-001 through PAY-003
public class PayTests {
    // Rule: PAY-002
    [Fact]
    public void RefusesTwice() { }

    [Theory]
    public async Task KeepsOne() { Check("PAY-004"); }
}`, 'tests/PayTests.cs');
  assert.deepEqual(Object.fromEntries([...cs].map(([id, names]) => [id, [...names]])),
    {'PAY-001': [''], 'PAY-003': [''], 'PAY-002': ['RefusesTwice'], 'PAY-004': ['KeepsOne']});
  const js = cite(`test('PAY-001 pays once', () => {});\nit("refunds", () => { /* PAY-002 */ });`, 'a.test.mjs');
  assert.deepEqual([...js.get('PAY-001')], ['PAY-001 pays once']);
  assert.deepEqual([...js.get('PAY-002')], ['refunds']);
  assert.deepEqual([...cite('PAY-0011 xPAY-001 PAY-001-like (PAY-001).', null).keys()], ['PAY-0011', 'PAY-001']);
  assert.deepEqual([...cite('D1 H5 NOTE // Rule: D1\n// Rule: TAX_RATE',null).keys()], ['D1','TAX_RATE']);
});

test('routes compare without optional params or case and match concrete addresses', () => {
  assert.equal(routeKey('/:tenant/Customers/Details/:id??view=air-testing'), routeKey('/:t/customers/details?view=AIR-TESTING'));
  assert.ok(routeMatches('/:tenant/Customers/Details/:id??view=air-testing', '/acme/customers/details/42?view=air-testing'));
  assert.ok(routeMatches('/:tenant/Customers/Details/:id?', '/acme/Customers/Details'));
  assert.ok(!routeMatches('/:tenant/Customers/Details/:id??view=air-testing', '/acme/Customers/Details/42?view=contacts'));
  assert.ok(routeMatches('/:tenant/Report?id=:x', '/acme/report?id=7&page=2'));
});

function host(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'contexture reference ')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const write = (path, body) => {
    mkdirSync(dirname(join(root, path)), {recursive: true});
    writeFileSync(join(root, path), typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  };
  const read = path => JSON.parse(readFileSync(join(root, path)));
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {encoding: 'utf8'});
  git('init', '-q', '-b', 'fixture');
  write('app/docs/rules/billing.html', `<main data-feature="billing"><h1>Billing</h1><p class="page-summary">Charges customers.</p>
<section class="rule" id="BIL-001"><h3>BIL-001: Invoice once</h3><p>Each visit is invoiced once.</p></section></main>`);
  write('app/docs/rules/billing-pay.md', '# Billing: paying\n\nCustomers pay invoices.\n\n### BIL-PAY-001: Pay in full\nA payment covers the whole invoice.\n');
  write('app/docs/rules/app-shared.md', '# Shared\n\n### SHR-001: Shared rule\nApplies everywhere.\n');
  write('app/Features/Billing/UseCases/Pay/Handler.cs', '// Rule: BIL-PAY-001\npay();');
  write('app/Features/Billing/Invoices.cs', '// Rule: BIL-001\ninvoice();');
  write('app/Features/Shipping/Ship.cs', 'ship();');
  write('app/Startup.cs', '// Rule: BIL-001\nboot();');
  write('app/Program.cs', 'run();');
  write('app/tests/BillingTests.cs', 'class T {\n  // Rule: BIL-001\n  [Fact]\n  public void InvoicesOnce() {}\n}');
  write('contexture/manifest.json', {format: 'contexture/1', repo: 'demo', products: ['shop'], roots: {shop: ['app']},
    agent: {rules: {shop: ['app/docs/rules']}}});
  git('add', '.');
  git('commit', '-qm', 'sources');
  return {root, write, read, git};
}

test('a refresh writes one deterministic reference with real features, rule evidence and coverage', t => {
  const {root, write, read, git} = host(t);
  const report = apply({root, product: 'shop', workingTree: true});
  const reference = read('contexture/products/shop/reference.json');
  const byId = new Map(reference.records.map(r => [r.id, r]));
  assert.deepEqual(reference.pages.map(p => [p.path, p.feature, p.rules]), [['app/docs/rules/app-shared.md', 'feature:app-shared', 1],
    ['app/docs/rules/billing-pay.md', 'feature:billing-pay', 1], ['app/docs/rules/billing.html', 'feature:billing', 1]]);
  // The use-case page wins over the feature page; a catch-all file joins the feature most of its rules cite.
  assert.equal(byId.get('feature:billing-pay').fields.backend, 'app/Features/Billing/UseCases/Pay/Handler.cs');
  assert.equal(byId.get('feature:billing').fields.backend, 'app/Features/Billing/Invoices.cs\napp/Startup.cs');
  assert.equal(byId.get('feature:app').fields.backend, 'app/Program.cs');
  assert.equal(byId.get('feature:shipping').summary, 'Not documented yet.');
  assert.equal(byId.get('feature:shipping').fields['Documentation status'], 'Undocumented');
  const rule = byId.get('business-rule:bil-001');
  assert.equal(rule.title, 'Invoice once');
  assert.deepEqual(rule.links, ['feature:billing']);
  assert.equal(rule.fields['Canonical source'], 'app/docs/rules/billing.html#BIL-001');
  assert.equal(rule.fields['Implemented in'], 'app/Features/Billing/Invoices.cs\napp/Startup.cs');
  assert.equal(rule.fields.Tests, 'app/tests/BillingTests.cs · InvoicesOnce');
  assert.ok(reference.records.every(r => r.generated && r.links.every(l => byId.has(l))));
  assert.deepEqual(reference.coverage.rules, {total: 3, implemented: 2, tested: 1});
  assert.equal(report.coverage.files.total, 9);
  // A second refresh changes nothing, and an ordinary edit leaves the reference alone.
  assert.equal(apply({root, product: 'shop', workingTree: true}).changed, 0);
  const before = readFileSync(join(root, 'contexture/products/shop/reference.json'));
  write('app/Features/Shipping/Ship.cs', 'ship(); ship();');
  assert.ok(apply({root, product: 'shop', workingTree: true}).changed > 0);
  assert.deepEqual(readFileSync(join(root, 'contexture/products/shop/reference.json')), before);
  // Committed and working-tree refreshes agree for the same content.
  git('add', 'app');
  git('commit', '-qm', 'edit');
  apply({root, product: 'shop'});
  assert.deepEqual(readFileSync(join(root, 'contexture/products/shop/reference.json')), before);
});

test('old placeholders migrate, authored records win, and differing wording is reported', t => {
  const {root, write, read} = host(t);
  const dir = 'contexture/products/shop/';
  const placeholder = name => ({id: 'feature:' + name, kind: 'feature', key: name, title: name, summary: 'Source map for ' + name + '. The feature behavior needs review.',
    links: [], managed: true, fields: {Description: 'x', backend: 'a.cs'}, evidence: [{path: 'a.cs', sha256: 'x'}],
    history: [{field: 'Source map', previous: '1 files', value: '2 files', actor: 'Contexture'}]});
  write(dir + 'features/shipping.json', placeholder('shipping'));
  write(dir + 'features/legacy.json', placeholder('legacy'));
  write(dir + 'features/gone.json', placeholder('gone'));
  write(dir + 'features/edited.json', {...placeholder('edited'), summary: 'Owner wording.',
    history: [{field: 'Description', actor: 'Owner'}, ...placeholder('edited').history]});
  write(dir + 'operations/pay.json', {id: 'operation:pay', kind: 'operation', key: 'pay', title: 'Pay', links: ['feature:legacy'], fields: {}});
  write(dir + 'business-rules/invoice.json', {id: 'business-rule:invoice', kind: 'business-rule', key: 'invoice', title: 'Invoice', links: [],
    fields: {'Rule ID': 'bil-001', 'Canonical text': 'Each visit is invoiced once. Touches: portal'}});
  write(dir + 'business-rules/pay.json', {id: 'business-rule:pay', kind: 'business-rule', key: 'pay', title: 'Pay', links: [],
    fields: {'Rule ID': 'BIL-PAY-001', 'Canonical text': 'Older wording.'}});
  apply({root, product: 'shop', workingTree: true});
  assert.equal(existsSync(join(root, dir + 'features/shipping.json')), false);
  assert.equal(existsSync(join(root, dir + 'features/gone.json')), false);
  const legacy = read(dir + 'features/legacy.json');
  assert.equal(legacy.managed, undefined);
  assert.equal(legacy.evidence, undefined);
  assert.equal(legacy.fields.backend, undefined);
  assert.deepEqual(legacy.history, []);
  const edited = read(dir + 'features/edited.json');
  assert.equal(edited.summary, 'Owner wording.');
  assert.deepEqual(edited.history, [{field: 'Description', actor: 'Owner'}]);
  const reference = read(dir + 'reference.json');
  assert.ok(!reference.records.some(r => r.kind === 'business-rule' && /^BIL-(001|PAY-001)$/.test(r.fields['Rule ID'])));
  assert.deepEqual(reference.links, {'business-rule:invoice': ['feature:billing'], 'business-rule:pay': ['feature:billing-pay']});
  assert.deepEqual(reference.drift.map(d => [d.id, d.text]), [['business-rule:pay', 'A payment covers the whole invoice.']]);
  assert.equal(apply({root, product: 'shop', workingTree: true}).changed, 0);
  const view = guide(root, 'shop');
  assert.deepEqual(view.records.find(r => r.id === 'business-rule:invoice').links, ['feature:billing']);
  assert.ok(view.records.some(r => r.id === 'feature:shipping' && r.generated));
  assert.equal(search(view.records, 'invoice once')[0].record.id, 'business-rule:invoice');
});

test('a lock names its holder, and a lock left by a finished process is cleared', t => {
  const {root} = host(t);
  const lock = join(root, '.git', 'contexture-trace.lock');
  writeFileSync(lock, JSON.stringify({pid: 2 ** 22 + 12345, label: 'refresh'}));
  assert.equal(apply({root, product: 'shop', workingTree: true}).product, 'shop');
  assert.equal(existsSync(lock), false);
  assert.throws(() => withLock(root, () => apply({root, product: 'shop'}), 'trace'), /writer \(trace, process \d+\).*Wait for it to finish/);
});

test('apply.mjs --coverage reports plain words and fails only on malformed data', t => {
  const {root, write} = host(t);
  const run = (...args) => spawnSync(process.execPath, [script, '--root', root, ...args], {encoding: 'utf8'});
  assert.match(run('--coverage').stdout, /no generated reference yet/);
  assert.equal(run('--quiet').stdout, '');
  const result = run('--coverage', '--product', 'shop');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Rules: 3 on rule pages; 2 cited in code \(67%\), 1 cited in tests/);
  assert.match(result.stdout, /Largest undocumented features: app, shipping/);
  // A generated record may link to one a person wrote.
  const file = join(root, 'contexture/products/shop/reference.json');
  const value = JSON.parse(readFileSync(file, 'utf8'));
  value.records[0].links.push('operation:written');
  write('contexture/products/shop/reference.json', value);
  assert.equal(run('--coverage').status, 1);
  write('contexture/products/shop/operations/written.json', {id: 'operation:written', kind: 'operation', key: 'written', title: 'Written', summary: 'By hand.', links: [], fields: {}, version: 1, history: []});
  assert.equal(run('--coverage').status, 0, run('--coverage').stderr);
  write('contexture/products/shop/reference.json', {format: 'contexture-reference/1', product: 'shop'});
  assert.equal(run('--coverage').status, 1);
});

test('screens get their own rules, an owner feature, up to three related ones and an honest description', () => {
  const scan = scanner();
  const add = (path, layer, text) => scan.visit(path, layer, Buffer.from(text));
  add('docs/rules/customers.html', 'documentation', '<main data-feature="customers"><h1>Customers: records</h1><p class="page-summary">Keeps customers. More text.</p><h3>CUS-001: One</h3><p>A.</p></main>');
  add('docs/rules/customers-merge.html', 'documentation', '<main data-feature="customers-merge"><h1>Customers: merging</h1><h3>CUS-MERGE-001: Merge</h3><p>B.</p></main>');
  add('docs/rules/air-test-imports.html', 'documentation', '<main data-feature="air-test-imports"><h1>Air Test Imports: breathing-air testing</h1><h3>AIR-001: Import</h3><p>C.</p><h3>AIR-002: Review</h3><p>D.</p></main>');
  add('docs/rules/air-test-imports-review.html', 'documentation', '<main data-feature="air-test-imports-review"><h1>Air Test Imports: review</h1><h3>AIR-REV-001: R</h3><p>E.</p></main>');
  add('Features/Customers/Views/_AirTesting.cshtml', 'frontend', '@* Rule: CUS-001 *@');
  add('Features/Customers/CustomersController.cs', 'backend', '// Rule: AIR-001\n// Rule: AIR-002\nclass C {\n// Rule: CUS-MERGE-001\n}');
  add('Shared/air.js', 'frontend', '// AIR-001 AIR-002');
  add('Views/Home.cshtml', 'frontend', '<p>AIR-001 AIR-002 CUS-001</p>');
  const layers = {frontend: [], backend: [], tests: [], documentation: []};
  for (const path of scan.contents.keys()) layers[/\.html$/.test(path) ? 'documentation' : /\.cs$/.test(path) ? 'backend' : 'frontend'].push({path, digest: 'x'});
  const screens = [
    {route: '/:t/Customers/Details/:id??view=air-testing', title: 'Air Testing', template: 'Features/Customers/Views/_AirTesting.cshtml',
      files: ['Features/Customers/Views/_AirTesting.cshtml', 'Features/Customers/CustomersController.cs'],
      primary: ['Features/Customers/Views/_AirTesting.cshtml', 'Features/Customers/CustomersController.cs'],
      handler: [{path: 'Features/Customers/CustomersController.cs', start: 3, end: 5}], calls: ['Shared/air.js'], view: {name: 'view', value: 'air-testing'}},
    {route: '/:t/Home', title: 'Home', template: 'Views/Home.cshtml', files: ['Views/Home.cshtml'], primary: ['Views/Home.cshtml'], description: 'The start page.'}];
  const {reference} = build({repo: 'demo', product: 'shop', roots: ['.'], layers, scan, rules: ['docs/rules'], screens});
  const byId = new Map(reference.records.map(r => [r.id, r]));
  const tab = byId.get('screen:customers-details-air-testing');
  // Own rules come from the tab's files and its handler lines only, not the whole controller.
  assert.deepEqual(tab.links, ['feature:customers', 'feature:air-test-imports', 'business-rule:cus-001', 'business-rule:cus-merge-001']);
  assert.equal(tab.fields['Related features'], 'feature:air-test-imports');
  assert.equal(tab.summary, 'Part of Customers: records. Keeps customers.');
  assert.equal(tab.fields['Documentation status'], 'Not described');
  // A catch-all page goes to the documented feature most of its rules belong to, and keeps its own description.
  const home = byId.get('screen:home');
  assert.equal(home.fields.Feature, 'feature:air-test-imports');
  assert.equal(home.summary, 'The start page.');
  assert.equal(home.fields['Documentation status'], 'Described');
  assert.equal(reference.coverage.screens.described, 1);
  assert.deepEqual(byId.get('feature:customers-merge').links, ['feature:customers']);
  assert.deepEqual(byId.get('feature:air-test-imports-review').links, ['feature:air-test-imports']);
});

test('removed trace items without results, claims or history are dropped', t => {
  const {root, write, read, git} = host(t);
  apply({root, product: 'shop', workingTree: true});
  const work = () => read('contexture/products/shop/trace-work.json').items;
  assert.ok(work().some(i => i.id.startsWith('backend:shipping')));
  git('rm', '-q', 'app/Features/Shipping/Ship.cs');
  apply({root, product: 'shop', workingTree: true});
  assert.ok(!work().some(i => i.id.startsWith('backend:shipping')));
});

test('what governs a page covers its owner feature and the related ones', t => {
  const {root, write} = host(t);
  const rule = (id, feature) => ({kind: 'business-rule', key: id.toLowerCase(), id: 'business-rule:' + id.toLowerCase(), title: id, summary: id, links: [feature], fields: {'Rule ID': id, Scope: feature}, version: 1, history: []});
  const save = record => write('contexture/products/shop/' + record.kind + 's/' + record.key + '.json', record);
  for (const key of ['customers', 'lab-results']) save({kind: 'feature', key, id: 'feature:' + key, title: key, summary: key, links: [], fields: {}, version: 1, history: []});
  save(rule('OWN-001', 'feature:customers'));
  save(rule('LAB-001', 'feature:lab-results'));
  save({kind: 'screen', key: 'results', id: 'screen:results', title: 'Results', summary: 'Results.', links: ['feature:customers', 'feature:lab-results'], fields: {Route: '/customers/:id?view=results'}, version: 1, history: []});
  const manifest = JSON.parse(readFileSync(join(root, 'contexture/manifest.json'), 'utf8'));
  const answer = governs(root, directory(root, manifest, 'shop'), '/customers/7?view=results');
  assert.equal(answer.feature.id, 'feature:customers');
  assert.deepEqual(answer.rules.feature.map(r => r.ruleId), ['OWN-001']);
  assert.deepEqual(answer.relatedFeatures.map(f => [f.id, f.rules.map(r => r.ruleId)]), [['feature:lab-results', ['LAB-001']]]);
});

test('the reference carries the crawled surface after coverage, and only when the page reader found one', () => {
  const scan = scanner();
  scan.visit('app/Views/Home.cshtml', 'frontend', Buffer.from('<button id="save">Save</button>'));
  const layers = {frontend: [{path: 'app/Views/Home.cshtml', digest: 'x'}], backend: [], tests: [], documentation: []};
  const surface = {actions: [{route: '/api/save', methods: ['POST'], path: 'app/Api.cs'}], controls: ['#save'], scripts: [], outputs: [], pages: {'/': {actions: ['/api/save']}}};
  const screens = Object.assign([{route: '/', title: 'Home', template: 'app/Views/Home.cshtml', files: ['app/Views/Home.cshtml']}], {surface});
  const {reference} = build({repo: 'demo', product: 'shop', roots: ['app'], layers, scan, screens});
  assert.deepEqual(Object.keys(reference).slice(-2), ['coverage', 'surface']);
  assert.deepEqual(reference.surface, surface);
  assert.equal(build({repo: 'demo', product: 'shop', roots: ['app'], layers, scan, screens: [...screens]}).reference.surface, undefined);
});

test('coverage includes written rules without a rule page and separates linked tests from execution', () => {
  const scan=scanner();
  scan.visit('app/service.js','backend',Buffer.from('service();'));
  const {reference}=build({repo:'demo',product:'service',roots:['app'],scan,
    layers:{backend:[{path:'app/service.js'}],tests:[],documentation:[],frontend:[]},
    authored:[
      {id:'business-rule:written',kind:'business-rule',fields:{'Protected paths':'app/service.js'},links:[]},
      {id:'test:written',kind:'test',links:['business-rule:written'],fields:{Criteria:'[{"key":"notice"}]'}}
    ]});
  assert.deepEqual(reference.coverage.rules,{total:1,implemented:1,tested:1,standalone:1});
});

test('a written feature keeps its files after its page is removed, and no empty twin appears', () => {
  const scan=scanner();
  const paths={backend:['app/command/Features/Checks/Run.cs','app/command/Features/Fleet/List.cs'],tests:['app/command/Features/Checks/RunTests.cs']};
  for(const [layer,list] of Object.entries(paths))for(const path of list)scan.visit(path,layer,Buffer.from('[Fact] public void Runs() { Assert.True(ok); }'));
  const layers={frontend:[],documentation:[],...Object.fromEntries(Object.entries(paths).map(([layer,list])=>[layer,list.map(path=>({path}))]))};
  const make=(...authored)=>build({repo:'demo',product:'shop',roots:['app/command'],scan,layers,authored});
  const feature=(key,title)=>({id:'feature:'+key,kind:'feature',key,title,summary:title,links:[],fields:{Description:title}});
  const before=make();
  assert.equal(before.owner.get(paths.backend[0]),'checks');
  // The name with the root in front wins even while the short twin still exists.
  for(const written of [[feature('command-checks','Department checks')],[feature('checks','Checks'),feature('command-checks','Department checks')]]){
    const {owner,titles,files,reference}=make(...written);
    assert.deepEqual([...paths.backend,...paths.tests].map(path=>owner.get(path)),['command-checks','fleet','command-checks']);
    assert.equal(titles.get('command-checks'),'Department checks');
    assert.deepEqual(files,{total:3,documented:2});
    assert.deepEqual(reference.coverage.undocumented,['feature:fleet']);
    assert(!reference.records.some(r=>r.id==='feature:checks'));
    assert.deepEqual(reference.records.filter(r=>r.kind==='test').map(r=>r.fields.Scope),['feature:command-checks']);
  }
});

test('written rules follow citations after a page is removed without changing the authored files', t => {
  const {root, write, read, git} = host(t);
  const dir = 'contexture/products/shop/';
  const path = dir + 'business-rules/invoice.json';
  const rule = {id:'business-rule:invoice',kind:'business-rule',key:'invoice',title:'Invoice',links:[],
    fields:{'Rule ID':' bil-001 ','Canonical text':'Bill just once.',
      'Verification status':'Authored in Contexture from the former rule page app/docs/rules/billing.html on 2026-12-22',
      'Implemented in':'app/Startup.cs', Tests:'app/tests/BillingTests.cs · OldName'},
    editable:['Title','Implemented in','Tests'],version:1,history:[]};
  write(path,rule);
  rmSync(join(root,'app/docs/rules/billing.html'));
  write('app/Startup.cs','// BIL-0012');
  write('app/docs/notes.md','BIL-001');
  const refresh = () => apply({root,product:'shop',workingTree:true});
  const current = () => guide(root,'shop').records.find(r=>r.id===rule.id);
  assert.deepEqual(refresh().coverage.rules,{total:3,implemented:2,tested:1,standalone:1});
  assert.equal(current().fields['Implemented in'],'app/Features/Billing/Invoices.cs');
  assert.equal(current().fields.Tests,'app/tests/BillingTests.cs · InvoicesOnce');
  assert.equal(current().fields['Canonical text'],'Bill just once.');
  assert.ok(!read(dir+'reference.json').records.some(r=>r.id===rule.id));
  assert.equal(refresh().changed,0);
  git('add','app');
  const manifest=read('contexture/manifest.json');
  const before=directory(root,manifest,'shop',true);
  write('app/Features/Billing/Invoices.cs','invoice();');
  write('app/Program.cs','// BIL-001');
  write('app/tests/BillingTests.cs','// removed');
  const impact=changes(root,'shop',before,directory(root,manifest,'shop',true));
  assert.deepEqual(impact.filter(r=>r.id===rule.id).map(r=>r.path).sort(),
    ['app/Features/Billing/Invoices.cs','app/tests/BillingTests.cs']);
  assert.ok(drift(root,{full:true}).products[0].changes.find(c=>c.path==='app/tests/BillingTests.cs').records.includes(rule.id));
  apply({root,product:'shop',staged:true});
  assert.equal(current().fields.Tests,'app/tests/BillingTests.cs · InvoicesOnce');
  assert.deepEqual(refresh().coverage.rules,{total:3,implemented:2,tested:0,standalone:1});
  assert.equal(current().fields['Implemented in'],'app/Program.cs');
  assert.equal(current().fields.Tests,'');
  write('app/Program.cs','run();');
  assert.equal(refresh().coverage.rules.implemented,1);
  assert.equal(current().fields['Implemented in'],'');
  assert.deepEqual(read(path),rule);
  write(path,{...rule,fields:{...rule.fields,'Rule ID':'OTHER-001'}});
  assert.equal(current().fields['Implemented in'],'app/Startup.cs');
});

test('standalone citations fill missing fields and respect curated and protected mappings', t => {
  const {root,write} = host(t);
  const save = (key,fields) => write('contexture/products/shop/business-rules/'+key+'.json',
    {id:'business-rule:'+key,kind:'business-rule',key,links:[],fields:{'Rule ID':key.toUpperCase(),...fields}});
  save('new-1',{});
  save('d1',{});
  save('manual-2',{'Implemented in':'app/Startup.cs',Tests:'app/tests/BillingTests.cs · Reviewed'});
  save('locked-3',{'Protected paths':'app/Program.cs','Implemented in':'app/Startup.cs',
    'Verification status':'Authored in Contexture from the former rule page old.html on 2026-12-22'});
  write('app/Widget.jsx','// NEW-1 MANUAL-2 LOCKED-3\n// Rule: D1');
  write('app/Widget.test.js',"test('works', () => { /* NEW-1 MANUAL-2 LOCKED-3 */ });");
  apply({root,product:'shop',workingTree:true});
  const {records}=guide(root,'shop');
  const fields=key=>records.find(r=>r.id==='business-rule:'+key).fields;
  assert.equal(fields('d1')['Implemented in'],'app/Widget.jsx');
  assert.equal(fields('new-1')['Implemented in'],'app/Widget.jsx');
  assert.equal(fields('new-1').Tests,'app/Widget.test.js · works');
  assert.equal(fields('manual-2')['Implemented in'],'app/Startup.cs');
  assert.equal(fields('manual-2').Tests,'app/tests/BillingTests.cs · Reviewed');
  assert.equal(fields('locked-3')['Implemented in'],'app/Startup.cs');
  assert.ok(records.some(r=>r.kind==='test'&&r.links.includes('business-rule:new-1')));
});
