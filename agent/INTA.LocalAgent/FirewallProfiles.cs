using System.ComponentModel;
using System.Diagnostics;
using System.Security;
using System.Text;
using System.Text.Json;

namespace INTA.LocalAgent;

internal enum FirewallRead { Observed, NotConfigured, Unsupported, Unavailable, Denied, TimedOut, Invalid, Stale }
internal enum FirewallEnabled { Unknown, Enabled, Disabled }

internal sealed record FirewallProfileState(string Profile, FirewallEnabled Enabled, FirewallRead Evidence);
internal sealed record FirewallProfileObservation(DateTimeOffset? SampledAtUtc, IReadOnlyList<FirewallProfileState> Profiles)
{
    // The observation is not policy, a finding, or repair authorization.
    // A consumer must check freshness when reviewing a captured snapshot.
    internal FirewallProfileObservation AtReviewTime(DateTimeOffset now)
    {
        if (SampledAtUtc is { } observed && (now < observed || now - observed >= TimeSpan.FromMinutes(1)))
            return FirewallProfiles.Unknown(FirewallRead.Stale);
        return this;
    }
}

internal static class FirewallProfiles
{
    private const int MaxChars = 256;
    internal static IReadOnlyList<string> Names { get; } = Array.AsReadOnly(new[] { "Domain", "Private", "Public" });
    internal const string Source = "windows-firewall-active-store";
    // System Windows PowerShell only; the script, module and query are fixed
    // and no caller strings reach the subprocess. No profiles or remoting.
    internal const string Query = """
        $ErrorActionPreference = 'Stop'
        $ProgressPreference = 'SilentlyContinue'
        $PSModuleAutoLoadingPreference = 'None'
        try {
            $module = "$PSHOME\Modules\NetSecurity\NetSecurity.psd1"
            if (-not [IO.File]::Exists($module)) { exit 12 }
            Microsoft.PowerShell.Core\Import-Module -Name $module
            $profiles = @(NetSecurity\Get-NetFirewallProfile -PolicyStore ActiveStore)
            if ($profiles.Count -ne 3) { exit 13 }
            foreach ($p in $profiles) {
                $name = [string]$p.Name
                if ($name -cnotin @('Domain', 'Private', 'Public')) { exit 13 }
                $enabled = switch -CaseSensitive ([string]$p.Enabled) {
                    'True' { 'enabled' }
                    'False' { 'disabled' }
                    'NotConfigured' { 'not-configured' }
                    default { 'unknown' }
                }
                [Console]::WriteLine($name + '=' + $enabled)
            }
            exit 0
        } catch {
            if ($_.CategoryInfo.Category -in 'PermissionDenied','SecurityError') { exit 11 }
            exit 12
        }
        """;

    internal static async Task<int> RunAsync(int extraArguments, TextWriter output, TextWriter errors)
    {
        if (extraArguments != 0)
        {
            errors.WriteLine("Usage: inta-agent --firewall-active-profiles");
            return 2;
        }

        var snapshot = (await CaptureAsync()).AtReviewTime(DateTimeOffset.UtcNow);
        await output.WriteLineAsync(JsonSerializer.Serialize(new
        {
            schema = 1, readOnly = true, source = Source,
            sampledAtUtc = snapshot.SampledAtUtc,
            profiles = snapshot.Profiles.Select(row => new
            {
                profile = row.Profile,
                enabled = EnabledValue(row.Enabled), evidence = EvidenceId(row.Evidence)
            })
        }));
        return 0; // A valid diagnostic report may contain unknown values.
    }

    internal static Task<FirewallProfileObservation> CaptureAsync() =>
        OperatingSystem.IsWindows() ? ReadWindowsAsync() : Task.FromResult(Unknown(FirewallRead.Unsupported));

    internal static bool? EnabledValue(FirewallEnabled enabled) =>
        enabled switch { FirewallEnabled.Enabled => true, FirewallEnabled.Disabled => false, _ => null };

    internal static string EvidenceId(FirewallRead evidence) => evidence switch
    {
        FirewallRead.NotConfigured => "not-configured", FirewallRead.TimedOut => "timed-out",
        _ => evidence.ToString().ToLowerInvariant()
    };

    internal static FirewallProfileObservation Unknown(FirewallRead reason) =>
        new(null, Array.AsReadOnly(Names.Select(name => new FirewallProfileState(name, FirewallEnabled.Unknown, reason)).ToArray()));

    internal static FirewallProfileObservation Decode(int exitCode, string? stdout, string? stderr, DateTimeOffset sampledAtUtc)
    {
        if (stdout is null || stderr is null || stdout.Length > MaxChars || stderr.Length != 0)
            return Unknown(FirewallRead.Invalid);
        if (exitCode != 0)
            return Unknown(exitCode switch { 11 when stdout.Length == 0 => FirewallRead.Denied, 13 => FirewallRead.Invalid, _ => FirewallRead.Unavailable });

        var rows = new Dictionary<string, (FirewallEnabled Enabled, FirewallRead Evidence)>(StringComparer.Ordinal);
        using var reader = new StringReader(stdout);
        while (reader.ReadLine() is { } line)
        {
            var pair = line.Split('=');
            if (pair.Length != 2 || !Names.Contains(pair[0], StringComparer.Ordinal) ||
                !rows.TryAdd(pair[0], pair[1] switch
                {
                    "enabled" => (FirewallEnabled.Enabled, FirewallRead.Observed),
                    "disabled" => (FirewallEnabled.Disabled, FirewallRead.Observed),
                    "not-configured" => (FirewallEnabled.Unknown, FirewallRead.NotConfigured),
                    _ => (FirewallEnabled.Unknown, FirewallRead.Invalid)
                }))
                return Unknown(FirewallRead.Invalid);
        }

        if (rows.Count != Names.Count || rows.Values.Any(x => x.Evidence == FirewallRead.Invalid))
            return Unknown(FirewallRead.Invalid);
        return new(sampledAtUtc, Array.AsReadOnly(Names.Select(name => new FirewallProfileState(name,
            rows[name].Enabled, rows[name].Evidence)).ToArray()));
    }

    private static async Task<FirewallProfileObservation> ReadWindowsAsync()
    {
        var windowsSystem = Environment.SystemDirectory;
        if (!Path.IsPathFullyQualified(windowsSystem)) return Unknown(FirewallRead.Unavailable);
        var home = Path.Combine(windowsSystem, "WindowsPowerShell", "v1.0");
        var start = new ProcessStartInfo(Path.Combine(home, "powershell.exe"))
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = home,
            RedirectStandardOutput = true, RedirectStandardError = true,
            RedirectStandardInput = true
        };
        // Explicit module path in the query; exclude inherited user modules.
        start.Environment["PSModulePath"] = Path.Combine(home, "Modules");
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
            Convert.ToBase64String(Encoding.Unicode.GetBytes(Query)) })
            start.ArgumentList.Add(arg);

        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        Process? child = null;
        // This marks the earliest time a value could have been read; process
        // completion must not make an older observation appear fresher.
        var sampledAt = DateTimeOffset.UtcNow;
        try
        {
            child = Process.Start(start);
            if (child is null) return Unknown(FirewallRead.Unavailable);
            child.StandardInput.Close();
            var stdout = ReadBoundedAsync(child.StandardOutput, deadline.Token);
            var stderr = ReadBoundedAsync(child.StandardError, deadline.Token);
            // A blocked pipe read need not honor cancellation immediately;
            // bound the combined wait independently before stopping our child.
            await Task.WhenAll(stdout, stderr, child.WaitForExitAsync(deadline.Token)).WaitAsync(deadline.Token);
            if (deadline.IsCancellationRequested) return Unknown(FirewallRead.TimedOut);
            return Decode(child.ExitCode, stdout.Result, stderr.Result, sampledAt);
        }
        catch (OperationCanceledException) when (deadline.IsCancellationRequested) { return Unknown(FirewallRead.TimedOut); }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 5) { return Unknown(FirewallRead.Denied); }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException or SecurityException)
        { return Unknown(FirewallRead.Unavailable); }
        finally
        {
            if (child is not null)
            {
                try { if (!child.HasExited) child.Kill(); }
                catch (InvalidOperationException) { /* Exact child already exited. */ }
                catch (Win32Exception) { /* Stop attempt is best effort; report no observed state on timeout. */ }
                child.Dispose();
            }
        }
    }

    private static async Task<string?> ReadBoundedAsync(StreamReader reader, CancellationToken token)
    {
        char[] buffer = new char[MaxChars + 1];
        int count = await reader.ReadBlockAsync(buffer, token);
        return count <= MaxChars ? new string(buffer, 0, count) : null;
    }
}
