"""Exact repository Wiki routes must be recognized without conflating sibling paths."""
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("check_wiki_routes", ROOT / "scripts/check-wiki.py")
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class DestinationRoutes(unittest.TestCase):
    def inspect(self, links):
        return audit.inspect(
            {"wiki/Home.md": links, "wiki/Exact Guide.md": "# Existing section\n"},
            {}, [],
        )["errors"]

    def test_resolve_case_insensitive_owner_and_repo_and_root_relative_wiki_paths(self):
        errors = self.inspect(
            "[Valid encoded name](https://github.com/herbertofury/inta/wiki/Exact%20Guide#existing-section)\n"
            "[Missing page](https://github.com/herbertofury/inta/wiki/Absent)\n"
            "[Missing anchor](/Herbertofury/INTA/wiki/Exact%20Guide#not-there)\n"
            "[Valid home](https://github.com/Herbertofury/INTA/wiki/#home-section)\n"
            "# Home section\n"
        )
        self.assertEqual(errors, ["Home: missing Wiki page Absent", "Home: missing anchor Exact Guide#not-there"])

    def test_sibling_paths_and_other_repositories_are_not_wiki_pages(self):
        errors = self.inspect(
            "[Other route](https://github.com/Herbertofury/INTA/wiki-notes)\n"
            "[Other repo](https://github.com/Herbertofury/Other/wiki/Absent)\n"
            "[Other host](https://example.com/Herbertofury/INTA/wiki/Absent)\n"
        )
        self.assertEqual(errors, [])

    def test_non_explicit_and_malformed_destinations_fail_without_aborting_other_checks(self):
        errors = self.inspect(
            "[No scheme](//example.com/docs)\n"
            "[Malformed](https://[invalid/path)\n"
            "[Missing local](Absent)\n"
        )
        self.assertEqual(len(errors), 3)
        self.assertIn("non-HTTPS destination", errors[0])
        self.assertIn("malformed destination", errors[1])
        self.assertEqual(errors[2], "Home: missing Wiki page Absent")
