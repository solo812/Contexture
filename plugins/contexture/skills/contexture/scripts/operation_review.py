"""Compile reviewable source observations without promoting them to product policy."""
import hashlib
import json
import re


def operation_review(item, fields, evidence, excerpt):
    candidates = []
    keys = set()
    for observation in item.get('rule_candidates', []):
        key = observation.get('id', '')
        if not re.fullmatch('[a-z0-9]+(?:-[a-z0-9]+)*', key) or key in keys:
            raise ValueError(f"{item['key']}: use distinct stable candidate keys")
        keys.add(key)
        candidate = {'id': key}
        for field in ('title', 'type', 'scope', 'basis', 'next_check'):
            value = observation.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{key}: missing candidate {field}")
            candidate[field] = value.strip()
        anchors = []
        for source in observation.get('sources', []):
            ref = excerpt(source)
            quote = source.get('quote')
            if not quote or quote not in ref['code']:
                raise ValueError(f"{key}: observation must quote its source")
            ref.update(kind='implementation', title=candidate['title'], quote=quote,
                       line=ref['start'] + ref['code'].split(quote, 1)[0].count('\n'))
            anchors.append(len(evidence))
            evidence.append(ref)
        if not anchors:
            raise ValueError(f"{key}: candidate needs at least one evidence anchor")
        # Keep the review identity when unrelated evidence is reordered; reopen on changed evidence.
        slices = [(evidence[i]['path'], evidence[i]['code']) for i in anchors]
        material = json.dumps([candidate,slices], sort_keys=True, ensure_ascii=False)
        candidate['fingerprint'] = hashlib.sha256(material.encode()).hexdigest()
        candidate['anchors'] = anchors
        candidates.append(candidate)

    fields['Rule candidates'] = json.dumps(candidates, ensure_ascii=False)
    fields['Rule mapping status'] = 'needs review'
    fields['Candidate decisions'] = '{}'
