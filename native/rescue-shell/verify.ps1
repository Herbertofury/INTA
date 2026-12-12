[CmdletBinding()]
param([Parameter(Mandatory)][string]$TargetDir)
$ErrorActionPreference='Stop'
$env:CARGO_TARGET_DIR=[IO.Path]::GetFullPath($TargetDir)
$tests=Join-Path $env:CARGO_TARGET_DIR 'rescue-tests'
[void][IO.Directory]::CreateDirectory($tests)
Push-Location $PSScriptRoot
try {
 $matrix=Import-Csv -LiteralPath tools/comparison.tsv -Delimiter ([char]9)
 foreach ($row in $matrix){
   if (!$row.tool -or !$row.status -or !$row.evidence -or !$row.reference){throw 'Incomplete comparison record'}
 }
 foreach ($baseline in @('Hiren-2.0.0','MediCat-21.12')) {
   $expected=if($baseline -eq 'Hiren-2.0.0'){102}else{158}
   if(@($matrix|Where-Object baseline -eq $baseline).Count -lt $expected){ throw "Missing $baseline rows" }
 }
 cargo test --locked
 if($LASTEXITCODE){throw 'Shell tests failed'}
 foreach ($name in @('stage','diagnostics')) {
   $test=Join-Path $tests "$name.exe"
   rustc --edition=2024 --test -Dwarnings "tools/$name.rs" -o $test
   if($LASTEXITCODE){throw "$name compilation failed"}
   & $test
   if($LASTEXITCODE){throw "$name tests failed"}
 }
 cargo rustc --locked --release -- -C target-feature=+crt-static
 if($LASTEXITCODE){throw 'Shell compilation failed'}
 Get-FileHash -LiteralPath (Join-Path $env:CARGO_TARGET_DIR 'release/inta-rescue.exe')
} finally {Pop-Location}
