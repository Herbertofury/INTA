# INTA Mobile: native offline repair job preview

Each Android repair job has a checklist, a durable stopwatch, and an explicit
complete action that freezes recorded time without marking any unchecked steps
as done. The timer needs no foreground service. Closing the app on the same
phone boot retains the running interval. If the phone itself restarts, the
app pauses and retains only the last saved duration rather than guessing time.
A restart of the serviced PC does not modify this independent phone timer.

Use the [signed Android APK](https://github.com/Herbertofury/INTA/releases/tag/mobile-0.2-preview.3)
on Android 8.0 or later.

- **First install:** Expect **Install** for INTA Mobile.
- **Already installed:** Expect **Update**, not **Install**.

**Stop** if you see a warning, a request to change update sources, or any
unexpected prompt. If INTA is already installed, [keep it installed](#update-without-removing-the-existing-app)
and don’t clear its storage.

**Switch or create job** opens named local work orders. Each
keeps its own stopwatch, checklist, invoice and repair draft. An existing
installation's original record stays accessible under **Repair job**. **Review
handoff export** saves a report of completed work; it is not a backup or restore tool. **Receive PC
diagnostics** opens an encrypted Desktop handoff through the system file picker.
Create the one-time pairing code on the phone, enter it on Desktop, then open the
transferred file on the phone to review its observations.
The application works offline and requests no network or broad storage permission.

Build on Linux with JDK 21, `zip`, a current stable Rust toolchain, Android API 36,
and Android Build Tools 36.0.0. Install the four Rust Android targets once per toolchain.

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
bash mobile/android/build-preview.sh \
  "$ANDROID_HOME/platforms/android-36/android.jar" \
  "$ANDROID_HOME/build-tools/36.0.0" \
  path-to-new-candidate
```

Both screens offer five local **Appearance** profiles. The default Full Prism
matrix responds to touch and stops drawing when the ripple settles. Deep Focus
and Silent Eco are static. Classic uses a solid background. System high contrast,
reduced animations and battery saver take precedence. The native Android controls
remain available if the optical library cannot load.

The script runs deterministic state and persistence tests and produces an
**unsigned** APK. Use an isolated test key for emulator testing; don't publish
that key or ship this as a production release. The stopwatch uses [Android's
monotonic elapsed time](https://developer.android.com/reference/android/os/SystemClock)
and checks [the system boot count](https://developer.android.com/reference/android/provider/Settings.Global#BOOT_COUNT).
A missing boot count leaves checklist operations available but the timer disabled.

The live job and locally generated clock-owner marker are kept in Android's
[no-backup directory](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir()).
Copying only a job record onto another installation never carries a running
interval: even identical phone boot counters leave it paused at its last
measured checkpoint. This was verified with an independent-store fixture,
not a device-transfer service.

## Record PC status without a connection

On the repair job screen, use **Record PC status** to note that you are waiting
for the PC, expect an unconfirmed reboot, do not know the operation’s progress,
or have checked availability in person. The summary always says there is no
live PC connection. The timestamp is the phone’s recording time (UTC), not
an observed PC or server contact time. It does not start or pause the timer,
run anything, imply a confirmed reboot, or invent a progress percentage.

**View PC status history** shows the latest 16 observations for this job in
the order recorded, newest first, across app restarts. This history stays on
the phone. It does not change the checklist, invoice, or service export.
Imported encrypted PC diagnostics are a separate captured snapshot and do
not update the repair job’s timeline.

## Draft a reconnect plan offline

Use **Draft a repair plan** to add typed steps, change their order or remove
them. The list is saved separately from the current timer, survives a cold
launch, and stays on this phone. A draft is never a command, approved job,
or remote executable. Pairing, exact tool selection, signing and dispatch
must be completed separately before INTA can run it on a PC.

A completed local job shows an offline USD **Invoice draft**. It uses the
recorded duration, or explicitly entered whole billable minutes; original
time stays untouched. The technician selects residential or business and
enters a rate. The subtotal previews immediately, rounds once to cents,
and saves only on **Save invoice draft**. It survives process restart.
There is no guessed rate, tax, invoice numbering, payment, sending, or
sync in this preview.

## Export a completed job

Tap **Review handoff export** after completion. Read the exact text, then use
**Choose save location** to save a UTF-8 text file through Android's document
picker. The export contains recorded time, the checklist, and the last saved
invoice draft when one exists. Unsaved billing edits and the separate repair
plan stay out of the file. The selected document provider controls where the
export is stored. Select an on-device location for a local handoff.

## Update without removing the existing app

**Do not uninstall to get around a version or signing error.** Android keeps
private job data across a valid in-place update; uninstalling can remove it.
Public preview.3 is package `com.inta.mobile`, version code 4. The next source
preview is `0.2-preview.4`, version code 5, not a published download. The
checked-in `upgrade-baseline.json` pins the published APK, signer, package,
source revision and version. The shared preflight independently reads the
APK with Android Build Tools, checks exact hashes/manifest fields, requires a
strictly increasing Android version code/preview label, and refuses another
signing identity. It never signs, installs or fetches anything on its own.

The hosted default proof builds exact preview.3 source and current source,
uses the same disposable identity for both, and exercises `adb install -r`
without uninstalling or clearing data between them. It checks two named
work orders, timers, completed checklists, invoices and distinct saved draft
order through the app. Disposable proof does not establish an owner-signed
upgrade. To qualify an already published, owner-signed candidate separately,
the optional workflow inputs are its exact release tag and APK SHA-256. That
lane validates the public preview.3 baseline and candidate signatures/metadata,
then uses a separate fresh test emulator for the in-place checklist check. A
digest, signature or test failure stops that lane.

## Match the checksum to the download

The preview workflow and the public release each provide a file named
`SHA256SUMS`. Keep the two copies separate.

- **Preview workflow (CI):** The checksum covers only `inta-mobile-unsigned.apk`,
  the unsigned input to signing.
- **Public release:** The checksums cover the signed app, `INTA-Mobile-Android.apk`,
  and its verification receipt, `verification.txt`.

The unsigned APK’s checksum cannot verify the signed app.

## Package an accepted Android build

The native emulator workflow records the exact unsigned APK checksum. A
release operator can sign that APK on the release host with the approved
Android application key. Use the checksum from the accepted workflow, the
expected SHA-256 of the app-signing certificate, and the tested Git commit.
Set `INTA_ANDROID_STORE_PASS` and `INTA_ANDROID_KEY_PASS` from the release
host's secret store before running:

```sh
bash mobile/android/package-release.sh \
  "$ANDROID_HOME/build-tools/36.0.0" inta-mobile-unsigned.apk \
  "$APK_SHA256" "$SIGNER_SHA256" "$KEYSTORE" "$KEY_ALIAS" "$TESTED_REVISION" new-release
```

The output contains the signed APK, its SHA-256 and the signature verification
receipt. Linux preflight requires Python 3.11 or newer and Java. The emulator
uses an explicitly marked disposable key to exercise packaging and install.
Public updates require the approved persistent app signing key.

On the Windows release host with Python 3.11 or newer, `owner-sign.ps1 -Action Initialize` creates or
checks the dedicated release identity. Its encrypted keystore and Windows
CurrentUser DPAPI-protected password live together under the owner's local
application data. Keep an owner-controlled recoverable backup of the Windows
identity and signing material for future updates. `-Action Identity` prints
the public SHA-256 certificate fingerprint. `-Action Sign` takes the tested
unsigned APK, expected SHA-256, source revision, apksigner Java classpath, `-AndroidBuildTools` (official
Build Tools directory) and a new output directory. The public release includes its signature receipt.

For either signing tool, use the exact checkout SHA from the successful native
Android job. Match it to the candidate revision in that run's
`disposable-upgrade-proof.txt` and use the entry for `inta-mobile-unsigned.apk`
in that same run's `SHA256SUMS`. Do not substitute the pull request head, a
later main commit, or the enclosing artifact ZIP's checksum. The signing tools
record the supplied source revision; they do not verify it against the run.


### Review and export an ordered repair draft

From **Draft a repair plan**, save and reorder your steps, then tap **Review
draft export**. Review the exact text before choosing a document destination.
The plain-text handoff preserves the saved order and marks the draft as not
approved. It contains no runnable action, device token or approval; it cannot
dispatch work or grant access. The app writes to the destination you select,
which may be outside the phone if you choose a synced provider. Canceling
before choosing a destination leaves the local draft and files unchanged.

To inspect the exact published baseline independently, without installing it:

```sh
python3 mobile/android/verify-release.py baseline "$ANDROID_HOME/build-tools/36.0.0" path-to-preview.3.apk
```

Keep the pinned baseline aligned with the latest published APK when promoting
a future preview. Advance it only after independently verifying the published
APK and signer; keep earlier release tags and their receipts intact.
