export const regionId = new URL(location.href).searchParams.get('region') === 'juniper-coast' ? 'juniper-coast' : 'mainland';
export const nextRegion = regionId === 'mainland' ? 'juniper-coast' : 'mainland';
export const regionNames = { mainland:'the mainland', 'juniper-coast':'Juniper Coast' };
const pendingKey = 'inta.freeRoam.crossing';
let crossing = false;

export function travelTo(region = nextRegion) {
  if (crossing || region === regionId || !Object.hasOwn(regionNames,region)) return;
  crossing = true;
  const url = new URL(location.href);
  if (region === 'mainland') url.searchParams.delete('region');
  else url.searchParams.set('region',region);
  try { sessionStorage.setItem(pendingKey,region); } catch { /* Travel still works with an explicit Start. */ }
  const cover = document.querySelector('[data-inta-crossing]');
  cover.querySelector('p').textContent = `Travelling to ${regionNames[region]}…`;
  cover.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => location.replace(url.href)));
}

export function finishCrossing(start) {
  try {
    if (sessionStorage.getItem(pendingKey) !== regionId) return;
    sessionStorage.removeItem(pendingKey);
    start();
  } catch { /* The normal Start control is available. */ }
}
