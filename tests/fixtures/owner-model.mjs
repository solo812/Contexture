export const lanes = ['Requested','Scoping','Ready','In progress','Needs input','Review','Done'];
export const workers = ['Human developer','Claude','Codex'];
export function transition(card, destination) {
  if (card.stage === destination) return card;
  if (!lanes.includes(destination)) throw Error('Choose a column on the board.');
  if (card.stage === 'Done' && destination !== 'Scoping') throw Error('Reopen this request in Scoping first.');
  if (destination === 'Ready') {
    if (card.stage !== 'Scoping') throw Error('Open the request and approve its scope before queueing.');
    if (!card.approved || !card.scope.trim() || !workers.includes(card.worker))
      throw Error('Open the card, choose a worker and approve the scope before queueing.');
    const attempt = (card.attempt || 0) + 1;
    return {...card,stage:destination,attempt,proof:'',thread:[...card.thread,
      ['Queue',card.worker+' · assignment '+attempt+' queued for scope '+card.version+'.']]};
  }
  if (destination === 'In progress' && card.stage !== 'Ready')
    throw Error('Move an approved request to Ready before starting work.');
  if (destination === 'Needs input' && !['Scoping','In progress'].includes(card.stage))
    throw Error('Start scoping or working before requesting input.');
  if (destination === 'Review' && (card.stage !== 'In progress' || !card.proof?.trim()))
    throw Error('Attach verification evidence while in progress before requesting review.');
  if (destination === 'Done' && card.stage !== 'Review')
    throw Error('Review the evidence before accepting this change.');
  const reset = destination === 'Scoping' || destination === 'Requested';
  const event = destination === 'In progress' ? card.worker+' claimed the assignment.' :
    destination === 'Done' ? 'Accepted in the example. No release was made.' : 'Moved to '+destination+'.';
  return {...card,stage:destination,approved:reset ? false : card.approved,proof:reset ? '' : card.proof,
    thread:[...card.thread,['Board',event]]};
}

export function casesFor(records, id) {
  const cases = new Map();
  for (const record of records) {
    for (const item of JSON.parse(record.fields['Behavior scenarios'] || '[]')) {
      if (item.target === id || item.scope?.includes(id)) cases.set(item.id,item);
    }
  }
  return [...cases.values()];
}

export function coverage(records) {
  return records.filter(r=>['feature','operation','business-rule'].includes(r.kind)).map(r=>{
    const cases = casesFor(records,r.id);
    const levels = ['Unit','Integration','UI'].map(level=>{
      const rows=cases.filter(c=>c.level===level);
      const mapped=rows.filter(c=>c.test && !c.skip).length;
      return {level,total:rows.length,mapped,display:rows.length ? mapped+' / '+rows.length :
        r.fields[level+' applicability']==='None'?'N/A':'Unknown'};
    });
    const gap=r.fields['Coverage gap'];
    const status=gap || levels.some(l=>l.mapped<l.total) ? 'Gap' :
      levels.some(l=>l.display==='Unknown') ? 'Incomplete' : cases.length?'Mapped':'No target';
    return {id:r.id,title:r.title,levels,status,gap,cases};
  });
}

export function citations(records) {
  const files=new Map();
  for (const r of records) {
    for (const source of JSON.parse(r.fields['Source excerpts'] || '[]')) {
      if (source.kind==='test') continue;
      const refs=files.get(source.path) || new Set();
      files.set(source.path,refs.add(r.id));
    }
  }
  return [...files].filter(([,ids])=>ids.size>1).map(([path,ids])=>({
    path,ids:[...ids],layer:path.startsWith('packages/portal/')?'Frontend':
      /^packages\/(api|stripe|cms)\//.test(path)?'Backend':'Other'
  })).sort((a,b)=>b.ids.length-a.ids.length || a.path.localeCompare(b.path));
}

export function csv(rows) {
  return rows.map(row=>row.map(value=>{
    const raw=String(value??'');
    const safe=/^\s*[=+@-]/.test(raw) ? "'"+raw : raw;
    return '"'+safe.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
}
