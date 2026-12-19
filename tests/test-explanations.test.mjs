import {test} from 'node:test';
import assert from 'node:assert/strict';
import {explainTests} from '../plugins/contexture/skills/contexture-maintain/scripts/test-explanations.mjs';
import {scanner,build} from '../plugins/contexture/skills/contexture-maintain/scripts/reference.mjs';

test('each case has independent assertion lines, conditions, failure limits and stable identity',()=>{
  const code=[
    '// test("fake", () => assert.equal(x,1))',
    'test("notice",()=>{',
    '  // assert(false)',
    '  assert.equal(hours,24);',
    '  assert.throws(() => book(23));',
    '  expect(card).not.toBeVisible();',
    '  const s = "assert.ok(secret)";',
    '});',
    'it.skip("notice",()=>{assert.strictEqual(token, "never-export-this");});',
    'test("via helper",()=>{ checkBooking(); });',
  ].join('\n');
  const cases=explainTests('tests/notice.ts',code);
  assert.equal(cases.length,3);
  assert.deepEqual(cases[0].checks.map(c=>c.line),[4,5,6]);
  assert.match(cases[0].fields['Expected outcomes'],/hours equals 24.*\n.*throws an error.*\n.*false that card is visible/);
  assert.match(cases[0].fields['Failure means'],/contradicts/);
  assert.match(cases[0].fields.Limits,/helpers/);
  assert.match(cases[1].fields.Execution,/skipped/);
  assert.notEqual(cases[0].key,cases[1].key);
  assert.doesNotMatch(JSON.stringify(cases),/never-export-this|secret/);
  assert.match(cases[2].summary,/No direct assertion/);
  assert.equal(explainTests('tests/notice.ts','\n'+code)[0].key,cases[0].key);
});

test('recognized assertion styles support Python, xUnit, JUnit and Rust without executing host code',()=>{
  for(const [file,code,expected] of [
    ['test_feed.py','def test_feed():\n    assert accepted == False\n\ndef test_pending():\n    assert count == 0',/accepted equals False/],
    ['NoticeTests.cs','[Fact] public void Check() { Assert.Equal(24, noticeHours); }',/notice hours equals 24/],
    ['ReviewTest.java','@Test public void check() { assertEquals(0, deleted); }',/deleted equals 0/],
    ['tests/review.rs','#[test] fn check() { assert_eq!(deleted, 0); }',/deleted equals 0/],
  ]){
    const cases=explainTests(file,code);
    assert.equal(cases[0].checks.length,1);
    assert.match(cases[0].summary,expected);
    if(file.endsWith('py'))assert.equal(cases.length,2);
  }
});

test('test records link to the rule for that case and never infer a successful run',()=>{
  const path='app/tests/showing.test.js',scan=scanner();
  scan.visit(path,'tests',Buffer.from("test('TOUR-01 cutoff',()=>assert.equal(hours,24));\nit('another',()=>assert.equal(age,18));"));
  const {reference}=build({repo:'demo',product:'demo',roots:['app'],scan,layers:{tests:[{path}]},
    authored:[{id:'business-rule:tour',kind:'business-rule',fields:{'Rule ID':'TOUR-01'}}]});
  const tests=reference.records.filter(r=>r.kind==='test');
  assert.equal(tests.length,2);
  for(const t of tests){
    assert.equal(t.links.includes('business-rule:tour'),t.title.startsWith('TOUR-01'));
    assert.match(t.fields.Execution,/No run/);
    assert.equal(t.fields.Criteria,undefined);
  }
});
