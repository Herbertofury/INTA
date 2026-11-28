# INTA Forensics: shareable image structure

**Local Linux host candidate, not a catalog recommendation or an INTA Rescue release.**
One explicit operator action reads a case-local JPEG or PNG and emits an allowlisted
JSON report: image type, dimensions and limited numeric image-structure tags.
The same orientation found in different metadata groups is reported separately.
No source path, original name, author, serial, GPS, comments, camera timestamps,
raw backend stdout/stderr, file fingerprint, or original bytes appear in the report.
This does not scrub or validate the original image, prove chain of custody, or
provide an evidentiary copy. Review disclosure scope before sharing any report.

Use an already trusted, locally verified ExifTool installation. In a separately
verified extracted Debian package, choose the exact executable and its adjacent
package library directory explicitly. A binary SHA-256 is mandatory. This pins
the executable bytes, not the surrounding package, Perl runtime or library
directories; keep the complete verified backend in an operator-controlled
directory and outside the case. Do not run an unreviewed backend based on a
matching self-supplied digest. The app does not fetch or install any component.

```sh
cargo build --locked --release --manifest-path native/forensics/Cargo.toml
native/forensics/target/release/inta-forensics read-image \
  /absolute/case 'intake/photo.jpg' \
  /absolute/verified/usr/bin/exiftool APPROVED_EXECUTABLE_SHA256 \
  /absolute/verified/usr/share/perl5
```

The final library argument is optional for an already installed distribution
backend. Case file names are never passed to ExifTool. The adapter opens exactly
one selected file by handle under its case directory, rejecting traversal,
links (including multi-link files), nested mounts and non-regular files. Linux
5.6+ `openat2`, normal `/proc/self/fd` support, and permission to use `O_NOATIME` on the case copy are
required; unavailable checks cause a refusal, not a fallback. Work on a
technician-owned case copy with no concurrent edits. The spawned tool receives
the bounded (16 MiB) snapshot on stdin, fixed read-only arguments including
`-config ""`, a cleared environment, and no user-supplied switches. A 10-second
deadline, 16 KiB output cap and strict JSON admission apply. A failure never
emits partial report bytes.

Use a patched, reviewed package and ordinary least-privilege access; this
adapter is not a process sandbox for untrusted-code execution or a reason to
open suspicious media on a production machine. Real qualification was against
[Debian trixie ExifTool 13.25](https://packages.debian.org/trixie/libimage-exiftool-perl)
on a Linux host, not a booted Rescue image or Windows. The upstream
[ExifTool 13.64 implementation and CLI reference](https://github.com/exiftool/exiftool/blob/13.64/exiftool)
documents the argument and duplicate tag behavior; referring to that source does
not verify its Windows archive. No Desktop, Mobile, Site or agent integration
is offered by this candidate.

## Verify

```sh
cargo test --locked --manifest-path native/forensics/Cargo.toml
python3 native/forensics/tests/qualified_backend.py \
  native/forensics/target/release/inta-forensics \
  /absolute/verified/usr/bin/exiftool APPROVED_EXECUTABLE_SHA256 \
  /absolute/verified/usr/share/perl5
```

The entrypoint test creates only synthetic local files. Its fixture setup uses
the verified backend to write known owner/location/duplicate orientation tags
before testing that the read operation leaves the source unchanged and its
report excludes those sensitive fields. Separate synthetic child tests check
timeout and oversize refusal, not ExifTool provenance.

Before working with real evidence, keep an unchanged original separately and
verify the fixture workflow on the actual Linux host first. Use the report as
a narrowly redacted derivative, not as evidence that the source lacked private
metadata. Opening the original still exposes all of its stored metadata.
