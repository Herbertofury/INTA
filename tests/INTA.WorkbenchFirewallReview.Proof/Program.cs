using Inta.Desktop;

static void Check(bool condition, string detail) { if (!condition) throw new InvalidOperationException(detail); }
var now = DateTimeOffset.Parse("2026-11-28T16:00:00+00:00");
const string Fresh = """
    {"schema":1,"readOnly":true,"source":"windows-firewall-active-store","policySource":"local-invocation",
    "sampledAtUtc":"2026-11-28T15:59:31.1234567+00:00","remediationAvailable":false,"profiles":[
    {"profile":"Domain","observedEnabled":true,"expectedEnabled":null,"verdict":"observed","evidence":"observed"},
    {"profile":"Private","observedEnabled":null,"expectedEnabled":false,"verdict":"needs-review","evidence":"not-configured"},
    {"profile":"Public","observedEnabled":false,"expectedEnabled":true,"verdict":"differs-from-expectation","evidence":"observed"}]}
    """;
var review = FirewallReportPresentation.TryRead(Fresh, now);
Check(review != null && FirewallReportPresentation.Warning.StartsWith("Unverified pasted report"), "Keep pasted input unverified.");
Check(review.Rows[0].Contains("Observation only") && review.Rows[0].Contains("Expected not supplied")
    && review.Rows[1].Contains("Needs review") && review.Rows[2].Contains("Reported value differs"), "Distinguish omitted, unresolved and differing.");
Check(FirewallReportPresentation.TryRead(Fresh.Replace(".1234567", ""), now) != null, "Whole-second time");
var match = Fresh.Replace("\"expectedEnabled\":true,\"verdict\":\"differs-from-expectation\"",
    "\"expectedEnabled\":false,\"verdict\":\"matches-expectation\"");
Check(FirewallReportPresentation.TryRead(match, now).Rows[2].Contains("Reported value matches"), "Reported match does not confer trust.");
foreach (var clock in new[] { now.AddMinutes(1), now.AddMinutes(-1) })
{
    review = FirewallReportPresentation.TryRead(Fresh, clock);
    Check(review != null && review.Timing.Contains("Needs review") && review.Rows.All(x => x.Contains("Needs review")),
        "A stale or future timestamp suppresses comparison.");
    Check(review.Rows[1].EndsWith("(stale or future report; not configured)", StringComparison.Ordinal),
        "A stale or future report retains the reason a value was not observed.");
    Check(review.Rows[0].EndsWith("(stale or future report)", StringComparison.Ordinal)
        && review.Rows[2].EndsWith("(stale or future report)", StringComparison.Ordinal),
        "A stale or future report keeps the existing message for observed rows.");
}
const string Unknown = """
    {"schema":1,"readOnly":true,"source":"windows-firewall-active-store","policySource":"none",
    "sampledAtUtc":null,"remediationAvailable":false,"profiles":[
    {"profile":"Domain","observedEnabled":null,"expectedEnabled":null,"verdict":"needs-review","evidence":"unsupported"},
    {"profile":"Private","observedEnabled":null,"expectedEnabled":null,"verdict":"needs-review","evidence":"unsupported"},
    {"profile":"Public","observedEnabled":null,"expectedEnabled":null,"verdict":"needs-review","evidence":"unsupported"}]}
    """;
review = FirewallReportPresentation.TryRead(Unknown, now);
Check(review != null && review.Rows.All(r => r.Contains("Reported unknown") && r.Contains("provider unsupported")),
    "Unsupported source stays unknown.");
foreach (var (invalid, index) in new[]
{
    "", "{}", Fresh + "{}", Fresh + "\u00a0", Fresh.Replace("}]}", "},],}"),
    Fresh.Replace("\"readOnly\":true", "\"readOnly\":false,\"readOnly\":true"),
    Fresh.Replace("\"readOnly\":true", "\"readO\\u006ely\":false,\"readOnly\":true"),
    Fresh.Replace("\"readOnly\":true", "\"readOnly\":\"true\""),
    Fresh.Replace("\"remediationAvailable\":false", "\"remediationAvailable\":true"),
    Fresh.Replace("\"remediationAvailable\":false", "\"remediationAvailable\":false,\"machine\":\"private\""),
    Fresh.Replace("\"schema\":1", "\"schema\":1.0"),
    Fresh.Replace("\"policySource\":\"local-invocation\"", "\"policySource\":\"none\""),
    Fresh.Replace("\"profile\":\"Public\"", "\"profile\":\"Private\""),
    Fresh.Replace("\"expectedEnabled\":true", "\"expectedEnabled\":true,\"expectedEnabled\":false"),
    Fresh.Replace("\"verdict\":\"differs-from-expectation\"", "\"verdict\":\"matches-expectation\""),
    Fresh.Replace("\"verdict\":\"needs-review\"", "\"verdict\":\"matches-expectation\""),
    Fresh.Replace("\"sampledAtUtc\":\"2026-11-28T15:59:31.1234567+00:00\"", "\"sampledAtUtc\":null"),
    Fresh.Replace("+00:00", "+02:00"),
    Fresh.Replace("\"source\":\"windows-firewall-active-store\"", "\"source\":\"https://untrusted.invalid\""),
    Fresh.Replace("\"source\":\"windows-firewall-active-store\"", "\"source\":{\"__type\":\"test\"}"),
    Fresh + new string(' ', 4096), new string('x', 4097), new string('[', 4096)
}.Select((text, index) => (text, index)))
    Check(FirewallReportPresentation.TryRead(invalid, now) == null, $"Malformed or refuted fixture {index} must be refused.");
if (args.SequenceEqual(["--stdin"]))
{
    var input = new char[FirewallReportPresentation.MaxLength + 1];
    int length = Console.In.ReadBlock(input, 0, input.Length);
    review = FirewallReportPresentation.TryRead(new string(input, 0, length), DateTimeOffset.UtcNow);
    Check(review != null && review.Rows[1].Contains("Expected disabled"), "Actual local CLI report is accepted by the Workbench parser.");
    Console.WriteLine("PASS: actual Local Agent CLI handoff to production Workbench review parser.");
}
Console.WriteLine("PASS: Workbench accepts only bounded, consistent review reports; no imported evidence gains authority.");

const string Image = """
{"schema":1,"scope":"shareable-image-structure","imageType":"JPEG","tags":[{"group":"File","copy":null,"tag":"ImageWidth","value":120},{"group":"File","copy":null,"tag":"ImageHeight","value":80},{"group":"IFD0","copy":null,"tag":"Orientation","value":1},{"group":"IFD0","copy":2,"tag":"Orientation","value":8}],"operation":"forensics-image-structure","status":"ready","readOnly":true}
""";
var image = ImageStructureReportPresentation.TryRead(Image);
Check(image != null && image.ImageType == "JPEG" && image.Rows.Count == 4 &&
    image.Rows[3] == "IFD0 · Orientation (copy 2): 8", "Render exact numeric image facts and retain distinct copies.");
foreach (var (invalid, index) in new[] {
    Image.Replace("\"readOnly\":true", "\"readOnly\":false"),
    Image.Replace("\"status\":\"ready\"", "\"status\":\"unsupported\""),
    Image.Replace("\"schema\":1", "\"schema\":1,\"schema\":1"),
    Image.Replace("\"value\":120", "\"value\":true"),
    Image.Replace("\"value\":120", "\"value\":120.0"),
    Image.Replace("\"value\":120", "\"value\":120,\"GPSLatitude\":1"),
    Image.Replace("\"value\":120", "\"value\":1000001"),
    Image.Replace("\"copy\":2", "\"copy\":null"),
    Image.Replace("ImageHeight", "GPSLatitude"),
    Image.Replace("ImageHeight", "ImageWidth"),
    Image + "{}", Image + new string(' ', ImageStructureReportPresentation.MaxLength),
    Image.Replace("\"readOnly\":true}", "\"readOnly\":true,}"),
    Image.Replace("\"imageType\":\"JPEG\"", "\"imageType\":\"GIF\""),
}.Select((value, index) => (value, index)))
    Check(ImageStructureReportPresentation.TryRead(invalid) == null, $"Image fixture {index} must be refused.");
Console.WriteLine("PASS: Workbench image review renders only supported numeric CLI facts.");
