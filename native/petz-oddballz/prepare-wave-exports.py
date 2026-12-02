"""Apply the Win16 loader's data-segment fixups to lifted WaveMix exports."""

import re
import sys
from pathlib import Path


source, target = map(Path, sys.argv[1:])
code = source.read_text(encoding="utf-8")
exports = ("06DA", "07D4", "0DC2", "103E", "1492", "15BE", "167A", "227A", "2B9C", "3028")
for offset in exports:
    start = re.compile(
        rf"(^void seg001_{offset}\(CPU \*cpu\)\n\{{\n(?:[^\n]+\n){{2}})"
        r"[ \t]+cpu->ax = \(uint16_t\)\(cpu->ds\);[^\n]+\n"
        r"(?=[^\n]+/\* inc bp \*/)",
        re.MULTILINE,
    )
    code, count = start.subn(r"\g<1>    cpu->ax = SEG_2; /* Win16 load-time WaveMix DGROUP */\n", code)
    if count != 1:
        raise SystemExit(f"The expected WaveMix export at 0001:{offset} was not found")

target.write_text(code, encoding="utf-8")
