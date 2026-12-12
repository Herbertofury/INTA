"""Emit host-JVM test input from the exact Android assets, never network data."""

import base64
import hashlib
import json
import re
import sys
from pathlib import Path


def project(asset_dir, pin):
    notes = json.loads((asset_dir / "inta-field-notes.json").read_bytes())
    if notes["schemaVersion"] != 1:
        raise ValueError("Unsupported field-guide schema.")
    raw = (asset_dir / "inta-reviewed-fix.json").read_bytes()
    digest = re.search(r'SHA256 = "([a-f0-9]{64})"', pin).group(1)
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Reviewed fix asset does not match the Android source pin.")
    bundle = json.loads(raw)
    rows = sorted(bundle["revisions"].items(), key=lambda item: item[1]["revision"])
    if bundle["schemaVersion"] != 1 or bundle["fixId"] != "failing-drive" or not rows:
        raise ValueError("Unexpected reviewed recovery history.")
    previous = None
    for i, (identity, row) in enumerate(rows, 1):
        if (row["revision"] != i or row["supersedes"] != previous or
                row["state"] not in ("active", "withdrawn") or row["actionAuthority"] != "none"):
            raise ValueError("Reviewed recovery history is incomplete or actionable.")
        previous = identity
    if previous != bundle["latest"]:
        raise ValueError("Reviewed recovery history has a stale head.")
    guide_rows = []
    for n in notes["notes"]:
        fields = [n[k] for k in ("id", "jobId", "title", "reviewedAt", "symptom", "firstAction")]
        fields += ["\x1f".join(n["steps"]), n["expected"], n["ifUnresolved"], "\x1f".join(n["sourceUrls"])]
        guide_rows.append("\t".join(base64.b64encode(v.encode("utf8")).decode("ascii") for v in fields))
    review_rows = []
    current = rows[-1][1]
    plan = current["playbook"]
    checks = {"working-copy-confirmed", "healthy-output-confirmed", "original-left-unmodified"}
    if current["state"] == "active":
        for step in plan["steps"]:
            if step["risk"] != "technician-review" or set(step["requires"]) != checks:
                continue
            tool = plan["toolSlots"][step["toolSlot"]]["primary"]
            fields = [str(current["revision"]), step["toolSlot"], ",".join(tool["platforms"]),
                      tool["id"], tool["name"], tool["officialGuide"], tool["mode"], step["instruction"]]
            if any("\t" in field or "\n" in field for field in fields):
                raise ValueError("Malformed review witness.")
            review_rows.append("\t".join(fields) + "\n")
    return "\n".join(guide_rows) + "\n", "".join(review_rows)


if __name__ == "__main__":
    assets, java_pin, out = map(Path, sys.argv[1:])
    guides, review = project(assets, java_pin.read_text(encoding="utf8"))
    (out / "guide-witness.tsv").write_text(guides, encoding="ascii")
    (out / "reviewed-guide-witness.tsv").write_text(review, encoding="utf8")
