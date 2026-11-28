using System.Text.Json;

namespace INTA.LocalAgent;

internal sealed record FirewallReviewRow(string Profile, bool? ObservedEnabled, bool? ExpectedEnabled,
    string Verdict, string Evidence);

internal sealed record FirewallReviewReport(int Schema, bool ReadOnly, string Source, string PolicySource,
    DateTimeOffset? SampledAtUtc, bool RemediationAvailable, IReadOnlyList<FirewallReviewRow> Profiles);

/// One local review. No enrollment or repair authority is derived from this
/// snapshot or a technician's per-invocation expectation.
internal static class FirewallReview
{
    internal static async Task<int> RunAsync(string[] expectations, TextWriter output, TextWriter errors)
    {
        if (!TryExpectations(expectations, out var expected))
        {
            errors.WriteLine("Usage: inta-agent --firewall-review [Domain=enabled|disabled] [Private=enabled|disabled] [Public=enabled|disabled]");
            return 2;
        }

        var observation = await FirewallProfiles.CaptureAsync();
        var review = Evaluate(observation, expected, DateTimeOffset.UtcNow);
        await output.WriteLineAsync(JsonSerializer.Serialize(review, JsonSerializerOptions.Web));
        return 0; // A valid review may contain disabled, differing or unknown values.
    }

    internal static bool TryExpectations(IEnumerable<string> tokens, out IReadOnlyDictionary<string, bool> expected)
    {
        var items = new Dictionary<string, bool>(StringComparer.Ordinal);
        foreach (string token in tokens)
        {
            // Only six literal tokens can ever become expectations. No targets,
            // paths, policy defaults, lookups, or values enter the OS provider.
            int split = token.IndexOf('=');
            if (split <= 0 || split > 7 || token.Length > 16) { expected = new Dictionary<string, bool>(); return false; }
            string name = token[..split], value = token[(split + 1)..];
            if (!FirewallProfiles.Names.Contains(name, StringComparer.Ordinal) ||
                value is not ("enabled" or "disabled") || !items.TryAdd(name, value == "enabled"))
            { expected = new Dictionary<string, bool>(); return false; }
        }
        expected = new System.Collections.ObjectModel.ReadOnlyDictionary<string, bool>(items);
        return true;
    }

    internal static FirewallReviewReport Evaluate(FirewallProfileObservation observation,
        IReadOnlyDictionary<string, bool> expected, DateTimeOffset now)
    {
        // Only complete, internally consistent captures can carry observed
        // values. Missing, duplicate or contradictory rows never qualify.
        if (!FirewallProfiles.Names.SequenceEqual(observation.Profiles.Select(row => row.Profile), StringComparer.Ordinal)
            || observation.Profiles.Any(row => !Enum.IsDefined(row.Evidence) || !Enum.IsDefined(row.Enabled)
                || (row.Evidence == FirewallRead.Observed) != (row.Enabled != FirewallEnabled.Unknown)
                || (row.Evidence is FirewallRead.Observed or FirewallRead.NotConfigured) != observation.SampledAtUtc.HasValue))
            observation = FirewallProfiles.Unknown(FirewallRead.Invalid);
        observation = observation.AtReviewTime(now);

        return new(1, true, FirewallProfiles.Source, expected.Count == 0 ? "none" : "local-invocation",
            observation.SampledAtUtc, false, Array.AsReadOnly(observation.Profiles.Select(row =>
            {
                bool? observed = FirewallProfiles.EnabledValue(row.Enabled);
                bool? desired = expected.TryGetValue(row.Profile, out var value) ? value : null;
                string verdict = observed is null ? "needs-review" : desired is null ? "observed" :
                    observed == desired ? "matches-expectation" : "differs-from-expectation";
                return new FirewallReviewRow(row.Profile, observed, desired, verdict, FirewallProfiles.EvidenceId(row.Evidence));
            }).ToArray()));
    }
}
