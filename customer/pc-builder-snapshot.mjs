export const SNAPSHOT = 'c52a04ca9465c83997ed335f7767b09a2005dd26';
export const SNAPSHOT_URL = 'https://github.com/docyx/pc-part-dataset/tree/' + SNAPSHOT;
export const CATEGORY_SLOTS = Object.freeze({
  case: 'case', cpu: 'cpu', motherboard: 'motherboard', memory: 'memory',
  'cpu-cooler': 'cooler', 'video-card': 'gpu', 'internal-hard-drive': 'bootStorage', 'power-supply': 'powerSupply',
  ...Object.fromEntries('case-accessory case-fan external-hard-drive fan-controller headphones keyboard monitor mouse optical-drive os sound-card speakers thermal-paste ups webcam wired-network-card wireless-network-card'.split(' ').map(name => [name, name])),
});
export const categoryLabel = name => name.replaceAll('-', ' ').replace(/^./u, c => c.toUpperCase());
const archive = new Map();
const pending = new Map();
export function archivePart(id) {
  return archive.get(id);
}
function fieldText(value) {
  return Array.isArray(value) ? value.join(' × ') : String(value);
}
export function indexCategory(category, rows) {
  if (!Object.hasOwn(CATEGORY_SLOTS, category)) throw Error('Unrecognized snapshot category.');
  for (const [index, row] of rows.entries()) {
    const id = 'docyx-c52a04ca-' + category + '-' + (index + 1);
    const description = Object.entries(row).filter(([field, value]) => field !== 'price' && field !== 'name' && value != null)
      .map(([field, value]) => field.replaceAll('_', ' ') + ': ' + fieldText(value)).join(' · ');
    const part = {id, name: row.name, slot: CATEGORY_SLOTS[category], category, manufacturer: '', model: 'Snapshot row ' + (index + 1),
      historical: true, price: row.price, description, source: SNAPSHOT_URL + '/data/json/' + category + '.json'};
    part.searchText = [part.name, categoryLabel(category), description, id].join(' ').toLowerCase();
    archive.set(id, part);
  }
}
export async function loadSnapshot(fetcher = fetch) {
  const results = await Promise.allSettled(Object.keys(CATEGORY_SLOTS).map(category => {
    if (!pending.has(category)) pending.set(category, (async () => {
      const response = await fetcher(new URL('./assets/pc-part-dataset/' + category + '.json', import.meta.url));
      if (!response.ok) throw Error('Snapshot category unavailable: ' + category);
      indexCategory(category, await response.json());
    })().catch(error => { pending.delete(category); throw error; }));
    return pending.get(category);
  }));
  return results.filter(item => item.status === 'rejected').length;
}
export function searchSnapshot(query, slot) {
  const words = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  return Array.from(archive.values()).filter(part => (!slot || slot === part.slot) && words.every(word => part.searchText.includes(word)));
}
