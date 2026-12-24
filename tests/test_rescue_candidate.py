import copy
import hashlib
import importlib.util
import io
import json
import os
import runpy
import stat
import subprocess
import sys
import tempfile
import textwrap
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
from unittest.mock import mock_open, patch


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
SPEC = importlib.util.spec_from_file_location("rescue_candidate", ROOT / "scripts/verify-rescue-candidate.py")
CANDIDATE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CANDIDATE)
WORKFLOW = """name: Build fixture
on: workflow_dispatch
jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 55
    steps:
      - uses: actions/checkout@fixture
      - name: Validate source
        run: python3 -m unittest discover -s tests
      - name: Build with Debian stable and current signed security updates
        run: |
          docker run debian:13-slim /src/scripts/build-iso /out/inta-dist
      - name: Package complete portable Media Creator
        run: python3 scripts/package-media.py
    permissions:
      contents: write
"""


class RescueCandidateIntegrity(unittest.TestCase):
    def setUp(self):
        self.source = "a" * 40
        self.digest = "c" * 64
        self.run = {"id": 123, "head_sha": self.source, "head_branch": "main",
                    "status": "completed", "path": ".github/workflows/rescue.yml",
                    "repository": {"full_name": "example/INTA"}, "event": "push"}
        self.artifact = {"id": 456, "name": "inta-rescue-amd64", "expired": False,
                         "digest": "sha256:" + self.digest, "size_in_bytes": 200,
                         "workflow_run": {"id": 123, "head_sha": self.source}}
        self.jobs = {"jobs": [{"name": "build", "head_sha": self.source, "run_id": 123,
                              "status": "completed", "steps": [
            {"name": name, "status": "completed", "conclusion": "success"}
            for name in CANDIDATE.BUILD_STEPS]}]}
        self.proof_source = "b" * 40
        self.proof_digest = "d" * 64
        self.proof_run = dict(self.run, id=789, head_sha=self.proof_source,
                              path=".github/workflows/rescue-candidate.yml", conclusion="failure")
        self.proof_artifact = dict(self.artifact, id=101, name="inta-candidate-verification",
                                   digest="sha256:" + self.proof_digest,
                                   workflow_run={"id": 789, "head_sha": self.proof_source})
        self.proof_jobs = {"jobs": [{"name": "retest", "head_sha": self.proof_source, "run_id": 789,
                                    "status": "completed", "steps": [
            {"name": name, "status": "completed", "conclusion": "success"}
            for name in CANDIDATE.BOOT_STEPS]}]}

    def validate(self):
        CANDIDATE.validate_provenance(self.run, self.artifact, self.jobs,
                                      "example/INTA", 123, 456, self.source, self.digest)

    def validate_proof(self):
        CANDIDATE.validate_boot_provenance(self.proof_run, self.proof_artifact, self.proof_jobs,
                                           "example/INTA", 789, 101, self.proof_source, self.proof_digest)

    def test_built_candidate_is_valid_despite_later_boot_failure(self):
        self.run["conclusion"] = "failure"
        self.validate()

    def test_successful_boot_proof_survives_later_publication_failure(self):
        self.validate_proof()

    def test_rejects_wrong_source_repository_event_or_workflow(self):
        original = copy.deepcopy(self.run)
        for key, value in (("head_sha", "b" * 40), ("repository", {"full_name": "other/INTA"}),
                           ("event", "pull_request"), ("head_branch", "feature"),
                           ("path", ".github/workflows/untrusted.yml"), ("status", "in_progress")):
            with self.subTest(key=key):
                self.run = copy.deepcopy(original)
                self.run[key] = value
                with self.assertRaises(ValueError):
                    self.validate()

    def test_rejects_wrong_expired_or_different_digest_artifact(self):
        original = copy.deepcopy(self.artifact)
        for key, value in (("id", 999), ("expired", True), ("digest", "sha256:" + "e" * 64),
                           ("workflow_run", {"id": 999, "head_sha": self.source})):
            with self.subTest(key=key):
                self.artifact = copy.deepcopy(original)
                self.artifact[key] = value
                with self.assertRaises(ValueError):
                    self.validate()

    def test_all_build_and_boot_gates_are_required(self):
        for jobs, validate, names in ((self.jobs, self.validate, CANDIDATE.BUILD_STEPS),
                                     (self.proof_jobs, self.validate_proof, CANDIDATE.BOOT_STEPS)):
            for index, name in enumerate(names):
                with self.subTest(step=name):
                    jobs["jobs"][0]["steps"][index]["conclusion"] = "failure"
                    with self.assertRaises(ValueError):
                        validate()
                    jobs["jobs"][0]["steps"][index]["conclusion"] = "success"

    def inert_proof(self, *, initial=None, opened=None, final=None, named=None, metadata=None, wrong_digest=False):
        # Plain text and a reader double only. No real ZIP, firmware, subprocess or disk.
        raw = b"proof stream fixture"
        stream = io.BytesIO(raw)
        stream.fileno = lambda: 42
        self.addCleanup(stream.close)
        attrs = dict(st_mode=stat.S_IFREG, st_dev=1, st_ino=2, st_size=len(raw), st_mtime_ns=3)

        def snapshot(changes):
            return SimpleNamespace(**(attrs | (changes or {})))

        path = mock.Mock()
        path.open.return_value = stream
        path.lstat.side_effect = [snapshot(initial), snapshot(named)]
        files = mock.Mock(O_NOFOLLOW=0, O_NONBLOCK=0)
        files.fstat.side_effect = [snapshot(opened), snapshot(final)]
        records = {f"inta-candidate-proof/{key}.json": json.dumps(value).encode()
                   for key, value in (("run", self.run), ("artifact", self.artifact), ("jobs", self.jobs))}
        for firmware in ("bios", "uefi"):
            records[f"inta-diagnostics/{firmware}-serial.log"] = (
                f"INTA_SMOKE_START\n{firmware} fixture\nINTA_SMOKE_PASS\n".encode())
        names = list(records)
        if metadata == "missing":
            names.pop(0)
        elif metadata == "duplicate":
            names.append(names[0])
        context = mock.MagicMock()
        reader = context.__enter__.return_value
        reader.namelist.return_value = names
        reader.getinfo.return_value.file_size = (16 * 1024 * 1024 + 1 if metadata == "oversized" else 128)
        reader.read.side_effect = records.__getitem__

        def inspect(handle):
            self.assertIs(handle, stream)
            self.assertFalse(handle.closed)
            self.assertEqual(handle.tell(), 0)
            return context

        digest = "0" * 64 if wrong_digest else hashlib.sha256(raw).hexdigest()
        with (
            mock.patch.object(CANDIDATE, "Path", return_value=path),
            mock.patch.object(CANDIDATE, "os", files, create=True),
            mock.patch.object(CANDIDATE, "open", create=True, return_value=stream) as load,
            mock.patch.object(zipfile, "ZipFile", side_effect=inspect) as parse,
        ):
            try:
                result = self.check_archive("fixture", digest)
            finally:
                if wrong_digest or initial or opened:
                    parse.assert_not_called()
                if initial:
                    load.assert_not_called()
                if load.called:
                    self.assertTrue(stream.closed)
        load.assert_called_once_with(path, "rb", opener=mock.ANY)
        self.assertEqual(files.fstat.call_args_list, [mock.call(42), mock.call(42)])
        parse.assert_called_once()
        return result

    def test_checked_stream_is_the_only_input_to_serial_receipts(self):
        self.assertEqual(self.inert_proof(), {
            firmware: hashlib.sha256(f"INTA_SMOKE_START\n{firmware} fixture\nINTA_SMOKE_PASS\n".encode()).hexdigest()
            for firmware in ("bios", "uefi")
        })
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.inert_proof(wrong_digest=True)

    def test_checked_stream_requires_stable_regular_file_metadata(self):
        for stage, changes in (
            ("initial", {"st_mode": stat.S_IFDIR}), ("initial", {"st_mode": stat.S_IFLNK}),
            ("initial", {"st_ino": 0}), ("initial", {"st_size": 0}), ("initial", {"st_dev": None}),
            ("opened", {"st_file_attributes": stat.FILE_ATTRIBUTE_REPARSE_POINT}),
            ("opened", {"st_dev": 4}), ("opened", {"st_mode": stat.S_IFIFO}),
            ("final", {"st_size": 100}), ("final", {"st_mtime_ns": 4}),
            ("named", {"st_ino": 5}), ("named", {"st_mtime_ns": None}),
        ):
            with self.subTest(stage=stage, changes=changes), self.assertRaises(ValueError):
                self.inert_proof(**{stage: changes})

    def test_checked_stream_keeps_exact_bounded_records(self):
        for issue in ("missing", "duplicate", "oversized"):
            with self.subTest(issue=issue), self.assertRaisesRegex(ValueError, "exactly one|unexpectedly large"):
                self.inert_proof(metadata=issue)

    def make_archive(self, directory, missing=None, altered_source=False, duplicate=None, bios_log=None):
        archive = Path(directory) / "proof.zip"
        records = {"run": copy.deepcopy(self.run), "artifact": self.artifact, "jobs": self.jobs}
        if altered_source:
            records["run"]["head_sha"] = "f" * 40
        with zipfile.ZipFile(archive, "w") as output:
            for name, record in records.items():
                output.writestr("inta-candidate-proof/" + name + ".json", json.dumps(record))
            for firmware in ("bios", "uefi"):
                serial = "INTA_SMOKE_START\nVerified 303 bundled native icon files\n"
                serial += "INTA_SMOKE_FAIL\n" if firmware == missing else "INTA_SMOKE_PASS\n"
                log = bios_log if firmware == "bios" and bios_log is not None else serial
                output.writestr("inta-diagnostics/" + firmware + "-serial.log", log)
            if duplicate:
                output.writestr("inta-diagnostics/" + duplicate + "-serial.log", "INTA_SMOKE_PASS\n")
        return archive, hashlib.sha256(archive.read_bytes()).hexdigest()

    def check_archive(self, archive, digest):
        return CANDIDATE.verify_boot_archive(archive, digest, "example/INTA",
                                             123, 456, self.source, self.digest)

    def test_actual_archive_requires_both_firmware_markers(self):
        with tempfile.TemporaryDirectory() as directory:
            archive, digest = self.make_archive(directory)
            result = self.check_archive(archive, digest)
            self.assertEqual(set(result), {"bios", "uefi"})
            for firmware in ("bios", "uefi"):
                archive, digest = self.make_archive(directory, missing=firmware)
                with self.subTest(firmware=firmware), self.assertRaisesRegex(ValueError, firmware):
                    self.check_archive(archive, digest)

    def test_archive_bytes_and_original_candidate_identity_are_bound(self):
        with tempfile.TemporaryDirectory() as directory:
            archive, digest = self.make_archive(directory)
            with self.assertRaisesRegex(ValueError, "checksum"):
                self.check_archive(archive, "0" * 64)
            archive, digest = self.make_archive(directory, altered_source=True)
            with self.assertRaisesRegex(ValueError, "head_sha"):
                self.check_archive(archive, digest)

    def test_current_boot_and_archived_proof_require_one_ordered_attempt(self):
        start = "INTA_SMOKE_START"
        passed = "INTA_SMOKE_PASS"
        fail = "INTA_SMOKE_FAIL (1)"
        cases = [
            (["firmware banner", start, "XFCE ready", passed, "powered off"], True),
            ([passed], False),
            ([passed, start], False),
            ([start, passed, fail], False),
            ([start, fail, start, passed], False),
            ([start, passed, passed], False),
            ([start, "[  8.100] " + fail, passed], False),
            ([start, passed, "\x1b[0m" + fail], False),
            ([start, "\x1b[0m" + start, passed], False),
            ([start, passed, "\t" + passed], False),
        ]
        checks = [(("\r\n".join(lines) + "\r\n").encode(), expected) for lines, expected in cases]
        # BIOS serial from Actions run 49003812191, artifact 16629807033.
        bios = (b"\r\nINTA_SMOKE_START\r\nINTA_OPTICS_NATIVE_OK\r\n"
                b"Verified 352 bundled native icon files\r\ncodex-cli 0.177.3\r\n"
                b"2.1.346 (Claude Code)\r\n\r\nINTA_SMOKE_PASS\r\n")
        checks.extend([
            (bios, True),
            (b"\x1b[2JUEFI banner\r\n" + bios + b"shutdown", True),
            (b"INTA_SMOKE_START\nother INTA_SMOKE_SETTING=on\nINTA_SMOKE_PASS\n", True),
            (bios[:-1], False),
            (bios[:-2], False),
        ])
        with tempfile.TemporaryDirectory() as directory:
            serial = Path(directory) / "bios-serial.log"
            for contents, expected in checks:
                with self.subTest(contents=contents):
                    serial.write_bytes(contents)
                    check = subprocess.run([sys.executable, str(ROOT / "scripts/rescue_boot_log.py"), str(serial)],
                                           capture_output=True)
                    self.assertEqual(check.returncode == 0, expected)
                    archive, digest = self.make_archive(directory, bios_log=contents)
                    if expected:
                        self.assertEqual(self.check_archive(archive, digest)["bios"], hashlib.sha256(contents).hexdigest())
                    else:
                        with self.assertRaisesRegex(ValueError, "bios"):
                            self.check_archive(archive, digest)


class RescueInputCompatibility(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.checkout = Path(self.temporary.name)
        self.git("init")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "user.name", "Fixture")
        for name in ("live/fixture", "media/inta_brand_ui.py", "media/inta-media.py",
                     "native/optics/src/lib.rs", "scripts/build-rescue-wallpaper.py", "media/inta_optics_ui.py",
                     "data/brand-icons.json", "assets/brand-icons/fixture.png",
                     "docs/assets/inta-mark.svg", "assets/inta-brand/application-192.png", "scripts/build-iso", "scripts/package-media.py"):
            self.write(name, "original\n")
        self.write(".github/workflows/rescue.yml", WORKFLOW)
        self.commit()
        self.source = self.git("rev-parse", "HEAD").strip()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.checkout), *args],
                                       stderr=subprocess.DEVNULL, text=True)

    def write(self, name, text):
        path = self.checkout / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-m", "fixture")

    def verify(self):
        command = [sys.executable, str(ROOT / "scripts/verify-rescue-candidate.py"),
                   "--inputs-only", "--repository", "example/INTA", "--run-id", "123",
                   "--artifact-id", "456", "--source", self.source]
        return subprocess.run(command, cwd=self.checkout, capture_output=True, text=True)

    def test_current_media_creator_and_distribution_changes_are_allowed(self):
        self.write("media/inta-media.py", "current multipart downloader\n")
        self.write("scripts/package-media.py", "current portable package\n")
        self.write(".github/workflows/rescue.yml",
                   WORKFLOW.replace("run: python3 scripts/package-media.py",
                                    "run: python3 scripts/package-rescue-release.py"))
        self.commit()
        result = self.verify()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_all_iso_inputs_remain_protected(self):
        for name in ("live/fixture", "media/inta_brand_ui.py", "media/inta_optics_ui.py",
                     "native/optics/src/lib.rs", "scripts/build-rescue-wallpaper.py", "data/brand-icons.json",
                     "assets/brand-icons/fixture.png", "docs/assets/inta-mark.svg", "assets/inta-brand/application-192.png", "scripts/build-iso"):
            with self.subTest(path=name):
                self.git("reset", "--hard", self.source)
                self.write(name, "changed\n")
                self.commit()
                result = self.verify()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(name, result.stdout)

    def test_changed_original_build_recipe_is_rejected(self):
        self.write(".github/workflows/rescue.yml", WORKFLOW.replace("debian:13-slim", "debian:12-slim"))
        self.commit()
        result = self.verify()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ISO build recipe changed", result.stderr)

    def test_late_yaml_execution_settings_cannot_bypass_recipe_protection(self):
        for key, value in (("env", "      BUILD_MODE: different"),
                           ("defaults", "      run: {shell: sh}"),
                           ("container", "      image: other"),
                           ("strategy", "      matrix: {arch: [other]}"),
                           ("'env'", "      BUILD_MODE: quoted"),
                           ("runs-on", " ubuntu-22.04")):
            with self.subTest(key=key):
                changed = WORKFLOW + f"    {key}:\n{value}\n"
                with self.assertRaisesRegex(ValueError, "execution settings"):
                    CANDIDATE.iso_build_recipe(changed)

    def test_missing_recipe_or_global_environment_fails_closed(self):
        for value in (WORKFLOW.replace(CANDIDATE.BUILD_RECIPE, "Other build"),
                      "env:\n  BUILD: changed\n" + WORKFLOW):
            with self.assertRaises(ValueError):
                CANDIDATE.iso_build_recipe(value)


class RescueCandidateArchiveStaging(unittest.TestCase):
    def setUp(self):
        self.helper = runpy.run_path(str(ROOT / "scripts/stage-rescue-candidate-iso.py"))
        self.iso = b"synthetic ISO bytes, not a bootable image"
        self.creator = b"synthetic Creator bytes, not executable"
        self.iso_sha = hashlib.sha256(self.iso).hexdigest()
        self.sums = (f"{self.iso_sha}  inta-rescue-amd64.iso\n"
                     f"{hashlib.sha256(self.creator).hexdigest()}  INTA-Media-Creator.pyz\n").encode()
        self.members = [("inta-rescue-amd64.iso", self.iso), ("INTA-Media-Creator.pyz", self.creator),
                        ("SHA256SUMS", self.sums), ("inta-rescue-amd64.packages", b"optional manifest")]

    def archive(self, entries):
        result = io.BytesIO()
        with zipfile.ZipFile(result, "w", compression=zipfile.ZIP_DEFLATED) as writer:
            for name, value in entries:
                writer.writestr(name, value)
        return result

    def stage(self, archive, write, archive_sha=None, iso_bytes=None):
        digest = hashlib.sha256(archive.getvalue()).hexdigest()
        self.helper["verify_and_copy"](archive, digest if archive_sha is None else archive_sha,
                                       self.iso_sha, len(self.iso) if iso_bytes is None else iso_bytes, write)

    def test_only_the_exact_iso_is_staged(self):
        for entries in (self.members, self.members[:-1]):  # Build package list is optional.
            with self.subTest(count=len(entries)):
                destination = io.BytesIO()
                self.stage(self.archive(entries), destination.write)
                self.assertEqual(destination.getvalue(), self.iso)

    def test_original_archive_digest_is_checked_before_opening_zip(self):
        with patch.object(zipfile, "ZipFile", side_effect=AssertionError("opened an unverified archive")) as opened:
            with self.assertRaisesRegex(ValueError, "ZIP SHA-256"):
                self.stage(io.BytesIO(b"entirely inert non-archive"), lambda _: self.fail("staged bytes"), "0" * 64)
            opened.assert_not_called()

    def test_wrong_members_and_manifest_references_are_refused_before_staging(self):
        duplicate = self.members + [self.members[0]]
        for records, message in (
            (self.members + [("unexpected.txt", b"harmless extra")], "unexpected"),
            (self.members[1:], "Missing"),
            (self.members[:2], "Missing"),
            (duplicate, "Duplicate"),
            (self.members[:2] + [("SHA256SUMS", self.sums + b"0" * 64 + b"  other.txt\n")], "checksum record"),
        ):
            with self.subTest(message=message):
                if records == duplicate:
                    with self.assertWarns(UserWarning):
                        archive = self.archive(records)
                else:
                    archive = self.archive(records)
                with self.assertRaisesRegex(ValueError, message):
                    self.stage(archive, lambda _: self.fail("staged bytes"))

    def test_exact_iso_byte_count_and_digest_are_both_required(self):
        with self.assertRaisesRegex(ValueError, "byte count"):
            self.stage(self.archive(self.members), lambda _: self.fail("staged bytes"), iso_bytes=len(self.iso) + 1)
        # Same-length payload, exact original archive identity for that payload,
        # but different independently selected ISO bytes. An invalid temporary
        # stream is never moved into the final path by the CLI.
        wrong = [("inta-rescue-amd64.iso", b"x" * len(self.iso)), *self.members[1:]]
        with self.assertRaisesRegex(ValueError, "ISO SHA-256"):
            self.stage(self.archive(wrong), io.BytesIO().write)

    def test_creator_record_is_preserved_without_staging_the_creator(self):
        entries = [self.members[0], ("INTA-Media-Creator.pyz", b"other harmless bytes"), *self.members[2:]]
        with self.assertRaisesRegex(ValueError, "Creator SHA-256"):
            self.stage(self.archive(entries), lambda _: self.fail("staged bytes"))

    def test_copy_streams_more_than_one_chunk(self):
        self.iso = b"benign" * (self.helper["CHUNK"] // 3)
        self.iso_sha = hashlib.sha256(self.iso).hexdigest()
        self.sums = (f"{self.iso_sha}  inta-rescue-amd64.iso\n"
                     f"{hashlib.sha256(self.creator).hexdigest()}  INTA-Media-Creator.pyz\n").encode()
        entries = [("inta-rescue-amd64.iso", self.iso), self.members[1], ("SHA256SUMS", self.sums)]
        destination = io.BytesIO()
        chunks = []
        def write(block):
            chunks.append(len(block))
            destination.write(block)
        self.stage(self.archive(entries), write)
        self.assertGreater(len(chunks), 1)
        self.assertLessEqual(max(chunks), self.helper["CHUNK"])
        self.assertEqual(destination.getvalue(), self.iso)

    def test_zip_input_bounds_large_metadata_reads(self):
        wrapped = self.helper["BoundedZipInput"](io.BytesIO(b"mock archive"))
        with self.assertRaisesRegex(ValueError, "read limit"):
            wrapped.read(self.helper["CHUNK"] + 1)


class RescueCandidateWorkflow(unittest.TestCase):
    def setUp(self):
        self.workflow = (ROOT / ".github/workflows/rescue-candidate.yml").read_text()
        self.selector, jobs = self.workflow.split("  select:\n", 1)[1].split("  publish:\n", 1)
        self.publisher, self.proof = jobs.split("  retest:\n", 1)

    def test_selector_requires_explicit_exact_manual_intent(self):
        self.assertIn("default: no-action", self.workflow)
        self.assertIn("    paths: ['.github/rescue-candidate.json']", self.workflow)
        self.assertIn("if: github.ref == 'refs/heads/main'", self.selector)
        self.assertIn("permissions: {}", self.selector)
        body = textwrap.dedent(self.selector.split("        run: |\n", 1)[1])
        for event, intent, expected in (
            ("workflow_dispatch", "proof-only", "proof-only"),
            ("workflow_dispatch", "publish", "publish"),
            ("push", "", "publish"),
            ("push", "proof-only", "publish"),  # Existing reviewed-config trigger, never a proof.
            ("workflow_dispatch", "", ""),
            ("workflow_dispatch", "no-action", ""),
            ("workflow_dispatch", "PUBLISH", ""),
            ("workflow_dispatch", "Proof-only", ""),
            ("workflow_dispatch", "unknown", ""),
            ("workflow_dispatch", "publish\nproof-only", ""),
            ("schedule", "proof-only", ""),
            ("pull_request", "publish", ""),
        ):
            with self.subTest(event=event, intent=intent):
                env = {"EVENT": event, "INTENT": intent, "GITHUB_OUTPUT": "unused-fixture"}
                stream = mock_open()
                with patch.dict(os.environ, env, clear=True), patch("builtins.open", stream):
                    exec(compile(body, "<workflow selector fixture>", "exec"), {})
                if expected:
                    stream.assert_called_once_with("unused-fixture", "a")
                    actual = "".join(call.args[0] for call in stream.return_value.write.call_args_list)
                    self.assertEqual(actual, f"action={expected}\n")
                else:
                    stream.assert_not_called()

    def test_proof_job_cannot_publish_and_matches_receipt_contract(self):
        self.assertIn("needs: select", self.proof)
        self.assertIn("needs.select.outputs.action == 'proof-only'", self.proof)
        self.assertIn("github.event_name == 'workflow_dispatch'", self.proof)
        self.assertIn("github.run_attempt == '1'", self.proof)
        self.assertIn("permissions:\n      contents: read\n      actions: read", self.proof)
        self.assertIn('test "$GITHUB_WORKFLOW_SHA" = "$GITHUB_SHA"', self.proof)
        self.assertIn('test "$(git rev-parse HEAD)" = "$GITHUB_SHA"', self.proof)
        self.assertIn('rescue-candidate.yml@refs/heads/main"', self.proof)
        steps = [line.removeprefix("      - name: ") for line in self.proof.splitlines()
                 if line.startswith("      - name: ")]
        self.assertEqual(steps, list(CANDIDATE.BOOT_STEPS))
        self.assertNotIn("contents: write", self.proof)
        self.assertNotIn("gh release", self.proof)
        self.assertNotIn("always()", self.proof)
        self.assertNotIn("actions/download-artifact@", self.proof)
        self.assertEqual(self.proof.count('/actions/artifacts/$CANDIDATE_ARTIFACT_ID/zip"'), 1)
        self.assertIn("python3 scripts/stage-rescue-candidate-iso.py", self.proof)
        self.assertEqual(self.proof.count("uses: actions/upload-artifact@"), 1)
        receipt = self.proof.split("          name: inta-candidate-verification\n", 1)[1]
        members = [line.split(" }}/", 1)[1] for line in receipt.splitlines() if "runner.temp" in line]
        self.assertCountEqual(members, ["inta-diagnostics/bios-serial.log", "inta-diagnostics/uefi-serial.log",
                                        "inta-candidate-proof/run.json", "inta-candidate-proof/artifact.json",
                                        "inta-candidate-proof/jobs.json"])
        self.assertIn("if-no-files-found: error", receipt)

    def test_publication_workflow_reuses_proof_and_rebuilds_media_before_release(self):
        workflow = self.publisher
        self.assertIn("needs.select.outputs.action == 'publish'", workflow)
        sequence = [
            "Verify original build and authoritative firmware proof",
            "Validate current source and Media Creator",
            "Retrieve the exact existing candidate",
            "Verify original candidate checksums and exact ISO identity",
            "Rebuild and verify the current portable Media Creator",
            "Package hostable release assets and prove complete ISO reconstruction",
            "Require an exact reviewed scanner in the verified ISO",
            "Publish the verified prepared release with exact provenance",
        ]
        positions = [workflow.index("- name: " + name) for name in sequence]
        self.assertEqual(positions, sorted(positions))
        self.assertNotIn('scripts/smoke-iso "$iso"', workflow)
        self.assertIn('"$RUNNER_TEMP"/inta-release/*', workflow)
        self.assertNotIn('"$RUNNER_TEMP"/inta-dist/*', workflow)


if __name__ == "__main__":
    unittest.main()
