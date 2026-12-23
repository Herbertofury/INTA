param([Parameter(Mandatory = $true)][string]$DisposablePortableZip)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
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
      if (!$ok -or !$ok.Current.IsEnabled -or $ok.Current.IsOffscreen -or !$ok.Current.IsKeyboardFocusable) {
        throw "No usable OK control for $loss"
      }
      $ok.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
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
