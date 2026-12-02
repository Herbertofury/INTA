"""Keep the original jumps in the Oddballz render loops stack-neutral."""

import re
import sys
from pathlib import Path


source, target = map(Path, sys.argv[1:])
code = source.read_text(encoding="utf-8")
branch = re.compile(r"(^[ \t]+|\{ +)(seg[0-9]{3}_[0-9A-F]{4}\(cpu\)); return;", re.MULTILINE)
code, count = branch.subn(r"\1__attribute__((musttail)) return \2;", code)
if count == 0:
    raise SystemExit("No terminal Oddballz branches were found in the lifted segment")
target.write_text(code, encoding="utf-8")
