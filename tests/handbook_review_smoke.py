"""Read-only smoke checks for a running reviewed Contoso handbook."""
import json,os
from urllib.request import Request,urlopen
from urllib.parse import urlencode
def read(url,body=None,auth=True):
 h={'Content-Type':'application/json'}
 if auth:h['Authorization']='Bearer '+os.environ['CONTEXTURE_AGENT_TOKEN']
 with urlopen(Request(os.environ['CONTEXTURE_URL'].rstrip('/')+'/api/v1'+url,data=json.dumps(body).encode() if body else None,headers=h)) as r:return json.load(r)
def main():
    path='/workspaces/'+os.environ['CONTEXTURE_REVIEW_SCOPE']
    data_scope=dict(zip(('repo','worktree','product'),os.environ['CONTEXTURE_REVIEW_SCOPE'].split('/')))
    data=read(path+'/context')
    assert len(data['records'])==131
    snapshot=read(path+'/context/captures/'+data['capture'])
    assert len(snapshot['records'])==131
    oid='operation:reserve-listing'
    brief=read(path+'/context/lookup',dict(id=oid,brief=True))
    assert any(r['id']=='gap:displayed-total-differs-from-charged-total' for r in brief['open_issues'])
    assert 'Source excerpts' not in str(brief) and len(json.dumps(brief))<4500
    assert read(path+'/context/lookup',dict(id=oid,excerpt=0))['evidence']['revision'].startswith('e4c3bd81')
    cases=read(path+'/context/lookup',dict(id='feature:booking-price',tests=True,state='ready',level='UI'))
    assert cases['applicable_recorded']==1 and not cases['cases'][0].get('test')
    for q in [oid,'reservaton','rental checkout','bicep']:
     web=read('/preview'+path+'/context/search?'+urlencode({'q':q,'short':'true'}),auth=False)
     mcp=read(path+'/context/lookup',{'query':q})
     assert [r['id'] for r in web]==[r['id'] for r in mcp['matches'][:6]],q
     assert web,q
     if q==oid:assert web[0]['id']==oid
    payment='operation:review-payment-history'
    contract='gap:history-lists-read-wrong-shape'
    query_cases={
        'review-payment-history':payment, 'payment history':payment, 'paymant history':payment,
        'why is my payment history empty':payment, 'who can see payments':payment, 'No payments found':payment,
        'getPaymentsByUser':None, 'payment.service.ts':None, 'reservaton':'feature:reservation-booking',
        'displayed total':'gap:displayed-total-differs-from-charged-total'
    }
    for phrase,first in query_cases.items():
        for source in (False,True):
            result=read(path+'/context/lookup',{'query':phrase,'search_source':source})['matches']
            assert result,phrase
            if first:
                assert result[0]['id']==first,(phrase,result[:3])
            else:
                assert result[0]['reason'].startswith(('Exact filename','Source identifier')),result[:1]
                assert any(hit['id']==payment for hit in result[:3]),result[:3]
            if phrase=='why is my payment history empty':
                assert contract in [row['id'] for row in result[:3]]
    for baseline in ({},{'capture':data['capture']}):
        compact=read(path+'/context/lookup',dict(id=payment,brief=True,**baseline))
        assert compact['rule_mapping_status']=='needs review' and compact['governing_rules']==[]
        assert compact['scope']==data_scope and compact['anchors']
        one=read(path+'/context/lookup',dict(id=payment,excerpt=compact['anchors'][0]['excerpt'],**baseline))
        assert one['evidence']['path']==compact['anchors'][0]['path']
    assert read(path+'/telemetry?'+urlencode({'id':oid}))['state']=='No telemetry source connected'
    print('PASS pinned baseline, compact booking warning, individual pinned source, scoped QA lookup, shared UI/MCP ranking, disconnected telemetry')


if __name__=='__main__':
    main()
