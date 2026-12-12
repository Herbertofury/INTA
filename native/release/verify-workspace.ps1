param([Parameter(Mandatory)][string]$Executable,[switch]$PlaybooksOnly)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$app = (Resolve-Path -LiteralPath $Executable).Path
$folder = Split-Path $app
if (Test-Path -LiteralPath (Join-Path $folder 'state/maintenance-view.v1')) {
    throw 'First-launch proof requires a freshly extracted fixture without a saved navigation preference.'
}
$window = $null
$p = Start-Process -FilePath $app -WorkingDirectory $folder -PassThru
$condition = [Windows.Automation.PropertyCondition]
$scope = [Windows.Automation.TreeScope]::Descendants
function Identified([string]$Id) {
    if ($null -ne $window) {
        $window.FindFirst($scope,$condition::new([Windows.Automation.AutomationElement]::AutomationIdProperty,$Id))
    }
}
function Describe-Workspace {
    if ($null -eq $window) { return ('main window not captured, HWND=' + $p.MainWindowHandle) }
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
    $observations -join '; '
}
function Wait-For([scriptblock]$Read, [string]$Description) {
    $until = [DateTime]::UtcNow.AddSeconds(30)
    do {
        $p.Refresh()
        if ($p.HasExited) { throw "Desktop exited before $Description with $($p.ExitCode)" }
        $value = & $Read
        if ($value) { return $value }
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $until)
    throw "Timed out waiting for $Description. $(Describe-Workspace)"
}
try {
    $window = Wait-For {
        if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
            [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
        }
    } 'the original workspace'
    if ($window.Current.Name -ne 'INTA Desktop') { throw "Unexpected window: $($window.Current.Name)" }
    function Named([string]$Name) {
        $window.FindFirst($scope,$condition::new([Windows.Automation.AutomationElement]::NameProperty,$Name))
    }
    $null = Wait-For {
        $currentHeading = Identified 'WorkspaceHeading'
        if ($null -ne $currentHeading -and $currentHeading.Current.Name -ceq 'Technician directory') { $currentHeading }
    } 'the directory on first launch'
    $search = Named 'Search all tools, playbooks and methods'
    if (!$search) { throw 'Global search missing' }
    if (!$PlaybooksOnly) {
    $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('7-Zip')
    $null = Wait-For { Named 'Review installation for 7-Zip' } 'installation review'
    $null = Wait-For { Named 'Review launch for 7-Zip' } 'launch review'
    foreach ($name in @('Appearance Studio','Open offline hub','Scenarios','Local AI','Managed toolbox','Rescue media')) {
        if (!(Named $name)) { throw "Missing workspace feature: $name" }
    }
    }
    $playbooks = Named 'Playbooks'
    if ($null -eq $playbooks) { throw 'Existing native Playbooks navigation missing' }
    $playbooks.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $title = 'Restore printing without breaking other queues'
    $queueUrl = 'https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows'
    foreach ($windowsVersion in @(11,10)) {
        $search = Wait-For { Named 'Search all tools, playbooks and methods' } 'native Playbooks search'
        $value = $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
        # Force an observed empty state first; the previous version's selected row cannot satisfy this check.
        $value.SetValue('My print job is stuck in the print queue on Windows 99')
        $null = Wait-For { Named 'No matching records' } 'invalid-version negative control'
        $value.SetValue("My print job is stuck in the print queue on Windows $windowsVersion")
        $row = Wait-For {
            $results = Named 'Workspace results'
            if ($null -ne $results) { $results.FindFirst($scope,$condition::new([Windows.Automation.AutomationElement]::NameProperty,$title)) }
        } "canonical print-queue playbook for Windows $windowsVersion"
        $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
        $null = Wait-For { Named 'Reviewed platform compatibility' } 'reviewed Windows version instructions'
        $null = Wait-For { Named "Windows $windowsVersion" } "the exact version label in the native record"
        # Inspect the actual accessible action and approved address without invoking it.
        $null = Wait-For {
            $guide = Named 'Review official guide: Microsoft: print jobs stuck in the queue'
            if ($null -ne $guide -and $guide.Current.HelpText -ceq $queueUrl -and
                $guide.Current.ControlType -eq [Windows.Automation.ControlType]::Button) { $guide }
        } 'the accessible official Microsoft documentation action and its exact address'
    }
    if ($PlaybooksOnly) {
        Add-Type -AssemblyName System.Windows.Forms
        $row.SetFocus()
        if (!$row.Current.HasKeyboardFocus) { throw 'Native result row could not receive keyboard focus' }
        [System.Windows.Forms.SendKeys]::SendWait('^k')
        $null = Wait-For {
            $entry = Named 'Search all tools, playbooks and methods'
            if ($entry -and $entry.Current.HasKeyboardFocus) { $entry }
        } 'native Control+K keyboard focus in Playbooks'
        'Actual native Playbooks: Windows 11 and 10 searches, exact official guide action and Control+K focus passed; nothing opened.'
        return
    }
    $diag = Named 'Diagnostics'
    $diag.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $null = Wait-For { Named 'Capability diagnostics' } 'native diagnostics entry point'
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
