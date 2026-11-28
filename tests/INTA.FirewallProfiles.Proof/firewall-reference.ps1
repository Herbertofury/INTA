# Disposable hosted Windows verifier only. No settings, rules or IDs are emitted.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function ToKnownBoolean([string]$value) {
    if ($value -ceq 'True') { return $true }
    if ($value -ceq 'False') { return $false }
    return $null # Unconfigured/unknown isn't a concrete boolean.
}

try {
    if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') { exit 2 }
    $active = @(Get-NetFirewallProfile -PolicyStore ActiveStore)
    $local = @(Get-NetFirewallProfile -PolicyStore PersistentStore)
    if ($active.Count -ne 3 -or $local.Count -ne 3) { exit 3 }
    # Per Microsoft, the COM getter is local policy, not effective policy.
    # Keep separate so the caller can compare it only where the stores agree.
    $fw = New-Object -ComObject HNetCfg.FwPolicy2
    $names = [ordered]@{ Domain = 1; Private = 2; Public = 4 }
    $rows = foreach ($name in $names.Keys) {
        $a = @($active | Where-Object { $_.Name -ceq $name })
        $b = @($local | Where-Object { $_.Name -ceq $name })
        if ($a.Count -ne 1 -or $b.Count -ne 1) { exit 3 }
        $property = $fw.PSObject.Members['FirewallEnabled']
        if ($property -isnot [System.Management.Automation.PSParameterizedProperty]) { exit 3 }
        $com = $property.Invoke([object[]]@([int]$names[$name]))
        if ($com -isnot [bool]) { exit 3 }
        [pscustomobject]@{ profile = $name; active = (ToKnownBoolean $a[0].Enabled);
            local = (ToKnownBoolean $b[0].Enabled); com = $com }
    }
    ConvertTo-Json -InputObject @($rows) -Compress
} catch {
    # Do not disclose Windows error records, provider details or paths.
    exit 3
}
