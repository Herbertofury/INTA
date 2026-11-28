#!/usr/bin/env python3
"""Read-only CLI boundary; live Windows verification is hosted-runner only."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

NAMES = ("Domain", "Private", "Public")
FLAG = "--firewall-active-profiles"
REVIEW = "--firewall-review"
HERE = Path(__file__).resolve().parent
EVIDENCE = {"observed", "not-configured", "unsupported", "unavailable", "denied", "timed-out", "invalid", "stale"}


class Failure(Exception):
    """Fixed human-facing assertion, never a raw OS or provider error."""


def require(ok, reason):
    if not ok:
        raise Failure(reason)


@contextmanager
def stage(code):
    try:
        yield
    except Failure as err:
        raise Failure(f"[{code}] {err}") from None
    except subprocess.TimeoutExpired:
        raise Failure(f"[{code}] Timed out.") from None
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError):
        # Never include exception strings, commands, provider streams or OS paths.
        raise Failure(f"[{code}] Could not read a bounded, valid observation.") from None


def windows_paths(env):
    # os.environ canonicalizes Windows keys. Its copy is a plain dict.
    system_root, local_app_data = Path(env["SYSTEMROOT"]), Path(env["LOCALAPPDATA"])
    require(system_root.is_absolute() and local_app_data.is_absolute(), "Runner paths must be absolute.")
    return (system_root / "System32/WindowsPowerShell/v1.0/powershell.exe", local_app_data / "INTA/agent")


def report(text):
    doc = json.loads(text)
    require(type(doc) is dict and set(doc) == {"schema", "readOnly", "source", "sampledAtUtc", "profiles"},
            "Unexpected diagnostic fields.")
    require(type(doc["schema"]) is int and doc["schema"] == 1 and doc["readOnly"] is True
            and doc["source"] == "windows-firewall-active-store", "Invalid diagnostic source or schema.")
    rows = doc["profiles"]
    require(type(rows) is list and len(rows) == 3, "Expected the three fixed firewall profiles.")
    for name, row in zip(NAMES, rows):
        require(type(row) is dict and set(row) == {"profile", "enabled", "evidence"} and row["profile"] == name,
                "Unexpected profile name or fields.")
        require(type(row["evidence"]) is str and row["evidence"] in EVIDENCE
                and (type(row["enabled"]) is bool if row["evidence"] == "observed" else row["enabled"] is None),
                "Unknown evidence must not become a boolean firewall state.")
    if doc["sampledAtUtc"] is not None:
        moment = datetime.fromisoformat(doc["sampledAtUtc"])
        age = (datetime.now(timezone.utc) - moment).total_seconds()
        require(moment.utcoffset().total_seconds() == 0 and 0 <= age < 60,
                "Observation timestamp is not fresh UTC.")
        require(all(row["evidence"] in {"observed", "not-configured"} for row in rows),
                "An invalid observation cannot carry a timestamp.")
    else:
        require(not any(row["evidence"] in {"observed", "not-configured"} for row in rows),
                "Profile observations must carry a timestamp.")
    return rows


def review_report(text, expected):
    doc = json.loads(text)
    require(set(doc) == {"schema", "readOnly", "source", "policySource", "sampledAtUtc",
                         "remediationAvailable", "profiles"}
            and doc["policySource"] == ("local-invocation" if expected else "none")
            and doc["remediationAvailable"] is False, "Unexpected firewall review contract.")
    rows = []
    for row in doc["profiles"]:
        require(set(row) == {"profile", "observedEnabled", "expectedEnabled", "verdict", "evidence"},
                "Unexpected review fields.")
        desired = expected.get(row["profile"])
        observed = row["observedEnabled"]
        verdict = ("needs-review" if observed is None else "observed" if desired is None
                   else "matches-expectation" if observed is desired else "differs-from-expectation")
        require(row["expectedEnabled"] is desired and row["verdict"] == verdict,
                "Firewall review did not keep explicit expectations and evidence separate.")
        rows.append(dict(profile=row["profile"], enabled=observed, evidence=row["evidence"]))
    raw = {k: doc[k] for k in ("schema", "readOnly", "source", "sampledAtUtc")}
    return report(json.dumps(dict(raw, profiles=rows)))


def compare(rows, before, after):
    require(before == after, "Active, persistent, or COM profile state changed during the check.")
    require(type(before) is list and len(before) == 3, "Incomplete independent fixture.")
    effective = comparable = 0
    for name, got, fixture in zip(NAMES, rows, before):
        require(type(fixture) is dict and set(fixture) == {"profile", "active", "local", "com"}
                and fixture["profile"] == name, "Unexpected independent fixture fields.")
        active, local, com = (fixture[k] for k in ("active", "local", "com"))
        require((active is None or type(active) is bool) and (local is None or type(local) is bool)
                and type(com) is bool, "Unexpected independent fixture types.")
        if active is not None:
            effective += 1
            require(got["enabled"] is active,
                    f"CLI disagrees with stable effective state ({name}: {got['evidence']}).")
        else:
            require(got["enabled"] is None, "CLI inferred a boolean from unresolved reference evidence.")
        if active is not None and active is local:
            comparable += 1
            require(got["enabled"] is com, "CLI disagrees with COM where effective and local stores agree.")
    require(effective > 0, "Hosted fixture resolved no effective boolean; it cannot qualify the provider.")
    return effective, comparable


def invoke(command, env, path):
    return subprocess.run(command, cwd=path, env=env, capture_output=True, timeout=20)


def store_snapshot(directory):
    if not directory.exists():
        return None
    # Only the disposable runner's known INTA store; no paths or hashes leave this proof.
    return {
        str(p.relative_to(directory)): hashlib.sha256(p.read_bytes()).digest() if p.is_file() else None
        for p in directory.rglob("*")
    }


def run_proof(dll):
    windows = os.name == "nt"
    require(windows or sys.platform == "linux", "Proof supports the two CI runner platforms only.")
    env = os.environ.copy()
    env["DOTNET_EnableDiagnostics"] = "0"
    with tempfile.TemporaryDirectory(prefix="inta-firewall-proof-") as scratch:
        root = Path(scratch)
        home, work, data = (root / name for name in ("home", "work", "data"))
        for path in (home, work, data):
            path.mkdir()
        env.update(HOME=str(home), XDG_DATA_HOME=str(data))
        if windows:
            with stage("WIN-ENV"):
                require(env.get("GITHUB_ACTIONS") == "true" and env.get("RUNNER_ENVIRONMENT") == "github-hosted",
                        "Windows live verification requires a disposable GitHub-hosted runner.")
                ps, store = windows_paths(env)
                official = [str(ps), "-NoLogo", "-NoProfile", "-NonInteractive", "-File",
                            str(HERE / "firewall-reference.ps1")]

            def reference():
                read = invoke(official, env, work)
                require(read.returncode == 0 and not read.stderr and len(read.stdout) < 1024,
                        "Windows independent firewall reference unavailable.")
                return json.loads(read.stdout)

            with stage("WIN-REFERENCE-BEFORE"):
                before = reference()
            with stage("WIN-STORE-BEFORE"):
                before_store = store_snapshot(store)
        else:
            guard = root / "no-firewall-sockets.so"
            built = subprocess.run(["cc", "-shared", "-fPIC", "-o", str(guard),
                                    str(HERE / "no-firewall-sockets.c"), "-ldl"],
                                   capture_output=True, timeout=20)
            require(built.returncode == 0, "Could not build Linux socket guard.")
            env["LD_PRELOAD"] = str(guard)

        with stage("CLI-READ"):
            valid = invoke(["dotnet", str(dll), FLAG], env, work)
            require(valid.returncode == 0 and not valid.stderr and len(valid.stdout) < 1024,
                    "The local diagnostic failed or emitted unexpected data.")
            rows = report(valid.stdout)
        with stage("CLI-ARGUMENT"):
            wrong = invoke(["dotnet", str(dll), FLAG, "fixture-invalid-option"], env, work)
            require(wrong.returncode == 2 and wrong.stdout == b""
                    and wrong.stderr.strip() == b"Usage: inta-agent --firewall-active-profiles",
                    "Extra arguments must be rejected without launching the agent.")
        with stage("CLI-REVIEW"):
            reviews = []
            for args, expected in (([], {}), (["Private=disabled", "Public=enabled"], {"Private": False, "Public": True})):
                result = invoke(["dotnet", str(dll), REVIEW, *args], env, work)
                require(result.returncode == 0 and not result.stderr and len(result.stdout) < 2048,
                        "The local review failed or emitted unexpected data.")
                reviews.append(review_report(result.stdout, expected))
            refused = invoke(["dotnet", str(dll), REVIEW, "Domain=enabled", "Domain=disabled"], env, work)
            require(refused.returncode == 2 and not refused.stdout
                    and refused.stderr.startswith(b"Usage: inta-agent --firewall-review"),
                    "Ambiguous local policy must be rejected.")
        with stage("CLI-DATA"):
            require(all(not any(p.iterdir()) for p in (home, work, data)), "Diagnostic created local data.")
        if windows:
            with stage("WIN-REFERENCE-AFTER"):
                after = reference()
            with stage("WIN-COMPARE"):
                effective, comparable = compare(rows, before, after)
                for review in reviews:
                    require(compare(review, before, after) == (effective, comparable),
                            "Review and raw observation disagree with the independent reference.")
            with stage("WIN-STORE-AFTER"):
                require(before_store == store_snapshot(store), "Local Agent state changed during the diagnostic.")
            print(f"PASS: {effective}/3 effective booleans and {comparable}/3 qualified COM comparisons; "
                  "raw and review CLI agree; profile states and Local Agent data unchanged.")
        else:
            require(all(row["enabled"] is None and row["evidence"] == "unsupported" for batch in (rows, *reviews) for row in batch),
                    "Linux must not claim a native profile observation.")
            print("PASS: Linux raw/review CLI unsupported, ambiguous arguments refused; no socket/listener or agent data.")


class ContractTests(unittest.TestCase):
    def setUp(self):
        self.ref = [dict(profile=n, active=b, local=b, com=b) for n, b in zip(NAMES, (True, True, False))]
        self.rows = [dict(profile=r["profile"], enabled=r["active"], evidence="observed") for r in self.ref]

    def test_windows_environment_copy_uses_uppercase_keys(self):
        root = Path(HERE.anchor)
        env = {"SYSTEMROOT": str(root / "synthetic-os"), "LOCALAPPDATA": str(root / "synthetic-appdata")}
        self.assertNotIn("SystemRoot", env)
        shell, store = windows_paths(env)
        self.assertEqual(shell, root / "synthetic-os/System32/WindowsPowerShell/v1.0/powershell.exe")
        self.assertEqual(store, root / "synthetic-appdata/INTA/agent")

    def test_stage_does_not_disclose_raw_errors_or_arguments(self):
        for error, message in (
            (OSError("synthetic-private-path"), "Could not read a bounded, valid observation."),
            (subprocess.TimeoutExpired("synthetic-private-command", 20), "Timed out."),
        ):
            with self.assertRaises(Failure) as result:
                with stage("WIN-REFERENCE-BEFORE"):
                    raise error
            self.assertEqual(str(result.exception), "[WIN-REFERENCE-BEFORE] " + message)

    def test_three_independent_comparisons(self):
        self.assertEqual(compare(self.rows, self.ref, self.ref), (3, 3))

    def test_group_policy_and_unknown_not_force_matched_with_com(self):
        self.ref[0].update(local=False, com=False)
        self.ref[1].update(active=None)
        self.rows[1].update(enabled=None, evidence="not-configured")
        self.assertEqual(compare(self.rows, self.ref, self.ref), (2, 1))

    def test_mismatch_wrong_type_and_provider_changes_fail(self):
        changed = copy.deepcopy(self.ref)
        changed[0]["active"] = False
        with self.assertRaises(Failure):
            compare(self.rows, self.ref, changed)
        self.rows[0]["enabled"] = False
        with self.assertRaises(Failure):
            compare(self.rows, self.ref, self.ref)
        self.rows[0]["enabled"] = True
        self.ref[1]["com"] = False
        with self.assertRaises(Failure):
            compare(self.rows, self.ref, self.ref)
        self.ref[1]["com"] = 1
        with self.assertRaises(Failure):
            compare(self.rows, self.ref, self.ref)

    def test_report_does_not_admit_excess_fields_or_expired_state(self):
        doc = dict(schema=1, readOnly=True, source="windows-firewall-active-store",
                   sampledAtUtc=(datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat(),
                   profiles=self.rows)
        self.assertEqual(report(json.dumps(doc)), self.rows)
        doc["profiles"][0]["machineName"] = "synthetic-private"
        with self.assertRaises(Failure):
            report(json.dumps(doc))
        del doc["profiles"][0]["machineName"]
        doc["sampledAtUtc"] = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
        with self.assertRaises(Failure):
            report(json.dumps(doc))

    def test_report_rejects_ambiguous_profile_states(self):
        doc = dict(schema=1, readOnly=True, source="windows-firewall-active-store",
                   sampledAtUtc=(datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat(),
                   profiles=self.rows)
        for case in ("wrong order", "duplicate profile", "numeric boolean", "unknown enabled", "undated observed"):
            with self.subTest(case=case):
                item = copy.deepcopy(doc)
                if case == "wrong order":
                    item["profiles"].reverse()
                elif case == "duplicate profile":
                    item["profiles"][1]["profile"] = NAMES[0]
                elif case == "numeric boolean":
                    item["profiles"][0]["enabled"] = 1
                elif case == "unknown enabled":
                    item["profiles"][0]["evidence"] = "not-configured"
                else:
                    item["sampledAtUtc"] = None
                with self.assertRaises(Failure):
                    report(json.dumps(item))

    def test_no_concrete_effective_state_cannot_qualify(self):
        for ref, row in zip(self.ref, self.rows):
            ref["active"], row["enabled"] = None, None
        with self.assertRaises(Failure):
            compare(self.rows, self.ref, self.ref)


if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    elif len(sys.argv) == 2:
        try:
            run_proof(Path(sys.argv[1]).resolve(strict=True))
        except Failure as err:
            print(str(err), file=sys.stderr)
            sys.exit(1)
        except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError):
            print("Firewall proof could not read a bounded, valid observation.", file=sys.stderr)
            sys.exit(1)
    else:
        sys.exit("Pass the exact built Local Agent DLL, or --self-test.")
