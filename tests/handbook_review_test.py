"""Compile the reviewed Contoso example and check the review's concrete regressions."""
import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'plugins/contexture/skills/contexture/scripts'))
from build_handbook import compile_handbook


@unittest.skipUnless((ROOT/'sample-app/.git').exists(),'Contoso checkout required')
class HandbookReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        doc=json.loads((ROOT/'tests/fixtures/contoso-real-estate.json').read_text())
        capture=compile_handbook(doc,ROOT/'sample-app',complete=True)
        cls.records={r['id']:r for r in capture['records']}

    def test_process_and_feature_diagrams(self):
        records = [r for r in self.records.values() if r['kind'] in ('operation', 'feature')]
        self.assertEqual(len(records), 42)
        for record in records:
            with self.subTest(record=record['id']):
                fields = record['fields']
                self.assertTrue(fields['Process flow'].startswith('flowchart TD\n'))
                self.assertTrue(fields['Request and response'].startswith('sequenceDiagram\n'))
                self.assertIn('->>', fields['Request and response'])
                evidence = json.loads(fields['Source excerpts'])
                self.assertTrue(any(ref['kind'] == 'interaction' and ref.get('revision') for ref in evidence))

    def test_coverage(self):
        ledger=json.loads(self.records['coverage:checkout']['fields']['Inventory'])
        self.assertEqual(ledger['revision'],'e4c3bd81aca873673fbf24352ed0ede6bc363443')
        docs=[r for r in ledger['rows'] if r['category']=='Markdown']
        self.assertEqual((sum(r['status']=='Mapped' for r in docs),len(docs)),(8,73))
        workflows=[r for r in ledger['rows'] if r['category']=='Workflows']
        self.assertEqual(len(workflows),3)
        self.assertTrue(all(r['status']=='Mapped' and len(r['records'])==1 for r in workflows))

    def test_profile_rule_path_and_decisions(self):
        operation=self.records['operation:open-profile']
        feature=self.records['feature:user-profile']
        rule=self.records['business-rule:profile-requires-sign-in']
        self.assertIn(feature['id'],operation['links'])
        self.assertIn(rule['id'],operation['links'])
        self.assertIn(rule['id'],feature['links'])
        decisions=json.loads(rule['fields']['Rule decisions'])
        self.assertEqual([decision['condition'] for decision in decisions],['Signed-in renter','Signed-in admin','Guest'])
        self.assertIn('return after sign-in',rule['fields']['Coverage gap'])

    def test_booking_evidence(self):
        record=self.records['operation:reserve-listing']
        self.assertIn('gap:displayed-total-differs-from-charged-total',record['links'])
        scenarios=json.loads(record['fields']['Behavior scenarios'])
        shown=[s for s in scenarios if s['state']=='ready' and s['level']=='UI']
        self.assertEqual(len(shown),1)
        self.assertFalse(shown[0].get('test'))
        self.assertTrue(any(s['state']=='construction' and s.get('test') for s in scenarios))
        gap=self.records['gap:displayed-total-differs-from-charged-total']
        refs=json.loads(gap['fields']['Source excerpts'])
        self.assertTrue(all(e.get('revision') for e in refs))
        self.assertTrue(any('/portal/' in e['path'] for e in refs))
        self.assertTrue(any('/api/' in e['path'] for e in refs))

if __name__=='__main__':
    unittest.main()
