"""Desktop offline assets use the same Git inputs as the release fingerprint."""
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
BUILDER = Path("native/release/build.py")


class OfflineInputTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.root = self.work / "checkout"
        self.root.mkdir()
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(HOME=str(self.work), GIT_ALLOW_PROTOCOL="file", GIT_CONFIG_NOSYSTEM="1")
        env.setdefault("SystemRoot", str(self.work))
        isolated = patch.dict(os.environ, env, clear=True)
        isolated.start()
        self.addCleanup(isolated.stop)
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "core.autocrlf", "false")
        (self.root / BUILDER).parent.mkdir(parents=True)
        shutil.copyfile(ROOT / BUILDER, self.root / BUILDER)
        self.put(".gitignore", b"/site/customer/\n__pycache__/\n*.pyc\ntarget/\n.env*\n")
        self.data = {"site/index.html": b"Hub", "site/.nojekyll": b"",
                     "site/assets/logo.svg": b"Logo", "wiki/Home.md": b"Home",
                     "docs/runbooks/README.md": b"Runbooks"}
        for name, data in self.data.items():
            self.put(name, data)
        self.git("add", ".")
        self.git("commit", "-qm", "Synthetic offline inputs")
        self.builder = runpy.run_path(str(self.root / BUILDER))

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root)

    def put(self, name, data):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(data)

    def stage(self, dest, names=None):
        out = self.work / dest
        if names is None:
            names = self.builder["source_names"]()
        self.builder["copy_offline_inputs"](out, names)
        return {p.relative_to(out).as_posix(): p.read_bytes()
                for p in out.rglob("*") if p.is_file()}

    def test_ignored_outputs_do_not_change_clean_payload_or_fingerprint(self):
        fingerprint = self.builder["fingerprint"]
        before = fingerprint()
        self.assertEqual(self.stage("clean"), self.data)
        self.put("site/customer/index.html", b"Staging only")
        self.put("site/customer/assets/sample.svg", b"Fixture")
        self.put("wiki/__pycache__/example.pyc", b"Cache")
        self.put("docs/runbooks/target/test.md", b"Output")
        self.assertEqual(self.git("status", "--porcelain"), b"")
        self.assertEqual(fingerprint(), before)
        self.assertEqual(self.stage("after"), self.data)

    def test_local_edits_and_new_files_still_follow_the_fingerprint(self):
        fingerprint = self.builder["fingerprint"]
        names = self.builder["source_names"]()
        before = fingerprint(names)
        self.put("wiki/New page.md", b"New")
        self.assertEqual(self.stage("frozen", names), self.data)
        self.assertNotEqual(fingerprint(), before)
        self.put("site/index.html", b"Edited")
        (self.root / "site/assets/logo.svg").unlink()
        self.data.update({"wiki/New page.md": b"New", "site/index.html": b"Edited"})
        del self.data["site/assets/logo.svg"]
        self.assertEqual(self.stage("development"), self.data)

    def test_link_to_ignored_output_is_not_read_or_staged(self):
        self.put("site/customer/index.html", b"Staging only")
        link = self.root / "wiki/alias.md"
        try:
            link.symlink_to(self.root / "site/customer/index.html")
        except OSError as error:
            self.skipTest(f"Symlinks unavailable: {error}")
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.builder["fingerprint"]()
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.stage("linked")
        self.assertFalse((self.work / "linked/wiki/alias.md").exists())

    def test_linked_parent_cannot_redirect_a_tracked_route(self):
        names = self.builder["source_names"]()
        (self.root / "site/assets").rename(self.root / "site/customer")
        try:
            (self.root / "site/assets").symlink_to("customer", target_is_directory=True)
        except OSError as error:
            self.skipTest(f"Symlinks unavailable: {error}")
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.builder["fingerprint"](names)
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.stage("redirected", names)
        self.assertFalse((self.work / "redirected/site/assets/logo.svg").exists())

    def bundled_stage(self, dest, names=None):
        out = self.work / dest
        if names is None:
            names = self.builder["source_names"]()
        copy = self.builder["copy_input_tree"]
        copy(names, self.root / "native/workbench/media", out / "media",
             ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        copy(names, self.root / "native/capabilities/examples", out / "examples")
        return {p.relative_to(out).as_posix(): p.read_bytes()
                for p in out.rglob("*") if p.is_file()}

    def test_media_and_examples_follow_the_initial_inventory(self):
        media, examples = "native/workbench/media", "native/capabilities/examples"
        self.put(f"{media}/inta-media.py", b"Media")
        self.put(f"{examples}/recipe.json", b"Example")
        self.git("add", "native")
        self.git("commit", "-qm", "Bundled inputs")
        names = self.builder["source_names"]()
        before = self.builder["fingerprint"](names)
        expected = {"media/inta-media.py": b"Media", "examples/recipe.json": b"Example"}
        self.assertEqual(self.bundled_stage("original"), expected)
        for folder in (media, examples):
            self.put(f"{folder}/target/stale.txt", b"Stale")
            self.put(f"{folder}/.env.qa-fixture", b"Synthetic")
        self.assertEqual(self.git("status", "--porcelain"), b"")
        self.assertEqual(self.builder["fingerprint"](), before)
        self.assertEqual(self.bundled_stage("ignored"), expected)

        self.put(f"{media}/docs/New file.md", b"Notes")
        self.put(f"{examples}/extra.json", b"New")
        self.assertEqual(self.bundled_stage("frozen", names), expected)
        self.assertNotEqual(self.builder["fingerprint"](), before)
        self.put(f"{examples}/recipe.json", b"Edit")
        (self.root / media / "inta-media.py").unlink()
        self.assertEqual(self.bundled_stage("edited"), {
            "examples/recipe.json": b"Edit", "examples/extra.json": b"New",
            "media/docs/New file.md": b"Notes",
        })

    def test_media_cache_exclusions_still_apply_to_tracked_entries(self):
        media = "native/workbench/media"
        self.put(f"{media}/cache.pyc", b"Cache")
        self.put(f"{media}/nested/__pycache__/notes.txt", b"Cache")
        self.put(f"{media}/keep.py", b"Media")
        self.put("native/capabilities/examples/recipe.json", b"Recipe")
        self.git("add", "-f", "native")
        self.assertEqual(self.bundled_stage("cache"), {
            "media/keep.py": b"Media", "examples/recipe.json": b"Recipe",
        })

    def test_linked_recipe_is_not_staged_or_hashed(self):
        self.put("native/workbench/media/keep.py", b"Media")
        self.put("native/capabilities/examples/target/local.json", b"Local")
        link = self.root / "native/capabilities/examples/linked.json"
        try:
            link.symlink_to("target/local.json")
        except OSError as error:
            self.skipTest(f"Symlinks unavailable: {error}")
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.builder["fingerprint"]()
        with self.assertRaisesRegex(ValueError, "Linked offline content"):
            self.bundled_stage("linked-recipe")
        self.assertFalse((self.work / "linked-recipe/examples/linked.json").exists())
