"""Keep public release verification independent of the user's GnuPG setup.

Optional INTA_ATTESTATION_FIXTURES is a local directory containing restic/sums
and restic/sig (official release SHA256SUMS and SHA256SUMS.asc), restic/key
(the published restic signing key), rclone/sums (official release SHA256SUMS),
and rclone/verify.go (the key source at the exact rclone deployment pin).
These tests do not make network requests or install either release.
"""

from contextlib import redirect_stdout
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import attestation
import manage


LIVE_INPUT = os.environ.get("INTA_ATTESTATION_FIXTURES")
GPG = shutil.which("gpg")


class PublisherAttestation(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory(prefix="INTA attestation "))
        self.root = Path(temp).resolve() / "toolbox"
        manage.init(self.root)
        self.receipt = self.root / "92 - Manifests, Checksums & Signatures" / "publisher-checks.json"

    def fixture_bytes(self, url):
        if url.endswith("/gpg-key-alex.asc"):
            return (self.fixture_dir / "restic/key").read_bytes()
        name = "restic" if "/restic/restic/" in url else "rclone"
        return (self.fixture_dir / name / ("sig" if url.endswith(".asc") else "sums")).read_bytes()

    def run_attestation(self, exe):
        with (
            patch.object(sys, "argv", ["attestation.py", "--root", str(self.root), "--gpg", exe]),
            patch.object(attestation, "get", side_effect=self.fixture_bytes),
            patch.object(manage, "source", return_value=self.root),
            patch.object(manage, "git", return_value=(self.fixture_dir / "rclone/verify.go").read_bytes()),
            redirect_stdout(io.StringIO()),
        ):
            attestation.main()
        return manage.data(self.receipt)

    @unittest.skipUnless(LIVE_INPUT and GPG, "requires official pinned sums/keys and GnuPG")
    def test_real_agentless_public_release_verification(self):
        self.fixture_dir = Path(LIVE_INPUT).resolve()
        with tempfile.TemporaryDirectory() as user_key_home:
            home = Path(user_key_home)
            sentinel = home / "keep.txt"
            sentinel.write_bytes(b"owner test sentinel")
            with patch.dict(os.environ, {"GNUPGHOME": str(home)}):
                receipts = self.run_attestation(GPG)
            self.assertEqual(list(home.iterdir()), [sentinel])
            self.assertEqual(sentinel.read_bytes(), b"owner test sentinel")
        indexed = {row["id"]: row for row in receipts}
        self.assertEqual(indexed["restic"]["signature"], "verified")
        self.assertEqual(indexed["restic"]["fingerprint"], "CF8F18F2844575973F79D4E191A6868BD3F7A907")
        self.assertIn(indexed["rclone"]["signature"], ("legacy-sha1-insufficient", "unverified"))
        self.assertTrue(all(row["publisherChecksum"] == "matches" for row in receipts))

    def test_uses_only_a_temporary_public_keyring_and_never_imports_keys(self):
        self.fixture_dir = self.root / "authority-fixture"
        for name in ("restic", "rclone"):
            folder = self.fixture_dir / name
            folder.mkdir(parents=True)
            pin = next(p for p in manage.PINS if p["id"] == name)
            (folder / "sums").write_text(f"{pin['assetSha256']}  {pin['asset']}\n", encoding="ascii")
        for name in ("restic/key", "restic/sig", "rclone/verify.go"):
            (self.fixture_dir / name).write_bytes(
                b"-----BEGIN PGP PUBLIC KEY BLOCK-----\nfixture\n-----END PGP PUBLIC KEY BLOCK-----\n"
            )
        operations = []

        def public_only(args, *, cwd, **kwargs):
            self.assertNotIn("--import", args)
            self.assertIn("--no-autostart", args)
            self.assertIn("--no-auto-key-retrieve", args)
            self.assertEqual(args[args.index("--homedir") + 1], ".")
            if "--dearmor" in args:
                operations.append("decode")
                (cwd / "publisher.gpg").write_bytes(b"mock keyring")
                return subprocess.CompletedProcess(args, 0, b"", b"")
            self.assertIn("--no-default-keyring", args)
            self.assertEqual(args[args.index("--keyring") + 1], "./publisher.gpg")
            self.assertEqual((cwd / "publisher.gpg").read_bytes(), b"mock keyring")
            operations.append("verify")
            if "SHA256SUMS.asc" in args:
                fingerprint, alg = "CF8F18F2844575973F79D4E191A6868BD3F7A907", 10
            else:
                fingerprint, alg = "FBF737ECE9F8AB18604BD2AC93935E02FF3B54FA", 2
            status = f"[GNUPG:] VALIDSIG {fingerprint} 2026-11-19 1795087821 0 4 0 1 {alg} 00 {fingerprint}\n"
            return subprocess.CompletedProcess(args, 0, status.encode(), b"")

        with patch.object(attestation.subprocess, "run", side_effect=public_only):
            rows = self.run_attestation("fake-gpg")
        self.assertEqual(operations, ["decode", "verify", "decode", "verify"])
        self.assertEqual([row["signature"] for row in rows], ["verified", "legacy-sha1-insufficient"])
        self.assertEqual(list(self.root.rglob("publisher.gpg")), [])
