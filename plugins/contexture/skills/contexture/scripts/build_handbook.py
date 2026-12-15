"""Compile an agent-authored handbook from verified checkout excerpts, without publishing."""
import argparse
import base64
import hashlib
import json
import re
import subprocess
from pathlib import Path

from product_diagrams import diagrams
from scheduled_jobs import discover
from operation_review import operation_review

KINDS = set('screen operation feature business-rule architecture-rule agent-rule document start todo work idea gap tag note design job'.split())


def required(obj, key):
    value = obj.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f'{key} requires nonempty text')
    return value.strip()


def prose(obj, key):
    value = required(obj, key)
    if not any(c.isspace() for c in value) or re.fullmatch(r'[\w./:#-]+', value):
        raise ValueError(f'{key} needs a business explanation')
    return value


def reader_summary(value):
    if len(value.split()) > 60 or re.search(r'[\r\n`]|(?:[\w.-]+/)+[\w.-]+\.\w+|\b[0-9a-f]{32,64}\b', value):
        raise ValueError('write a plain-language summary of up to 60 words in one paragraph, with technical details in agent_context')
    return value


def compile_handbook(document, root, complete=False):
    root = root.resolve()
    files = {}
    records = []
    identities = set()

    def excerpt(ref):
        rel = Path(required(ref, 'path'))
        if rel.is_absolute() or '..' in rel.parts or not (root / rel).resolve().is_relative_to(root):
            raise ValueError(f'source outside checkout: {rel}')
        if rel not in files:
            data = (root / rel).read_bytes()
            files[rel] = (hashlib.sha256(data).hexdigest(), data.decode().splitlines())
        digest, lines = files[rel]
        start, end = ref.get('start'), ref.get('end')
        if type(start) is not int or type(end) is not int or not 1 <= start <= end <= len(lines):
            raise ValueError(f'invalid source range: {rel} {start}–{end}')
        return dict(path=rel.as_posix(), start=start, end=end, line=start, digest=digest,
                    code='\n'.join(lines[start-1:end]))

    for item in document['records']:
        kind, key = required(item, 'kind'), required(item, 'key')
        identity = f'{kind}:{key}'
        if kind not in KINDS or identity in identities:
            raise ValueError(f'invalid or duplicate record {identity}')
        identities.add(identity)
        title, summary = required(item,'title'), prose(item,'summary')
        origin = excerpt(item['source'])
        fields = dict(item.get('fields', {}))
        if not all(isinstance(v,str) for v in fields.values()):
            raise ValueError('field values must be strings')
        if kind in ('feature', 'business-rule', 'architecture-rule'):
            reader_summary(summary)
        if 'agent_context' in item:
            fields['Agent context'] = required(item, 'agent_context')
        assets=[]
        for asset in item.get('assets',[]):
            rel=Path(required(asset,'path'))
            file=(root/rel).resolve()
            if rel.is_absolute() or '..' in rel.parts or not file.is_relative_to(root) or file.stat().st_size>2_000_000:
                raise ValueError('invalid image asset')
            raw=file.read_bytes()
            if not raw.startswith(b'\x89PNG\r\n\x1a\n'):
                raise ValueError('expected a PNG attachment')
            assets.append(dict(path=rel.as_posix(),alt=required(asset,'alt'),data=base64.b64encode(raw).decode()))
        if assets:
            fields['Image attachments']=json.dumps(assets)
        fields['Handbook title'] = title
        fields['Handbook summary'] = summary
        if kind == 'document' and origin['path'].lower().endswith('.md'):
            fields['Document body'] = '\n'.join(files[Path(origin['path'])][1])
        fields['Source fingerprint'] = origin['digest']
        if kind == 'operation':
            fields['Business area'] = required(item,'area')
            steps = item.get('steps', [])
            if not isinstance(steps,list) or not all(isinstance(v,str) and v.strip() for v in steps):
                raise ValueError('steps must be a list of written actions')
            fields['Business steps'] = '\n'.join(steps)
        if kind in ('business-rule','architecture-rule'):
            exact = required(item,'canonical')
            if exact not in origin['code']:
                raise ValueError(f'{identity}: canonical wording is absent from its source range')
            fields.update({'Canonical text':exact,'Canonical source':f"{origin['path']}:{origin['start']}"})
        if 'decisions' in item:
            decisions = item['decisions']
            if kind != 'business-rule' or not isinstance(decisions, list) or not decisions:
                raise ValueError(f'{identity}: decisions must be a nonempty array on a business rule')
            if not all(isinstance(decision, dict) for decision in decisions):
                raise ValueError(f'{identity}: each decision needs a condition and outcome')
            fields['Rule decisions'] = json.dumps([
                dict(condition=required(decision, 'condition'), outcome=prose(decision, 'outcome'))
                for decision in decisions
            ], ensure_ascii=False)
        evidence = []
        if kind in ('operation','feature'):
            chart_fields, sources = diagrams(item, excerpt, complete)
            fields.update(chart_fields)
            evidence.extend(sources)
        for source in item.get('evidence',[]):
            ref = excerpt(source)
            quote = required(source,'quote')
            if quote not in ref['code']:
                raise ValueError(f'{identity}: quoted evidence missing from {ref["path"]}')
            ref['kind'] = required(source,'kind')
            if ref['kind'] not in ('test','entry','implementation'):
                raise ValueError('unrecognized evidence kind')
            ref['line'] += ref['code'][:ref['code'].index(quote)].count('\n')
            ref['quote'] = quote
            if ref['kind']=='test':
                condition, expected = prose(source,'condition'), prose(source,'expected')
                ref.update(condition=condition, expected=expected, outcome=f'{condition.rstrip(".")}. {expected}',title=source.get('title'))
            for name in ('role','language','symbol','title'):
                if name in source:
                    ref[name] = required(source, name)
            if 'applies_to' in source:
                if not isinstance(source['applies_to'],list) or not all(isinstance(i,str) for i in source['applies_to']):
                    raise ValueError('applies_to must contain scoped record IDs')
                ref['applies_to'] = source['applies_to']
            evidence.append(ref)
        if kind == 'operation':
            operation_review(item, fields, evidence, excerpt)
        if 'scenarios' in item:
            scenarios = item['scenarios']
            if not isinstance(scenarios,list):
                raise ValueError('scenarios must be an array')
            for case in scenarios:
                for name in ('id','target','state','assertion'):
                    required(case,name)
                if case.get('level') not in ('Unit','Integration','UI'):
                    raise ValueError('unrecognized scenario level')
                if not isinstance(case.get('scope'),list):
                    raise ValueError('scenario scope requires a list of record IDs')
            fields['Behavior scenarios'] = json.dumps(scenarios,ensure_ascii=False)
        if 'entry_paths' in item:
            paths=item['entry_paths']
            for path in paths:
                for k in ('id','title','route','placement'):
                    required(path,k)
                for step in path['steps']:
                    required(step,'title')
                    if not any(e['path']==step['path'] and e['start']<=step['line']<=e['end'] for e in evidence):
                        raise ValueError(f'{identity}: entry step needs captured source evidence')
            fields['Entry paths']=json.dumps(paths,ensure_ascii=False)
        if item.get('coverage_gap'):
            fields['Coverage gap'] = prose(item,'coverage_gap')
        if kind in ('business-rule','architecture-rule') and not any(e['kind']=='test' for e in evidence) and 'Coverage gap' not in fields:
            raise ValueError(f'{identity}: provide a sourced test or a coverage gap')
        fields['Source excerpts']=json.dumps(evidence,ensure_ascii=False)
        links=item.get('links',[])
        if not isinstance(links,list) or not all(isinstance(link,str) for link in links):
            raise ValueError(f'{identity}: links must be stable record IDs')
        fields['Related records']='\n'.join(links)
        editable=['Handbook title','Handbook summary','Related records']
        management = {
            'operation':['Rule mapping status','Candidate decisions'],
            'business-rule':['Requirement','Scope','Exception','Owner'],
            'architecture-rule':['Decision','Scope','Consequence','Owner'],
            'agent-rule':['Instruction','Authority','Applies when','Applies to','Load timing','Exception','Origin','Owner'],
            'tag':['Scope','Origin'], 'note':['Scope','Origin','Last verified','Superseded by'],
            'job':['Owner','Next verification'], 'design':['Detail document','Document format','Owner'],
        }
        primary={'business-rule':'Requirement','architecture-rule':'Decision','agent-rule':'Instruction'}.get(kind)
        for name in management.get(kind,[]):
            fields.setdefault(name,(fields.get('Exact wording') or summary) if name==primary else '')
            editable.append(name)
        records.append(dict(id=identity,kind=kind,key=key,title=title,summary=summary,fields=fields,
                            source=origin['path'],row=origin['start'],links=links,editable=editable,
                            title_field='Handbook title',summary_field='Handbook summary'))
    if not records:
        raise ValueError('empty authoring document')
    for r in records:
        missing=set(r['links'])-identities
        for ref in json.loads(r['fields']['Source excerpts']):
            missing.update(set(ref.get('applies_to', []))-identities)
        for name in ('Process flow', 'Request and response'):
            if name+' links' not in r['fields']:
                continue
            edges = json.loads(r['fields'][name+' links'])
            if not isinstance(edges,list):
                raise ValueError('diagram links must be a list of node and record ID pairs')
            for edge in edges:
                node = edge['node']
                if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]*',node) or not re.search(r'\b'+node+r'\b',r['fields'].get(name,'')):
                    raise ValueError('diagram link refers to a missing node')
                if edge['id'] not in identities:
                    missing.add(edge['id'])
        if missing:
            raise ValueError(f'{r["id"]}: unresolved references {sorted(missing)}')
    if complete and not any(r['kind']=='start' for r in records):
        raise ValueError('complete product handbooks require a Start record')
    rule_ids = {record['id'] for record in records if record['kind']=='business-rule'}
    governed = {target for record in records if record['id'] in rule_ids for target in record['links']}
    for record in records:
        if record['kind']=='operation' and (record['id'] in governed or rule_ids.intersection(record['links'])):
            record['fields']['Rule mapping status'] = 'mapped'
    for job in discover(root,records):
        if job['id'] in identities:
            raise ValueError('scheduled job ID collides with authored record '+job['id'])
        records.append(job)
        identities.add(job['id'])
    from capture_coverage import reconcile
    ledger = reconcile(root, records, document.get('discovery'))
    records.append(dict(id='coverage:checkout',kind='coverage',key='checkout',title='Capture coverage',
                        summary=ledger['inclusion'],fields={'Inventory':json.dumps(ledger)},links=[],
                        source='Checkout inventory',row=0,editable=[]))
    source_hashes={p.as_posix():v[0] for p,v in files.items()}
    for record in records:
        for evidence in json.loads(record['fields'].get('Source excerpts','[]')):
            source_hashes[evidence['path']]=evidence['digest']
    fingerprints=sorted(source_hashes.items())
    revision = hashlib.sha256(json.dumps(fingerprints).encode()).hexdigest()
    return dict(source='Reviewed checkout sources',revision=('Git '+ledger['revision']+' · ' if ledger.get('revision') else '')+'Source capture '+revision,records=records)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--markdown-dir',type=Path,help='write a linked Markdown handbook with Mermaid diagrams')
    parser.add_argument('--complete',action='store_true',help='validate a full product capture with traced interactions')
    for arg in ('root','input','output'):
        parser.add_argument('--'+arg,required=True,type=Path)
    args=parser.parse_args()
    try:
        data=compile_handbook(json.loads(args.input.read_text()),args.root,args.complete)
        with args.output.open('x') as f:
            json.dump(data,f,ensure_ascii=False)
        if args.markdown_dir:
            from markdown_handbook import write_handbook
            write_handbook(data,args.markdown_dir)
    except (ValueError,KeyError,TypeError,OSError) as error:
        parser.exit(1,f'Handbook generation failed: {error}\n')
