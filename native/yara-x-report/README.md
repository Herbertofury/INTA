# INTA YARA-X report adapter

Defensive, single-file result interpretation for [INTA #151](https://github.com/Herbertofury/INTA/issues/151).
It does not start a scan or control a machine. It is not yet called by Desktop,
Rescue, Web, Mobile, or the existing sample-tool workflows.

The [pinned YARA-X 1.25.0 CLI](https://github.com/VirusTotal/yara-x/releases/tag/v1.25.0)
can return **exit 0 and the same empty JSON match list** for both a scanned
negative control and a missing target. Only the missing-target run writes a
diagnostic to stderr. An exit-code-only or JSON-only adapter is insufficient.

The caller must verify the engine, bind one stable regular file and approved
rules to the invocation, and record full stdout and stderr separately for:
`yr scan --output-format=json -- RULES FILE`. Match records must refer to the
exact canonical name of that staged file; on Windows use YARA-X's
[pinned canonicalization behavior](https://github.com/VirusTotal/yara-x/blob/ae2d36586f36726d268d634437ec23c701d941f2/cli/src/commands/scan.rs#L1094)
rather than passing a verbatim extended path. Treat unsupported capture modes,
timeouts, and truncated streams as incomplete. For a completed process, any
stderr, failed exit, mismatched version/target, or malformed report stays
unverified. This intentionally also treats warnings as unverified. Raw streams,
paths, input bytes, and rule provenance belong in the restricted case record.
A no-match verdict applies only to the staged input and loaded rules, not the
original device, and a rule match does not establish compromise.

## Verify on the checked-out revision

From the repository root:

```sh
M=native/yara-x-report/Cargo.toml
cargo test --locked --manifest-path "$M"
cargo clippy --locked --manifest-path "$M" --all-targets -- -D warnings
cargo fmt --manifest-path "$M" --check
```

For the engine test, obtain the official archive for your platform from the
release linked above and verify its digest before extracting. The tested Linux
x86-64 archive SHA-256 was
`d41f47bf8f22fd68c70ca4d72c1d26276a81b247b23afb48acc19944ac2a3cd8`;
the extracted `yr` SHA-256 was
`5f50312c9f838956eff6c394fdcc6b684c9f4c50718e8086baccbb79871644f3`.
The Windows x64 archive and executable digests are in the
[existing toolbox pins](../workbench/toolbox/pins.json). Use a new empty temporary
directory; the test intentionally leaves its harmless fixtures for inspection.

```sh
INTA_YR_EXE=/absolute/path/to/verified/yr \
INTA_YR_FIXTURE_DIR="$(mktemp -d)" \
cargo test --locked --offline --manifest-path "$M" --test report -- --ignored
```

On Linux, that test exercises the actual engine with matched and unmatched text,
a missing file (exit 0, empty JSON, non-empty stderr), and an invalid rule
(exit 1). Native Windows execution, orchestration of customer cases and linked
evidence-index receipts are separate gates; none is claimed by this crate.
