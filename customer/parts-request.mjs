// A selected build becomes an explicit, reviewable attachment to one service request.
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/u.test(value);
const text = (value, limit) => typeof value === 'string' && value.trim() &&
  value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value) ? value.trim() : null;
export const PARTS_SERVICES = Object.freeze({
  compatibility: 'Check compatibility',
  sourcing: 'Source parts',
  installation: 'Install or assemble',
  repair: 'Diagnose and repair',
});

export function normalizePartsRequest(value) {
  if (!value || value.version !== 1 || !Object.hasOwn(PARTS_SERVICES, value.service) ||
      !Array.isArray(value.items) || !value.items.length) throw Error('Review the parts list before submitting.');
  const name = text(value.name, 80);
  if (!name) throw Error('Choose a name for this parts list.');
  const slots = new Set();
  const items = value.items.map(item => {
    const label = text(item?.label, 140);
    if (!label || !safeId(item?.slot) || !safeId(item?.catalogId) ||
        slots.has(item.slot)) throw Error('Choose an exact part for each listed slot.');
    slots.add(item.slot);
    return {slot: item.slot, catalogId: item.catalogId, label};
  });
  return {version: 1, service: value.service, name, items};
}
