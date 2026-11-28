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

Check(FirewallReview.TryExpectations([], out var noPolicy), "Deliberate observation-only mode");
var factual = FirewallReview.Evaluate(valid, noPolicy, sampled);
Check(factual is { ReadOnly: true, PolicySource: "none", RemediationAvailable: false }
    && factual.Profiles.SequenceEqual(new FirewallReviewRow[]
    {
        new("Domain", true, null, "observed", "observed"),
        new("Private", null, null, "needs-review", "not-configured"),
        new("Public", false, null, "observed", "observed")
    }), "Observed enabled/disabled are factual only without an explicit expectation");

Check(FirewallReview.TryExpectations(["Public=enabled", "Private=disabled"], out var partial), "Partial expectations");
var compared = FirewallReview.Evaluate(valid, partial, sampled.AddSeconds(59));
Check(compared is { PolicySource: "local-invocation", RemediationAvailable: false }
    && compared.Profiles.SequenceEqual(new FirewallReviewRow[]
    {
        new("Domain", true, null, "observed", "observed"),
        new("Private", null, false, "needs-review", "not-configured"),
        new("Public", false, true, "differs-from-expectation", "observed")
    }), "A mismatch requires fresh concrete evidence and a profile-specific explicit expectation");
Check(FirewallReview.TryExpectations(["Domain=enabled", "Public=disabled"], out var same), "Both deliberate boolean inputs");
Check(FirewallReview.Evaluate(valid, same, sampled).Profiles.Select(p => p.Verdict)
    .SequenceEqual(new[] { "matches-expectation", "needs-review", "matches-expectation" }), "Matches don't imply repaired or healthy");

foreach (var (bad, now, evidence) in new[]
{
    (valid, sampled.AddMinutes(1), "stale"),
    (valid, sampled.AddTicks(-1), "stale"),
    (valid with { SampledAtUtc = null }, sampled, "invalid"),
    (valid with { Profiles = [valid.Profiles[0], valid.Profiles[0], valid.Profiles[2]] }, sampled, "invalid"),
    (valid with { Profiles = [valid.Profiles[0], valid.Profiles[2]] }, sampled, "invalid"),
    (valid with { Profiles = [valid.Profiles[0] with { Evidence = FirewallRead.Denied }, .. valid.Profiles.Skip(1)] }, sampled, "invalid"),
    (FirewallProfiles.Unknown(FirewallRead.Unsupported), sampled, "unsupported"),
    (FirewallProfiles.Unknown(FirewallRead.Denied), sampled, "denied"),
    (FirewallProfiles.Unknown(FirewallRead.TimedOut), sampled, "timed-out")
})
{
    var draft = FirewallReview.Evaluate(bad, partial, now);
    Check(draft.SampledAtUtc is null && !draft.RemediationAvailable && draft.Profiles.All(row =>
        row.ObservedEnabled is null && row.Verdict == "needs-review" && row.Evidence == evidence),
        "Unknown, stale or invalid evidence never makes a policy verdict");
}

foreach (var invalid in new string[][] { ["Domain=enabled", "Domain=enabled"], ["Domain=enabled", "Domain=disabled"],
    ["Domain=True"], ["DomaIN=enabled"], ["Guest=enabled"], ["Public=enabled=disabled"], ["--policy-file"], ["Private= disabled"] })
    Check(!FirewallReview.TryExpectations(invalid, out _), "Ambiguous or arbitrary policy argument must be refused");
Console.WriteLine("PASS: local firewall review uses explicit per-profile expectations, preserves evidence uncertainty and has no repair authority.");
