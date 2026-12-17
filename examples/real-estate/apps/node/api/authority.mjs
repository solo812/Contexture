// SOURCE-01 · Feed suggestions never override the reviewed catalog.
export function inventory(reviewed, suggestions) {
  return reviewed.homes.map(home=>({
    ...home, days:Math.max(0, Math.floor((Date.parse(reviewed.today)-Date.parse(home.listed))/86400000))
  }));
}
