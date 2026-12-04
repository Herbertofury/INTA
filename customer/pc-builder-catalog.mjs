import {RETAILER_PRODUCTS} from './retailer-products.mjs';
// Manufacturer specifications checked on 2026-12-03. Listings identify exact
// US products and carry no price, stock, delivery or seller assertions.
import {archivePart, searchSnapshot} from './pc-builder-snapshot.mjs';
export const CATALOG_REVIEWED_ON = '2026-12-03';

export const BUILD_SLOTS = Object.freeze({
  case: 'Case',
  motherboard: 'Motherboard',
  cpu: 'Processor',
  memory: 'Memory',
  bootStorage: 'Boot drive',
  gpu: 'Graphics card',
  powerSupply: 'Power supply',
  cooler: 'CPU cooler',
});

const products = [
  {
    id: 'fractal-pop-air-black-solid', slot: 'case', manufacturer: 'Fractal Design',
    name: 'Pop Air Black Solid', model: 'FD-C-POA1A-01', description: 'ATX mid-tower · Three included 120 mm fans',
    source: 'https://www.fractal-design.com/products/cases/pop-series/pop-air/pop-air-black-solid/',
    specs: { boardFormats: ['ATX', 'Micro ATX', 'Mini ITX'], psuFormats: ['ATX'], maxPsuLength: 170, maxGpuLength: 405, gpuSlots: 7, maxCoolerHeight: 170, fans: 3 },
    notes: 'Check GPU clearance again if a front radiator is installed.',
  },
  {
    id: 'fractal-ridge-pcie4-black', slot: 'case', manufacturer: 'Fractal Design',
    name: 'Ridge PCIe 4.0 Black', model: 'FD-C-RID1N-11', description: 'Mini ITX · Two included 140 mm fans',
    source: 'https://www.fractal-design.com/products/cases/ridge-series/ridge/ridge-pcie-4-0-black/',
    specs: { boardFormats: ['Mini ITX'], psuFormats: ['SFX', 'SFX-L'], maxPsuLength: 130, maxGpuLength: 335, maxGpuWidth: 125, maxGpuThickness: 57, gpuSlots: 3, maxCoolerHeight: 70, fans: 2 },
    notes: 'The manual gives separate GPU clearance limits with fans and other accessories installed.',
  },
  {
    id: 'msi-pro-b650-p-wifi', slot: 'motherboard', manufacturer: 'MSI',
    name: 'PRO B650-P WIFI', model: 'PRO B650-P WIFI', description: 'ATX · AM5 · 4 DDR5 DIMM slots',
    source: 'https://www.msi.com/Motherboard/PRO-B650-P-WIFI/Specification',
    specs: { format: 'ATX', socket: 'AM5', cpuFamilies: ['Ryzen 7000'], memoryType: 'DDR5', memorySlots: 4, memoryMax: 256, m2Lengths: [2280, 22110], m2Protocols: ['NVMe'], pcieGpuSlot: true, integratedGraphicsOutput: true },
  },
  {
    id: 'msi-mpg-b650i-edge-wifi', slot: 'motherboard', manufacturer: 'MSI',
    name: 'MPG B650I EDGE WIFI', model: 'MPG B650I EDGE WIFI', description: 'Mini ITX · AM5 · 2 DDR5 DIMM slots',
    source: 'https://www.msi.com/Motherboard/MPG-B650I-EDGE-WIFI/Specification',
    specs: { format: 'Mini ITX', socket: 'AM5', cpuFamilies: ['Ryzen 7000'], memoryType: 'DDR5', memorySlots: 2, memoryMax: 128, m2Lengths: [2260, 2280], m2Protocols: ['NVMe'], pcieGpuSlot: true, integratedGraphicsOutput: true },
  },
  {
    id: 'msi-pro-b760-p-wifi-ddr4', slot: 'motherboard', manufacturer: 'MSI',
    name: 'PRO B760-P WIFI DDR4', model: 'PRO B760-P WIFI DDR4', description: 'ATX · LGA1700 · 4 DDR4 DIMM slots',
    source: 'https://www.msi.com/Motherboard/PRO-B760-P-WIFI-DDR4/Specification',
    specs: { format: 'ATX', socket: 'LGA1700', cpuFamilies: ['Core 12th Gen'], memoryType: 'DDR4', memorySlots: 4, memoryMax: 128, m2Lengths: [2260, 2280], m2Protocols: ['NVMe'], pcieGpuSlot: true, integratedGraphicsOutput: true },
  },
  {
    id: 'amd-ryzen-5-7600-box', slot: 'cpu', manufacturer: 'AMD',
    name: 'Ryzen 5 7600', model: '100-100001015BOX', description: '6 cores · AM5 · Radeon integrated graphics',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html',
    retailer: { name: 'Newegg', url: 'https://www.newegg.com/amd-ryzen-5-7000-series-ryzen-5-7600-raphael-socket-am5-desktop-cpu-processor/p/N82E16819113787' },
    specs: { socket: 'AM5', family: 'Ryzen 7000', integratedGraphics: true, memoryTypes: ['DDR5'], memoryMax: 128 },
  },
  {
    id: 'amd-ryzen-7-7700-sbx', slot: 'cpu', manufacturer: 'AMD',
    name: 'Ryzen 7 7700', model: '100-100000592SBX', description: '8 cores · AM5 · Radeon integrated graphics',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html',
    specs: { socket: 'AM5', family: 'Ryzen 7000', integratedGraphics: true, memoryTypes: ['DDR5'], memoryMax: 128 },
  },
  {
    id: 'intel-core-i5-12400', slot: 'cpu', manufacturer: 'Intel',
    name: 'Core i5-12400', model: 'i5-12400', description: '6 cores · LGA1700 · UHD 730 integrated graphics',
    source: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html',
    specs: { socket: 'LGA1700', family: 'Core 12th Gen', integratedGraphics: true, memoryTypes: ['DDR4', 'DDR5'], memoryMax: 128 },
  },
  {
    id: 'kingston-fury-ddr5-32gb-5600', slot: 'memory', manufacturer: 'Kingston',
    name: 'FURY Beast DDR5 32 GB', model: 'KF556C36BBEK2-32', description: '2 × 16 GB UDIMM · 4800 MT/s default · 5600 MT/s profile',
    source: 'https://www.kingston.com/datasheets/KF556C36BBEK2-32.pdf',
    specs: { type: 'DDR5', modules: 2, capacity: 32, profile: 'EXPO or XMP' },
  },
  {
    id: 'kingston-fury-ddr4-32gb-3200', slot: 'memory', manufacturer: 'Kingston',
    name: 'FURY Beast DDR4 32 GB', model: 'KF432C16BBK2/32', description: '2 × 16 GB UDIMM · 2400 MT/s default · 3200 MT/s profile',
    source: 'https://www.kingston.com/datasheets/KF432C16BBK2_32.pdf',
    specs: { type: 'DDR4', modules: 2, capacity: 32, profile: 'XMP' },
  },
  {
    id: 'samsung-990-pro-2tb', slot: 'bootStorage', manufacturer: 'Samsung',
    name: '990 PRO 2 TB', model: RETAILER_PRODUCTS['samsung-990-pro-2tb'].model, description: 'M.2 2280 · PCIe 4.0 ×4 NVMe · Without heatsink',
    source: 'https://www.samsung.com/us/business/memory-storage/nvme-ssd/990-pro-pcie-4-0-nvme-ssd-2tb-sku-mz-v9p2t0b-am/',
    retailer: { name: 'Best Buy', url: RETAILER_PRODUCTS['samsung-990-pro-2tb'].bestBuyUrl },
    additionalListings: [
      { name: 'Amazon', url: 'https://www.amazon.com/dp/B0BHJJ9Y77' },
      { name: 'Newegg', url: 'https://www.newegg.com/p/N82E16820147861' },
      { name: 'Micro Center', url: 'https://www.microcenter.com/product/660429/samsung-990-pro-2tb-samsung-v-nand-3-bit-mlc-pcie-gen-4-x4-nvme-m2-internal-ssd' },
      { name: 'B&H', url: 'https://www.bhphotovideo.com/c/product/1726548-REG/samsung_mz_v9p2t0b_am_2tb_990_pro_pcie.html' },
    ],
    specs: { m2Length: 2280, protocol: 'NVMe' },
  },
  {
    id: 'samsung-990-pro-1tb', slot: 'bootStorage', manufacturer: 'Samsung',
    name: '990 PRO 1 TB', model: 'MZ-V9P1T0B/AM', description: 'M.2 2280 · PCIe 4.0 ×4 NVMe · Without heatsink',
    source: 'https://www.samsung.com/us/business/memory-storage/nvme-ssd/990-pro-pcie-4-0-nvme-ssd-1tb-sku-mz-v9p1t0b-am/',
    specs: { m2Length: 2280, protocol: 'NVMe' },
  },
  {
    id: 'msi-rtx-4060-ventus-2x-black-oc', slot: 'gpu', manufacturer: 'MSI',
    name: 'GeForce RTX 4060 VENTUS 2X BLACK 8G OC', model: 'GeForce RTX 4060 VENTUS 2X BLACK 8G OC',
    description: '8 GB GDDR6 · 199 × 120 × 41 mm · One 8-pin connector',
    source: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification',
    specs: { length: 199, width: 120, thickness: 41, slots: 2, minPsuW: 550, connectors: 1 },
  },
  {
    id: 'sapphire-pulse-rx-7800-xt', slot: 'gpu', manufacturer: 'SAPPHIRE',
    name: 'PULSE Radeon RX 7800 XT', model: '11330-02-20G', description: '16 GB GDDR6 · 280 × 128.75 × 52.57 mm · Two 8-pin connectors',
    source: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7800-xt-16g-gddr6',
    specs: { length: 280, width: 128.75, thickness: 52.57, slots: 2.5, minPsuW: 700, connectors: 2 },
  },
  {
    id: 'corsair-rm750e-2023-na', slot: 'powerSupply', manufacturer: 'Corsair',
    name: 'RM750e', model: 'CP-9020262-NA', description: 'ATX · 750 W · 140 mm deep',
    source: 'https://www.corsair.com/us/en/p/psu/cp-9020262-na/rme-series-rm750e-fully-modular-low-noise-atx-power-supply-cp-9020262-na',
    specs: { format: 'ATX', length: 140, watts: 750, pcieCables: 2 },
  },
  {
    id: 'corsair-sf750-na', slot: 'powerSupply', manufacturer: 'Corsair',
    name: 'SF750', model: 'CP-9020284-NA', description: 'SFX · 750 W · Two PCIe 8-pin cables',
    source: 'https://www.corsair.com/us/en/p/psu/cp-9020284-na/sf-series-sf750-fully-modular-80-plus-platinum-sfx-power-supply-cp-9020284-na',
    specs: { format: 'SFX', length: 100, watts: 750, pcieCables: 2 },
  },
  {
    id: 'noctua-nh-u12s-redux', slot: 'cooler', manufacturer: 'Noctua',
    name: 'NH-U12S redux', model: 'NH-U12S redux', description: 'Tower air cooler · 158 mm high',
    source: 'https://www.noctua.at/en/products/nh-u12s-redux/specifications',
    specs: { height: 158, sockets: ['AM5', 'LGA1700'] },
  },
  {
    id: 'noctua-nh-l9x65', slot: 'cooler', manufacturer: 'Noctua',
    name: 'NH-L9x65', model: 'NH-L9x65', description: 'Low-profile air cooler · 65 mm high',
    source: 'https://www.noctua.at/en/products/nh-l9x65/specifications',
    specs: { height: 65, sockets: ['AM5', 'LGA1700'] },
    notes: 'Confirm thermal suitability for the selected CPU and any motherboard-specific mounting limits.',
  },
];

export const BUILD_CATALOG = Object.freeze(products);
const byId = new Map(BUILD_CATALOG.map(part => [part.id, part]));

export function getBuildPart(id) {
  return byId.get(id) ?? archivePart(id);
}

export function searchBuildCatalog(query = '', slot = '') {
  const capacityPattern = /\b(\d+)\s*(tb|gb)\b/gu;
  const lowerQuery = query.toLowerCase();
  const capacities = Array.from(lowerQuery.matchAll(capacityPattern), match => `${match[1]} ${match[2]}`);
  const words = lowerQuery.replace(capacityPattern, ' ').split(/\s+/u).filter(Boolean);
  return BUILD_CATALOG.filter(part => {
    if (slot && part.slot !== slot) return false;
    const searchText = [part.manufacturer, part.name, part.model, part.description, BUILD_SLOTS[part.slot]].join(' ').toLowerCase();
    const terms = searchText.split(/[^\p{L}\p{N}]+/u);
    const offeredCapacities = Array.from(searchText.matchAll(capacityPattern), match => `${match[1]} ${match[2]}`);
    return capacities.every(value => offeredCapacities.includes(value)) &&
      words.every(word => /^\d+$/u.test(word) ? terms.includes(word) : searchText.includes(word));
  }).concat(searchSnapshot(query, slot));
}
