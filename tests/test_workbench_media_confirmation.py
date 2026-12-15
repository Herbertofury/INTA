"""Check the Workbench confirmation without importing Tk or starting a worker."""
import ast
from pathlib import Path, PurePosixPath
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, sentinel


SCRIPT = Path(__file__).resolve().parents[1] / "native/workbench/media/inta-media.py"


class WorkbenchConfirmation(unittest.TestCase):
    def test_replacement_requires_explicit_ok(self):
        # Isolate the INTA prompt, not another product's similarly named dialog.
        node = ast.parse(SCRIPT.read_text(encoding="utf-8"))
        for name in ("main", "ventoy", "confirm"):
            node, = [n for n in node.body if isinstance(n, ast.FunctionDef) and n.name == name]
        code = compile(ast.Module(body=[node], type_ignores=[]), "<confirmation>", "exec")
        source, target = "/fixture/sample.iso", "/fixture/destination"
        item = dict(model="Fixture", capacity=2**30, disk="mock", root=target, id="fixture-id")
        for answer in ("default", "cancel", "ok"):
            with self.subTest(answer=answer):
                # Tk defaults to the first button (OK) when the option is absent.
                def ask(title, summary, **options):
                    self.assertIn(item["id"], summary)
                    self.assertIn("sample.iso", summary)
                    selected = options.get("default", "ok") if answer == "default" else answer
                    return selected == "ok"

                prompt, submit = Mock(side_effect=ask), Mock()
                scope = dict(__builtins__={}, Path=PurePosixPath, source=source, target=target,
                             messagebox=SimpleNamespace(askokcancel=prompt), run=submit,
                             copy_to_ventoy=sentinel.operation)
                exec(code, scope)
                scope["confirm"](item)
                prompt.assert_called_once()
                if answer == "ok":
                    submit.assert_called_once()
                    self.assertEqual(submit.call_args.args[1:], (
                        sentinel.operation, PurePosixPath(source), PurePosixPath(target), item["id"]))
                else:
                    submit.assert_not_called()
                self.assertEqual(prompt.call_args.kwargs.get("default"), "cancel")
