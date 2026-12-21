import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze,checkRecord,conflicts,parseRelations,teamConstraints} from '../plugins/contexture/skills/contexture-maintain/scripts/ontology.mjs';
import {entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';

// src/ontology.rs reads the same fixture in matches_the_shared_fixture.
const fixture=JSON.parse(readFileSync(new URL('./fixtures/ontology-cases.json',import.meta.url)));

test('Node and the service agree on relationships and findings',()=>{
  const {edges,findings}=analyze(fixture.records,teamConstraints(fixture.team));
  assert.deepEqual(edges.map(e=>`${e.from} ${e.relation} ${e.to} ${e.origin}`).sort(),fixture.expected.edges);
  assert.deepEqual(findings.map(f=>[f.id,f.code,f.constraint||'',f.severity].join(' ')).sort(),fixture.expected.findings);
});

test('relations are parsed strictly and must also be links',()=>{
  assert.deepEqual(parseRelations('governs feature:a\n\n  verifies business-rule:b ').rows.map(r=>r.key),['governs','verifies']);
  assert.equal(parseRelations('governs').errors.length,1);
  const rule={id:'business-rule:x',links:[],fields:{Relations:'governs feature:a'}};
  assert.match(checkRecord(rule,()=>true)[0].message,/must also be listed in links/);
  assert.match(checkRecord({...rule,fields:{Relations:'owns feature:a'},links:['feature:a']},()=>true)[0].message,/unknown relation/);
});

test('the record factory keeps typed relations as links',()=>{
  const rule=entry('business-rule','x','X','Text.',['feature:a'],{Relations:'governs feature:a\nuses-term term:b'});
  assert.deepEqual(rule.links,['feature:a','term:b']);
  assert.ok(rule.editable.includes('Relations'));
  const term=entry('term','b','B','Meaning.');
  assert.equal(term.summary_field,'Definition');
  assert.deepEqual(entry('feature','f','F','D.').editable,['Title','Description','Related records']);
});

test('team constraints are validated and a shared name with two meanings is reported',()=>{
  assert.throws(()=>teamConstraints({format:'contexture-ontology/1',constraints:[{id:'x',kind:'feature',relation:'owns',min:1}]}),/unknown relation/);
  assert.throws(()=>teamConstraints({format:'other'}),/format/);
  const term=(definition,aliases='')=>({id:'term:guest',kind:'term',title:'Guest',fields:{Definition:definition,Aliases:aliases}});
  assert.equal(conflicts({a:[term('A visitor who is not signed in.')],b:[term('A person staying at the rental.')]}).length,1);
  assert.equal(conflicts({a:[term('Same.')],b:[term('Same.')]}).length,0);
});

test('technical wording is advisory, one finding per live business rule, with evidence excluded',()=>{
  const rule=entry('business-rule','save','Browser storage','Use localStorage.');
  const clear=entry('business-rule','price','Maximum price','Homes at the maximum price qualify.',[],{Implementation:'HTTP API'});
  const technical=entry('architecture-rule','api','API','Return JSON.');
  const retired=entry('business-rule','old','Old API','Use query parameters.',[],{Lifecycle:'Archived'});
  const warnings=analyze([rule,clear,technical,retired]).findings.filter(f=>f.code==='technical-rule-wording');
  assert.deepEqual(warnings.map(f=>[f.id,f.severity,f.word,f.field]),[[rule.id,'warning','browser storage','Title']]);
});
