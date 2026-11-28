using System.Text.Json;
using INTA.LocalAgent;

static void Check(bool ok, string what) { if (!ok) throw new InvalidOperationException(what); }
static void Unknown(FirewallProfileObservation report, FirewallRead reason)
{
    Check(report.SampledAtUtc is null && report.Profiles.Count == 3
        && report.Profiles.All(p => p.Enabled == FirewallEnabled.Unknown && p.Evidence == reason), $"Expected only unknown values: {reason}");
}

var sampled = DateTimeOffset.FromUnixTimeSeconds(1_790_000_000);
const string Good = "Public=disabled\r\nDomain=enabled\r\nPrivate=not-configured\r\n";
var valid = FirewallProfiles.Decode(0, Good, "", sampled);
Check(valid.SampledAtUtc == sampled, "Host observation time");
Check(valid.Profiles.SequenceEqual(new[]
{
    new FirewallProfileState("Domain", FirewallEnabled.Enabled, FirewallRead.Observed),
    new FirewallProfileState("Private", FirewallEnabled.Unknown, FirewallRead.NotConfigured),
    new FirewallProfileState("Public", FirewallEnabled.Disabled, FirewallRead.Observed)
}), "Stable profile order, tri-state evidence, no inferred protection.");

foreach (var payload in new string?[]
{
    null, "", "Domain=enabled\nPrivate=enabled", "Domain=enabled\nPrivate=enabled\nDomain=disabled",
    "Domain=enabled\nPrivate=enabled\nPublic=unknown", Good + "Public=disabled\n",
    Good + "Domain=enable=yes\n", Good + "\n", Good + new string('x', 257),
    Good.Replace("Public", "public"), Good.Replace("Public", "host.example.org"),
    Good.Replace("disabled", "2"), Good.Replace("disabled", "disabled\0")
})
    Unknown(FirewallProfiles.Decode(0, payload, "", sampled), FirewallRead.Invalid);

Unknown(FirewallProfiles.Decode(0, Good, "not relayed: private domain name", sampled), FirewallRead.Invalid);
Unknown(FirewallProfiles.Decode(0, Good, null, sampled), FirewallRead.Invalid);
Unknown(FirewallProfiles.Decode(11, "", "", sampled), FirewallRead.Denied);
Unknown(FirewallProfiles.Decode(11, Good, "", sampled), FirewallRead.Unavailable);
Unknown(FirewallProfiles.Decode(12, Good, "", sampled), FirewallRead.Unavailable);
Unknown(FirewallProfiles.Decode(13, Good, "", sampled), FirewallRead.Invalid);
Unknown(FirewallProfiles.Decode(168, "", "", sampled), FirewallRead.Unavailable);
Unknown(valid.AtReviewTime(sampled.AddTicks(-1)), FirewallRead.Stale);
Unknown(valid.AtReviewTime(sampled.AddMinutes(1)), FirewallRead.Stale);
Check(ReferenceEquals(valid.AtReviewTime(sampled.AddSeconds(59)), valid), "Freshness boundary");

using var output = new StringWriter();
using var error = new StringWriter();
Check(await FirewallProfiles.RunAsync(1, output, error) == 2 && output.ToString().Length == 0
    && error.ToString().Trim() == "Usage: inta-agent --firewall-active-profiles", "Additional inputs rejected before provider");
if (!OperatingSystem.IsWindows())
{
    output.GetStringBuilder().Clear();
    error.GetStringBuilder().Clear();
    Check(await FirewallProfiles.RunAsync(0, output, error) == 0 && error.ToString().Length == 0, "Unsupported report is successful diagnostic");
    using var json = JsonDocument.Parse(output.ToString());
    var root = json.RootElement;
    Check(root.EnumerateObject().Select(p => p.Name).SequenceEqual(new[] { "schema", "readOnly", "source", "sampledAtUtc", "profiles" }), "No identity, expected policy, or action");
    Check(root.GetProperty("profiles").EnumerateArray().All(p => p.GetProperty("enabled").ValueKind == JsonValueKind.Null
        && p.GetProperty("evidence").GetString() == "unsupported"), "Unsupported platform cannot assert disabled");
}
Console.WriteLine("PASS: read-only firewall evidence shape and bounds, exact known profile names, and fail-closed eligibility separation; no Windows firewall queried by these tests.");
