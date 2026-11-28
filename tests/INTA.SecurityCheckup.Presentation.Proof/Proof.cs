using Inta.CheckupFixture;
using Inta.RepairQueue;

static void Require(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }

var mixed = new SecurityCheckupFixture(FixtureCase.Mixed);
var bulk = mixed.PreviewAll();
Require(bulk.Title == "Fix All preview" && bulk.StepCount == 2 && bulk.Rows.Count == 9, "Mixed bulk counts");
Require(bulk.Rows.Take(3).Select(x => (x.Finding, x.Status, x.Step)).SequenceEqual(new[]
{
    ("Reviewed setting drift", "In preview", (int?)1),
    ("Second report of the same setting", "Merged", (int?)1),
    ("Reviewed definition update", "In preview", (int?)2)
}), "Exact planner step order, representative and merged finding");
Require(bulk.Rows.Skip(3).All(r => r.Step is null), "Excluded findings never have steps");
var one = mixed.PreviewOne("duplicate");
Require(one.Title == "Fix One preview" && one.StepCount == 1 && one.Rows.Count == 2,
    "Fix One cannot add the unrelated eligible update");
Require(one.Rows[0].Finding == "Second report of the same setting" && one.Rows[0].Status == "In preview"
    && one.Rows[1].Status == "Merged" && one.Rows.All(x => x.Step == 1), "Explicit selected alias is the primary finding");
var update = mixed.PreviewOne("update");
Require(update.Rows.Count == 1 && update.Rows[0].Finding == "Reviewed definition update" && update.Rows[0].Step == 1,
    "Fix One reindexes its single exact proposal");

foreach (var (id, reason) in new[]
{
    ("stale", "too old"), ("unknown", "missing or unverified"), ("managed", "organization policy"),
    ("restart", "restart"), ("clear", "does not show an issue"), ("foreign", "different device or pairing")
})
{
    var selected = mixed.PreviewOne(id);
    Require(selected.StepCount == 0 && selected.Rows is [{ Step: null }], "Excluded Fix One has no eligible step");
    Require(selected.Summary.StartsWith("No eligible repair steps", StringComparison.Ordinal)
        && selected.Rows[0].Reason.Contains(reason, StringComparison.Ordinal), "One retains the visible exclusion reason");
    Require(bulk.Rows.Contains(selected.Rows[0]), "Bulk and exact selection show the same exclusion");
}
var excluded = new SecurityCheckupFixture(FixtureCase.Excluded).PreviewAll();
var empty = new SecurityCheckupFixture(FixtureCase.Empty).PreviewAll();
Require(excluded.StepCount == 0 && excluded.Rows.Count == 6 && excluded.Summary.StartsWith("No eligible repair steps"),
    "All-excluded retains all reasons");
Require(empty.StepCount == 0 && empty.Rows.Count == 0 && empty.Summary == "No findings in this sample.",
    "No findings isn't reported as denied eligibility");
try { mixed.PreviewOne("not-a-sample"); throw new InvalidOperationException("Unknown selection must not become bulk."); }
catch (ArgumentException) { }
try { new SecurityCheckupFixture(FixtureCase.Empty).PreviewOne("confirmed"); throw new InvalidOperationException("Empty sample must reject Fix One."); }
catch (ArgumentException) { }
foreach (var reason in Enum.GetValues<CheckupDisposition>())
{
    var explained = SecurityCheckupFixture.Explain(new("synthetic", reason, null, CheckupDisruption.Restart));
    Require(explained.Status.Length > 0 && explained.Reason.Length > 0, "Every planner disposition has a display explanation");
}
Require(bulk.Rows.SequenceEqual(mixed.PreviewAll().Rows), "Repreview is deterministic and does not mutate the sample");
Require(!bulk.Rows.Any(r => r.Reason.Contains("sample-pairing") || r.Reason.Contains("sample-source")),
    "Display contract omits pairing and source IDs");
Require(SecurityCheckupFixture.Boundary.Contains("No device scans, approvals, or repairs"), "Fixture boundary shown in UI");
Console.WriteLine("PASS: deterministic Security Checkup sample, exact one/all counts and step numbering, duplicate evidence, all exclusion reasons, no eligible vs no findings. No device action or external input.");
