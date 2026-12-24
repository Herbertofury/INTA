"""First-use Xfce policy with no display, real wallpaper or live settings."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "live/includes.chroot/usr/local/bin/inta-desktop-appearance"
# Only simulate the packaged image's readability. The marker check uses the temporary home.
READABLE = """test() {
    if [ "$1" = -r ]; then
        [ "$2" = /usr/share/backgrounds/inta/obsidian-field.svg ] && [ "$IMAGE" = yes ]
    else
        command test "$@"
    fi
}
"""


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux Xfce first-use script")
class DesktopAppearance(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        # No inherited PATH: only awk is real. Record requests without changing any backdrop.
        (self.home / "awk").symlink_to(shutil.which("awk"))
        for name, body in {
            "xrandr": 'echo monitor >&2; echo "Fixture-1 connected"',
            "xfconf-query": """case "$2" in
                xsettings) [ "$THEME" != unavailable ] || exit 1; echo "$THEME";;
                xfce4-desktop) echo "backdrop $4";;
                *) exit 2;;
            esac""",
            "mkdir": "echo directory",
            "touch": "echo marker",
        }.items():
            path = self.home / name
            path.write_text("#!/bin/sh\n" + body + "\n", encoding="utf-8")
            path.chmod(0o700)

    def first_use(self, theme="Adwaita", image="yes", **overrides):
        env = {"HOME": str(self.home), "PATH": str(self.home), "THEME": theme, "IMAGE": image, **overrides}
        run = subprocess.run(["/bin/sh"], text=True, input=READABLE + SCRIPT.read_text(encoding="utf-8"),
                             cwd=self.home, env=env, capture_output=True, check=True, timeout=5)
        return run.stdout.splitlines(), run.stderr.splitlines()

    def test_contrast_leaves_first_use_available_until_the_preference_changes(self):
        for options in ({"theme": "HighContrast"}, {"theme": "High-Contrast"}, {"theme": "HIGHCONTRAST"},
                        {"GTK_THEME": "HighContrast:dark", "theme": "unavailable"},
                        {"GTK_THEME": "high-contrast", "INTA_HIGH_CONTRAST": "0"},
                        {"INTA_HIGH_CONTRAST": "1", "theme": "malformed"}):
            with self.subTest(options=options):
                self.assertEqual(self.first_use(**options), ([], []))
        ordinary = (["backdrop /backdrop/screen0/monitorFixture-1/workspace0/last-image",
                     "directory", "marker"], ["monitor"])
        for theme in ("Adwaita", "unavailable", "malformed"):
            self.assertEqual(self.first_use(theme), ordinary)

    def test_missing_image_and_already_customized_account_do_nothing(self):
        self.assertEqual(self.first_use(image="no"), ([], []))
        marker = self.home / ".config/INTA/xfce-backdrop-v1"
        marker.parent.mkdir(parents=True)
        marker.write_bytes(b"existing first-use state")
        self.assertEqual(self.first_use(), ([], []))
        self.assertEqual(marker.read_bytes(), b"existing first-use state")
