[CmdletBinding()]
param([Parameter(Mandatory)]$WorkspaceWindow, [Parameter(Mandatory)][Diagnostics.Process]$Workbench,
    [Parameter(Mandatory)][string]$InstallRoot, [Parameter(Mandatory)][string]$VerifiedPortableRoot)
$ErrorActionPreference = 'Stop'
# Called by the installed Workbench fixture, using its bounded UI waits and
# process cleanup. Never open System Tools or change a bookmark on a user PC.
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:INTA_DATA_DIR -ine (Join-Path $env:RUNNER_TEMP 'inta-installed-case-fixture')) {
    throw 'System Tools acceptance requires the disposable installed Windows fixture.'
}
$state = Join-Path $env:INTA_DATA_DIR 'system-tools'
$payload = Join-Path $InstallRoot 'base'
$image = Join-Path $payload 'INTA System Tools.exe'
$reference = Join-Path $VerifiedPortableRoot 'base/INTA System Tools.exe'
if ((Test-Path -LiteralPath $state) -or (Test-Path -LiteralPath (Join-Path $payload 'state'))) {
    throw 'System Tools requires a fresh fixture.'
}
if ((Get-FileHash -LiteralPath $image -Algorithm SHA256).Hash -cne
    (Get-FileHash -LiteralPath $reference -Algorithm SHA256).Hash) {
    throw 'The installed System Tools image differs from the verified portable image.'
}
$manifest = Get-Content (Join-Path $VerifiedPortableRoot 'base/manifest.json') -Raw | ConvertFrom-Json
$nameProperty = [Windows.Automation.AutomationElement]::NameProperty
$idProperty = [Windows.Automation.AutomationElement]::AutomationIdProperty
$diagnostics = Wait-InstalledUi $Workbench {
    Find-InstalledElement $WorkspaceWindow $nameProperty 'Diagnostics'
} 'the Diagnostics route'
$diagnostics.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()

function Find-ChildControl($Property, [string]$Label) {
    Wait-InstalledUi $child { Find-InstalledElement $childWindow $Property $Label } $Label
}
function Select-ChildRadio($Radio) {
    $selection = $null
    if ($Radio.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selection)) {
        $selection.Select()
    } else {
        $Radio.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    }
}

foreach ($attempt in 1, 2) {
    $inventory = Wait-InstalledUi $Workbench {
        Find-InstalledElement $WorkspaceWindow $nameProperty 'System inventory'
    } 'System inventory'
    $started = [DateTime]::Now
    $inventory.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    $child = Wait-InstalledUi $Workbench {
        $filter = "ParentProcessId = {0} AND Name = 'INTA System Tools.exe'" -f $Workbench.Id
        $rows = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId -Filter $filter)
        if ($rows.Count -gt 1) { throw 'More than one System Tools child opened.' }
        if ($rows.Count -eq 1) {
            $candidate = [Diagnostics.Process]::GetProcessById([int]$rows[0].ProcessId)
            try {
                if ($candidate.MainModule.FileName -ine $image -or $candidate.StartTime -lt $started) {
                    throw 'Unexpected System Tools child image or start time.'
                }
                $candidate
            } catch { $candidate.Dispose(); throw }
        }
    } 'the exact installed System Tools child'
    try {
        $childWindow = Wait-InstalledUi $child {
            if ($child.MainWindowHandle -ne [IntPtr]::Zero) {
                [Windows.Automation.AutomationElement]::FromHandle($child.MainWindowHandle)
            }
        } 'the System Tools window'
        $expected = if ($attempt -eq 1) { 'heading-startup-items' } else { 'heading-disk-space-analysis' }
        $null = Find-ChildControl $idProperty $expected
        Select-ChildRadio (Find-ChildControl $idProperty 'system-optimization')
        Select-ChildRadio (Find-ChildControl $nameProperty 'Favorite Tweaks')
        $pin = Find-ChildControl $nameProperty 'Pin Taskbar End task in Favorite Tweaks'
        $toggle = $pin.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
        if ($attempt -eq 1) {
            if ($toggle.Current.ToggleState -ne [Windows.Automation.ToggleState]::On) { throw 'Default bookmark missing.' }
            $toggle.Toggle()
        }
        $null = Wait-InstalledUi $child { $toggle.Current.ToggleState -eq [Windows.Automation.ToggleState]::Off } 'the unpinned bookmark'
        Select-ChildRadio (Find-ChildControl $idProperty 'disk-space-analysis')
        $null = Find-ChildControl $idProperty 'heading-disk-space-analysis'
    } finally {
        Close-OwnedInstalledProcess $child
    }
    foreach ($marker in @('maintenance-view.v1', 'favorite-tweak-taskbar-end-task.v1')) {
        $expectedValue = if ($marker -eq 'maintenance-view.v1') { 'disk-space-analysis' } else { '0' }
        if ([IO.File]::ReadAllText((Join-Path $state $marker)) -cne $expectedValue -or
            (Test-Path -LiteralPath (Join-Path $env:INTA_DATA_DIR $marker))) {
            throw 'System Tools did not keep its route and bookmark separate from Workbench.'
        }
    }
    & (Join-Path $VerifiedPortableRoot 'INTA Verify.exe') $payload $manifest.sourceDigest
    if ($LASTEXITCODE -ne 0) { throw 'The installed payload failed verification after System Tools closed.' }
}
'System Tools passed: installed Diagnostics child reopened its own route and bookmark; the official payload verifier passed twice.'
