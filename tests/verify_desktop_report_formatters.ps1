$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $PSVersionTable.PSEdition -ne 'Desktop' -or $PSVersionTable.PSVersion.Major -ne 5 -or
    $PSVersionTable.PSVersion.Minor -ne 1 -or -not [Environment]::Is64BitProcess) {
    throw 'Report formatter proof requires disposable x64 Windows PowerShell 5.1.'
}

# Read the already-verified CI fixture assembly without starting its entry point or locking the file.
$path = Join-Path $env:RUNNER_TEMP 'inta-portable/base/inta-desktop.exe'
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($path))
$flags = [Reflection.BindingFlags]'NonPublic,Static'
$workspace = $assembly.GetType('Inta.Desktop.Workspace', $true)
$jsonType = $assembly.GetType('Inta.Desktop.Json', $true)

# Strongly typed delegates avoid relying on PowerShell-wrapped reflection object[] arguments.
$makeSerializer = [Delegate]::CreateDelegate([Func[object]], $jsonType.GetMethod('Serializer', $flags))
$plain = [Delegate]::CreateDelegate(
    [Func[Collections.Generic.Dictionary[string,object],int,bool,string]],
    $workspace.GetMethod('PlainReport', $flags))
$handoff = [Delegate]::CreateDelegate(
    [Func[string,Collections.Generic.Dictionary[string,object],bool,string]],
    $workspace.GetMethod('Handoff', $flags))
$serializer = $makeSerializer.Invoke()
[Collections.Generic.Dictionary[string,object]]$report = $serializer.DeserializeObject('{"schemaVersion":1,"observations":[]}')
if (-not ($report['schemaVersion'] -is [int])) { throw 'The report fixture schema was not parsed as Int32.' }
$before = $serializer.Serialize($report)

$newline = [Environment]::NewLine
$text = $plain.Invoke($report, 0, $true)
$markdown = $handoff.Invoke('Formatter fixture', $report, $true)
if ($text.IndexOf("Observations$newline  None reported.", [StringComparison]::Ordinal) -lt 0 -or
    $markdown.IndexOf("    Observations$newline      None reported.", [StringComparison]::Ordinal) -lt 0) {
    throw 'The empty observations cue did not appear in both real report formatters.'
}
if ($plain.Invoke($report, 0, $false).Contains('None reported.') -or
    $handoff.Invoke('Formatter fixture', $report, $false).Contains('None reported.') -or
    -not [string]::Equals($before, $serializer.Serialize($report), [StringComparison]::Ordinal)) {
    throw 'The report cue changed an unrelated report mode or modified the input.'
}
'Verified both Workbench report formatters in memory without launching the app.'
