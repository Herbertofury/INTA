"""Exercise the actual executable with an existing, independently verified ExifTool."""
import base64
import hashlib
import json
import os
from pathlib import Path
import stat
import struct
import subprocess
import sys
import time
import tempfile
import unittest
import zlib

BINARY, EXIFTOOL, PIN = (Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3])
LIBRARY = [str(Path(sys.argv[4]).resolve())] if len(sys.argv) > 4 else []
sys.argv[1:] = []
# Authored 16x16 solid-color fixture; no external source media.
JPEG = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIs"
    "IxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAA"
    "AAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAk"
    "M2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKT"
    "lJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QA"
    "HwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdh"
    "cRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hp"
    "anN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk"
    "5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDgaKKK+hPnz//Z")

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def png():
    def chunk(tag, payload):
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))
    header = struct.pack(">IIBBBBB", 3, 2, 8, 2, 0, 0, 0)
    row = b"\x00\xff\x30\x20" + b"\xff\x30\x20" * 2
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(row * 2)) + chunk(b"IEND", b"")

class QualifiedBackend(unittest.TestCase):
    def setUp(self):
        self.temp = self.enterContext(tempfile.TemporaryDirectory(prefix="inta-case-proof-"))
        self.root = Path(self.temp) / "case Uǌicode name"
        self.root.mkdir()

    def action(self, target, pin=PIN, **kwargs):
        return subprocess.run([BINARY, "read-image", self.root, target, EXIFTOOL, pin, *LIBRARY],
                              capture_output=True, timeout=14, **kwargs)

    def ensure_refused(self, target, pin=PIN):
        attempt = self.action(target, pin)
        self.assertEqual(attempt.returncode, 2, attempt.stderr)
        self.assertEqual(attempt.stdout, b"")
        self.assertNotIn(os.fsencode(self.root), attempt.stderr)

    def test_png_with_arg_like_filename_and_wrong_extension(self):
        target = self.root / "-config=.opaque"
        target.write_bytes(png())
        attempt = self.action(target.name, check=True)
        data = json.loads(attempt.stdout)
        self.assertEqual(data["imageType"], "PNG")
        self.assertIn({"copy": None, "group": "PNG", "tag": "ImageWidth", "value": 3}, data["tags"])

    def test_long_unicode_jpeg_duplicates_and_privacy(self):
        folder = self.root / (("h" * 95) + " 長い one") / (("g" * 135) + " 🦊 two")
        folder.mkdir(parents=True)
        image = folder / "example-owner-name 🎨.jpg"
        image.write_bytes(JPEG)
        real_env = {"PATH": "/usr/bin:/bin", "LC_ALL": "C", **({"PERL5LIB": LIBRARY[0]} if LIBRARY else {})}
        self.assertEqual(digest(EXIFTOOL), PIN)
        subprocess.run([EXIFTOOL, "-config", "", "-overwrite_original", "-n",
                        "-EXIF:Orientation=1", "-XMP-tiff:Orientation=6", "-Artist=PRIVATE_OWNER_42",
                        "-GPSLatitude=42.13", "-GPSLatitudeRef=N", "-GPSLongitude=108.46",
                        "-GPSLongitudeRef=W", "-SerialNumber=PRIVATE_SERIAL_73", image],
                       env=real_env, capture_output=True, check=True, timeout=10)
        raw = subprocess.run([EXIFTOOL, "-config", "", "-j", "-n", "-Artist", "-GPSLatitude",
                              "-GPSLongitude", "-SerialNumber", image],
                             env=real_env, capture_output=True, check=True, timeout=10)
        raw = json.loads(raw.stdout)[0]
        self.assertEqual((raw["Artist"], raw["GPSLatitude"], raw["GPSLongitude"], raw["SerialNumber"]),
                         ("PRIVATE_OWNER_42", 42.13, -108.46, "PRIVATE_SERIAL_73"))
        prior_hash = digest(image)
        os.utime(image, ns=(1600000000000000000, image.stat().st_mtime_ns))
        prior_stat = image.stat()
        config = self.root / ".ExifTool_config"
        config.write_text('die "AMBIENT_CONFIG_RAN";\n', encoding="utf-8")
        ambient = {**os.environ, "HOME": str(self.root), "EXIFTOOL_HOME": str(self.root),
                   "PERL5LIB": "/must/not/reach/child", "PERL5OPT": "-MTHIS_SHOULD_NOT_RUN"}
        attempt = self.action(image.relative_to(self.root), env=ambient, cwd=self.root, check=True)
        after = image.stat()
        self.assertEqual((prior_stat.st_atime_ns, prior_stat.st_mtime_ns, prior_stat.st_ctime_ns, prior_stat.st_mode),
                         (after.st_atime_ns, after.st_mtime_ns, after.st_ctime_ns, after.st_mode))
        self.assertEqual(digest(image), prior_hash)
        self.assertEqual(attempt.stderr, b"")
        data = json.loads(attempt.stdout)
        self.assertEqual(data["imageType"], "JPEG")
        self.assertEqual(len(os.fsencode(image)) > 260, True)
        self.assertEqual([r for r in data["tags"] if r["tag"] == "Orientation"],
                         [{"copy": None, "group": "IFD0", "tag": "Orientation", "value": 1},
                          {"copy": 1, "group": "XMP-tiff", "tag": "Orientation", "value": 6}])
        for secret in ("example-owner-name", "Uǌicode", "SourceFile", "PRIVATE_OWNER_42", "PRIVATE_SERIAL_73",
                       "42.13", "108.46", "GPS", "ExifTool_config"):
            self.assertNotIn(secret, attempt.stdout.decode())

    def test_refuses_escape_links_fifo_wrong_pin_and_oversize(self):
        outside = self.root.parent / "outside.png"
        outside.write_bytes(png())
        local = self.root / "local.png"
        local.write_bytes(png())
        (self.root / "dir-link").symlink_to(outside.parent, target_is_directory=True)
        (self.root / "file-link.png").symlink_to(outside)
        (self.root / "hard-link.png").hardlink_to(outside)
        os.mkfifo(self.root / "fifo")
        with (self.root / "huge.png").open("wb") as too_big:
            too_big.write(png())
            too_big.truncate(16 * 1024 * 1024 + 1)
        (self.root / "disguised.png").write_text("not an image")
        (self.root / "truncated.png").write_bytes(png()[:10])
        for target in (outside, "../outside.png", "dir-link/outside.png", "file-link.png",
                       "hard-link.png", "fifo", "huge.png", "disguised.png", "truncated.png"):
            with self.subTest(target=target):
                self.ensure_refused(target)
        self.ensure_refused(local.name, "0" * 64)
        self.assertTrue(stat.S_ISFIFO((self.root / "fifo").stat().st_mode))

    def test_linux_cli_anything_accepts_only_the_native_projection(self):
        wrapper = Path(__file__).resolve().parents[3] / "scripts/cli-anything-inta.py"
        image = self.root / "-private µ name"
        image.write_bytes(png())
        before = image.stat()
        command = [sys.executable, "-B", wrapper, "forensics-image-structure",
                   "--adapter-binary", BINARY, "--adapter-sha256", digest(BINARY),
                   "--exiftool-binary", EXIFTOOL, "--exiftool-sha256", PIN,
                   "--case-dir", self.root, "--file=./" + image.name]
        if LIBRARY:
            command += ["--perl-library", *LIBRARY]
        output = subprocess.run(command, capture_output=True, timeout=30, check=True)
        native = json.loads(self.action(image.name, check=True).stdout)
        self.assertEqual(json.loads(output.stdout), dict(operation="forensics-image-structure",
                         status="ready", readOnly=True, **native))
        self.assertEqual(output.stderr, b"")
        self.assertNotIn(b"private", output.stdout)
        stat_key = lambda s: (s.st_atime_ns, s.st_mtime_ns, s.st_ctime_ns, s.st_mode)
        self.assertEqual(stat_key(image.stat()), stat_key(before))
        self.assertEqual(image.read_bytes(), png())
        (self.root / "linked").symlink_to(image)
        for suffix in (["--adapter-sha256", "0" * 64], ["--file=../outside"], ["--file=linked"],
                       ["--file=" + str(image)], ["--work-dir", self.root]):
            refused = subprocess.run(command + suffix, capture_output=True, timeout=30)
            self.assertEqual((refused.returncode, refused.stderr), (2, b""))
            self.assertEqual(json.loads(refused.stdout), dict(operation="forensics-image-structure", status="refused"))

    def test_valid_backend_json_with_stderr_never_creates_a_report(self):
        image = self.root / "sample.png"
        image.write_bytes(png())
        script = self.root.parent / "exiftool"
        valid = [{"SourceFile": "-", "File:FileType": "PNG",
                   "PNG:ImageWidth": 3, "PNG:ImageHeight": 2}]
        for diagnostic in ("", "private backend warning", "private stderr flood" * 8192):
            with self.subTest(diagnostic_size=len(diagnostic)):
                script.write_text(
                    "#!/usr/bin/python3\nimport sys\nsys.stdin.buffer.read()\n"
                    + f"print({json.dumps(valid)!r})\n"
                    + (f"sys.stderr.write('private stderr flood' * 8192)\n"
                       if len(diagnostic) > 1024
                       else f"sys.stderr.write({diagnostic!r})\n"),
                    encoding="utf-8",
                )
                script.chmod(0o700)
                result = subprocess.run(
                    [BINARY, "read-image", self.root, image.name, script, digest(script)],
                    capture_output=True,
                    timeout=14,
                )
                if diagnostic:
                    self.assertEqual((result.returncode, result.stdout), (2, b""))
                    self.assertNotIn(b"private", result.stderr)
                else:
                    self.assertEqual((result.returncode, result.stderr), (0, b""))
                    self.assertEqual(json.loads(result.stdout)["imageType"], "PNG")
                self.assertEqual(image.read_bytes(), png())

    def test_synthetic_child_overflow_and_timeout_emit_no_partial_report(self):
        image = self.root / "sample.png"
        image.write_bytes(png())
        script = self.root.parent / "exiftool"
        for body, bound in [
            ("sys.stdout.write('private sentinel' * 2048)", (0, 3)),
            ("time.sleep(30)", (9.0, 13.0)),
        ]:
            with self.subTest(body=body):
                script.write_text("#!/usr/bin/python3\nimport sys,time\nsys.stdin.buffer.read()\n" + body + "\n",
                                  encoding="utf-8")
                script.chmod(0o700)
                started = time.monotonic()
                result = subprocess.run([BINARY, "read-image", self.root, image.name, script, digest(script)],
                                        capture_output=True, timeout=14)
                elapsed = time.monotonic() - started
                self.assertGreaterEqual(elapsed, bound[0])
                self.assertLess(elapsed, bound[1])
                self.assertEqual((result.returncode, result.stdout), (2, b""))
                self.assertNotIn(b"private sentinel", result.stderr)

if __name__ == "__main__":
    unittest.main(verbosity=2)
