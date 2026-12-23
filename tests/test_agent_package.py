"""Check the real ZIP writer with inert files. Never start an agent or installer."""

import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile


WRITER = Path(__file__).resolve().parents[1] / "agent/package.py"
HOSTS = {
    "inta-agent-win-x64.zip": "inta-agent.exe",
    "inta-agent-linux-x64.zip": "inta-agent",
    "inta-agent-osx-arm64.zip": "inta-agent",
    "inta-agent-osx-x64.zip": "inta-agent",
}


def package(source, output):
    return subprocess.run([sys.executable, "-I", "-B", WRITER, source, output],
                          capture_output=True, text=True)


class AgentPackageTests(unittest.TestCase):
    def test_workflow_archives_and_custom_output_keep_files_and_checksum(self):
        for name, host in [*HOSTS.items(), ("custom.zip", "readme.txt")]:
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temp:
                source = Path(temp) / "publish"
                output = Path(temp) / "dist" / name
                (source / "data").mkdir(parents=True)
                files = {host: b"inert fixture", "data/help.txt": b"local help"}
                for filename, data in files.items():
                    (source / filename).write_bytes(data)
                result = package(source, output)
                self.assertEqual(result.returncode, 0, result.stderr)
                with zipfile.ZipFile(output) as archive:
                    self.assertEqual({n: archive.read(n) for n in archive.namelist()}, files)
                digest = hashlib.sha256(output.read_bytes()).hexdigest()
                self.assertEqual(Path(str(output) + ".sha256").read_text(), f"{digest}  {name}\n")

    def test_missing_root_host_creates_no_output(self):
        for name, host in HOSTS.items():
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temp:
                source = Path(temp) / "publish"
                output = Path(temp) / "dist" / name
                (source / "nested").mkdir(parents=True)
                (source / "nested" / host).write_bytes(b"wrong level")
                wrong = "inta-agent" if host.endswith(".exe") else "inta-agent.exe"
                (source / wrong).write_bytes(b"wrong platform")
                result = package(source, output)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(f"nonempty regular {host}", result.stderr)
                self.assertFalse(output.parent.exists())

    def test_invalid_host_preserves_previous_archive_and_sidecar(self):
        for kind in ["absent", "empty", "directory", "wrong case"] + (["link"] if os.name != "nt" else []):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as temp:
                source = Path(temp) / "publish"
                (source / "data").mkdir(parents=True)
                output = Path(temp) / "inta-agent-win-x64.zip"
                sidecar = Path(str(output) + ".sha256")
                output.write_bytes(b"previous ZIP")
                sidecar.write_bytes(b"previous digest")
                host = source / "inta-agent.exe"
                if kind == "empty":
                    host.touch()
                elif kind == "directory":
                    host.mkdir()
                elif kind == "wrong case":
                    (source / "INTA-Agent.exe").write_bytes(b"inert fixture")
                elif kind == "link":
                    marker = Path(temp) / "marker.txt"
                    marker.write_bytes(b"inert fixture")
                    host.symlink_to(marker)
                self.assertNotEqual(package(source, output).returncode, 0)
                self.assertEqual(output.read_bytes(), b"previous ZIP")
                self.assertEqual(sidecar.read_bytes(), b"previous digest")
