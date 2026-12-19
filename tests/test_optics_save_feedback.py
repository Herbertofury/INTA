"""Headless appearance-preference feedback; no Tk or filesystem operations."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, Mock

_SOURCE = Path(__file__).resolve().parents[1] / "media" / "inta_optics_ui.py"


def _choose(text, named_temporary, path, replace):
    klass = next(n for n in ast.parse(text).body
                 if isinstance(n, ast.ClassDef) and n.name == "OpticalHeader")
    method = next(n for n in klass.body
                  if isinstance(n, ast.FunctionDef) and n.name == "choose")
    scope = {"tempfile": SimpleNamespace(NamedTemporaryFile=named_temporary),
             "Path": Mock(return_value=path),
             "os": SimpleNamespace(replace=replace)}
    exec(compile(ast.Module(body=[method], type_ignores=[]), "<mock-optics-choose>", "exec"), scope)
    return scope["choose"]


class AppearanceSaveFeedbackTests(unittest.TestCase):
    def exercise(self, stage):
        header = Mock(impulses=[1])
        header.profile.get.return_value = "Classic"
        temp = MagicMock(name="fake temporary")
        temp.name = "fake-placeholder"
        create = Mock(return_value=temp)
        path = Mock(name="fake path")
        replace = Mock()
        failed_call = {"mkdir": header.settings.parent.mkdir, "temporary": create,
                       "write": temp.write, "close": temp.__exit__,
                       "replace": replace, "cleanup": path.unlink}.get(stage)
        if failed_call is not None:
            failed_call.side_effect = OSError("synthetic private error")
        choose = _choose(self.source_text(), create, path, replace)
        choose(header)
        return header, temp, create, path, replace, choose, failed_call

    @staticmethod
    def source_text():
        return _SOURCE.read_text(encoding="utf-8")

    def test_failure_before_commit_is_session_only_and_explicit_retry_clears_feedback(self):
        for stage in ("mkdir", "temporary", "write", "close", "replace"):
            with self.subTest(stage=stage):
                header, temp, create, path, replace, choose, failure = self.exercise(stage)
                self.assertEqual(header.impulses, [])
                header.queue.assert_called_once_with()
                failure.assert_called_once()
                self.assertEqual(replace.call_count, int(stage == "replace"))
                header.profile_label.configure.assert_called_once_with(text="Appearance\nNot saved")
                if stage in ("mkdir", "temporary"):
                    header.profile.get.assert_not_called()

                failure.side_effect = None
                header.profile_label.configure.reset_mock()
                header.queue.reset_mock()
                replace.reset_mock()
                temp.write.reset_mock()
                choose(header)
                replace.assert_called_once_with(path, header.settings)
                temp.write.assert_called_once_with("Classic\n")
                header.profile_label.configure.assert_called_once_with(text="Appearance")
                header.queue.assert_called_once_with()

    def test_cleanup_error_after_commit_does_not_call_the_preference_unsaved(self):
        header, temp, _, path, replace, _, cleanup = self.exercise("cleanup")
        replace.assert_called_once_with(path, header.settings)
        temp.write.assert_called_once_with("Classic\n")
        cleanup.assert_called_once_with(missing_ok=True)
        header.profile_label.configure.assert_called_once_with(text="Appearance")
        header.queue.assert_called_once_with()

    def test_ordinary_save_keeps_existing_caption_and_refresh(self):
        header, temp, _, path, replace, _, _ = self.exercise(None)
        replace.assert_called_once_with(path, header.settings)
        temp.write.assert_called_once_with("Classic\n")
        header.profile_label.configure.assert_called_once_with(text="Appearance")
        header.queue.assert_called_once_with()
