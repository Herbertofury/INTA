import {parseCimInventory, DXDIAG_SOURCE} from './build-cim-inventory.mjs';
export const WINDOWS_REPORT_MAX_BYTES = 8 * 1024 * 1024;
export const WINDOWS_REPORT_SOURCE = 'windows-system-information';
const headings = /^\[([^\]]{1,80})\]$/u;
const row = /^(Processor|BaseBoard Manufacturer|BaseBoard Product|Name|Model)(?:\t+| {2,})(.{1,200})$/iu;
const placeholder = /^(?:not (?:available|specified|applicable)|unknown|none|default string|base board product name|system product name|to be filled by o\.e\.m\.?|n\/a)$/iu;

function modelText(value) {
  const model = value.replace(/ +/gu, ' ').trim();
  if (!model || model.length > 100 || placeholder.test(model)) return '';
  if (!/^[\p{L}\p{M}\p{N} ._,()+™®-]+$/u.test(model) || !/\p{L}/u.test(model)) return '';
  if (/\b(?:[a-f\d]{2}-){5}[a-f\d]{2}\b|\b[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\b|\b(?:serial|service tag|username)\b/iu.test(model)) return '';
  return model;
}

function cpuModel(value) {
  const model = value.replace(/,\s*[\d,. ]+\s*[MG]Hz\b.*$/iu, '').replace(/\s+@\s+[\d.]+\s*GHz\b/iu, '');
  return /\b(?:AMD|Intel|ARM|Qualcomm|Snapdragon|Microsoft SQ)\b/iu.test(model) ? modelText(model) : '';
}

function displayModel(value) {
  const model = value.replace(/\/PCIe\/SSE2$/iu, '');
  return /\b(?:AMD|ATI|Intel|NVIDIA|Qualcomm|Snapdragon|Radeon|GeForce)\b/iu.test(model) ? modelText(model) : '';
}

function decodeReport(buffer) {
  const bytes = new Uint8Array(buffer);
  if (!bytes.length || bytes.length > WINDOWS_REPORT_MAX_BYTES) throw Error('Choose a Windows System Information text export up to 8 MB.');
  const [first, second] = bytes;
  const encoding = first === 255 && second === 254 ? 'utf-16le' : first === 254 && second === 255 ? 'utf-16be' : 'utf-8';
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw Error('The report is unreadable. Export a text file from Windows System Information and try again.');
  }
}

export function readWindowsReport(buffer) {
  return parseSystemInformation(decodeReport(buffer));
}

function parseSystemInformation(text) {
  const candidates = { cpu: new Set(), motherboard: new Set(), gpu: new Set(), bootStorage: new Set() };
  const boardManufacturers = new Set();
  let section = '';
  let recognized = false;
  function keep(entries, value) {
    if (!value) return;
    entries.add(value);
    if (entries.size > 256) throw Error('The report contains too many different models to review. Export a smaller report or enter parts manually.');
  }

  for (const line of text.split(/\r?\n/u)) {
    const heading = headings.exec(line.trim());
    if (heading) {
      section = heading[1].toLowerCase();
      if (section === 'system summary') recognized = true;
      continue;
    }
    if (!['system summary', 'display', 'disks'].includes(section)) continue;
    const pair = row.exec(line.trimStart());
    if (!pair) continue;
    const field = pair[1].toLowerCase();
    const value = pair[2].trim();
    if (section === 'system summary' && field === 'processor') keep(candidates.cpu, cpuModel(value));
    if (section === 'system summary' && field === 'baseboard manufacturer') keep(boardManufacturers, modelText(value));
    if (section === 'system summary' && field === 'baseboard product') keep(candidates.motherboard, modelText(value));
    if (section === 'display' && field === 'name') keep(candidates.gpu, displayModel(value));
    if (section === 'disks' && field === 'model') keep(candidates.bootStorage, modelText(value));
  }
  if (!recognized) throw Error('Choose an English Windows System Information text export. In System Information, select File, then Export.');

  const [boardVendor] = boardManufacturers;
  if (boardManufacturers.size === 1) {
    const name = /^Micro-Star International\b/iu.test(boardVendor) ? 'MSI' : boardVendor;
    candidates.motherboard = Array.from(candidates.motherboard, model =>
      model.toLowerCase().startsWith(name.toLowerCase()) ? model : modelText(`${name} ${model}`) || model);
  }
  const detected = Object.fromEntries(Object.entries(candidates).map(([slot, values]) => [slot, Array.from(values)]));
  if (!Object.values(detected).some(values => values.length)) throw Error('The report had no supported component model names. You can enter them manually.');
  return detected;
}

export function previewHardwareReport(buffer) {
  const text = decodeReport(buffer);
  if (text.trimStart().startsWith('{')) return parseCimInventory(JSON.parse(text));
  if (/^System Information\s*$/imu.test(text) && /^\s*DxDiag Version:/imu.test(text)) {
    const candidates = {cpu: [], gpu: []};
    for (const line of text.split(/\r?\n/u)) {
      const match = /^\s*(Processor|Card name):\s*(.+)$/iu.exec(line);
      if (!match) continue;
      const cpu = match[1].toLowerCase() === 'processor';
      const name = cpu ? cpuModel(match[2].split(/,|\s+\(\d+ CPUs?\)/iu)[0]) : displayModel(match[2]);
      if (name && !candidates[cpu ? 'cpu' : 'gpu'].includes(name)) candidates[cpu ? 'cpu' : 'gpu'].push(name);
    }
    if (!candidates.cpu.length && !candidates.gpu.length) throw Error('No supported processor or display model in DxDiag report.');
    return {source:DXDIAG_SOURCE, candidates, facts:[], scannedAt:null};
  }
  return {source:WINDOWS_REPORT_SOURCE,candidates:parseSystemInformation(text),facts:[],scannedAt:null};
}
