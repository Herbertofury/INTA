[CmdletBinding(DefaultParameterSetName='Installed')]
param(
    [Parameter(Mandatory, ParameterSetName='Installed')][string]$InstallRoot,
    [Parameter(Mandatory, ParameterSetName='Installed')][string]$VerifiedPortableRoot,
    [Parameter(ParameterSetName='Installed')][switch]$VerifyStartMenuShortcut,
    [Parameter(Mandatory, ParameterSetName='PortableProcess')][string]$VerifiedPortableProcessRoot
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Installed Workbench acceptance requires a disposable GitHub-hosted Windows runner.'
}
if ($PSCmdlet.ParameterSetName -eq 'Installed') {
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
}

function Get-InstalledWorkspacePaths([string]$Installed, [string]$Verified) {
    $root = (Resolve-Path -LiteralPath $Installed).ProviderPath
    $portable = (Resolve-Path -LiteralPath $Verified).ProviderPath
    if (Test-Path -LiteralPath (Join-Path $root 'inta-portable.marker')) {
        throw 'The installed Workbench fixture may not be a portable copy.'
    }
    # The MSI and portable ZIP share these root files outside the base manifest.
    # Only the ZIP receives the portable marker after MSI assembly.
    foreach ($relative in @(
        'INTA Desktop.exe', 'inta.exe', 'INTA Verify.exe', 'channel.cer', 'devsync.py',
        'base/inta-desktop.exe'
    )) {
        $actual = Get-FileHash -LiteralPath (Join-Path $root $relative) -Algorithm SHA256
        $expected = Get-FileHash -LiteralPath (Join-Path $portable $relative) -Algorithm SHA256
        if ($actual.Hash -cne $expected.Hash) { throw "Installed $relative did not match the independently verified package." }
    }
    @{
        Launcher = (Resolve-Path -LiteralPath (Join-Path $root 'INTA Desktop.exe')).ProviderPath
        Workbench = (Resolve-Path -LiteralPath (Join-Path $root 'base/inta-desktop.exe')).ProviderPath
        NavigationMarker = Join-Path $root 'base/state/maintenance-view.v1'
    }
}

function Wait-InstalledChild([Diagnostics.Process]$Launch, [string]$ExpectedPath, [switch]$FixedDiagnostics) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $Launch.Refresh()
        if ($Launch.HasExited -and $Launch.ExitCode -ne 0) {
            throw "Installed launcher reported exit code $($Launch.ExitCode)."
        }
        # WMI supplies the parent relation only; check the same-user child image
        # through its Process object, without relying on WMI ExecutablePath privilege.
        $rows = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId -Filter ("ParentProcessId = {0} AND Name = 'inta-desktop.exe'" -f $Launch.Id))
        if ($rows.Count -gt 1) { throw 'The installed launcher started more than one Workbench process.' }
        if ($rows.Count -eq 1) {
            $child = [Diagnostics.Process]::GetProcessById([int]$rows[0].ProcessId)
            try {
                if (-not [string]::Equals($child.MainModule.FileName, $ExpectedPath, [StringComparison]::OrdinalIgnoreCase) -or
                    $child.StartTime -lt $Launch.StartTime) {
                    throw 'The inspected Workbench process does not own the verified installed executable.'
                }
                return $child
            } catch { $child.Dispose(); throw }
        }
        Start-Sleep -Milliseconds 150
    } while ($timer.ElapsedMilliseconds -lt 30000)
    if ($FixedDiagnostics) { throw 'The portable launcher produced no verified Workbench child.' }
    $title = if ($Launch.HasExited) { "exited $($Launch.ExitCode)" } else { "window '$($Launch.MainWindowTitle)'" }
    throw "Installed launcher produced no verified Workbench child (launcher $title)."
}

function Assert-InstalledStartMenuShortcut([string]$LauncherPath, [string]$InstallDirectory) {
    $programs = [Environment]::GetFolderPath([Environment+SpecialFolder]::Programs, [Environment+SpecialFolderOption]::DoNotVerify)
    if ([string]::IsNullOrWhiteSpace($programs)) { throw 'The runner has no current-user Programs folder.' }
    $linkPath = Join-Path $programs 'INTA Desktop.lnk'
    $entry = Get-Item -LiteralPath $linkPath
    if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The installed Start menu shortcut is not a regular file.'
    }

    # Read the existing non-advertised MSI shortcut; never resolve, save or invoke it.
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($linkPath)
    $target = [string]$shortcut.TargetPath
    $workingDirectory = [string]$shortcut.WorkingDirectory
    if ($target -notmatch '^[A-Za-z]:[\\/]' -or
        -not [string]::Equals([IO.Path]::GetFullPath($target), $LauncherPath, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The installed Start menu shortcut does not point to the verified launcher.'
    }
    if ($shortcut.Arguments -cne '') {
        throw 'The installed Start menu shortcut has unexpected arguments.'
    }
    if ($workingDirectory -notmatch '^[A-Za-z]:[\\/]' -or
        -not [string]::Equals([IO.Path]::GetFullPath($workingDirectory).TrimEnd([char[]]'\/'),
                              [IO.Path]::GetFullPath($InstallDirectory).TrimEnd([char[]]'\/'),
                              [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The installed Start menu shortcut does not use the fixture install directory.'
    }
    'Verified the current-user INTA Desktop Start menu shortcut without invoking it.'
}

function Wait-InstalledUi([Diagnostics.Process]$Owned, [scriptblock]$Read, [string]$Description) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        $Owned.Refresh()
        if ($Owned.HasExited) { throw "Installed Workbench exited with $($Owned.ExitCode) before $Description." }
        $match = & $Read
        if ($match) { return $match }
        Start-Sleep -Milliseconds 150
    } while ($timer.ElapsedMilliseconds -lt 30000)
    $observed = if ($null -ne $window) {
        try {
            $head = Find-InstalledElement $window ([Windows.Automation.AutomationElement]::AutomationIdProperty) 'WorkspaceHeading'
            $status = Find-InstalledElement $window ([Windows.Automation.AutomationElement]::AutomationIdProperty) 'WorkspaceStatus'
            " Heading='$($head.Current.Name)', status='$($status.Current.Name)'."
        } catch { " UI Automation diagnostics unavailable: $($_.Exception.GetType().Name)." }
    } else { '' }
    throw "Installed Workbench did not show $Description within 30 seconds.$observed"
}

function Find-InstalledElement($Window, $Property, [string]$Value) {
    $Window.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new($Property,$Value))
}

function Close-OwnedInstalledProcess([Diagnostics.Process]$Owned, [switch]$RequireSuccessfulClose) {
    try {
        if ($Owned.HasExited) {
            if ($RequireSuccessfulClose) { throw 'The portable Workbench exited before fixture cleanup.' }
            return
        }
        $closeRequested = $Owned.CloseMainWindow()
        if ($Owned.WaitForExit(6000)) {
            if ($RequireSuccessfulClose) {
                if (-not $closeRequested) { throw 'The portable Workbench close request returned false; child exit status was not checked.' }
                if ($Owned.ExitCode -ne 0) { throw 'The portable Workbench close request returned true, but the child exited nonzero.' }
            }
            return
        }
        try { $Owned.Kill() } catch [InvalidOperationException] { if ($Owned.HasExited) { return }; throw }
        if (-not $Owned.WaitForExit(4000)) { throw "Known fixture process $($Owned.Id) remained running." }
        throw "Known fixture process $($Owned.Id) needed forced termination."
    } finally { $Owned.Dispose() }
}

if ($PSCmdlet.ParameterSetName -eq 'PortableProcess') {
    if ($env:RUNNER_TEMP -notmatch '^[A-Za-z]:[\\/]') { throw 'The runner temp directory must be local and absolute.' }
    $root = Join-Path $env:RUNNER_TEMP 'inta-portable'
    $state = Join-Path $env:RUNNER_TEMP 'inta-case-fixture'
    if (-not [string]::Equals($VerifiedPortableProcessRoot, $root, [StringComparison]::OrdinalIgnoreCase) -or
        -not [string]::Equals($env:INTA_DATA_DIR, $state, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The portable process proof requires the verified extraction and the existing disposable state path.'
    }
    if (-not [string]::IsNullOrEmpty($env:INTA_INSTALL_LAUNCHER) -or -not [string]::IsNullOrEmpty($env:INTA_ACTIVE_POINTER)) {
        throw 'The portable process proof does not use an installed development route.'
    }
    if ($env:INTA_TOOLBOX -or (Test-Path -LiteralPath (Join-Path $env:RUNNER_TEMP 'Toolbox'))) {
        throw 'The portable process proof does not use a toolbox.'
    }
    foreach ($directory in @($root, (Join-Path $root 'base'), $state)) {
        try { $entry = Get-Item -LiteralPath $directory -Force }
        catch [System.Management.Automation.ItemNotFoundException] {
            if ($directory -eq $state) { continue }
            throw
        }
        if (-not $entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'The portable process proof requires ordinary fixture directories.'
        }
    }
    $marker = Join-Path $root 'inta-portable.marker'
    $expectedLauncher = Join-Path $root 'INTA Desktop.exe'
    $expectedChild = Join-Path $root 'base\inta-desktop.exe'
    foreach ($file in @($marker, $expectedLauncher, $expectedChild)) {
        $entry = Get-Item -LiteralPath $file
        if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'The portable process proof requires ordinary fixture files.'
        }
    }
    if (-not [string]::Equals([IO.File]::ReadAllText($marker), 'INTA Desktop portable v1', [StringComparison]::Ordinal)) {
        throw 'The portable fixture marker is invalid.'
    }
    $launcher = $null
    $child = $null
    $window = $null
    $ready = $false
    try {
        $launcher = Start-Process -FilePath $expectedLauncher -WorkingDirectory $root -PassThru
        $child = Wait-InstalledChild $launcher $expectedChild -FixedDiagnostics
        if (-not $launcher.WaitForExit(6000) -or $launcher.ExitCode -ne 0) {
            throw 'The portable launcher did not finish successfully after starting its Workbench child.'
        }
        $knownWindow = Wait-InstalledUi $child {
            $handle = $child.MainWindowHandle
            if ($handle -eq [IntPtr]::Zero) { return }
            $caption = $child.MainWindowTitle
            if ([string]::Equals($caption, 'INTA Desktop could not start', [StringComparison]::Ordinal)) {
                throw 'The portable Workbench displayed its startup error dialog.'
            }
            if ([string]::Equals($caption, 'INTA Desktop', [StringComparison]::Ordinal)) { $handle }
        } 'the portable Workbench window'
        $child.Refresh()
        if ($child.HasExited -or $child.MainWindowHandle -ne $knownWindow -or
            -not [string]::Equals($child.MainWindowTitle, 'INTA Desktop', [StringComparison]::Ordinal)) {
            throw 'The verified portable Workbench window did not remain available.'
        }
        $ready = $true
    } finally {
        try { if ($null -ne $child) { Close-OwnedInstalledProcess $child -RequireSuccessfulClose:$ready } }
        finally { if ($null -ne $launcher) { Close-OwnedInstalledProcess $launcher } }
    }
    'Verified the extracted portable root launcher started and closed its exact Workbench child.'
    return
}

$expectedRoot = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs/INTA Desktop'
if (-not [string]::Equals([IO.Path]::GetFullPath($InstallRoot), [IO.Path]::GetFullPath($expectedRoot), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The fixture must be the configured per-user MSI install path.'
}
$paths = Get-InstalledWorkspacePaths $InstallRoot $VerifiedPortableRoot
'Verified installed launchers, verifier, channel certificate, development worker and Workbench against the portable fixture.'
$pointer = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'INTA/desktop-development/active.txt'
if ((Test-Path -LiteralPath $pointer) -or (Test-Path -LiteralPath $paths.NavigationMarker)) {
    throw 'The runner is not a fresh installed fixture; a revision pointer or navigation marker already exists.'
}

$window = $null
$launcher = $null
$workbench = $null
if ($VerifyStartMenuShortcut) {
    Assert-InstalledStartMenuShortcut $paths.Launcher $InstallRoot
}

try {
    $launcher = Start-Process -FilePath $paths.Launcher -WorkingDirectory $InstallRoot -PassThru
    $workbench = Wait-InstalledChild $launcher $paths.Workbench
    if (-not $launcher.WaitForExit(6000) -or $launcher.ExitCode -ne 0) {
        throw 'The installed launcher did not finish successfully after starting its Workbench child.'
    }
    $window = Wait-InstalledUi $workbench {
        if ($workbench.MainWindowHandle -ne [IntPtr]::Zero) {
            [Windows.Automation.AutomationElement]::FromHandle($workbench.MainWindowHandle)
        }
    } 'the native WPF window'
    if ($window.Current.Name -cne 'INTA Desktop') { throw "Unexpected installed Workbench window: $($window.Current.Name)" }
    $idProperty = [Windows.Automation.AutomationElement]::AutomationIdProperty
    $nameProperty = [Windows.Automation.AutomationElement]::NameProperty
    $null = Wait-InstalledUi $workbench {
        $heading = Find-InstalledElement $window $idProperty 'WorkspaceHeading'
        if ($null -ne $heading -and $heading.Current.Name -ceq 'Technician directory') { $heading }
    } 'the Technician directory'
    $search = Wait-InstalledUi $workbench { Find-InstalledElement $window $nameProperty 'Search all tools, playbooks and methods' } 'global search'
    $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('7-Zip')
    $null = Wait-InstalledUi $workbench { Find-InstalledElement $window $nameProperty 'Review installation for 7-Zip' } 'the 7-Zip installation review'
    $null = Wait-InstalledUi $workbench { Find-InstalledElement $window $nameProperty 'Review launch for 7-Zip' } 'the 7-Zip launch review'
    # Neither 7-Zip action runs. Exercise only the bundled System Tools child.
    $proof = Join-Path $PSScriptRoot '../../tests/INTA.WorkbenchMaintenance.Proof/verify-system-tools.ps1'
    & $proof -WorkspaceWindow $window -Workbench $workbench -InstallRoot $InstallRoot -VerifiedPortableRoot $VerifiedPortableRoot
} finally {
    try { if ($null -ne $workbench) { Close-OwnedInstalledProcess $workbench } }
    finally { if ($null -ne $launcher) { Close-OwnedInstalledProcess $launcher } }
}
if (Test-Path -LiteralPath $paths.NavigationMarker) { throw 'The read-only installed launch wrote a navigation marker into the package.' }
'Verified the per-user MSI launcher, exact installed WPF child, Technician directory, and 7-Zip search actions without invoking them.'
