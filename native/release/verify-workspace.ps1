param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$app = (Resolve-Path -LiteralPath $Executable).Path
$folder = Split-Path $app
if (Test-Path -LiteralPath (Join-Path $folder 'state/maintenance-view.v1')) {
    throw 'First-launch proof requires a freshly extracted fixture without a saved navigation preference.'
}
$window = $null
$workspaceHandle = [IntPtr]::Zero
$p = Start-Process -FilePath $app -WorkingDirectory $folder -PassThru
$condition = [Windows.Automation.PropertyCondition]
$scope = [Windows.Automation.TreeScope]::Descendants
# Probe only the exact child process and its original main window. A transient
# stale UI Automation peer is not evidence that a control exists.
function Read-OwnedWorkspace {
    $handle = $p.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero) { return }
    if ($script:workspaceHandle -ne [IntPtr]::Zero -and $handle -ne $script:workspaceHandle) {
        throw "Workspace main handle changed: PID=$($p.Id), original=$script:workspaceHandle, current=$handle"
    }
    try {
        $root = [Windows.Automation.AutomationElement]::FromHandle($handle)
        if ($null -eq $root) { return }
        $identity = $root.Current
        if ($identity.ProcessId -ne $p.Id -or [IntPtr]$identity.NativeWindowHandle -ne $handle) {
            throw "Workspace UI Automation root did not belong to PID=$($p.Id), HWND=$handle"
        }
        if ($identity.Name -cne 'INTA Desktop') { throw "Unexpected process-owned window: $($identity.Name)" }
        $root
    } catch [Windows.Automation.ElementNotAvailableException] { return }
}
function Identified([string]$Id) {
    if ($null -ne $script:window) {
        $script:window.FindFirst($scope,$condition::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$Id))
    }
}
function Describe-Workspace {
    $p.Refresh()
    $identity = "PID=$($p.Id), original HWND=$script:workspaceHandle, current HWND=$($p.MainWindowHandle)"
    try { $script:window = Read-OwnedWorkspace } catch { return "$identity; root error=$($_.Exception.Message)" }
    if ($null -eq $script:window) { return "$identity; main window not captured" }
    $identity += "; root title='$($script:window.Current.Name)', offscreen=$($script:window.Current.IsOffscreen)"
    $observations = foreach ($id in @('WorkspaceHeading', 'WorkspaceStatus')) {
        try {
            $entry = Identified $id
            $name = if ($null -ne $entry) { [string]$entry.Current.Name } else { '(unavailable)' }
            if ($name.Length -gt 240) { $name = $name.Substring(0, 240) }
            "$id='$($name -replace '[
]', ' ')'"
        } catch { "$id=(UI Automation unavailable: $($_.Exception.GetType().Name))" }
    }
    try {
        $nav = Identified 'Navigation'
        $selection = $null
        if ($null -ne $nav -and $nav.TryGetCurrentPattern([Windows.Automation.SelectionPattern]::Pattern,[ref]$selection)) {
            $names = @($selection.Current.GetSelection() | ForEach-Object { $_.Current.Name })
            $observations += "Selection='$($names -join ', ')'"
        }
    } catch { $observations += "Selection=(UI Automation unavailable: $($_.Exception.GetType().Name))" }
    $identity + '; ' + ($observations -join '; ')
}
function Wait-For([scriptblock]$Read, [string]$Description, [switch]$FixedTimeoutMessage) {
    $until = [DateTime]::UtcNow.AddSeconds(30)
    do {
        $p.Refresh()
        if ($p.HasExited) { throw "Desktop exited before $Description with $($p.ExitCode)" }
        $value = $null
        try {
            if ($script:workspaceHandle -eq [IntPtr]::Zero) { $value = & $Read }
            else {
                $script:window = Read-OwnedWorkspace
                if ($null -ne $script:window) { $value = & $Read }
            }
        } catch [Windows.Automation.ElementNotAvailableException] {
            # Retry only the read under the original deadline, never a UI action.
            $value = $null
        }
        if ($FixedTimeoutMessage -and [DateTime]::UtcNow -ge $until) { break }
        if ($value) { return $value }
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $until)
    if ($FixedTimeoutMessage) { throw "Timed out waiting for $Description." }
    throw "Timed out waiting for $Description. $(Describe-Workspace)"
}
try {
    $window = Wait-For { Read-OwnedWorkspace } 'the original workspace'
    $workspaceHandle = [IntPtr]$window.Current.NativeWindowHandle
    Write-Host "Captured original Workspace PID=$($p.Id), HWND=$workspaceHandle"
    function Named([string]$Name) {
        if ($null -ne $script:window) {
            $script:window.FindFirst($scope,$condition::new([Windows.Automation.AutomationElement]::NameProperty,$Name))
        }
    }
    $null = Wait-For {
        $currentHeading = Identified 'WorkspaceHeading'
        if ($null -ne $currentHeading -and $currentHeading.Current.Name -ceq 'Technician directory') { $currentHeading }
    } 'the directory on first launch'
    $search = Named 'Search all tools, playbooks and methods'
    if (!$search) { throw 'Global search missing' }
    $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('7-Zip')
    $null = Wait-For { Named 'Review installation for 7-Zip' } 'installation review'
    $null = Wait-For { Named 'Review launch for 7-Zip' } 'launch review'
    $expectedResultHelp = 'Tool  ' + [char]0x00B7 + '  Productivity'
    $null = Wait-For {
        try {
            $results = Named 'Workspace results'
            if ($null -eq $results -or $results.Current.ControlType -ne [Windows.Automation.ControlType]::List) { return }
            $rows = @($results.FindAll($scope,$condition::new([Windows.Automation.AutomationElement]::NameProperty,'7-Zip')) |
                Where-Object { $_.Current.ControlType -eq [Windows.Automation.ControlType]::ListItem })
            # A named peer can appear before its bound HelpText is ready.
            if ($rows.Count -eq 1) { $actualResultHelp = $rows[0].Current.HelpText }
        } catch [Windows.Automation.ElementNotAvailableException] { return }
        catch { throw 'The 7-Zip catalog result HelpText could not be read from UI Automation.' }
        if ($rows.Count -gt 1) { throw 'The 7-Zip catalog result is ambiguous.' }
        if ($rows.Count -eq 0 -or [string]::IsNullOrEmpty($actualResultHelp)) { return }
        if (-not [string]::Equals($actualResultHelp, $expectedResultHelp, [StringComparison]::Ordinal)) {
            throw 'The 7-Zip catalog result returned nonempty HelpText that did not match its visible category.'
        }
        $true
    } 'the 7-Zip catalog result row with HelpText' -FixedTimeoutMessage
    'Verified 7-Zip catalog row HelpText without invoking its actions.'
    foreach ($name in @('Appearance Studio','Open offline hub','Scenarios','Local AI','Managed toolbox','Rescue media')) {
        if (!(Named $name)) { throw "Missing workspace feature: $name" }
    }
    $diag = Wait-For {
        $railCondition = [Windows.Automation.AndCondition]::new(
            $condition::new([Windows.Automation.AutomationElement]::NameProperty,'Workspace navigation'),
            $condition::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::List))
        $rail = $script:window.FindFirst($scope,$railCondition)
        if ($null -ne $rail) {
            $rowCondition = [Windows.Automation.AndCondition]::new(
                $condition::new([Windows.Automation.AutomationElement]::NameProperty,'Diagnostics'),
                $condition::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::ListItem))
            $row = $rail.FindFirst($scope,$rowCondition)
            if ($null -ne $row -and $row.Current.IsEnabled) { $row }
        }
    } 'the Diagnostics navigation row'
    $diag.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $null = Wait-For {
        $page = Identified 'WorkspaceHeading'
        if ($null -ne $page -and $page.Current.Name -ceq 'Diagnostics') { Named 'Capability diagnostics' }
    } 'native diagnostics entry point'
    $null = Wait-For { Named 'Review phone repair draft...' } 'the native Mobile draft review entry point'
    # Windows PowerShell wraps method arguments inside PSObject when invoking
    # reflection directly. Use a typed C# boundary with ordinary string/row values.
    Add-Type -TypeDefinition @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
public static class IntaPackagedMobileDraftCheck {
    private static IEnumerable Open(MethodInfo reader, string path) {
        return (IEnumerable)reader.Invoke(null, new object[] { path });
    }
    public static string[] Labels(MethodInfo reader, string path) {
        var result = new List<string>();
        foreach (object row in Open(reader, path)) {
            var field = row.GetType().GetField("Label", BindingFlags.NonPublic | BindingFlags.Instance);
            result.Add((string)field.GetValue(row));
        }
        return result.ToArray();
    }
    public static bool Refuses(MethodInfo reader, string path) {
        try { Open(reader, path); return false; }
        catch (TargetInvocationException error) {
            if (error.InnerException is InvalidDataException) return true;
            throw;
        }
    }
}
'@
    $binding = [Reflection.BindingFlags]'NonPublic,Static'
    $reader = [Reflection.Assembly]::LoadFile($app).GetType('Inta.Desktop.MobileDraftReader',$true)
    $read = $reader.GetMethod('ReadFile',$binding)
    $draftPath = Join-Path $env:RUNNER_TEMP ('intamobile-draft-' + [Guid]::NewGuid().ToString('N') + '.txt')
    $dash = [char]0x2014
    $report = "INTA repair plan draft`nNot approved. Nothing in this document runs or grants access.`n`n1. Run a malware scan $dash Review results`n2. Apply an optimization $dash Observe startup timing`n"
    try {
        [IO.File]::WriteAllText($draftPath,$report,([Text.UTF8Encoding]::new($false)))
        $original = (Get-FileHash -LiteralPath $draftPath -Algorithm SHA256).Hash
        $labels = @([IntaPackagedMobileDraftCheck]::Labels($read,[string]$draftPath))
        if ($labels.Count -ne 2 -or $labels[0] -cne 'Review results' -or $labels[1] -cne 'Observe startup timing') { throw 'The packaged reader lost draft order' }
        if ((Get-FileHash -LiteralPath $draftPath -Algorithm SHA256).Hash -cne $original) { throw 'Review changed the selected draft file' }
        [IO.File]::WriteAllText($draftPath,($report.Replace('2. Apply','3. Apply')),([Text.UTF8Encoding]::new($false)))
        if (![IntaPackagedMobileDraftCheck]::Refuses($read,[string]$draftPath)) { throw 'The packaged reader accepted a malformed order' }
    } finally {
        Remove-Item -LiteralPath $draftPath -ErrorAction SilentlyContinue
    }
    'Original directory, search, tool actions, diagnostic navigation, and strict Mobile draft readback passed.'
} finally {
    if (!$p.HasExited) {
        [void]$p.CloseMainWindow()
        if (!$p.WaitForExit(6000)) { $p.Kill() }
    }
    $p.Dispose()
}
