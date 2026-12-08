export const CIM_SOURCE = 'windows-cim';
export const DXDIAG_SOURCE = 'windows-dxdiag';
const field = value => typeof value === 'string' && value.trim().length <= 100 &&
  /^[\p{L}\p{N} .,()+_™®-]+$/u.test(value.trim()) ? value.trim() : '';
export function parseCimInventory(report) {
  if (report?.format !== 'inta-cim-inventory-v1') throw Error('Choose an INTA CIM inventory JSON report.');
  function rows(key) {
    const items = report[key] ?? [];
    if (!Array.isArray(items) || items.length > 256) throw Error('Invalid component list in CIM report.');
    return items.filter(row => row && typeof row === 'object');
  }
  const number = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const candidates = {
    cpu: rows('cpu').map(row => field(row.Name)),
    gpu: rows('gpu').map(row => field(row.Name)),
    motherboard: rows('motherboard').map(row => [field(row.Manufacturer),field(row.Product)].filter(Boolean).join(' ')),
    memory: rows('memory').map(row => field(row.PartNumber)),
    bootStorage: rows('storage').map(row => field(row.Model)),
  };
  const facts = [
    ...rows('system').map(r => [field(r.Manufacturer), field(r.Model)].filter(Boolean).join(' ')),
    ...rows('firmware').map(r => ['BIOS', field(r.Manufacturer), field(r.SMBIOSBIOSVersion)].filter(Boolean).join(' ')),
    ...rows('memory').map(r => [field(r.DeviceLocator), field(r.PartNumber), number(r.Capacity) && number(r.Capacity) / 2**30 + ' GiB',
      number(r.ConfiguredClockSpeed) && number(r.ConfiguredClockSpeed) + ' MHz configured', number(r.SMBIOSMemoryType) && 'SMBIOS memory type ' + number(r.SMBIOSMemoryType)].filter(Boolean).join(' · ')),
    ...rows('storage').map(r => [field(r.Model),field(r.InterfaceType),number(r.Size) && number(r.Size) + ' bytes'].filter(Boolean).join(' · ')),
  ].filter(Boolean);
  return {source:CIM_SOURCE,candidates:Object.fromEntries(Object.entries(candidates).map(([slot,models])=>[slot,[...new Set(models.filter(Boolean))]])),
    facts, scannedAt: typeof report.scannedAt === 'string' && Number.isFinite(Date.parse(report.scannedAt)) ? new Date(report.scannedAt).toISOString() : null};
}
