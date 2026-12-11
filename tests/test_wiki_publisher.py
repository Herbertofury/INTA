"""Wiki publisher proof with disposable Git repos and mocked public-current check."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("wiki_publisher", ROOT / "scripts/publish-wiki.py")
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)
RUN = subprocess.run
FIXTURE_URL = "https://github.com/fixture/inta.wiki.git"


def git(cwd, *args):
    return RUN(["git", *args], cwd=cwd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


class PublisherTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.wiki = self.root / "wiki"
        self.wiki.mkdir()
        self.home = self.wiki / "Home.md"
        self.home.write_bytes("# Canonical — home\n".encode())
        git(self.root, "init", "-q", "-b", "main")
        git(self.root, "add", "wiki")
        self.commit(self.root)
        self.head = git(self.root, "rev-parse", "HEAD").decode().strip()

    @staticmethod
    def commit(where):
        git(where, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
            "commit", "-qm", "fixture")

    def invoke(self, report, network):
        with patch.object(publisher, "__file__", self.root / "scripts/publish-wiki.py"), patch.dict(
            os.environ, {"GITHUB_REPOSITORY": "fixture/inta", "GITHUB_TOKEN": "not-a-live-token"}
        ), patch.object(publisher.urllib.request, "urlopen", network):
            publisher.publish(report)

    def refuses_before_network(self, pattern):
        report, network = {}, MagicMock()
        with self.assertRaisesRegex(publisher.PublishError, pattern):
            self.invoke(report, network)
        network.assert_not_called()
        self.assertEqual(report["phase"], "verify-source-bytes")
        self.assertEqual(report["source_head"], self.head)
        self.assertEqual(report["push_status"], "not-needed")
        self.assertNotIn("files", report)

    def test_modified_page_stops_before_network_even_when_staged(self):
        self.home.write_bytes(b"# uncommitted text\n")
        self.refuses_before_network("bytes differ")
        git(self.root, "add", "wiki")
        self.refuses_before_network("bytes differ")

    def test_added_ignored_and_removed_pages_stop_before_network(self):
        extra = self.wiki / "Draft.md"
        extra.write_bytes(b"# local-only\n")
        self.refuses_before_network("page set differs")
        (self.root / ".git" / "info" / "exclude").write_text("Draft.md\n")
        self.refuses_before_network("page set differs")
        extra.unlink()
        self.home.unlink()
        self.refuses_before_network("page set differs")

    @unittest.skipIf(os.name == "nt", "requires a fixture symlink")
    def test_symlink_is_not_a_canonical_markdown_entry(self):
        other = self.root / "Outside.txt"
        other.write_bytes(self.home.read_bytes())
        self.home.unlink()
        self.home.symlink_to(other)
        self.refuses_before_network("must be regular files")

    def test_clean_checkout_publishes_exact_blobs_and_keeps_live_only_page(self):
        extra = self.wiki / "With spaces.md"
        extra.write_bytes(b"# spaces\n")
        git(self.root, "add", "wiki")
        self.commit(self.root)
        self.head = git(self.root, "rev-parse", "HEAD").decode().strip()
        seed = self.root / "seed"
        seed.mkdir()
        git(seed, "init", "-q", "-b", "wiki")
        (seed / "Home.md").write_bytes(b"# old home\n")
        (seed / "Live-only.md").write_bytes(b"# preserve me\n")
        git(seed, "add", ".")
        self.commit(seed)
        remote = self.root / "disposable-wiki.git"
        git(self.root, "clone", "-q", "--bare", str(seed), str(remote))

        def local_transport(command, **kwargs):
            if command[1] == "clone" and FIXTURE_URL in command:
                command = [str(remote) if arg == FIXTURE_URL else arg for arg in command]
            return RUN([command[0], "-c", "protocol.file.allow=always", *command[1:]], **kwargs)

        def current(*_args, **_kwargs):
            from io import BytesIO
            return BytesIO(json.dumps({"object": {"sha": self.head}}).encode())

        with patch.object(publisher.subprocess, "run", side_effect=local_transport):
            changed = {}
            self.invoke(changed, current)
            clean = {}
            self.invoke(clean, current)
        self.assertEqual(changed["status"], "success")
        self.assertEqual(changed["push_status"], "confirmed")
        self.assertEqual(changed["changed_pages"], ["Home.md", "With spaces.md"])
        self.assertEqual(changed["preserved_live_pages"], ["Live-only.md"])
        self.assertEqual(changed["published_head"], changed["verified_head"])
        self.assertEqual(clean["status"], "success")
        self.assertEqual(clean["push_status"], "not-needed")
        self.assertEqual(clean["changed_pages"], [])
        self.assertEqual(git(remote, "show", "HEAD:Home.md"), self.home.read_bytes())
        self.assertEqual(git(remote, "show", "HEAD:With spaces.md"), extra.read_bytes())
        self.assertEqual(git(remote, "show", "HEAD:Live-only.md"), b"# preserve me\n")
