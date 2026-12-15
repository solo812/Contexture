"""Write a linked, portable handbook with renderable Mermaid fenced code blocks."""
import hashlib
import json
from pathlib import Path


def write_handbook(capture, destination):
    destination.mkdir(parents=True,exist_ok=False)
    records=capture['records']
    def anchor(identity):
        return 'record-'+hashlib.sha256(identity.encode()).hexdigest()[:20]+'.md'
    def title(value):
        return value.replace('\\','\\\\').replace('[','\\[').replace(']','\\]').replace('\n',' ')
    links={r['id']:f"[{title(r['title'])}]({anchor(r['id'])})" for r in records}
    index=['# Product handbook','',capture['revision'],'']
    for record in records:
        index.append('- '+links[record['id']])
        lines=['# '+record['title'],'',record['summary'],'']
        if record['kind']=='operation':
            mapped=[r for r in records if r['kind']=='business-rule' and (record['id'] in r['links'] or r['id'] in record['links'])]
            consequence=record['fields'].get('Consequence')
            if consequence:
                lines.extend([consequence,''])
            lines+=['## Governing rules','',str(len(mapped))+' mapped · '+record['fields']['Rule mapping status'],'']
            lines+=['- '+links[r['id']] for r in mapped]
            for candidate in json.loads(record['fields'].get('Rule candidates','[]')):
                lines+=['','### Candidate · '+candidate['title'],'',candidate['scope'],candidate['basis'],candidate['next_check']]
            lines.append('')
        for name,value in record['fields'].items():
            if not value or name in ('Agent context','Handbook summary','Handbook title','Image attachments','Source fingerprint','Related records','Rule candidates','Candidate decisions','Rule mapping status','Consequence'):
                continue
            if name=='Source excerpts':
                lines+=['## Source evidence','']
                for ref in json.loads(value):
                    lines.append(f"- {ref['kind']} · {ref['path']} · lines {ref['start']}–{ref.get('end',ref['line'])}")
            elif name in ('Process flow','Request and response'):
                lines+=['## '+record['fields'].get(name+' title',name),'','```mermaid',value,'```']
            elif name not in ('Inventory','Entry paths','Behavior scenarios'):
                lines+=['## '+name,'',value]
            lines.append('')
        lines+=['## Linked records','',*['- '+links[i] for i in record['links']],'','[Handbook index](index.md)']
        (destination/anchor(record['id'])).write_text('\n'.join(lines)+'\n')
    (destination/'index.md').write_text('\n'.join(index)+'\n')
