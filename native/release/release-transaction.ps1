# Keep incomplete Desktop releases private until all packaging gates pass.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Destination,
    [Parameter(Mandatory)][string]$WorkRoot,
    [Parameter(Mandatory)][scriptblock]$Assemble
)
$ErrorActionPreference = 'Stop'
$final = [IO.DirectoryInfo]::new($Destination)
if (!$final.Parent -or (Test-Path -LiteralPath $final.FullName)) {
    throw 'Select a new release output directory.'
}
[void][IO.Directory]::CreateDirectory($final.Parent.FullName)
[void][IO.Directory]::CreateDirectory($WorkRoot)
$stage = $pending = $null
try {
    # Only clean directories successfully created by this invocation.
    $id = [Guid]::NewGuid().ToString('N')
    $stage = New-Item -ItemType Directory -Path (Join-Path $WorkRoot "release-bundle-$id")
    $pending = New-Item -ItemType Directory -Path (Join-Path $final.Parent.FullName ".inta-pending-$id")
    # Stream build diagnostics, but only return the manifest receipt after the rename.
    $receipt = $null
    $msiName = 'INTA-Desktop-x64.msi'
    $pendingMsi = [IO.Path]::Combine($pending.FullName, $msiName)
    $reportMsi = $false
    & $Assemble $pending.FullName $stage.FullName | ForEach-Object {
        if ($_ -isnot [string]) {
            $receipt = $_
        } elseif ([string]::Equals($_, $pendingMsi, [StringComparison]::Ordinal)) {
            # Hold just make-msi.py's standalone output path until it is usable.
            $reportMsi = $true
        } else {
            $_
        }
    }
    if (!$receipt -or !$receipt.sourceDigest -or !$receipt.revision) {
        throw 'Missing Desktop release receipt.'
    }

    $packages = @($msiName, 'INTA-Desktop-portable-x64.zip')
    $expected = $packages + 'SHA256SUMS'
    $entries = $pending.GetFileSystemInfos()
    if ($entries.Length -ne $expected.Length) { throw 'Incomplete Desktop release output.' }
    foreach ($entry in $entries) {
        if ($entry -isnot [IO.FileInfo] -or $expected -cnotcontains $entry.Name -or
            ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Unexpected Desktop release output.'
        }
        if ($entry.Length -eq 0) { throw 'Empty Desktop release output.' }
    }

    # Re-read the final staged bytes against release.ps1's two exact checksum rows.
    $lines = foreach ($name in $packages) {
        $file = Join-Path $pending.FullName $name
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
        "$($hash.ToLowerInvariant())  $name"
    }
    $wanted = ($lines -join [Environment]::NewLine) + [Environment]::NewLine
    $sums = Join-Path $pending.FullName 'SHA256SUMS'
    if ([IO.FileInfo]::new($sums).Length -ne $wanted.Length -or
        ![String]::Equals([Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($sums)),
                          $wanted, [StringComparison]::Ordinal)) {
        throw 'Desktop checksum receipt does not match the staged packages.'
    }

    # Same-parent rename, not Move-Item: never merge into a concurrent winner.
    [IO.Directory]::Move($pending.FullName, $final.FullName)
    $pending = $null
    if ($reportMsi) { [IO.Path]::Combine($final.FullName, $msiName) }
    $receipt
} finally {
    foreach ($owned in @($pending, $stage)) {
        if ($null -eq $owned) { continue }
        try {
            [IO.Directory]::Delete($owned.FullName, $true)
        } catch {
            Write-Warning "Could not clean this build's temporary directory: $($owned.FullName)"
        }
    }
}
