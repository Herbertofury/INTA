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

$applicationCoverage = [Delegate]::CreateDelegate(
    [Func[Collections.Generic.Dictionary[string,object],string]],
    $workspace.GetMethod('ApplicationInventoryCoverage', $flags))
$noneObserved = 'no application registrations observed; some entries could not be read.'
$partialInventory = 'partial inventory; some entries could not be read.'
$summary = '{"source":"Windows uninstall registry","registeredApplications":0,"entriesUnavailable":3,"displayLimit":2000}'
$envelope = '{"schemaVersion":1,"kind":"applications","observations":[' + $summary + ']}'
$cases = @(
    ,@($envelope, $noneObserved)
    ,@($envelope.Replace('"registeredApplications":0', '"registeredApplications":7'), $partialInventory)
    ,@($envelope.Replace('"entriesUnavailable":3', '"entriesUnavailable":0'), '')
    ,@($envelope.Replace('"registeredApplications":0', '"registeredApplications":7').Replace('"entriesUnavailable":3', '"entriesUnavailable":0'), '')
    ,@($envelope.Replace('"registeredApplications":0', '"registeredApplications":2147483648'), $partialInventory)
    ,@($envelope.Replace('"entriesUnavailable":3', '"entriesUnavailable":2147483648'), $noneObserved)
    ,@($envelope.Replace('"schemaVersion":1', '"schemaVersion":2'), '')
    ,@($envelope.Replace('"schemaVersion":1', '"schemaVersion":"1"'), '')
    ,@($envelope.Replace('"applications"', '"startup"'), '')
    ,@($envelope.Replace('Windows uninstall registry', 'Other source'), '')
    ,@($envelope.Replace($summary, 'null'), '')
    ,@($envelope.Replace($summary, ''), '')
    ,@($envelope.Replace('"entriesUnavailable":3,', ''), '')
    ,@($envelope.Replace('"registeredApplications":0,', ''), '')
    ,@($envelope.Replace('"entriesUnavailable":3', '"entriesUnavailable":true'), '')
    ,@($envelope.Replace('"registeredApplications":0', '"registeredApplications":"0"'), '')
    ,@($envelope.Replace('"entriesUnavailable":3', '"entriesUnavailable":-1'), '')
    ,@($envelope.Replace('"registeredApplications":0', '"registeredApplications":-1'), '')
)
$checked = 0
foreach ($case in $cases) {
    [Collections.Generic.Dictionary[string,object]]$fixture = $serializer.DeserializeObject($case[0])
    $before = $serializer.Serialize($fixture)
    $status = [string]$applicationCoverage.Invoke($fixture)
    if (-not [string]::Equals($status, $case[1], [StringComparison]::Ordinal) -or
        -not [string]::Equals($before, $serializer.Serialize($fixture), [StringComparison]::Ordinal)) {
        throw 'An application inventory status misreported coverage or changed the input.'
    }
    $checked++
}
"Verified $checked synthetic Workbench application inventory coverage cases without reading the registry."

$servicingCoverage = [Delegate]::CreateDelegate(
    [Func[Collections.Generic.Dictionary[string,object],string]],
    $workspace.GetMethod('WindowsServicingCoverage', $flags))
$hotfixHistoryUnavailable = 'hotfix history unavailable; local restart indicators are shown.'
$indicators = '{"source":"Windows servicing registry","componentServicingRebootPending":false,"windowsUpdateRebootRequired":false,"pendingFileRenames":false}'
$history = '{"source":"Win32_QuickFixEngineering","status":"unavailable"}'
$servicingEnvelope = '{"schemaVersion":1,"kind":"updates","observations":[' + $indicators + ',' + $history + ']}'
$servicingCases = @(
    ,@($servicingEnvelope, $hotfixHistoryUnavailable)
    ,@($servicingEnvelope.Replace(':false', ':true'), $hotfixHistoryUnavailable)
    ,@($servicingEnvelope.Replace('"status":"unavailable"', '"status":"observed","reportedHotfixes":0'), '')
    ,@($servicingEnvelope.Replace('"status":"unavailable"', '"status":"observed","reportedHotfixes":7'), '')
    ,@($servicingEnvelope.Replace('"status":"unavailable"', '"status":"unavailable","reportedHotfixes":0'), '')
    ,@($servicingEnvelope.Replace('"status":"unavailable"', '"status":"Unavailable"'), '')
    ,@($servicingEnvelope.Replace('"schemaVersion":1', '"schemaVersion":2'), '')
    ,@($servicingEnvelope.Replace('"schemaVersion":1', '"schemaVersion":"1"'), '')
    ,@($servicingEnvelope.Replace('"updates"', '"applications"'), '')
    ,@($servicingEnvelope.Replace('Windows servicing registry', 'Other indicators'), '')
    ,@($servicingEnvelope.Replace('Win32_QuickFixEngineering', 'Other provider'), '')
    ,@($servicingEnvelope.Replace($history, 'null'), '')
    ,@($servicingEnvelope.Replace($history, $history + ',null'), '')
    ,@($servicingEnvelope.Replace($indicators + ',' + $history, $history + ',' + $indicators), '')
    ,@($servicingEnvelope.Replace('"pendingFileRenames":false', '"pendingFileRenames":null'), '')
    ,@($servicingEnvelope.Replace('"pendingFileRenames":false', '"pendingFileRenames":0'), '')
)
$servicingChecked = 0
foreach ($case in $servicingCases) {
    [Collections.Generic.Dictionary[string,object]]$fixture = $serializer.DeserializeObject($case[0])
    $before = $serializer.Serialize($fixture)
    $status = [string]$servicingCoverage.Invoke($fixture)
    if (-not [string]::Equals($status, $case[1], [StringComparison]::Ordinal) -or
        -not [string]::Equals($before, $serializer.Serialize($fixture), [StringComparison]::Ordinal)) {
        throw 'A Windows servicing status misreported coverage or changed the input.'
    }
    $servicingChecked++
}
"Verified $servicingChecked synthetic Workbench servicing coverage cases without querying Windows."

# Known null battery values display an em dash; valid zero and missing fields stay distinct.
$dash = [char]0x2014
$powerBattery = '{"schemaVersion":1,"kind":"power","observations":[{"source":"Battery","chargeRemainingPercent":null,"batteryStatusCode":0}]}'
$batteryCases = @(
    ,@($powerBattery, $true, "Charge Remaining Percent  $dash", 'Battery Status Code  0')
    ,@($powerBattery.Replace('"batteryStatusCode":0', '"batteryStatusCode":null'), $true, "Charge Remaining Percent  $dash", "Battery Status Code  $dash")
    ,@($powerBattery.Replace('"chargeRemainingPercent":null,', ''), $true, 'Battery Status Code  0', '')
    ,@($powerBattery.Replace('"chargeRemainingPercent":null', '"chargeRemainingPercent":0'), $true, 'Charge Remaining Percent  0', 'Battery Status Code  0')
    ,@($powerBattery.Replace('"kind":"power"', '"kind":"unknown"'), $true, "Charge Remaining Percent  ", '')
    ,@($powerBattery.Replace('"source":"Battery"', '"source":"Unknown"'), $true, "Charge Remaining Percent  ", '')
    ,@($powerBattery, $false, "Charge Remaining Percent  ", '')
)
$batteryChecked = 0
foreach ($case in $batteryCases) {
    $batteryChecked++
    [Collections.Generic.Dictionary[string,object]]$fixture = $serializer.DeserializeObject($case[0])
    $before = $serializer.Serialize($fixture)
    $text = $plain.Invoke($fixture, 0, $case[1])
    $markdown = $handoff.Invoke('Battery fixture', $fixture, $case[1])
    $textWithFinalNewline = $text + $newline
    foreach ($expected in @($case[2], $case[3])) {
        if ($expected.Length -eq 0) { continue }
        if ($textWithFinalNewline.IndexOf("${newline}  $expected$newline", [StringComparison]::Ordinal) -lt 0) {
            throw "Synthetic Workbench battery export case ${batteryChecked}: wrong Text finding."
        }
        if ($markdown.IndexOf("${newline}      $expected$newline", [StringComparison]::Ordinal) -lt 0) {
            throw "Synthetic Workbench battery export case ${batteryChecked}: wrong Markdown finding."
        }
    }
    if ($case[0] -notmatch 'chargeRemainingPercent' -and
        ($text.Contains('Charge Remaining Percent') -or $markdown.Contains('Charge Remaining Percent'))) {
        throw "Synthetic Workbench battery export case ${batteryChecked}: invented an absent field."
    }
    if (-not [string]::Equals($before, $serializer.Serialize($fixture), [StringComparison]::Ordinal)) {
        throw "Synthetic Workbench battery export case ${batteryChecked}: changed the input report."
    }
}
"Verified $batteryChecked synthetic Workbench battery export cases without reading Windows."
