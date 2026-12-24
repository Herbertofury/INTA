# INTA Desktop maintenance preview

This Windows-native WinForms workspace builds against the same source files as
the read-only Local Agent inventory. It does not launch the agent or use a
web server, account, service, background scan loop, or third-party runtime.
The sidebar has exactly nine categories across Storage, Privacy & Security,
and System Tools. Startup Items, App Uninstaller, Disk Space Analysis and
System Optimization contain their existing native previews. Other categories
explain the current limit; they do not run unavailable cleanup or repair actions.
The tool search and INTA Recommended filter apply only to the current category.
The standalone extracted preview (`INTA.Desktop.exe`) saves its last manually
selected category on close and its Favorite Tweaks bookmarks in `state/` next
to the executable, when writable. It does not fall back to AppData or roaming
storage if that folder cannot be written.

The bundled `INTA System Tools.exe` keeps these preferences outside the verified
payload, in a separate `system-tools` folder under Desktop's state root:

- Installed Desktop: `%LOCALAPPDATA%\INTA\state\system-tools` by default.
- Official portable Desktop: `state/system-tools/` in the folder that contains `base/`.
- With a valid explicit `INTA_DATA_DIR`: the `system-tools` folder under that
  directory. A rejected explicit path does not make the app save elsewhere.

These locations describe the current preference layout, not a supported
migration or restore procedure. Do not put preference files inside the verified
payload.

The Startup Items inventory shows schema-2 registration names and provenance. It does not
infer enabled state. The Windows Settings button opens the system Startup
Apps page only on explicit interaction.

Build and test on a disposable Windows test host using the .NET 10 SDK:
`dotnet run -c Release --project desktop/INTA.Desktop/INTA.Desktop.csproj`.
Look for both Startup folder scopes and the registry views available on that
host. Use the search box and then clear it; it must not alter Windows state.
Verify keyboard access (Tab to the rail; arrows, Home and End switch views),
selected state, high contrast, the compact 655×500 minimum, and 150% DPI.
Click the Settings button and verify Windows opens Apps → Startup. Close
without making changes. Do not export/screenshot live personal entries or
attach registry names to CI logs. Packaging and visible native acceptance
remain separate from cross-target compilation.

[Windows Forms .NET 10 desktop SDK](https://learn.microsoft.com/en-us/dotnet/core/project-sdk/msbuild-props-desktop)
and [Microsoft's Startup Apps Settings URL](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings).

Open **System Optimization → Power plans** to inspect the installed Windows
power schemes and active plan. The preview reads Windows power APIs directly
on demand; it does not activate, edit, import, or remove a plan. Incomplete
and unstable snapshots do not label a plan active. Select **Startup Items** in the rail to return without re-reading the registry.
**Favorite Tweaks** is inside System Optimization, not another sidebar item.

Open **Disk Space Analysis** to inspect a folder you explicitly choose. The view
reports file and byte counts, age-threshold totals, and partial or skipped
coverage. It never opens file contents or deletes anything. Drive roots,
network locations and link-backed roots are not scanned. Reported bytes are
logical size, not a guarantee of disk space you can reclaim. The Windows UI
test uses disposable files only.
Changing the folder, age threshold, entry limit or allocation option clears
the previous totals immediately. Select **Preview** to scan again. If the
entry limit stops a scan, choose a smaller folder or raise **Maximum entries**
before retrying. A folder with exactly that many entries is not truncated.
Select **Include observed disk allocation** for an additional Windows
metadata pass during the scan. It counts allocation once per identified file,
reports repeats and files with links not seen in the selected scope, and
labels incomplete measurements. It does not claim a point-in-time global
snapshot or estimate reclaimable bytes. Use **Cancel scan** to stop between
entries. The default remains the logical-size-only preview.


Open **App Uninstaller** to browse desktop program registrations by name,
version, publisher and registry scope. Identical names in separate registrations
stay separate. Searches do not change the computer or invoke a package manager.
Hidden and unnamed records are omitted; unreadable sources and scan caps are
reported. This is not the Windows Store app list and does not uninstall programs.
See Microsoft's [Windows Installer registry properties](https://learn.microsoft.com/windows/win32/msi/uninstall-registry-key).

## Verify a downloaded preview

Open a successful **Verify INTA Desktop preview** workflow run and copy the
**Executable SHA-256** from its summary. Download `inta-desktop-startup-preview-win-x64`
from that run and extract it to an empty directory. With Python 3.11 or later,
run the following command from this checkout, substituting that directory and digest.

```text
python -B desktop/INTA.Desktop/verify-preview.py PATH_TO_EXTRACTED_PREVIEW --sha256 EXECUTABLE_SHA256
```

The verifier checks the complete two-file package, executable bytes and Windows x64
GUI header. After a successful check, open `INTA.Desktop.exe` from that directory.
The workflow exercises the downloaded executable on a fresh Windows runner and
publishes the digest after its native UI checks pass. This is an unsigned preview.

## Desktop installer candidate

The same workflow produces `inta-desktop-msix-unsigned-win-x64` from the verified
executable. It builds the installer twice and compares SHA-256, signs a disposable
copy on a hosted runner, installs it, checks registration and runs the four native
views before uninstalling. The downloadable candidate contains the unsigned MSIX
and its checksum. Windows requires a trusted publisher signature for deployment.

The standalone WinForms MSIX targets x64 and declares Windows build 19041 as its installation minimum.
Hosted smoke tests do not verify that minimum.
This is separate from the unified Desktop 0.2 Preview 1 MSI and portable ZIP.

To rebuild on Windows, use Python 3.11 or later, the Windows SDK 10.0.26100.0
x64 packaging tools, the extracted preview, and its independently recorded
executable digest. Choose an unused output path and a four-part package version.
Keep that version with the build record; verification requires an exact match.

```powershell
$PreviewDirectory = Read-Host 'Path to the verified extracted preview'
$MsixOutput = Read-Host 'Unused output path for the MSIX'
$MsixVersion = Read-Host 'Four-part version for this build'
$ExecutableSha256 = Read-Host 'Independently recorded executable SHA-256'
python -B desktop/INTA.Desktop/msix/package.py build $PreviewDirectory $MsixOutput --version $MsixVersion --exe-sha256 $ExecutableSha256
```

An authorized publisher can sign the verified candidate outside CI. The certificate
subject must match the manifest identity and the signing operation must include a
trusted timestamp. Before distribution, independently obtain the organization's
approved signing certificate fingerprint, then check the exact signed installer.
For a local build, use the recorded build version. For a candidate built by CI,
open the **installer** job summary for the matching successful **Verify INTA
Desktop preview** run. Use the four-part version in the line beginning
**Unsigned Desktop installer**. Use the executable SHA-256 from the same run’s
**native-startup** job summary. Do not infer the version from a filename or a
different run.

For a post-merge preview, use the successful `push` run on `main` whose
**native-startup** summary reports the exact landed commit. A pull-request run
checks a temporary merge commit, so its unsigned MSIX can differ from the `main`
build even if the source files match. Record the run ID, event, checked-out
commit, four-part version, and MSIX SHA-256. These CI artifacts are not the
separately published unified Desktop MSI or portable ZIP.

```powershell
$SignedMsix = Read-Host 'Path to the signed MSIX to verify'
$MsixVersion = Read-Host 'Exact four-part version from the build record or matching run'
$ExecutableSha256 = Read-Host 'Independently recorded executable SHA-256'
$PublisherSha256 = Read-Host 'Independently approved publisher certificate SHA-256'
python -B desktop/INTA.Desktop/msix/package.py verify $SignedMsix --version $MsixVersion --exe-sha256 $ExecutableSha256 --publisher-sha256 $PublisherSha256
```

This gate verifies the Windows trust chain, timestamp, certificate fingerprint,
package manifest, block hashes and executable. The project has not established
a trusted public signing identity. The generated test certificate stays on the
disposable runner. [Windows SDK packaging](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) · [Microsoft package signing](https://learn.microsoft.com/en-us/windows/msix/package/sign-app-package-using-signtool).
