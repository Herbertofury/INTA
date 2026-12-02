"""Read-only input validation for the inspected retail Petz 5 release."""

import hashlib


SHA256 = "908052f1321f70533e1369c748c92462da24089af6b1fd97939a2b2caa6872ab"


def verify_executable(executable):
    if hashlib.sha256(executable.read_bytes()).hexdigest() != SHA256:
        raise SystemExit("Expected the inspected retail Petz 5 v5.00.01 executable.")
