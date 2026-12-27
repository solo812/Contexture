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

test('NUnit constraints and FluentAssertions are recognized without exporting fixture text',()=>{
  const code=[
    '[Test] public void Reads() {',
    '  Assert.That(count, Is.EqualTo(3));',
    '  Assert.That(errors, Is.Not.Empty, "never-export-this");',
    '  Assert.That(rows, Has.Count.EqualTo(2));',
    '  Assert.That(ready);',
    '  visit.Status.Should().Be(VisitStatus.Completed, "never-export-this");',
    '  rows.Select(r => r.Id)',
    '    .Should().NotBeNull().And.Contain(first);',
    '  file.Should().Be("""',
    '    never-export-this { "a": 1 }',
    '    """);',
    '  path.Should().Be(@"C:\\never-export-this\\");',
    '}',
    '[Test] public async Task Refuses() => await save.Should().ThrowAsync<DomainException>();',
    '[Test] public void Kind() => result.Should().BeOfType<NotFoundResult>();',
    '[Test] public void Helper() { CheckVisit(visit); }',
  ].join('\n');
  const [reads,refuses,kind,helper]=explainTests('tests/VisitTests.cs',code);
  assert.deepEqual(reads.checks.map(c=>[c.line,c.check]),[
    [2,'count equals 3'],[3,'errors is not empty'],[4,'rows has count 2'],[5,'ready is true'],
    [6,'visit Status equals Visit status Completed'],[8,'rows Select(r => r Id) is present'],[8,'rows Select(r => r Id) includes first'],
    [9,'file equals the fixture text'],[12,'path equals the fixture text']]);
  assert.deepEqual(refuses.checks.map(c=>c.check),['save throws an error']);
  assert.deepEqual(kind.checks.map(c=>c.check),['result should be of type Not found result']);
  assert.equal(helper.checks.length,0);
  assert.doesNotMatch(JSON.stringify([reads,refuses,kind,helper]),/never-export-this/);
});

test('a check is listed only when its meaning is certain, and nested strings stay private',()=>{
  const checks=(path,...lines)=>explainTests(path,lines.join('\n')).flatMap(t=>t.checks.map(c=>c.check));
  const cs=(...lines)=>checks('tests/A.cs','[Test] public void A() {',...lines,'}');
  // AssertJ, Hamcrest and testtools share the name and not the meaning.
  assert.deepEqual(checks('tests/ATest.java','@Test void a() {','  assertThat(isBlocked).isFalse();','  assertThat(name, matcher);','}'),[]);
  assert.deepEqual(checks('tests/test_a.py','def test_a(self):','    self.assertThat(x, Equals(3))'),[]);
  assert.deepEqual(cs('Assert.That(x, !Is.Null);','Assert.That(x, matcher);','Assert.That(x, new EqualConstraint(4));'),[]);
  assert.deepEqual(cs('Assert.That(x, NUnit.Framework.Is.EqualTo(3));','Assert.That(x, Is.InRange(1, 5));','Assert.That(x, Is.EqualTo(3).Or.EqualTo(4));',
    'Assert.That(x, Is.GreaterThan(1).And.LessThan(5));','x.Should().BeInRange(1, 5, "because");','x.Should().BeOneOf(1, 2);'),
    ['x equals 3','x is in range 1 to 5','x equals 3 or equals 4','x is greater than 1 and less than 5','x should be in range 1 to 5','x should be one of 1 or 2']);
  const nested=cs('msg.Should().Be($"{(n == 1 ? "SecretOne" : "SecretMany")} rows");','Assert.That(msg, Is.EqualTo($@"{(a ? "SecretOne" : $"{b}SecretMany")} ""x"""));',
    'Assert.Equal($"{{SecretOne}} {n}", msg);','var c = \'"\'; done.Should().BeTrue();');
  assert.deepEqual(nested,['msg equals the fixture text','msg equals the fixture text','msg equals the fixture text','done is true']);
});

test('large or unfinished test files are read quickly',()=>{
  const rows=Array.from({length:3000},(_,i)=>'  new Row { Id = '+i+' }.Should().Be(row);').join('\n');
  const open=Array.from({length:3000},(_,i)=>'[Test] public void T'+i+'() => Check((');
  const started=performance.now();
  assert.equal(explainTests('tests/A.cs','[Test] public void A() {\n'+rows+'\n}')[0].checks.length,3000);
  assert.equal(explainTests('tests/A.cs',open.join('\n')).length,3000);
  assert(performance.now()-started<5000);
});
