using Inta.RepairQueue;

namespace Inta.CheckupFixture;

internal enum FixtureCase { Mixed, Excluded, Empty }
internal sealed record FindingChoice(string Id, string Title)
{
    public override string ToString() => Title;
}
internal sealed record ReviewRow(string Finding, string Status, string Reason, int? Step);
internal sealed record ReviewView(string Title, string Summary, int StepCount, IReadOnlyList<ReviewRow> Rows);

/// An immutable, built-in teaching fixture. Its interface accepts only sample
/// selections and returns display data, never a RepairPlan or a repair callback.
internal sealed class SecurityCheckupFixture
{
    internal const string Boundary = "Synthetic preview only. No device scans, approvals, or repairs.";
    private static readonly DateTimeOffset Now = DateTimeOffset.FromUnixTimeSeconds(1_790_000_000);
    private static readonly DeviceIdentity Device = new("sample-device", "sample-pairing");
    private static readonly string FakeDigest = new('1', 64);
    private readonly IReadOnlyList<(FindingChoice Choice, CheckupFinding Finding)> samples;
    private readonly SecurityCheckupPlanner planner;

    internal IReadOnlyList<FindingChoice> Choices { get; }

    internal SecurityCheckupFixture(FixtureCase example)
    {
        CheckupRecipe SampleRule(string id, int order, CheckupDisruption impact = CheckupDisruption.None) =>
            new(id, id, "sample-" + id, "example-v1", FakeDigest, id, order, TimeSpan.FromMinutes(5), true, impact);
        (FindingChoice, CheckupFinding) Sample(string id, string display, CheckupRecipe rule,
            int age = 60, CheckupPolicy policy = CheckupPolicy.Permitted,
            CheckupObservation observation = CheckupObservation.VerifiedIssue, DeviceIdentity? device = null) =>
            (new(id, display), new(id, device ?? Device, rule.CheckId, rule.TargetId, observation,
                Now.AddSeconds(-age), "sample-source", FakeDigest, policy, CheckupRollback.Available));

        var one = SampleRule("setting", 10);
        var alias = one with { CheckId = "setting-alias" };
        var two = SampleRule("definition", 20);
        var stale = SampleRule("stale", 30);
        var managed = SampleRule("managed", 40);
        var restart = SampleRule("restart", 50, CheckupDisruption.Restart);
        var unknown = SampleRule("unknown", 60);
        var clear = SampleRule("clear", 70);
        var foreign = SampleRule("foreign", 80);
        planner = new([one, alias, two, stale, managed, restart, unknown, clear, foreign]);
        (FindingChoice, CheckupFinding)[] exclusions =
        [
            Sample("stale", "Out-of-date inspection", stale, age: 360),
            Sample("managed", "Organization-managed setting", managed, policy: CheckupPolicy.ManagedConflict),
            Sample("restart", "Restart-sensitive update", restart),
            Sample("unknown", "Incomplete observation", unknown, observation: CheckupObservation.Unknown),
            Sample("clear", "Check already passes", clear, observation: CheckupObservation.NoIssue),
            Sample("foreign", "Different device pairing", foreign, device: Device with { PairingEpoch = "sample-old-pairing" })
        ];
        samples = example switch
        {
            FixtureCase.Mixed =>
            [
                Sample("confirmed", "Reviewed setting drift", one),
                Sample("duplicate", "Second report of the same setting", alias),
                Sample("update", "Reviewed definition update", two),
                .. exclusions
            ],
            FixtureCase.Excluded => Array.AsReadOnly(exclusions),
            FixtureCase.Empty => [],
            _ => throw new ArgumentOutOfRangeException(nameof(example))
        };
        Choices = Array.AsReadOnly(samples.Select(x => x.Choice).ToArray());
    }

    internal ReviewView PreviewAll() => Preview(null);

    internal ReviewView PreviewOne(string id)
    {
        if (!Choices.Any(choice => choice.Id == id))
            throw new ArgumentException("Choose an exact sample finding.", nameof(id));
        return Preview(id);
    }

    private ReviewView Preview(string? selection)
    {
        var result = planner.Preview(Device, samples.Select(row => row.Finding), Now, "checkup-sample-v1", selection);
        var decisions = result.Decisions.ToDictionary(decision => decision.FindingId, StringComparer.Ordinal);
        var index = selection is null ? null : decisions[selection].StepIndex;
        var parts = samples.Select(row => (row.Choice, Decision: decisions[row.Choice.Id]))
            .Where(row => selection is null || row.Choice.Id == selection || index is not null && index == row.Decision.StepIndex)
            .OrderBy(row => row.Decision.StepIndex ?? int.MaxValue)
            .ThenBy(row => row.Decision.Disposition == CheckupDisposition.MergedIntoStep)
            .Select(row =>
            {
                var (status, reason) = Explain(row.Decision);
                return new ReviewRow(row.Choice.Title, status, reason, row.Decision.StepIndex + 1);
            }).ToArray();
        int count = result.Steps.Count;
        return new(selection is null ? "Fix All preview" : "Fix One preview", samples.Count == 0
            ? "No findings in this sample."
            : count == 0 ? "No eligible repair steps. Review the reasons below."
            : $"{count} eligible {(count == 1 ? "step" : "steps")} in the sample plan. Nothing will run.",
            count, Array.AsReadOnly(parts));
    }

    internal static (string Status, string Reason) Explain(CheckupDecision decision) => decision.Disposition switch
    {
        CheckupDisposition.Included => ("In preview", "Eligible for this sample plan; not approved or executed."),
        CheckupDisposition.MergedIntoStep => ("Merged", "This finding shares the numbered step. It does not add another action."),
        CheckupDisposition.NotSelected => ("Not selected", "Outside this Fix One preview."),
        CheckupDisposition.WrongDevice => ("Not eligible", "The observation belongs to a different device or pairing."),
        CheckupDisposition.UnknownEvidence => ("Review manually", "Evidence is missing or unverified."),
        CheckupDisposition.FutureEvidence => ("Review manually", "The observation time is later than the review time."),
        CheckupDisposition.StaleEvidence => ("Review manually", "The observation is too old for its reviewed recipe."),
        CheckupDisposition.NoIssue => ("No action needed", "This observation does not show an issue."),
        CheckupDisposition.NoReviewedRecipe => ("Review manually", "No reviewed recipe matches this finding."),
        CheckupDisposition.PolicyUnknown => ("Review manually", "Permission under policy is not confirmed."),
        CheckupDisposition.ManagedPolicyConflict => ("Managed policy", "An organization policy rules out this action."),
        CheckupDisposition.RollbackUnavailable => ("Review manually", "The recipe requires a verified rollback option."),
        CheckupDisposition.SeparateDisruptionReview => ("Separate review", decision.Disruption switch
        {
            CheckupDisruption.Restart => "A restart would be required.",
            CheckupDisruption.ConnectionInterruption => "The action would interrupt connectivity.",
            CheckupDisruption.ServiceInterruption => "The action would interrupt a service.",
            _ => "Disruption details are not confirmed."
        }),
        CheckupDisposition.ConflictingEvidence => ("Review manually", "Observations conflict or block the same step."),
        CheckupDisposition.ConflictingRecipe => ("Review manually", "More than one recipe would change the same resource."),
        CheckupDisposition.PlanLimit => ("Review manually", "The plan is over its step limit; no steps were selected."),
        _ => ("Review manually", "This result is not recognized; no action is available.")
    };
}
