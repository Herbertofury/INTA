# pwsh -NoProfile -File tests/verify_integrated_state.ps1
# Only the preflight and inheritance boundary. All paths and launches are fakes;
# the host's real INTA_DATA_DIR, UI automation and process cleanup never run here.
$ErrorActionPreference = 'Stop'
$path = Join-Path $PSScriptRoot '../native/desktop/verify-integrated.ps1'
$code = [IO.File]::ReadAllText($path).Replace([string][char]13, '')
$tokens = $errors = $null
$null = [Management.Automation.Language.Parser]::ParseInput($code, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw $errors[0] }
function Slice([string]$from,[string]$to) {
    $a = $code.IndexOf($from,[StringComparison]::Ordinal)
    if ($a -lt 0) { throw "Missing anchor: $from" }
    $b = $code.IndexOf($to,$a,[StringComparison]::Ordinal)
    if ($b -le $a) { throw "Missing anchor: $to" }
    $code.Substring($a,$b-$a)
}
$parts = @(
    Slice '$dir = (Resolve-Path' 'if($EvidenceDirectory){'
    Slice '$app = Join-Path' '$existing = @(Get-Process'
    (Slice 'function Result($root,' ("try {" + [char]10 + '    $root=Until')).Split([char]10,2)[1]
)
$key = 'INTA_FIXTURE_' + [Guid]::NewGuid().ToString('N')
$probe = ($parts -join [char]10).Replace('$env:INTA_DATA_DIR',('$env:' + $key))
$probe = $probe.Replace('[IO.Directory]','[MockPaths]').Replace('[IO.Path]','[MockPaths]').Replace('[IO.File]','[MockPaths]')
$probe = $probe.Replace('Resolve-Path','Resolve-MockPath').Replace('Join-Path','Join-MockPath')
$probe = $probe.Replace('Test-Path','Test-MockPath').Replace('Start-Process','Start-MockProcess')
$body = [scriptblock]::Create($probe)
foreach ($command in $body.Ast.FindAll({param($node) $node -is [Management.Automation.Language.CommandAst]},$true)) {
    if ($command.GetCommandName() -notin 'Resolve-MockPath','Join-MockPath','Test-MockPath','Start-MockProcess') {
        throw "Unexpected fixture command: $command"
    }
}

class MockPaths {
    static [int] $Created
    static [bool] Exists([string]$path) { return $path -eq 'already used' }
    static [string] GetFullPath([string]$path) { return $path }
    static [string] CreateDirectory([string]$path) { [MockPaths]::Created++; return $path }
}
function Resolve-MockPath($LiteralPath) {
    if ($LiteralPath -eq 'missing') { throw 'Missing manifest' }
    [pscustomobject]@{Path=$LiteralPath}
}
function Join-MockPath($directory,$name) { "$directory/$name" }
function Test-MockPath($LiteralPath,$PathType) {
    return $mode -ne 'missing payload' -or $LiteralPath -ne 'build/inta-views.exe'
}
function Start-MockProcess($FilePath,$ArgumentList,$WorkingDirectory,[switch]$PassThru,$WindowStyle) {
    if ([MockPaths]::Created -ne 1 -or [Environment]::GetEnvironmentVariable($key) -cne $StateRoot) {
        throw 'Wrong inherited state'
    }
    $starts.Add("$FilePath|$WorkingDirectory|$($ArgumentList -join ' ')|$PassThru|$WindowStyle")
    if ($mode -eq "throw $($starts.Count)") { throw 'Simulated launch failure' }
    $process = [pscustomobject]@{ExitCode=2;Name=$FilePath;Timeout=($mode -eq 'timeout')}
    $process | Add-Member ScriptMethod WaitForExit { param($ms) $ms -eq 5000 -and !$this.Timeout }
    $process
}

$matrix = @(
    ,@('missing manifest', 'Missing manifest', 0, 0)
    ,@('missing payload', 'Missing payload file inta-views.exe', 0, 0)
    ,@('existing', 'Choose a new disposable state directory.', 0, 0)
    ,@('throw 1', 'Simulated launch failure', 1, 1)
    ,@('throw 2', 'Simulated launch failure', 1, 2)
    ,@('timeout', 'An invalid view invocation opened a window.', 1, 1)
    ,@('throw 3', 'Simulated launch failure', 1, 3)
    ,@('ok', '', 1, 3)
)
try {
    $checks = 0
    foreach ($prior in @($null,'existing [profile]','')) {
        if ($null -ne $prior) { [Environment]::SetEnvironmentVariable($key,$prior) }
        $before = [Environment]::GetEnvironmentVariable($key)
        if ($null -eq $prior -and $null -ne $before) { throw "Fixture name is not fresh" }
        foreach ($case in $matrix) {
            $mode,$expected,$creates,$launches = $case
            [MockPaths]::Created = 0
            $starts = [Collections.Generic.List[string]]::new()
            $hostProcess = $null
            $Payload = 'build'
            $StateRoot = if ($mode -eq 'existing') { 'already used' } else { 'new temporary state' }
            $ExampleManifest = if ($mode -eq 'missing manifest') { 'missing' } else { 'example' }
            $failure = ''
            try { . $body } catch { $failure = $_.Exception.Message }
            if ($failure -cne $expected) { throw "Lost diagnostic ($mode): [$failure] vs [$expected]" }
            if (![object]::Equals([Environment]::GetEnvironmentVariable($key), $before)) { throw "Caller state leaked: $mode" }
            if ([MockPaths]::Created -ne $creates -or $starts.Count -ne $launches) { throw "Unexpected preflight effects: $mode" }
            if ($mode -eq 'ok') {
                $wanted = 'build/inta-views.exe||--view overview|True|Hidden',
                          'build/inta-views.exe||--view forge --run|True|Hidden',
                          'build/inta-desktop.exe|build||True|'
                if (($starts -join ';') -cne ($wanted -join ';') -or $hostProcess.Name -cne 'build/inta-desktop.exe') {
                    throw 'Startup contract changed'
                }
            }
            $checks++
        }
    }
    "PASS: $checks isolated preflight and launch-boundary cases; caller state, diagnostics and start arguments preserved."
} finally {
    if (Test-Path -LiteralPath "Env:$key") { Remove-Item -LiteralPath "Env:$key" }
}
