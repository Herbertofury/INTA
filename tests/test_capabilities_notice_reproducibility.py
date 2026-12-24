"""Exercise the pure SBOM dependency-row emitter with fictional data."""
import json
from pathlib import Path
import runpy
import unittest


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
