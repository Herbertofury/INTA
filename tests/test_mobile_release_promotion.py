"""Exercise only the Linux release script's scratch and promotion blocks, with text markers."""

import hashlib
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "mobile/android/package-release.sh"
MARKERS = {"INTA-Mobile-Android.apk": b"marker only", "verification.txt": b"fixture receipt"}


@unittest.skipUnless(sys.platform == "linux" and shutil.which("bash"), "Linux release host")
class MobileReleasePromotionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="release test ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.out = self.root / "new release [1]"
        source = SCRIPT.read_text(encoding="utf-8")
        trap = "trap cleanup EXIT"
        setup = source[source.index("scratch=$(mktemp"):source.index(trap) + len(trap)]
        promote = source[source.index('(cd "$scratch"; sha256sum '):]
        for command in ("apksigner", "keytool", "zipalign", "verify-release.py"):
            self.assertNotIn(command, setup + promote)
        # Simulate a partial move to the last argument, a failed rename or a silent skip.
        self.shell = r'''set -euo pipefail
umask 027
parent=$1
out=$2
mode=$3
''' + setup + r'''
printf 'marker only' > "$scratch/INTA-Mobile-Android.apk"
printf 'fixture receipt' > "$scratch/verification.txt"
moves=0
mv() {
  moves=$((moves+1))
  case "$moves:$mode" in
    1:partial) command mv -- "$scratch/INTA-Mobile-Android.apk" "${!#}"; return 24 ;;
    2:failed) return 24 ;;
    2:skipped) return 0 ;;
  esac
  command mv "$@"
}
''' + promote

    def attempt(self, mode="normal"):
        result = subprocess.run(
            ["bash", "-c", self.shell, "fixture", self.root, self.out, mode],
            cwd=self.root, env={"PATH": os.environ["PATH"], "HOME": str(self.root)},
            capture_output=True, text=True, timeout=10,
        )
        self.assertEqual(list(self.root.glob(".inta-android-release.*")), [])
        return result

    def assert_complete(self):
        result = self.attempt()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o750)
        sums = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n" for name, data in MARKERS.items())
        self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()},
                         {**MARKERS, "SHA256SUMS": sums.encode()})

    def test_complete_bundle_preserves_bytes_and_permissions(self):
        self.assert_complete()

    def test_interrupted_moves_leave_no_destination_and_allow_retry(self):
        for mode in ("partial", "failed", "skipped"):
            with self.subTest(mode=mode):
                self.out = self.root / mode
                result = self.attempt(mode)
                self.assertEqual(result.returncode, 1 if mode == "skipped" else 24, result.stderr)
                self.assertFalse(os.path.lexists(self.out))
                self.assert_complete()

    def test_concurrent_winner_is_not_replaced_or_nested_into(self):
        # Each winner appeared after the initial destination check.
        for kind in ("empty", "occupied", "file", "link"):
            with self.subTest(kind=kind):
                self.out = self.root / kind
                if kind == "file":
                    self.out.write_bytes(b"prior")
                elif kind == "link":
                    self.out.symlink_to("missing")
                else:
                    self.out.mkdir()
                    if kind == "occupied":
                        (self.out / "verification.txt").write_bytes(b"prior")
                before = self.out.lstat().st_ino
                self.assertNotEqual(self.attempt().returncode, 0)
                self.assertEqual(self.out.lstat().st_ino, before)
                if kind == "file":
                    self.assertEqual(self.out.read_bytes(), b"prior")
                elif kind == "link":
                    self.assertEqual(os.readlink(self.out), "missing")
                else:
                    expected = {"verification.txt": b"prior"} if kind == "occupied" else {}
                    self.assertEqual({p.name: p.read_bytes() for p in self.out.iterdir()}, expected)


if __name__ == "__main__":
    unittest.main()
