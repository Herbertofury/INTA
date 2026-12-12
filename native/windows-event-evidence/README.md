# Windows Event Log metadata

This Rust library reads **one already collected event XML record** for the
private investigation workflow in [INTA #151](https://github.com/Herbertofury/INTA/issues/151).
It is not an event collector, an EVTX decoder, a report exporter, or a detector.
No Windows process, account, service, or log is queried by this crate.

The source shape is Microsoft's
[Windows event schema](https://learn.microsoft.com/en-us/windows/win32/wes/eventschema-schema)
and its [System properties](https://learn.microsoft.com/en-us/windows/win32/wes/eventschema-systempropertiestype-complextype).
The caller converts a correctly decoded Windows XML string to UTF-8. The adapter
requires the Microsoft namespace and exactly one value for each required System
field and returns channel, provider name and/or GUID, event ID and optional
qualifiers, channel record number, and an exact UTC instant. XML record size is
bounded explicitly; ambiguous, missing or invalid identity metadata is refused,
not classified as a clean event. It does not return Computer, Security, EventData,
UserData or RenderingInfo. Raw records belong in the restricted case.

**Do not deduplicate solely by record number or by this structure.** The
collector must bind records to a verified case and source device, define an
appropriate log-instance boundary, and establish the underlying byte/content
fingerprint before grouping observations. The XML does not establish its own
provenance. An unknown or incomplete value is not permission to join cases or
infer that the raw record had no sensitive material.

From the repository root:

```sh
M=native/windows-event-evidence/Cargo.toml
cargo test --locked --manifest-path "$M"
cargo test --locked --release --manifest-path "$M"
cargo clippy --locked --manifest-path "$M" --all-targets -- -D warnings
cargo fmt --manifest-path "$M" --check
```

The suite exercises synthetic schema-shaped exports, including namespace and
System-vs-payload separation, distinct events with the same record number,
timestamp precision, and report data minimization. Windows collection,
cross-export provenance and case-index integration are separate acceptance gates.
