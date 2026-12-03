import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareInventory, readBuildInventory, saveBuildInventory } from '../build-inventory.mjs';
import { WINDOWS_REPORT_MAX_BYTES, WINDOWS_REPORT_SOURCE, readWindowsReport } from '../build-windows-report.mjs';

const text = [
  'System Information report written at: 12/03/26 21:43:00',
  'System Name: Desktop-Test',
  '[System Summary]',
  'Item\tValue',
  'Processor\t12th Gen Intel(R) Core(TM) i5-12400, 2500 Mhz, 6 Core(s), 12 Logical Processor(s)',
  'BaseBoard Manufacturer\tMicro-Star International Co., Ltd.',
  'BaseBoard Product\tPRO B760-P WIFI DDR4',
  'User Name\tDesktop-Test\\ExampleUser',
  'Windows Directory\tC:\\Windows',
  'Installed Physical Memory (RAM)\t16.0 GB',
  '[Display]',
  'Name\tNVIDIA GeForce RTX 4060',
  'Name\tIntel(R) UHD Graphics 730',
  'Name\tNVIDIA GeForce RTX 4060',
  'PNP Device ID\tPCI\\VEN_10DE&DEV_1234',
  '[Disks]',
  'Model\tSamsung SSD 990 PRO 2TB',
  'Model\tExample HDD',
  'Serial Number\tTEST-PRIVATE-SERIAL',
  'Drive\tC:',
  '[Adapter]',
  'Name\tIntel Wi-Fi Adapter',
  'MAC Address\t00:15:5D:11:22:33',
  '[Windows Error Reporting]',
  'Model\tPrivate report attachment',
].join('\r\n');

const expected = {
  cpu: ['12th Gen Intel(R) Core(TM) i5-12400'],
  motherboard: ['MSI PRO B760-P WIFI DDR4'],
  gpu: ['NVIDIA GeForce RTX 4060', 'Intel(R) UHD Graphics 730'],
  bootStorage: ['Samsung SSD 990 PRO 2TB', 'Example HDD'],
};

test('parses a native-format UTF-16 text export and keeps only dedicated hardware model fields', () => {
  const data = Buffer.concat([Buffer.from([255, 254]), Buffer.from(text, 'utf16le')]);
  const parsed = readWindowsReport(data);
  assert.deepEqual(parsed, expected);
  assert.deepEqual(readWindowsReport(Buffer.from(text)), expected);
  assert.doesNotMatch(JSON.stringify(parsed), /ExampleUser|TEST-PRIVATE-SERIAL|Windows Directory|PCI\\\\|Wi-Fi Adapter|16\.0 GB|Desktop-Test|Private report attachment/u);
});

test('rejects unsupported, empty, oversized, corrupt and private values', () => {
  assert.throws(() => readWindowsReport(Buffer.from('<MsInfo><![CDATA[Private]]></MsInfo>')), /English Windows System Information/u);
  assert.throws(() => readWindowsReport(new Uint8Array(WINDOWS_REPORT_MAX_BYTES + 1)), /up to 8 MB/u);
  assert.throws(() => readWindowsReport(new Uint8Array()), /up to 8 MB/u);
  assert.throws(() => readWindowsReport(Uint8Array.of(255, 252)), /unreadable/u);
  assert.throws(() => readWindowsReport(Buffer.from([
    '[System Summary]',
    'BaseBoard Product\tTo Be Filled By O.E.M.',
    'Processor\tIntel C:\\Users\\ExampleUser',
    '[Display]',
    'Name\tIntel ExampleUser@example.com',
    '[Disks]',
    'Model\tTEST serial NUMBER',
    'Model\t00-15-5D-11-22-33',
  ].join('\n'))), /no supported component model/u);
});

test('exact model IDs may match after review, but a GPU chipset or branded SSD family is not a retail variant', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  const parts = Object.fromEntries(Object.entries(expected).map(([slot, models]) => [slot, models[0]]));
  const sources = Object.fromEntries(Object.keys(parts).map(slot => [slot, WINDOWS_REPORT_SOURCE]));
  const saved = saveBuildInventory(parts, storage, sources);
  assert.deepEqual(readBuildInventory(storage), saved);
  const match = Object.fromEntries(compareInventory(saved, { bootStorage: 'samsung-990-pro-2tb' }).map(entry => [entry.slot, entry]));
  assert.equal(match.cpu.partId, 'intel-core-i5-12400');
  assert.equal(match.motherboard.partId, 'msi-pro-b760-p-wifi-ddr4');
  assert.equal(match.gpu.partId, null);
  assert.equal(match.bootStorage.partId, null);
  assert.match(match.cpu.current, /from Windows System Information/u);
  assert.match(match.bootStorage.status, /Verify the exact models/u);
});
