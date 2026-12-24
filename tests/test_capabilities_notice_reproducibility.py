"""Exercise the pure SBOM dependency-row emitter with fictional data."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import unittest
import tempfile
from unittest import mock


PACKAGER = Path(__file__).resolve().parents[1] / "native/capabilities/package_notices.py"


class CapabilitiesNoticeReproducibilityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dependency_rows = staticmethod(runpy.run_path(str(PACKAGER))["dependency_rows"])

    def setUp(self):
        self.refs = {name: f"pkg:cargo/{name}@1.0.0" for name in ("app", "alpha", "beta")}
        self.nodes = [
            {"id": "beta", "deps": [{"pkg": "alpha"}]},
            {"id": "app", "deps": [{"pkg": "beta"}, {"pkg": "alpha"}]},
            {"id": "alpha", "deps": []},
        ]

    def render(self, nodes):
        return json.dumps(self.dependency_rows(nodes, self.refs), indent=2)

    def test_equivalent_resolved_graph_order_has_identical_serialized_rows(self):
        rows = self.render(self.nodes)
        self.assertEqual(rows, self.render(list(reversed(self.nodes))))
        self.assertEqual(json.loads(rows), [
            {"ref": self.refs["alpha"], "dependsOn": []},
            {"ref": self.refs["app"], "dependsOn": [self.refs["alpha"], self.refs["beta"]]},
            {"ref": self.refs["beta"], "dependsOn": [self.refs["alpha"]]},
        ])

    def test_empty_and_singleton_graphs_keep_their_payload(self):
        self.assertEqual(self.render([]), "[]")
        self.assertEqual(json.loads(self.render(self.nodes[:1])),
                         [{"ref": self.refs["beta"], "dependsOn": [self.refs["alpha"]]}])

    def test_repeated_node_references_are_not_dropped_or_reordered_on_a_tie(self):
        duplicate = {"id": "beta", "deps": []}
        rows = json.loads(self.render([self.nodes[0], duplicate, self.nodes[-1]]))
        self.assertEqual([row for row in rows if row["ref"] == self.refs["beta"]], [
            {"ref": self.refs["beta"], "dependsOn": [self.refs["alpha"]]},
            {"ref": self.refs["beta"], "dependsOn": []},
        ])


class CapabilitiesNoticePackagingTests(unittest.TestCase):
    def fixture(self, root, declared):
        project = root / "project"
        project.mkdir()
        (project / "Cargo.toml").write_text("[package]\n", encoding="utf-8")
        (project / "Cargo.lock").write_text(
            '[[package]]\nname = "fixture"\nversion = "1.0.0"\nchecksum = "' + "a" * 64 + '"\n',
            encoding="utf-8",
        )
        binary = root / "inta-example.exe"
        binary.write_bytes(b"inert example")
        dependency = root / "registry" / "fixture"
        (dependency / "legal").mkdir(parents=True)
        (dependency / "Cargo.toml").write_text("[package]\n", encoding="utf-8")
        packages = [
            {"id": "application", "name": "inta-example", "version": "0.1.0"},
            {"id": "dep", "name": "fixture", "version": "1.0.0",
             "source": "registry+https://example.invalid/index",
             "manifest_path": str(dependency / "Cargo.toml"),
             "license": "MIT", "license_file": declared},
        ]
        metadata = {"packages": packages, "resolve": {"root": "application", "nodes": [
            {"id": "application", "deps": [{"pkg": "dep"}]}, {"id": "dep", "deps": []}
        ]}}
        return project, binary, dependency, metadata

    def package(self, project, binary, metadata, output):
        build = runpy.run_path(str(PACKAGER))["build"]
        with mock.patch("subprocess.check_output", return_value=json.dumps(metadata).encode()):
            build(binary, output, project)

    def test_distinct_original_license_paths_and_inventory_hashes_preserved(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            project, binary, dependency, metadata = self.fixture(root, "legal/LICENSE")
            (dependency / "LICENSE").write_bytes(b"synthetic top-level notice")
            (dependency / "legal" / "LICENSE").write_bytes(b"synthetic nested declared notice")
            (dependency / "NOTICE.txt").write_bytes(b"synthetic accessory notice")
            expected = {
                "licenses/fixture-1.0.0/LICENSE": b"synthetic top-level notice",
                "licenses/fixture-1.0.0/legal/LICENSE": b"synthetic nested declared notice",
                "licenses/fixture-1.0.0/NOTICE.txt": b"synthetic accessory notice",
            }
            inventories = []
            for name in ("first", "second"):
                output = root / name
                self.package(project, binary, metadata, output)
                raw = (output / "license-inventory.json").read_bytes()
                inventories.append(raw)
                entries = json.loads(raw)[0]["files"]
                self.assertEqual(len(entries), len(expected))
                self.assertEqual(set(row["path"] for row in entries), set(expected))
                for row in entries:
                    body = (output / row["path"]).read_bytes()
                    self.assertEqual(body, expected[row["path"]])
                    self.assertEqual(row["sha256"], hashlib.sha256(body).hexdigest())
                self.assertEqual(set(p.relative_to(output).as_posix() for p in
                                     (output / "licenses").rglob("*") if p.is_file()), set(expected))
            self.assertEqual(inventories[0], inventories[1])

    def test_declared_top_level_notice_is_not_duplicated(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            project, binary, dependency, metadata = self.fixture(root, "LICENSE")
            (dependency / "LICENSE").write_bytes(b"synthetic notice")
            output = root / "out"
            self.package(project, binary, metadata, output)
            entries = json.loads((output / "license-inventory.json").read_text())[0]["files"]
            self.assertEqual([row["path"] for row in entries], ["licenses/fixture-1.0.0/LICENSE"])

    @unittest.skipIf(os.name == "nt", "Test symlinks can require Windows privileges")
    def test_discovered_notice_cannot_escape_dependency_root(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            project, binary, dependency, metadata = self.fixture(root, None)
            marker = root / "external.txt"
            marker.write_bytes(b"synthetic outside marker")
            (dependency / "LICENSE").symlink_to(marker)
            output = root / "out"
            with self.assertRaisesRegex(ValueError, "outside dependency root"):
                self.package(project, binary, metadata, output)
            self.assertFalse(output.exists())
            self.assertEqual(marker.read_bytes(), b"synthetic outside marker")
