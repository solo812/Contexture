// One visual language for both apps. Only the Node app fetches JSON to render the page.
const root = document.querySelector('#market');
const params = new URLSearchParams(location.search);
const view = params.get('view') || (params.has('open') ? 'open' : params.has('saved') ? 'saved' : '');
const saved = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem('oceanside-realty-saved') || '[]')) {
    if (/^H\d{3}$/.test(id)) saved.add(id);
  }
} catch { /* A disabled or corrupt browser store leaves this session in memory. */ }

const encode = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const fill = (template, fields) => template.replace(/{{(\w+)}}/g, (_, key) => encode(fields[key]));
const number = value => value.toLocaleString('en-US');
async function get(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error('Listing unavailable.');
  return path.startsWith('/api/') ? response.json() : response.text();
}

function present(home) {
  const {openHouse: open, days} = home;
  const day = open?.date.endsWith('13') ? 'Saturday' : 'Sunday';
  return {
    ...home, price:'$'+number(home.price), area:number(home.area),
    age:days+' day'+(days===1?'':'s')+' on market',
    photo:home.photos[0], kitchen:home.photos[1], living:home.photos[2],
    badge:open ? 'Open '+day : days<=7 ? 'New listing' : home.type,
    openDetails:open ? 'Open house · '+day+', June '+open.date.slice(-2)+' · '+open.start+'–'+open.end+' UTC' :
      'No open house scheduled. Private tours available.'
  };
}

async function renderClient(){
  const id = location.pathname.match(/^\/homes\/(H\d{3})$/)?.[1];
  if (id) {
    const [home, template] = await Promise.all([get('/api/listings/'+id), get('/shared/home.html')]);
    root.innerHTML = fill(template, present(home));
  } else {
    const [rows, search, card] = await Promise.all([
      get('/api/listings'+location.search), get('/shared/search.html'), get('/shared/card.html')
    ]);
    const title = location.pathname==='/classic' ? 'Classic listings' :
      view==='open' ? 'Open houses' : view==='saved' ? 'Saved homes' : 'Homes for sale';
    root.innerHTML = fill(search.replace('{{cards}}',''), {title});
    document.querySelector('#results').innerHTML = rows.map(row=>fill(card, present(row))).join('');
  }
}

function updateSaved(){
  document.querySelector('#saved-count').textContent = saved.size;
  for(const button of root.querySelectorAll('[data-save]')){
    const selected = saved.has(button.dataset.save);
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = selected ? '♥' : '♡';
  }
  const count = document.querySelector('#count');
  if (!count) return;
  let visible = 0;
  for (const card of root.querySelectorAll('.card')) {
    card.hidden = view==='saved' && !saved.has(card.dataset.id);
    if (!card.hidden) visible++;
  }
  count.textContent = visible + (visible===1 ? ' home' : ' homes');
  document.querySelector('#empty').hidden = visible!==0;
}

async function book(event){
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  const output = form.querySelector('output');
  button.disabled = true;
  try {
    const response = await fetch('/api/tours', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:form.dataset.id, hours:Number(form.elements.hours.value)})
    });
    output.textContent = (await response.json()).message;
  } catch {
    output.textContent = 'No answer from the demo. Try again after restarting the app.';
  } finally { button.disabled = false; }
}

try {
  if (root.dataset.app==='node') await renderClient();
  const form = document.querySelector('#filters');
  if (form) {
    for (const key of ['q','max','beds','sort']) form.elements[key].value = params.get(key)||'';
    form.elements.view.value = view;
    form.action = location.pathname;
  }
  document.title = root.querySelector('h1').textContent+' · Oceanside Realty';
  updateSaved();
  root.addEventListener('click', event=>{
    const button = event.target.closest('[data-save]');
    if (button) {
      const id=button.dataset.save;
      if(saved.has(id)) saved.delete(id); else saved.add(id);
      try { localStorage.setItem('oceanside-realty-saved', JSON.stringify([...saved])); } catch { /* session only */ }
      updateSaved();
    }
    const thumb = event.target.closest('.thumbs button')?.querySelector('img');
    if(thumb){
      const hero=document.querySelector('#hero');
      hero.src=thumb.src;
      hero.alt=thumb.alt;
    }
  });
  document.querySelector('#tour')?.addEventListener('submit', book);
} catch {
  root.innerHTML = '<h1>Listing unavailable</h1><a href="/">Browse all homes</a>';
}
