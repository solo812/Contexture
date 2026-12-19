// The same HTTP contracts run against either implementation via MARKET_ORIGIN.
import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.MARKET_ORIGIN;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error('Set MARKET_ORIGIN to a loopback app.');
const json = async path => (await fetch(base+path)).json();
const book = (id,hours) => fetch(base+'/api/tours',{
  method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({id,hours})
});

test('SOURCE-01 Reviewed price survives a one-dollar feed suggestion',async ()=>{
  const home=await json('/api/listings/H001');
  assert.equal(home.price,567000);
});
test('SOURCE-02 The pending listing cannot enter the catalog',async ()=>{
  const listings=await json('/api/listings');
  assert.equal(listings.some(row=>row.id==='H999'),false);
});
test('LIST-01 All one hundred homes have distinct identities',async ()=>{
  const listings=await json('/api/listings');
  assert.equal(new Set(listings.map(row=>row.id)).size,100);
});
test('SEARCH-01 Street search ignores case and outer spaces',async ()=>{
  const listings=await json('/api/listings?q=%20wOODland%20');
  assert.deepEqual(listings.map(r=>r.id),['H001','H017','H033','H049','H065','H081','H097']);
});
test('SORT-01 Ascending price keeps the cheapest result first',async ()=>{
  const prices=(await json('/api/listings?sort=low')).map(h=>h.price);
  assert.deepEqual(prices,prices.toSorted((a,b)=>a-b));
});
test('HOME-01 Market age is the elapsed day count',async ()=>{
  const home=await json('/api/listings/H001');
  assert.equal(home.days,2);
});
test('MEDIA-01 Listings reference three photos',async ()=>{
  const listings=await json('/api/listings');
  assert.equal(listings.every(row=>row.photos.length===3),true);
});
test('OPEN-01 Only listings with an open house appear in this view',async ()=>{
  const events=await json('/api/listings?open=1');
  assert.equal(events.length===34 && events.every(row=>!!row.openHouse),true);
});
test('TOUR-01 A full day of notice is enough',async ()=>{
  const response=await book('H001',24);
  assert.equal(response.status,200);
});
test('TOUR-02 A request one hour too early must fail',async ()=>{
  const response=await book('H001',23);
  assert.equal(response.status,422);
});
test('TOUR-03 Only listed homes can receive tour requests',async ()=>{
  const response=await book('H999',24);
  assert.equal(response.status,404);
});
test('LEGACY-01 A bookmark survives removing the menu entry',async ()=>{
  const response=await fetch(base+'/classic');
  assert.equal(response.status,200);
});
test('LEGACY-02 The older API returns the same reviewed data',async ()=>{
  const old=await json('/api/classic');
  assert.deepEqual(old,await json('/api/listings'));
});
test('LEGACY-03 The primary navigation no longer advertises Classic',async ()=>{
  const page=await (await fetch(base+'/')).text();
  assert.doesNotMatch(page, /href="\/classic"/);
});
