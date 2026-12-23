param([Parameter(Mandatory = $true)][string]$DisposablePortableZip)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
# The hosted runner's UIA provider may expose the owned MessageBox but no child
# text elements. Read only its own visible Win32 static controls in that case.
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class IntaFixtureDialog {
    delegate bool ChildCallback(IntPtr window, IntPtr state);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, ChildCallback callback, IntPtr state);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageTimeoutW", SetLastError=true)]
    static extern IntPtr ReadMessage(IntPtr window, uint message, UIntPtr wParam, StringBuilder value, uint flags, uint timeout, out UIntPtr result);
    [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", SetLastError=true)]
    static extern IntPtr SendMessage(IntPtr window, uint message, UIntPtr wParam, IntPtr value, uint flags, uint timeout, out UIntPtr result);
    static bool Owns(IntPtr window, uint expected) {
        uint pid;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out pid) != 0 && pid == expected;
    }
    static string ClassName(IntPtr window) {
        var name = new StringBuilder(128);
        GetClassName(window, name, name.Capacity);
        return name.ToString();
    }
    static string Text(IntPtr window) {
        var value = new StringBuilder(8192);
        UIntPtr copied;
        if (ReadMessage(window, 0x000D, new UIntPtr((uint)value.Capacity), value, 2, 2000, out copied) == IntPtr.Zero)
            throw new InvalidOperationException("Owned fixture control did not respond to WM_GETTEXT.");
        if (copied.ToUInt64() >= (ulong)value.Capacity - 1) throw new InvalidOperationException("Fixture dialog text exceeded bound.");
        return value.ToString();
    }
    public static string Read(IntPtr dialog, uint pid) {
        if (!Owns(dialog, pid) || !IsWindowVisible(dialog) || ClassName(dialog) != "#32770")
            throw new InvalidOperationException("The native window is not the owned visible dialog.");
        var labels = new List<string>();
        Exception failure = null;
        EnumChildWindows(dialog, delegate(IntPtr window, IntPtr unused) {
            if (!Owns(window,pid) || !IsWindowVisible(window) || ClassName(window) != "Static") return true;
            int type = GetWindowLong(window, -16) & 0x1f;
            if (type != 0 && type != 1 && type != 2 && type != 11 && type != 12) return true;
            try { labels.Add(Text(window)); }
            catch (Exception error) { failure = error; return false; }
            return true;
        }, IntPtr.Zero);
        if (failure != null) throw failure;
        return String.Join(" ", labels.ToArray());
    }
    [DllImport("user32.dll", SetLastError=true)] static extern bool PostMessage(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam);
    public static bool ClickOk(IntPtr dialog, uint pid) {
        if (!Owns(dialog,pid) || !IsWindowVisible(dialog) || ClassName(dialog) != "#32770") return false;
        var matches = new List<IntPtr>();
        var observed = new List<string>();
        Exception failure = null;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        do {
            matches.Clear(); observed.Clear();
            if (!Owns(dialog,pid) || !IsWindowVisible(dialog)) return false;
            EnumChildWindows(dialog, delegate(IntPtr window, IntPtr unused) {
                if (!Owns(window,pid)) return true;
                string cls = ClassName(window);
                if (observed.Count < 32)
                    observed.Add(cls + ":id=" + GetDlgCtrlID(window) + ", visible=" + IsWindowVisible(window)
                        + ", enabled=" + IsWindowEnabled(window));
                if (cls != "Button" || !IsWindowVisible(window)) return true;
                try {
                    if (Text(window).Replace("&","") == "OK") matches.Add(window);
                } catch (Exception error) { failure = error; return false; }
                return true;
            }, IntPtr.Zero);
            if (failure != null) throw failure;
            if (matches.Count != 0) break;
            System.Threading.Thread.Sleep(100);
        } while (clock.ElapsedMilliseconds < 2000);
        if (matches.Count != 1)
            throw new InvalidOperationException("Expected exactly one owned visible OK button; found " + matches.Count
                + ". Owned children: " + String.Join("; ", observed.ToArray()));
        IntPtr button = matches[0], parent = GetParent(button);
        int id = GetDlgCtrlID(button);
        if (!Owns(button,pid) || !IsWindowVisible(button) || !Owns(parent,pid) || id <= 0 || id > 65535)
            throw new InvalidOperationException("Owned OK button has no usable command identity: " + id);
        bool enabled = IsWindowEnabled(button);
        bool tabStop = (GetWindowLong(button,-16) & 0x10000) != 0;
        UIntPtr result;
        bool gotDefault = SendMessage(parent, 0x0400, UIntPtr.Zero, IntPtr.Zero, 2, 2000, out result) != IntPtr.Zero;
        bool defaultOk = gotDefault && (result.ToUInt64() & 0xFFFFFFFFUL) == (0x534B0000UL | (uint)id);
        if (!enabled || !(tabStop || defaultOk))
            throw new InvalidOperationException("Owned OK button unavailable: id=" + id + ", enabled=" + enabled
                + ", tabStop=" + tabStop + ", defaultOK=" + defaultOk);
        // BN_CLICKED is zero in the high word. Dispatch only the command
        // identity discovered on the unique verified disposable OK control.
        return PostMessage(parent, 0x0111, new UIntPtr((uint)id), button);
    }
}
'@
$zip = (Get-Item -LiteralPath $DisposablePortableZip).FullName
$temp = Join-Path ([IO.Path]::GetTempPath()) ("inta-launch-proof-" + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $temp
$portable = 'Portable ZIP: Extract the entire archive to a new folder, then open INTA Desktop.exe from that folder.'
$installed = 'MSI install: Open INTA Desktop from Start under the account that installed it. If it still fails, use the MSI from the same INTA Desktop release.'
try {
  foreach ($loss in @('manifest', 'base')) {
    $homeDir = Join-Path $temp $loss
    Expand-Archive -LiteralPath $zip -DestinationPath $homeDir
    $exe = Join-Path $homeDir 'INTA Desktop.exe'
    $manifest = Join-Path $homeDir 'base\manifest.json'
    foreach ($file in @($exe, $manifest, (Join-Path $homeDir 'channel.cer'), (Join-Path $homeDir 'inta-portable.marker'))) {
      if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Incomplete disposable fixture: $file" }
    }
    if ($loss -eq 'manifest') { Move-Item -LiteralPath $manifest -Destination (Join-Path $temp 'saved-manifest.json') }
    else { Move-Item -LiteralPath (Join-Path $homeDir 'base') -Destination (Join-Path $temp 'saved-base') }
    $p = Start-Process -FilePath $exe -WorkingDirectory $homeDir -PassThru
    try {
      $dialog = $null
      $timer = [Diagnostics.Stopwatch]::StartNew()
      while ($timer.Elapsed.TotalSeconds -lt 30) {
        $p.Refresh()
        if ($p.HasExited) { throw "Launcher exited before showing the dialog: $($p.ExitCode)" }
        if ($p.MainWindowHandle -ne 0) {
          $candidate = [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
          if ($candidate.Current.ProcessId -eq $p.Id -and $candidate.Current.Name -eq 'INTA could not start') {
            $dialog = $candidate
            break
          }
        }
        Start-Sleep -Milliseconds 150
      }
      if (!$dialog -or $dialog.Current.IsOffscreen) { throw "No visible INTA error dialog for $loss" }
      $scope = [Windows.Automation.TreeScope]::Descendants
      $type = [Windows.Automation.AutomationElement]::ControlTypeProperty
      $textCondition = [Windows.Automation.PropertyCondition]::new($type, [Windows.Automation.ControlType]::Text)
      $descendants = $dialog.FindAll($scope, $textCondition)
      $text = (@(foreach ($node in $descendants) { $node.Current.Name }) -join ' ') -replace '\s+', ' '
      if ([string]::IsNullOrWhiteSpace($text)) {
        $text = ([IntaFixtureDialog]::Read($p.MainWindowHandle, [uint32]$p.Id)) -replace '\s+', ' '
        Write-Host "Read process-owned Win32 dialog text for $loss"
      }
      $a = $text.IndexOf($portable, [StringComparison]::Ordinal)
      $b = $text.IndexOf($installed, [StringComparison]::Ordinal)
      if ($a -le 0 -or $b -lt ($a + $portable.Length) -or $text.Substring(0, $a) -notmatch 'manifest\.json') {
        # A disposable runner path is not needed to diagnose this assertion.
        $safeText = $text.Replace($temp, '<fixture>')
        Write-Host "Dialog text for $loss (nodes=$($descendants.Count), portableIndex=$a, installedIndex=$b): $safeText"
        throw "Missing original diagnostic or recovery guidance for $loss"
      }
      $condition = [Windows.Automation.AndCondition]::new(
        [Windows.Automation.PropertyCondition]::new($type, [Windows.Automation.ControlType]::Button),
        [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, 'OK'))
      $ok = $dialog.FindFirst($scope, $condition)
      if ($ok) {
        if (!$ok.Current.IsEnabled -or $ok.Current.IsOffscreen -or !$ok.Current.IsKeyboardFocusable) {
          throw "No usable OK control for $loss"
        }
        $ok.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
      } elseif (![IntaFixtureDialog]::ClickOk($p.MainWindowHandle, [uint32]$p.Id)) {
        throw "No usable process-owned native OK control for $loss"
      }
      if (!$p.WaitForExit(5000) -or $p.ExitCode -ne 1) { throw "Unexpected error-dialog exit for $loss" }
      Write-Host "Verified process-owned startup dialog after removing $loss"
    } finally {
      if (!$p.HasExited) { $p.Kill(); $null = $p.WaitForExit(5000) }
      $p.Dispose()
    }
  }
} finally {
  Remove-Item -LiteralPath $temp -Recurse -Force
}
