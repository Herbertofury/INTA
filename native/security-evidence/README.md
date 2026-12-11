# INTA Security: case-local evidence index

This dependency-free Rust module is a first, separately reviewable slice of
[#151](https://github.com/Herbertofury/INTA/issues/151). It groups known duplicate
findings without discarding run receipts. It does not launch scanners, parse
untrusted tool output, access devices or accounts, or perform remediation.

- Scope the index to one private case. Preserve the original report separately;
  the run receipt references a report digest, exact engine build and the rule
  set actually loaded. A replayed receipt is idempotent. The same receipt ID
  with different contents is a conflict, not an update.
- Group only when an adapter establishes the same original input and the same
  reviewed rule. A hash of identical bytes on a different device or at an
  unrelated source is not proof of the same observation. For re-exported Windows
  records include verified source/device/channel/provider and a canonical event
  identity with timestamp and record content where available; a record number or
  archive filename alone is not sufficient. Do not infer rule equivalence from
  matching titles or engine names. Omit unverified bindings so they remain
  unmerged, not additional confidence.
- A completed, matching-scope run with no findings is **no match in the
  scanned input**, not evidence of a clean device. Partial runs can have
  findings; missing, unreadable, failed and canceled runs remain separate
  in the receipt and never become a negative scan.
- These digests are internal evidence references, not anonymized material.
  Do not export them by default, post case evidence, or treat this index as a
  security score or a public coverage claim.

## Local qualification

```sh
cargo test --locked --offline --manifest-path native/security-evidence/Cargo.toml
```

The fixtures use synthetic digests and verify separate receipts for two
wrappers, copied events, distinct originals, conflicting receipt IDs and
unavailable scopes. No engine or Windows runtime is required or claimed. The
next gate is mapping pinned, authorized engine output from a harmless file and
Windows event fixture into these receipts, verifying provenance and coverage
against the original output before wiring the index into a technician UI.
