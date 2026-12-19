// TOUR-01 · The exact 24-hour boundary must stay bookable.
export function tour(homes, input) {
  if (!homes.some(h=>h.id===input?.id)) return [404,'Choose a listed home.'];
  if (![23,24,48,72].includes(input.hours)) return [400,'Choose an offered time.'];
  if (input.hours<24) return [422,'Please give at least 24 hours’ notice.'];
  return [200,'Tour requested for '+input.id+' in '+input.hours+' hours. Simulation only.'];
}
