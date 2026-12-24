"""Prove the local ISO status without opening an ISO or importing Tk."""
import ast
from pathlib import Path, PurePosixPath
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, sentinel


SCRIPT = Path(__file__).resolve().parents[1] / "native/workbench/media/inta-media.py"


class WorkbenchVerification(unittest.TestCase):
    def setUp(self):
        action = ast.parse(SCRIPT.read_text(encoding="utf-8"))
        for name in ("main", "verify"):
            action, = [n for n in action.body if isinstance(n, ast.FunctionDef) and n.name == name]
        code = compile(ast.Module(body=[action], type_ignores=[]), "<verify-status>", "exec")
        self.source = PurePosixPath("/fixture/identity.iso")
        self.run_task = Mock()
        self.expected = Mock(return_value=sentinel.expected_sha)
        self.inspect = Mock()
        picker = SimpleNamespace(askopenfilename=Mock(return_value=str(self.source)))
        context = dict(__builtins__={}, Path=PurePosixPath, filedialog=picker, run=self.run_task,
                       image_digest=self.expected, verify_iso=self.inspect)
        exec(code, context)
        context["verify"]()
        picker.askopenfilename.assert_called_once()
        self.run_task.assert_called_once()
        self.assertEqual(self.run_task.call_args.args[0], "Checking ISO")
        self.check = self.run_task.call_args.args[1]
        self.expected.assert_not_called()
        self.inspect.assert_not_called()

    def test_checksum_and_catalog_match_do_not_claim_a_boot(self):
        for entries in (["Fixture A"], ["Fixture B", "Fixture A"]):
            with self.subTest(entries=entries):
                self.inspect.return_value = {"bootEntries": entries}
                self.assertEqual(
                    self.check(),
                    f"SHA-256 matched. Boot entries found: {', '.join(entries)}. "
                    "This check did not boot the image.",
                )
                self.expected.assert_called_once_with(self.source)
                self.inspect.assert_called_once_with(self.source, sentinel.expected_sha)
                self.expected.reset_mock()
                self.inspect.reset_mock()

    def test_checksum_refusal_remains_an_error(self):
        refusal = ValueError("fixture checksum mismatch")
        self.inspect.side_effect = refusal
        with self.assertRaises(ValueError) as caught:
            self.check()
        self.assertIs(caught.exception, refusal)

    def test_checksum_evidence_refusal_never_inspects_the_image(self):
        refusal = ValueError("fixture has no usable checksum evidence")
        self.expected.side_effect = refusal
        with self.assertRaises(ValueError) as caught:
            self.check()
        self.assertIs(caught.exception, refusal)
        self.expected.assert_called_once_with(self.source)
        self.inspect.assert_not_called()
