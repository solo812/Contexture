export function search(homes, query) {
  const term = (query.get('q')||'').trim().toLowerCase();
  const number = key => /^\d{1,9}$/.test(query.get(key)) ? Number(query.get(key)) : 0;
  const maximum = number('max'), minimum = number('beds');
  const open = query.get('view')==='open' || (!query.get('view') && query.has('open'));
  const matches = homes.filter(home=>
    (home.address+' '+home.district).toLowerCase().includes(term) &&
    (!maximum || home.price<=maximum) && home.beds>=minimum && (!open || home.openHouse));
  switch (query.get('sort')){
    case 'low': return matches.sort((a,b)=>a.price-b.price);
    case 'high': return matches.sort((a,b)=>b.price-a.price);
    case 'new': return matches.sort((a,b)=>a.days-b.days);
    default: return matches;
  }
}
