"""Check private toolbox SBOM order with fake, fixed-date build metadata only."""
import json
from pathlib import Path
import runpy
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest import mock


SBOM = Path(__file__).resolve().parents[1] / "native/workbench/toolbox/sbom.py"
KIT = Path("/fictional-toolbox")
DATE = "2030-01-02T03:04:05Z"


class ToolboxSbomOrderTests(unittest.TestCase):
    def render(self, reverse=False):
        pins = [
            {"id": tool, "name": label, "version": "1.0.0", "repo": "fictional/" + tool,
             "exeSha256": tool + "-pin", "license": "fixture", "commit": "fixture"}
            for tool, label in (("restic", "Fictional Go app"), ("yara-x", "Fictional Rust app"))
        ]
        go = [
            {"Path": "example.invalid/alpha", "Version": "v1.0.0"},
            {"Path": "example.invalid/original", "Version": "v1.0.0",
             "Replace": {"Path": "example.invalid/zeta", "Version": "v2.0.0"}},
        ]
        rust = [
            'name = "alpha"\nversion = "1.0.0"\nsource = "registry+fixture"',
            'name = "zeta"\nversion = "2.0.0"\nsource = "registry+fixture"',
            'name = "source-only"\nversion = "1.0.0"\nsource = "git+fixture"',
        ]
        if reverse:
            go.reverse()
            rust.reverse()

        manager = ModuleType("manage")
        manager.PINS = pins
        manager.index = lambda root: {"packages": {"restic": "restic", "yara-x": "yara-x"}}
        manager.within = lambda root, name: root / name
        manager.digest = lambda path: path.name + "-pin"
        manager.url = lambda pin: "https://example.invalid/" + pin["id"]
        manager.date = lambda: DATE
        manager.source = mock.Mock(return_value=KIT / "fake-source")
        manager.git = mock.Mock(return_value=("".join("[[package]]\n" + row + "\n" for row in rust)).encode())
        manager.dump = mock.Mock()
        with mock.patch.dict(sys.modules, {"manage": manager}):
            generate = runpy.run_path(str(SBOM))["generate"]

        go_metadata = mock.Mock(return_value=json.dumps({"Deps": go}).encode())
        # Replace the whole process namespace only inside the reviewed loader.
        generate.__globals__["subprocess"] = SimpleNamespace(check_output=go_metadata)
        self.assertEqual(generate(KIT), 6)
        go_metadata.assert_called_once_with(
            ["go", "version", "-m", "-json", str(KIT / "restic")], timeout=30
        )
        manager.source.assert_called_once_with(KIT, pins[1], True)
        manager.git.assert_called_once_with(KIT / "fake-source", "cat-file", "blob", "fixture:Cargo.lock")
        manager.dump.assert_called_once()
        target, report = manager.dump.call_args.args
        self.assertEqual(target, KIT / "91 - Licenses, Notices & Provenance/toolbox.cdx.json")
        # Match manage.dump's formatting without touching a file.
        return report, json.dumps(report, indent=2, ensure_ascii=False) + "\n"

    def test_metadata_permutations_produce_identical_receipt_bytes(self):
        self.assertEqual(self.render()[1], self.render(reverse=True)[1])

    def test_sorted_receipt_retains_origins_replacement_and_binary_edges(self):
        report, _ = self.render()
        self.assertEqual(report["metadata"]["timestamp"], DATE)
        components = report["components"]
        self.assertEqual([x["name"] for x in components],
                         ["Fictional Go app", "example.invalid/alpha", "example.invalid/zeta",
                          "Fictional Rust app", "alpha", "zeta"])
        self.assertEqual([x["properties"][0]["value"] for x in components if x["type"] == "library"],
                         ["embedded-go-buildinfo", "embedded-go-buildinfo",
                          "source-lock-candidate", "source-lock-candidate"])
        self.assertEqual([x["version"] for x in components if x["type"] == "library"],
                         ["v1.0.0", "v2.0.0", "1.0.0", "2.0.0"])
        self.assertEqual(report["dependencies"], [
            {"ref": components[0]["bom-ref"], "dependsOn": [components[1]["bom-ref"], components[2]["bom-ref"]]},
            {"ref": components[3]["bom-ref"], "dependsOn": []},
        ])
