"""Keep every translated target, with a bounded native lookup in browsers."""
from pathlib import Path
import re

source = Path('work/src/_dispatch.c').read_text(encoding='utf-8')
entries = [(int(address, 16), name) for address, name in re.findall(
    r'case 0x([\dA-F]+)u: (seg\d+_[\dA-F]+)\(cpu\); return 1;', source)]
assert entries and len(entries) == source.count('    case ')
assert all(left[0] < right[0] for left, right in zip(entries, entries[1:]))
rows = '\n'.join(f'    {{0x{address:08X}u, {name}}},' for address, name in entries)
Path('work/wasm/browser-dispatch.c').write_text('''#include "segments.h"
typedef struct { uint32_t address; void (*run)(CPU *); } Entry;
static const Entry entries[] = {
''' + rows + '''
};

int recomp_dispatch_lookup(CPU *cpu, uint16_t segment, uint16_t offset) {
    uint32_t address = ((uint32_t)segment << 16) | offset;
    size_t low = 0, high = sizeof(entries) / sizeof(entries[0]);
    while (low < high) {
        size_t middle = low + (high - low) / 2;
        const Entry *entry = &entries[middle];
        if (entry->address == address) { entry->run(cpu); return 1; }
        if (entry->address < address) low = middle + 1;
        else high = middle;
    }
    return 0;
}
''', encoding='utf-8')
