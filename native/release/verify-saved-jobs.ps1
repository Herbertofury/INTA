param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or !$env:RUNNER_TEMP -or !$env:INTA_DATA_DIR) {
    throw 'This authored test is only for the scoped disposable Windows runner.'
}
$runner = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\') + '\'
$state = [IO.Path]::GetFullPath($env:INTA_DATA_DIR)
$app = [IO.Path]::GetFullPath($Executable)
if (!$state.StartsWith($runner,[StringComparison]::OrdinalIgnoreCase) -or
    !$app.StartsWith($runner,[StringComparison]::OrdinalIgnoreCase) -or
    (Test-Path -LiteralPath $state)) { throw 'A fresh, isolated Workbench fixture is required.' }
$core = Join-Path (Split-Path $app) 'inta.exe'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HostedSavedJobWindow {
    [DllImport("user32.dll")]
    public static extern IntPtr GetWindow(IntPtr window, uint relationship);
}
'@
$cond = [Windows.Automation.PropertyCondition]
$scope = [Windows.Automation.TreeScope]::Descendants
$nameProperty = [Windows.Automation.AutomationElement]::NameProperty
$script:process = $null
$script:window = $null
$script:mainHandle = [IntPtr]::Zero
$consoleEncoding = [Console]::OutputEncoding
function Wait-For([scriptblock]$Get, [string]$Description) {
    $until = [DateTime]::UtcNow.AddSeconds(35)
    do {
        if ($script:process.HasExited) { throw "Fixture process exited before $Description." }
        $item = & $Get
        if ($item) { return $item }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $until)
    throw "Timed out waiting for $Description. $(Describe-Workbench)"
}
function Describe-Workbench {
    # Fixed authored fixture, so it is safe to show ordinary app status from this exact owned window.
    if ($null -eq $script:window) { return 'The Workbench HWND has not been captured.' }
    $id = [Windows.Automation.AutomationElement]::AutomationIdProperty
    $labels = foreach ($name in @('WorkspaceHeading','WorkspaceStatus')) {
        try {
            $item = $script:window.FindFirst($scope,$cond::new($id,$name))
            if ($null -ne $item) { "$name=$($item.Current.Name)" }
        } catch { "$name unavailable" }
    }
    $labels -join '; '
}
function Named([Windows.Automation.AutomationElement]$Root, [string]$Label) {
    $Root.FindFirst($scope, $cond::new($nameProperty,$Label))
}
function Start-Workbench {
    $script:process = Start-Process -FilePath $app -WorkingDirectory (Split-Path $app) -PassThru
    $script:window = Wait-For {
        $script:process.Refresh()
        if ($script:process.MainWindowHandle -ne [IntPtr]::Zero) {
            [Windows.Automation.AutomationElement]::FromHandle($script:process.MainWindowHandle)
        }
    } 'the owned native Workbench window'
    if ($script:window.Current.ProcessId -ne $script:process.Id -or $script:window.Current.Name -cne 'INTA Desktop') {
        throw 'Unexpected host window.'
    }
    $script:mainHandle = [IntPtr]$script:window.Current.NativeWindowHandle
    $null = Wait-For { Named $script:window 'Technician directory' } 'the real first-launch directory'
}
function Find-SaveDialog {
    # GW_ENABLEDPOPUP can return the owner itself. Require both GW_OWNER and the exact process/name.
    $popup = [HostedSavedJobWindow]::GetWindow($script:mainHandle, 6)
    if ($popup -ne [IntPtr]::Zero -and $popup -ne $script:mainHandle -and
        [HostedSavedJobWindow]::GetWindow($popup,4) -eq $script:mainHandle) {
        try {
            $window = [Windows.Automation.AutomationElement]::FromHandle($popup)
            if ($window.Current.ProcessId -eq $script:process.Id -and $window.Current.Name -ceq 'Save local job') { $window }
        } catch [Windows.Automation.ElementNotAvailableException] {
            # The popup may close between the native lookup and UIA; the bounded waiter observes again.
        }
    }
}
function Close-Workbench([switch]$Failed) {
    if ($null -eq $script:process) { return }
    try {
        if (!$script:process.HasExited) {
            if ($Failed) {
                $script:process.Kill()
                if (!$script:process.WaitForExit(6000)) { Write-Warning 'Timed out cleaning up the exact failed fixture.' }
            } elseif (!$script:process.CloseMainWindow() -or !$script:process.WaitForExit(6000)) {
                $script:process.Kill()
                $null = $script:process.WaitForExit(6000)
                throw 'The exact fixture did not close cleanly.'
            } elseif ($script:process.ExitCode -ne 0) {
                throw "The exact fixture closed with exit code $($script:process.ExitCode)."
            }
        } elseif (!$Failed) { throw 'The exact fixture had already exited before the requested clean close.' }
    } finally {
        $script:process.Dispose()
        $script:process = $null
        $script:window = $null
        $script:mainHandle = [IntPtr]::Zero
    }
}
function Select-Navigation([string]$Title) {
    $item = Wait-For { Named $script:window $Title } "native $Title navigation"
    $item.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
}
function Invoke-Owned([Windows.Automation.AutomationElement]$Root, [string]$Caption) {
    $item = Wait-For { Named $Root $Caption } "the actual $Caption control"
    $item.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Read-JobNotes([string]$Expected) {
    $view = Wait-For { Named $script:window 'Read-only saved job notes' } 'authored notes on the native saved job'
    $pattern = $view.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
    if (!$pattern.Current.IsReadOnly -or
        $pattern.Current.Value.Replace([string][char]13,'') -cne $Expected.Replace([string][char]13,'')) {
        throw 'Native saved job notes changed or became editable on readback.'
    }
}
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    Start-Workbench
    Select-Navigation 'Playbooks'
    $search = Wait-For { Named $script:window 'Search all tools, playbooks and methods' } 'ordinary Playbooks search'
    $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('My print job is stuck in the print queue on Windows 11')
    $row = Wait-For {
        $list = Named $script:window 'Workspace results'
        if ($list) { Named $list 'Restore printing without breaking other queues' }
    } 'the canonical printer Playbook result'
    $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    'Fixture stage: canonical printer Playbook selected.'
    Invoke-Owned $script:window 'Save local job...'
    $child = Wait-For { Find-SaveDialog } 'the exact owned native save job dialog'
    'Fixture stage: exact native save dialog opened.'
    $jobTitle = 'Authored caf' + [char]0x00e9 + ' printer job'
    $jobNotes = 'Keep the known queue.' + [Environment]::NewLine + 'Nothing has run or been billed.'
    $titleControl = Wait-For { Named $child 'Local job title' } 'the authored job title field'
    $noteControl = Wait-For { Named $child 'Local job notes' } 'the authored job notes field'
    $titleControl.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($jobTitle)
    $noteControl.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($jobNotes)
    Invoke-Owned $child 'Save job'
    Read-JobNotes $jobNotes
    'Fixture stage: saved read-only notes rendered.'
    $first = @(& $core saved-jobs list | ConvertFrom-Json)
    if ($LASTEXITCODE -or $first.Count -ne 1 -or $first[0].title -cne $jobTitle -or
        $first[0].playbook_id -cne 'printer-repair') { throw 'Wrong authored local job in the durable index.' }
    $id = [string]$first[0].id
    $before = & $core saved-jobs show $id
    if ($LASTEXITCODE) { throw 'Authored saved job did not read back.' }
    $firstProcess = $script:process.Id
    Close-Workbench
    'Fixture stage: first process closed normally.'

    Start-Workbench
    if ($script:process.Id -eq $firstProcess) { throw 'The reopened instance must be a separate process.' }
    Select-Navigation 'Saved jobs'
    $same = Wait-For {
        $list = Named $script:window 'Workspace results'
        if ($list) { Named $list $jobTitle }
    } 'the same saved job result after a clean restart'
    $same.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Read-JobNotes $jobNotes
    $after = & $core saved-jobs show $id
    if ($LASTEXITCODE -or $before -cne $after) { throw 'Opening after a restart changed the authored saved job.' }
    $record = $after | ConvertFrom-Json
    if ($record.status -cne 'saved-local-draft' -or $record.PSObject.Properties['timer'] -or
        $record.PSObject.Properties['invoice'] -or $record.PSObject.Properties['phone']) {
        throw 'Reopening a local job must not start billing, a timer, or a phone merge.'
    }
    Invoke-Owned $script:window 'Open linked Playbook'
    $null = Wait-For {
        $heading = Named $script:window 'Playbooks'
        $entry = Named $script:window 'Restore printing without breaking other queues'
        if ($heading -and $entry) { $entry }
    } 'the same Playbook linked to the reopened job'
    Close-Workbench
    'Actual Workbench saved job: authored offline draft saved and reopened after native restart, exact notes/ID preserved, linked Playbook opened, no timer, invoice, or phone import.'
} catch {
    try { Close-Workbench -Failed } catch { Write-Warning 'Failed to dispose the exact failed fixture.' }
    throw
} finally {
    [Console]::OutputEncoding = $consoleEncoding
}
