param([Parameter(Mandatory)][string]$Executable)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
# Compile and exercise the pure classifier before starting the disposable app.
# No window enumeration or caption query occurs on a successful startup.
if (-not ('IntaWorkspaceLifecycle' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class IntaWorkspaceLifecycle {
    delegate bool WindowCallback(IntPtr window, IntPtr unused);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr unused);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int GetClassNameW(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int GetWindowTextW(IntPtr window, StringBuilder text, int capacity);

    static bool BelongsTo(IntPtr window, uint expected) {
        uint actual;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out actual) != 0 && actual == expected;
    }
    static string WindowClass(string text) {
        if (String.IsNullOrEmpty(text)) return "unavailable";
        if (text == "#32770") return "native-dialog";
        if (text.StartsWith("HwndWrapper[", StringComparison.Ordinal)) return "wpf-wrapper";
        return "other";
    }
    static string ExpectedCaption(string text) {
        if (String.IsNullOrEmpty(text)) return "empty-or-unavailable";
        if (text == "INTA Desktop") return "workspace";
        if (text == "INTA Desktop could not start") return "startup-error";
        return "other";
    }
    static string Observation(IntPtr window, string className, bool visible, IntPtr owner, string caption) {
        // Never publish an arbitrary HWND caption or class name.
        return "hwnd=" + window.ToInt64() + ", class=" + WindowClass(className)
            + ", visible-style=" + (visible ? "yes" : "no")
            + ", owner=" + (owner == IntPtr.Zero ? "none" : "present")
            + ", title=" + ExpectedCaption(caption);
    }
    public static bool CheckClassifications() {
        var hwnd = new IntPtr(42);
        return Observation(hwnd, "HwndWrapper[fixture]", true, IntPtr.Zero, "INTA Desktop")
                == "hwnd=42, class=wpf-wrapper, visible-style=yes, owner=none, title=workspace"
            && Observation(hwnd, "#32770", false, new IntPtr(7), "INTA Desktop could not start")
                == "hwnd=42, class=native-dialog, visible-style=no, owner=present, title=startup-error"
            && Observation(hwnd, "PrivateSyntheticClass", true, IntPtr.Zero, "PrivateSyntheticTitle")
                == "hwnd=42, class=other, visible-style=yes, owner=none, title=other"
            && Observation(hwnd, "", false, IntPtr.Zero, "")
                == "hwnd=42, class=unavailable, visible-style=no, owner=none, title=empty-or-unavailable";
    }
    public static string Describe(uint pid) {
        // Cross-process GetWindowTextW reads the top-level caption without
        // sending WM_GETTEXT to the target. Do not inspect controls, send
        // messages, invoke actions or query a foreign PID's title/class.
        using (var current = Process.GetCurrentProcess()) {
            if (pid == 0 || pid == (uint)current.Id) return "unavailable";
        }
        var windows = new List<string>();
        bool bounded = false;
        int visited = 0;
        var elapsed = Stopwatch.StartNew();
        bool completed = EnumWindows(delegate(IntPtr window, IntPtr unused) {
            if (++visited > 2048 || elapsed.ElapsedMilliseconds >= 500) {
                bounded = true; return false;
            }
            if (!BelongsTo(window, pid)) return true;
            if (windows.Count >= 16) { bounded = true; return false; }
            var className = new StringBuilder(128);
            var caption = new StringBuilder(128);
            GetClassNameW(window, className, className.Capacity);
            if (!BelongsTo(window, pid)) return true;
            GetWindowTextW(window, caption, caption.Capacity);
            bool visible = IsWindowVisible(window);
            IntPtr owner = GetWindow(window, 4); // GW_OWNER
            if (BelongsTo(window, pid))
                windows.Add(Observation(window, className.ToString(), visible, owner, caption.ToString()));
            return true;
        }, IntPtr.Zero);
        string state = bounded ? "current-desktop-bounded" : completed ? "current-desktop-complete" : "enumeration-unavailable";
        return "snapshot=" + state + ", observed=" + windows.Count + " [" + String.Join(" | ", windows.ToArray()) + "]";
    }
}
'@
}
if (-not [IntaWorkspaceLifecycle]::CheckClassifications()) {
    throw 'Process-owned lifecycle classification fixture failed.'
}
Write-Host 'Verified process-owned lifecycle classifications without reading windows.'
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
    if ($script:workspaceHandle -eq [IntPtr]::Zero) {
        # The normal first-window deadline has already expired. The snapshot
        # is failure evidence only and cannot adopt another HWND or pass CI.
        try {
            if ($p.HasExited) { return "$identity; main window not captured; process exited $($p.ExitCode)" }
            $snapshot = [IntaWorkspaceLifecycle]::Describe([uint32]$p.Id)
            $p.Refresh()
            if ($p.HasExited) { return "$identity; main window not captured; process exited $($p.ExitCode)" }
            return "$identity; main window not captured; owned lifecycle: $snapshot"
        } catch { return "$identity; main window not captured; owned lifecycle unavailable ($($_.Exception.GetType().Name))" }
    }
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
