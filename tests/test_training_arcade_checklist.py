"""Prove the arcade QA helper catches checklist changes from either game."""

from pathlib import Path
from runpy import run_path
import unittest


HELPER = Path(__file__).resolve().parents[1] / "scripts" / "check-training-arcade.py"


class Locator:
    def __init__(self, page, label):
        self.page, self.label = page, label

    @property
    def first(self):
        return self

    def get_by_role(self, _, *, name):
        return Locator(self.page, name)

    def click(self):
        if 'data-dc-action="act"' in self.label:
            self.page.mutate("defense")
        elif 'data-move="deal"' in self.label:
            self.page.mutate("packet")

    def count(self):
        return 2 if "faction" in self.label or "route" in self.label else 3

    def inner_text(self):
        assert self.label == "#progress-count"
        return f"{len(self.page.checked)} of 9"

    def evaluate_all(self, expression):
        assert self.label == ".mission-check input[data-check-index]:checked"
        assert "input.dataset.checkJob, input.dataset.checkIndex" in expression
        return [["fixture-job", str(i)] for i in self.page.checked]

    def wait_for(self):
        pass

    def is_visible(self):
        return True


class Page:
    def __init__(self, scenario):
        self.scenario, self.checked = scenario, [2]

    def mutate(self, stage):
        if self.scenario == stage + "-increment":
            self.checked.append(3)
        elif self.scenario == stage + "-same-count":
            self.checked[:] = [3]

    def goto(self, url):
        assert url.startswith("file:///") and url.endswith("#checklist")

    def get_by_role(self, _, *, name, exact):
        return Locator(self, name)

    def locator(self, selector):
        return Locator(self, selector)

    def screenshot(self, *, path):
        assert path.suffix == ".png"  # Inert; no image written.

    def reload(self):
        pass

    def set_viewport_size(self, viewport):
        pass

    def evaluate(self, expression):
        return True


class TrainingArcadeChecklistTest(unittest.TestCase):
    def check_arcade(self, scenario):
        helper = run_path(str(HELPER))["check_training_arcade"]
        page = Page(scenario)
        helper(page, Path("/fixture/index.html"), Path("/fixture"))
        return page

    def test_clean_games_leave_seeded_checklist_untouched(self):
        self.assertEqual(self.check_arcade("clean").checked, [2])

    def test_defense_circuit_cannot_add_a_check(self):
        with self.assertRaisesRegex(AssertionError, "^Defense Circuit changed checklist progress$"):
            self.check_arcade("defense-increment")

    def test_defense_circuit_cannot_swap_a_checked_step(self):
        with self.assertRaisesRegex(AssertionError, "^Defense Circuit changed checklist progress$"):
            self.check_arcade("defense-same-count")

    def test_packet_duel_cannot_add_a_check(self):
        with self.assertRaises(AssertionError):
            self.check_arcade("packet-increment")

    def test_packet_duel_cannot_swap_a_checked_step(self):
        with self.assertRaisesRegex(AssertionError, "^Packet Duel changed checklist progress$"):
            self.check_arcade("packet-same-count")
