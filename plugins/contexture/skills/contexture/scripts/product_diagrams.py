"""Build Mermaid from reviewed process steps and cited caller/receiver exchanges."""


def label(value):
    # Mermaid uses #NN; character entities. Escape grammar and markup before interpolation.
    text = ' '.join(value.split())
    return ''.join(c if c.isalnum() or c in ' .,?!_/-' else f'#{ord(c)};' for c in text)


def diagrams(item, cite, complete=False):
    exchanges = item.get('interactions', [])
    steps = item.get('steps', [])
    gap = item.get('interaction_gap', '')
    if not isinstance(exchanges, list) or not isinstance(steps, list) or any(not isinstance(s,str) or not s.strip() for s in steps):
        raise ValueError(f"{item['key']}: invalid process steps or interactions")
    if complete and not exchanges and not (isinstance(gap,str) and gap.strip()):
        raise ValueError(f"{item['key']}: trace the request and response or explain the interaction gap")
    if complete and not (steps or exchanges):
        raise ValueError(f"{item['key']}: provide process steps for this interaction gap")
    participants = {}
    messages = []
    refs = []
    actions = []
    def exchange(interaction):
        for k in ('from','to','request','response'):
            if not isinstance(interaction.get(k),str) or not interaction[k].strip():
                raise ValueError(f"{item['key']}: missing interaction {k}")
        ref = cite(interaction['source'])
        ref.update(kind='interaction',title=interaction['request'])
        refs.append(ref)
        for k in ('from','to'):
            name=interaction[k]
            if name not in participants:
                participants[name]='P'+str(len(participants)+1)
        a,b=participants[interaction['from']],participants[interaction['to']]
        messages.append(f"{a}->>{b}: {label(interaction['request'])}")
        actions.append(interaction['request'])
        for child in interaction.get('calls',[]):
            exchange(child)
        if interaction.get('one_way'):
            messages.append(f"Note over {b}: {label(interaction['response'])}")
        else:
            messages.append(f"{b}-->>{a}: {label(interaction['response'])}")
    for interaction in exchanges:
        exchange(interaction)
    sequence=['sequenceDiagram']
    sequence.extend('participant '+key+' as '+label(name) for name,key in participants.items())
    sequence.extend(messages)
    if not messages:
        sequence+=['participant S as Source review','Note over S: '+label(gap or 'Request and response have not been traced for this capture.')]
    flow=['flowchart TD']
    labels=steps or actions or [item['title'],item['summary']]
    for i,step in enumerate(labels):
        flow.append(f'  N{i}["{label(step)}"]')
        if i:
            flow.append(f'  N{i-1} --> N{i}')
    for branch in item.get('branches', []):
        start,end=branch['from_step'],branch['to_step']
        if not (type(start) is int and type(end) is int and 1<=start<=len(labels) and 1<=end<=len(labels)):
            raise ValueError(f"{item['key']}: invalid branch step")
        flow.append(f'  N{start-1} -->|"{label(branch["condition"])}"| N{end-1}')
    if max(len('\n'.join(flow)),len('\n'.join(sequence)))>30000:
        raise ValueError(f"{item['key']}: shorten diagram labels or split this process")
    return {'Process flow':'\n'.join(flow),'Request and response':'\n'.join(sequence)},refs
