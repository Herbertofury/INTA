# INTA Desktop for Windows x64

INTA Desktop opens the technician directory. The original search, tool actions, playbooks, Windows settings, recovery workflows and case history use the same local state as earlier Workstation installations. Open **Diagnostics** for system inventory and structured operations, **Managed toolbox → CLI Forge** for tested recipes, and **Local AI** to review an offline model’s inspection plan. **Appearance Studio** controls the optical field.

## Install and verify

Download the MSI or portable ZIP and SHA256SUMS from the same [Desktop release](https://github.com/Herbertofury/INTA/releases/tag/desktop-0.2-preview.1). Verify the file digest before opening it. Run the MSI under the Windows account that will use Desktop. After installation, open **INTA Desktop** from the Windows Start menu. For the portable app, extract the entire ZIP to a folder and open **INTA Desktop.exe** from that folder.

From the download folder, run the command for the file you downloaded. Compare its SHA-256 with the entry for that filename in `SHA256SUMS`.

**Windows installer (MSI)**

```powershell
Get-FileHash -Algorithm SHA256 .\INTA-Desktop-x64.msi
```

**Portable ZIP**

```powershell
Get-FileHash -Algorithm SHA256 .\INTA-Desktop-portable-x64.zip
```

If you already have a trusted INTA repository checkout, you can also check the published preview offline against the pins in that checkout. From the checkout root, run the command for the file you downloaded. Replace the example directory with your download folder and keep the original filename.

```powershell
py -3 scripts/verify-product-download.py 'C:\Downloads\INTA-Desktop-x64.msi'
py -3 scripts/verify-product-download.py 'C:\Downloads\INTA-Desktop-portable-x64.zip'
```

A match checks file size and SHA-256 only. The verifier does not check Authenticode, install anything, or use the network. It does not cover standalone CI preview builds.

This preview uses a self-signed INTA Desktop Preview certificate. Windows may display an unknown-publisher or SmartScreen prompt. The package includes its public certificate to verify the manifest and every file in the application payload. The installer does not add a root certificate to Windows.

Installed case state stays in the current user’s local INTA state directory. The portable launcher uses a state directory beside itself. Desktop runs as the current user. Optional vendor tools, models, virtual-machine runtimes, Python for Media Creator, and user-supplied recovery media have their own prerequisites. Private Windows recovery images are built by their licensee and are excluded from these downloads.

## Command line

The CLI is beside the installed launcher in `%LOCALAPPDATA%\Programs\INTA Desktop`. These commands also work from an extracted portable directory.

```powershell
.\inta.exe catalog 'printer'
.\inta.exe capabilities
.\inta.exe tools inspect powercfg
.\inta.exe capabilities run system.memory
$recipe = (Resolve-Path -LiteralPath '.\base\examples\verify-workstation-basics.json' -ErrorAction Stop).ProviderPath
.\inta.exe forge verify $recipe
.\inta.exe scenario checkpoints
.\inta.exe assistant models
```

Run these examples from the folder containing `inta.exe`. The launcher starts Forge in the verified payload, so resolve recipe and `--input` paths in PowerShell first.

For `forge import` and `forge run`, choose the same absolute local folder outside the application for `--store`. For example, `--store "$env:LOCALAPPDATA\INTA Recipes"` keeps recipes in this Windows profile. Extra files under `base` block the next launch.

An eligible local Ollama model must already be serving with cloud access disabled for the following commands. The plan contains the exact scenario, stages, stop conditions and verification criteria. Review it before running its checks.

```powershell
$m = (.\inta.exe assistant models | ConvertFrom-Json).models | Select-Object -First 1
$p = .\inta.exe ai ask $m.name $m.digest 'Why is this PC slow?' | ConvertFrom-Json
$p.plan
.\inta.exe ai run-plan $p.plan.id $p.planSha256 --approve
```

Tool acquisition, opening an application, and controlling an operation have different coverage. Capability discovery lists the typed operations available in the binary. Forge tests local declarative recipes against those operations before import. Read-only inspection results can be exported from the native workspace.

## Build and development sync

On Windows x64 install Rust with the MSVC toolchain, the Microsoft .NET 10 SDK, Python 3.11 or newer, and a 64-bit Python 3.8–3.12 with msilib for MSI creation. The Windows .NET Framework compiler builds the preserved WPF workspace and manifest verifier. Place the .NET 10 SDK first on PATH.

The locked Desktop UI dependency requires Rust 1.95 or newer. Other build dependencies may require a newer toolchain.

Build from a Git checkout with a committed revision and full history, not a source ZIP or shallow clone, and choose an output directory that does not already exist.

```powershell
.\native\release\release.ps1 -OutputDirectory C:\Builds\inta-output -Thumbprint $signer.Thumbprint -MsiPythonVersion 3.12
```

The signer is an unexpired code-signing certificate from the current user’s Personal store. Keep its private key on the build host. For the [first-launch check](verify-workspace.ps1), use Windows PowerShell in an interactive session on a disposable Windows x64 test host. Use a freshly extracted portable ZIP and a new absolute scratch directory for `INTA_DATA_DIR`, not a working installation or customer data. For a local run, also set `RUNNER_TEMP` to an existing disposable scratch directory for the synthetic Mobile draft fixture. The check targets `base\inta-desktop.exe`. The [hosted Windows workflow](../../.github/workflows/inta-desktop-release.yml) uses a temporary test certificate to check a clean per-user MSI install and removal, separate from the local first-launch check. That fixture does not validate an approved release signer or prove an in-place upgrade from the published preview. The payload includes third-party license and notice files in `THIRD-PARTY-NOTICES.zip` and a separate component inventory in `sbom.cdx.json`.

Developers with the matching signing key can opt into `enable-development.ps1 -SourceDirectory <protected-checkout>` after installation. The worker rebuilds on local source changes, tests and signs the result, verifies the copied files, and atomically activates the passing revision for the next launch. Standard installations use their packaged release.
