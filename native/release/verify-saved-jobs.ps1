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
$cond = [Windows.Automation.PropertyCondition]
$scope = [Windows.Automation.TreeScope]::Descendants
$nameProperty = [Windows.Automation.AutomationElement]::NameProperty
$script:process = $null
$script:window = $null
function Wait-For([scriptblock]$Get, [string]$Description) {
    $until = [DateTime]::UtcNow.AddSeconds(35)
    do {
        if ($script:process.HasExited) { throw "Fixture process exited before $Description." }
        $item = & $Get
        if ($item) { return $item }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $until)
    throw "Timed out waiting for $Description."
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
    if ($script:window.Current.ProcessId -ne $script:process.Id) { throw 'Unexpected host window.' }
}
function Close-Workbench {
    if ($null -eq $script:process) { return }
    try {
        if (!$script:process.HasExited -and
            (!$script:process.CloseMainWindow() -or !$script:process.WaitForExit(6000))) {
            throw 'The exact fixture did not close cleanly.'
        }
    } finally {
        if (!$script:process.HasExited) { $script:process.Kill() }
        $script:process.Dispose()
        $script:process = $null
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
    Start-Workbench
    Select-Navigation 'Playbooks'
    $search = Wait-For { Named $script:window 'Search all tools, playbooks and methods' } 'ordinary Playbooks search'
    $search.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue('printer')
    $null = Wait-For { Named $script:window 'Restore printing without breaking other queues' } 'real printer Playbook'
    Invoke-Owned $script:window 'Save local job...'
    $pidProperty = [Windows.Automation.AutomationElement]::ProcessIdProperty
    $child = Wait-For {
        $c = [Windows.Automation.AndCondition]::new(
            $cond::new($nameProperty,'Save local job'),
            $cond::new($pidProperty,$script:process.Id))
        [Windows.Automation.AutomationElement]::RootElement.FindFirst([Windows.Automation.TreeScope]::Children,$c)
    } 'owned save job dialog'
    $jobTitle = 'Authored caf' + [char]0x00e9 + ' printer job'
    $jobNotes = 'Keep the known queue.' + [Environment]::NewLine + 'Nothing has run or been billed.'
    (Named $child 'Local job title').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($jobTitle)
    (Named $child 'Local job notes').GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($jobNotes)
    Invoke-Owned $child 'Save job'
    Read-JobNotes $jobNotes
    $first = @(& $core saved-jobs list | ConvertFrom-Json)
    if ($LASTEXITCODE -or $first.Count -ne 1 -or $first[0].title -cne $jobTitle -or
        $first[0].playbook_id -cne 'printer-repair') { throw 'Wrong authored local job in the durable index.' }
    $id = [string]$first[0].id
    $before = & $core saved-jobs show $id
    if ($LASTEXITCODE) { throw 'Authored saved job did not read back.' }
    Close-Workbench

    Start-Workbench
    Select-Navigation 'Saved jobs'
    $same = Wait-For { Named $script:window $jobTitle } 'same local job after a clean restart'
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
    'Actual Workbench saved job: authored offline draft saved and reopened after native restart, exact notes/ID preserved, linked Playbook opened, no timer, invoice, or phone import.'
} finally { Close-Workbench }
