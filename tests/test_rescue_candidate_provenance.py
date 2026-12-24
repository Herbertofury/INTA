"""Synthetic metadata ambiguity checks; no archive, firmware or publication."""
import copy
import importlib.util
from pathlib import Path
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
SPEC = importlib.util.spec_from_file_location("rescue_candidate_provenance", ROOT / "scripts/verify-rescue-candidate.py")
CANDIDATE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CANDIDATE)


class RescueRequiredStepIdentityTests(unittest.TestCase):
    def fixture(self, boot):
        source = "a" * 40
        digest = "b" * 64
        repository = "example/INTA"
        required = CANDIDATE.BOOT_STEPS if boot else CANDIDATE.BUILD_STEPS
        run = {"id": 123, "head_sha": source, "head_branch": "main",
               "status": "completed", "conclusion": "failure",
               "path": ".github/workflows/rescue-candidate.yml" if boot else ".github/workflows/rescue.yml",
               "repository": {"full_name": repository}, "event": "push"}
        artifact = {"id": 456, "name": "inta-candidate-verification" if boot else "inta-rescue-amd64",
                    "expired": False, "digest": "sha256:" + digest, "size_in_bytes": 100,
                    "workflow_run": {"id": 123, "head_sha": source}}
        jobs = {"jobs": [{"name": "retest" if boot else "build", "head_sha": source, "run_id": 123,
                          "status": "completed", "conclusion": "failure", "steps": [
                              {"name": name, "status": "completed", "conclusion": "success"}
                              for name in required]}]}
        validate = CANDIDATE.validate_boot_provenance if boot else CANDIDATE.validate_provenance
        return validate, run, artifact, jobs, repository, 123, 456, source, digest

    def call(self, fixture):
        validate, *args = fixture
        return validate(*args)

    def test_each_duplicate_required_name_is_refused_even_if_one_passed(self):
        for boot in (False, True):
            fixture = self.fixture(boot)
            jobs = fixture[3]
            required = list(jobs["jobs"][0]["steps"])
            for original in required:
                for status, conclusion in (("completed", "success"), ("completed", "failure"),
                                           ("completed", "skipped"), ("in_progress", None)):
                    with self.subTest(boot=boot, name=original["name"], status=status, conclusion=conclusion):
                        fixture = self.fixture(boot)
                        steps = fixture[3]["jobs"][0]["steps"]
                        steps.append(dict(original, status=status, conclusion=conclusion))
                        with self.assertRaisesRegex(ValueError, "every required verification step"):
                            self.call(fixture)
                        steps.reverse()
                        with self.assertRaisesRegex(ValueError, "every required verification step"):
                            self.call(fixture)

    def test_valid_unique_required_steps_still_allow_later_publication_failure(self):
        for boot in (False, True):
            with self.subTest(boot=boot):
                fixture = self.fixture(boot)
                steps = fixture[3]["jobs"][0]["steps"]
                # Not a required gate: later work may fail or be skipped.
                steps.extend([
                    {"name": "Publish output", "status": "completed", "conclusion": "failure"},
                    {"name": "Publish output", "status": "completed", "conclusion": "skipped"},
                ])
                self.call(fixture)
                self.assertEqual(fixture[1]["conclusion"], "failure")
                self.assertEqual(fixture[3]["jobs"][0]["conclusion"], "failure")

    def test_missing_or_unsuccessful_single_required_step_still_refuses(self):
        for boot in (False, True):
            fixture = self.fixture(boot)
            originals = copy.deepcopy(fixture[3]["jobs"][0]["steps"])
            for index, original in enumerate(originals):
                with self.subTest(boot=boot, name=original["name"]):
                    missing = self.fixture(boot)
                    del missing[3]["jobs"][0]["steps"][index]
                    with self.assertRaisesRegex(ValueError, "every required verification step"):
                        self.call(missing)
                    failed = self.fixture(boot)
                    failed[3]["jobs"][0]["steps"][index]["conclusion"] = "failure"
                    with self.assertRaisesRegex(ValueError, "every required verification step"):
                        self.call(failed)
