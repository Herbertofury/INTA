import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const [sourcePath, outputPath, module = 'registration'] = process.argv.slice(2);
if (!sourcePath || !outputPath || resolve(sourcePath) === resolve(outputPath)) {
  throw new Error('Usage: node scripts/prepare-catz-translation.mjs SOURCE OUTPUT [registration|panel]');
}

const source = readFileSync(sourcePath, 'utf8').replaceAll('\r\n', '\n');
if (module === 'panel') {
  const start = source.indexOf('void seg034_1AB6(CPU *cpu)\n{');
  const before = source.slice(0, start);
  const originalBranch = before.match(/ {4}seg034_1B6C\(cpu\); return; +\/\* jmp 0x1B6C \*\/\n\}\n\n$/u)?.[0].split('\n')[0] ?? '';
  const last = originalBranch ? before.lastIndexOf(originalBranch) : -1;
  if (start < 0 || last < 0 || !before.slice(last - 300, last).includes('seg002_329B(cpu);')) {
    throw new Error('This Catz translation does not match the reviewed panel placement routine.');
  }
  const branch = '#if defined(INTA_CATZ_BROWSER_PANEL)\n    seg034_1AB6(cpu); return;\n#else\n' + originalBranch + '\n#endif';
  writeFileSync(outputPath, source.slice(0, last) + branch + source.slice(last + originalBranch.length));
  process.exit(0);
}
if (module !== 'registration') throw new Error('Unknown Catz translation module.');

const gateStart = source.indexOf('void seg063_1845(CPU *cpu)\n{');
const continuation = source.indexOf('\nvoid seg063_189E(CPU *cpu)\n{', gateStart);
const retailGate = source.slice(gateStart, continuation);
const pending = '    if (cc_e(cpu)) { seg063_18C2(cpu); return; } /* je 0x18C2 */';
if (gateStart < 0 || continuation < 0 || !retailGate.includes('seg061_019D(cpu);') ||
    !retailGate.includes('push16(cpu, 0x263);') || retailGate.split(pending).length !== 2) {
  throw new Error('This Catz translation does not match the reviewed registration gate.');
}

const browserGate = retailGate.replace(pending, `${pending}
#if defined(INTA_CATZ_REGISTRATION_FREE)
    /* The authorized INTA edition uses the original post-registration startup. */
    seg063_189E(cpu); return;
#endif`);
writeFileSync(outputPath, source.slice(0, gateStart) + browserGate + source.slice(continuation));
