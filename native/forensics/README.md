# INTA Forensics: shareable image structure

**Read-only host CLI candidate, not a catalog recommendation or an INTA Rescue release.**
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
on a Linux host. The upstream
[ExifTool 13.64 implementation and CLI reference](https://github.com/exiftool/exiftool/blob/13.64/exiftool)
documents the argument and duplicate tag behavior. The separate Windows CI
fixture pins the official x64 archive and exercises the native adapter. Neither
fixture establishes INTA Rescue support.

## Linux CLI Anything entry point

On a supported Linux host, CLI Anything can emit the same report shape as the
Windows command. Provide a trusted adapter path and its reviewed binary digest,
the verified ExifTool, and one relative path inside a local case:

```sh
python3 scripts/cli-anything-inta.py forensics-image-structure \
  --adapter-binary /verified/inta-forensics --adapter-sha256 ADAPTER_SHA256 \
  --exiftool-binary /verified/usr/bin/exiftool --exiftool-sha256 EXIFTOOL_SHA256 \
  --perl-library /verified/usr/share/perl5 --case-dir /absolute/case --file intake/photo.jpg
```

The wrapper invokes the hashed Linux executable by its open descriptor. The
native adapter, not the wrapper, opens the case file using its Linux case
confinement checks. Keep both reviewed programs in trusted directories and
pass `--perl-library` only when needed by the verified backend. The CLI emits
one redacted report on success. A denied or unsupported operation is not a
report. This host entry point is not included in the shipped Rescue image.

## Windows x64 byte-stream entry point

The Windows entry point accepts bounded image bytes from the caller's standard
input and emits the same redacted report. The adapter does not receive the case
path. The caller owns file selection and the input stream; use an unchanged
technician-owned copy and close the stream to signal its end. In Command Prompt:

```cmd
inta-forensics.exe read-image-stdin "C:\Verified\ExifTool\exiftool.exe" APPROVED_EXE_SHA256 "C:\Private\EmptyWork" < "C:\Case\sample.jpg"
```

Keep the complete verified x64 ExifTool archive and adjacent runtime together
in a trusted local directory. Supply a private, empty local working directory
and a trusted Windows installation. The executable pin does not establish the
trust of adjacent runtime files or the working directory; use the upstream
archive checksum and controlled local ownership. The fixture qualifies the
native process on synthetic bytes. This is not a sandbox for untrusted media or
an assertion of booted Rescue, Desktop, Mobile, Site, or agent integration.

For authorized review of an **unsigned Windows CI preview**, open a successful
`main` run of [Qualify the ExifTool Windows vendor fixture](https://github.com/Herbertofury/INTA/actions/workflows/inta-windows-exiftool-fixture.yml).
Use only a run whose exact checked-out commit and workflow source you have
reviewed and approved. Its artifact is `inta-forensics-windows-x64-unsigned`
and is retained for seven days. It contains `INTA-Forensics-Windows-x64.zip`,
`SHA256SUMS` and `evidence.json`. Check that `source_revision` matches the reviewed checkout
and compare the ZIP’s SHA-256 with `archive_sha256` in that run’s job output
and with `SHA256SUMS` before opening or extracting the ZIP. Match the extracted
`inta-forensics.exe` to its SHA-256 in `manifest.json`; use that executable
digest, not the ZIP digest, for `--adapter-sha256`.

The CI fixture does not bundle ExifTool. `--exiftool-sha256` is the separately
approved ExifTool executable digest, not its vendor ZIP’s digest. These
checks confirm byte identity with the reviewed build. A matching hash alone
is not publisher authentication.
This artifact is not a signed installer, a public release, or approval to
run an unreviewed binary.

The local CLI-Anything bridge also accepts a specifically selected file and
sends its bytes to the Windows adapter. It pins both executables and admits
only the same numeric tags. Use the documented package checksum and an
operator-controlled, empty local work folder:

```cmd
python scripts\cli-anything-inta.py forensics-image-structure --adapter-binary "C:\INTA\inta-forensics.exe" --adapter-sha256 ADAPTER_SHA256 --exiftool-binary "C:\Verified\ExifTool\exiftool.exe" --exiftool-sha256 VENDOR_SHA256 --file "C:\Case\sample.jpg" --work-dir "C:\Private\EmptyWork"
```

This explicit local action runs without a shell or an account. It is not a
background scanner, catalog auto-install, Desktop action, or remote dispatch.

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
