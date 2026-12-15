"""Exercise operation review on a checkout unrelated to the bundled example."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'plugins/contexture/skills/contexture/scripts'))
from build_handbook import compile_handbook


class LockerCapture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root/'locker.py').write_text('def collect(ticket):\n    return ticket.valid\n')
        self.source = dict(path='locker.py', start=1, end=2)
        self.operation = dict(kind='operation', key='collect-parcel', title='Collect a parcel', area='Collection',
            summary='A recipient presents a ticket to collect their parcel.',source=self.source,steps=['Present a ticket'],
            interaction_gap='The lock controller is external.',rule_candidates=[
                dict(id='ticket-valid', title='Collection requires a valid ticket',type='Access',scope='Locker collection',
                     basis='The reader checks the ticket validity flag.',next_check='Verify expiration handling at the lock.',
                     sources=[dict(self.source, quote='ticket.valid')])])

    def compile(self):
        records=compile_handbook({'records':[self.operation]},self.root)['records']
        return records[0]

    def test_reproducible_candidate_and_scope(self):
        r=self.compile()
        self.assertEqual(r['fields']['Rule mapping status'],'needs review')
        self.assertEqual(r['links'],[])
        candidate=json.loads(r['fields']['Rule candidates'])[0]
        self.assertEqual(json.loads(r['fields']['Source excerpts'])[candidate['anchors'][0]]['line'],2)
        self.assertEqual(self.compile(),r)
        (self.root/'locker.py').write_text('def collect(ticket):\n    return ticket.valid and ticket.active\n')
        self.assertNotEqual(json.loads(self.compile()['fields']['Rule candidates'])[0]['fingerprint'],candidate['fingerprint'])

    def test_unsubstantiated_candidate_fails(self):
        self.operation['rule_candidates'][0]['sources'][0]['quote']='ticket.cleared'
        with self.assertRaisesRegex(ValueError,'must quote'):
            self.compile()

if __name__=='__main__':
    unittest.main()
