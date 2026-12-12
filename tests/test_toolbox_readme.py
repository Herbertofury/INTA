"""Keep the managed Toolbox setup and verification runnable from the checkout root."""

import json
import os
import re
import subprocess
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
README = ROOT / "native/workbench/toolbox/README.md"


class ToolboxReadme(unittest.TestCase):
    def setUp(self):
        self.doc = README.read_text(encoding="utf-8")
        blocks = re.findall(r"```powershell\n(.*?)\n```", self.doc, re.S)
        self.lines = [line for block in blocks for line in block.splitlines()]

    def run_python(self, *args):
        result = subprocess.run(
            [sys.executable, "-B", *map(str, args)], cwd=ROOT,
            capture_output=True, text=True, encoding="utf-8",
            env={**os.environ, "PYTHONUTF8": "1"}, timeout=20,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def test_local_documentation_links_resolve(self):
        links = re.findall(r"\]\(([^()\s#]+)(?:#[^)]*)?\)", self.doc)
        local = [link for link in links if "://" not in link]
        self.assertIn("../../../data/tools.json", local)
        for link in local:
            with self.subTest(link=link):
                self.assertTrue((README.parent / link).resolve().exists(), link)

    def test_documented_entry_points_resolve_from_checkout_root(self):
        commands = [line.split() for line in self.lines if line.startswith("python ")]
        scripts = {args[1] for args in commands if args[1].endswith(".py")}
        self.assertEqual({Path(path).name for path in scripts},
                         {"manage.py", "attestation.py", "sbom.py", "relocate.py"})
        reindex = re.search(r"`python ([^ ]+) reindex --root \$kit`", self.doc)
        self.assertIsNotNone(reindex)
        self.assertIn(reindex.group(1), scripts)
        for script in sorted(scripts):
            with self.subTest(script=script):
                self.assertIn("usage:", self.run_python(script, "--help"))
        discovery = [args[args.index("-s") + 1] for args in commands if args[1:4] == ["-m", "unittest", "discover"]]
        self.assertEqual(len(discovery), 1)
        self.assertTrue(any((ROOT / discovery[0]).glob("test_*.py")))
        cargo_commands = [line for line in self.lines if line.startswith("cargo test ")]
        self.assertEqual(len(cargo_commands), 2)
        for line in cargo_commands:
            args = line.split()
            manifest = ROOT / args[args.index("--manifest-path") + 1]
            workspace = tomllib.loads(manifest.read_text(encoding="utf-8"))["workspace"]
            crate = args[args.index("-p") + 1]
            packages = [
                tomllib.loads((manifest.parent / member / "Cargo.toml").read_text(encoding="utf-8"))["package"]["name"]
                for member in workspace["members"]
            ]
            self.assertIn(crate, packages)

    def test_documented_init_and_copy_preserve_both_trees(self):
        init = next(line.split()[1] for line in self.lines if " init --root " in line)
        relocate = next(line.split()[1] for line in self.lines if line.startswith("python ") and "relocate.py" in line)
        with tempfile.TemporaryDirectory() as directory:
            source, target = (Path(directory) / name for name in ("Source kit", "@工具 copy"))
            self.run_python(init, "init", "--root", source)
            note = "Local technician notes.txt"
            (source / note).write_bytes(b"preserve source notes")
            result = json.loads(self.run_python(relocate, source, target))
            self.assertEqual(result["state"], "verified")
            self.assertEqual(result["selection"], "explicit reconnect required")
            self.assertEqual((source / note).read_bytes(), (target / note).read_bytes())


if __name__ == "__main__":
    unittest.main()
