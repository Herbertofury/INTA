using System.Text.Json;
using INTA.Desktop;
using INTA.LocalAgent;

var time = new DateTime(2026, 1, 7, 9, 30, 0);
var view = new StartupInventoryView();
view.BeginRefresh();
view.FinishRefresh(null, time);
Require(Status().Contains("Try Refresh") && !Status().Contains("previous"), "Initial failure is not a successful scan");

// Use the actual local-folder guard without enumerating the user's folders.
var skipped = StartupFolders.Read("current-user", Path.GetTempPath, _ => false);
var capped = new StartupFolders.StartupFolder("all-users", "read",
    Enumerable.Range(0, 1024).Select(i => "Demo" + i).ToArray(), true);
var absent = new StartupFolders.StartupFolder("current-user", "not-present", [], false);
var empty = new StartupFolders.StartupFolder("all-users", "read", [], false);
var incomplete = Report("unavailable", skipped, capped);
var complete = Report("read", absent, empty);
foreach (var (report, reason) in new[]
{
    (Report("unavailable", absent, empty), "2 unavailable"),
    (Report("unrecognized", absent, empty), "2 unavailable"),
    (Report("read", skipped, empty), "1 not scanned"),
    (Report("read", absent, capped), "1 truncated")
})
    Require(StartupReader.Parse(report)?.Coverage == "Partial inventory (8 sources): " + reason,
        "An isolated gap must be visible even without other gaps");
var partial = StartupReader.Parse(incomplete) ?? throw new Exception("Rejected a valid partial scan");
view.BeginRefresh();
view.FinishRefresh(partial, time);
const string gaps = "Partial inventory (8 sources): 2 unavailable, 1 not scanned, 1 truncated";
Require(Status().Contains(gaps) && Status().Contains("Scan 1"), "Count gaps by source, not by entry");
Require(Status("no-match").Contains(gaps) && Status("no-match").Contains("0 of 1032 rows"),
    "A zero-result search cannot erase a coverage warning");
Require(Status("  demo1023  ").Contains(gaps) && Status("demo1023").Contains("1 of 1032 rows"),
    "A positive match may still be incomplete");
Require(view.Filter("Location not scanned", -1, false).Single().Scope == "Current user"
    && view.Filter("Sample limit reached", -1, false).Single().Scope == "All users"
    && view.Filter("Source unavailable", -1, false).Length == 2, "Source provenance and detail rows");
Require(view.Filter("demo", 0, true).First().Item == "Demo999"
    && view.Filter("demo", 0, false).First().Item == "Demo0", "Preserve ascending and descending sort");
Require(view.Filter("demo", -1, false).All(x => x.Observation.Contains("enabled state unknown")),
    "Registration is not proof of enabled state");
Require(!Status().Contains("Demo"), "No entry names in the status");
view.SettingsRequested(opened: true);
Require(Status("no-match").Contains(gaps) && Status().Contains("Refresh after"), "Settings leaves coverage visible");
view.SettingsRequested(opened: false);
Require(Status().Contains(gaps) && Status().Contains("manually"), "Settings fallback leaves coverage visible");

foreach (string bad in new[] { "{", "{}", incomplete.Replace("\"schema\":2", "\"schema\":1"),
    incomplete.Replace("\"readOnly\":true", "\"readOnly\":false"),
    incomplete.Replace("\"argumentsCollected\":false", "\"argumentsCollected\":true"),
    incomplete.Replace("\"truncated\":true", "\"truncated\":\"yes\""),
    complete.Replace("\"truncated\":false", "\"truncated\":true"),
    incomplete.Replace("\"status\":\"read\"", "\"status\":\"unavailable\"") })
{
    view.BeginRefresh();
    Require(Status().Contains("Refreshing") && Status().Contains(gaps), "Refreshing retains previous coverage");
    view.FinishRefresh(StartupReader.Parse(bad), time.AddMinutes(1));
    Require(Status().Contains("Refresh failed") && Status().Contains("previous") && Status().Contains("Scan 1")
        && Status("no-match").Contains(gaps) && view.Filter("", -1, false).SequenceEqual(partial.Rows),
        "Malformed response neither replaces prior rows nor advances the scan");
}
view.BeginRefresh();
view.FinishRefresh(StartupReader.Parse(complete), time.AddMinutes(2));
Require(Status().Contains("8 sources checked") && Status().Contains("Scan 2") && !Status().Contains("Partial")
    && !Status().Contains("previous") && !Status().Contains("manually"), "Recovery clears stale warnings");
Require(view.Filter("Source not present", -1, false).Length == 1
    && view.Filter("Empty source", -1, false).Length == 5, "Missing and empty are distinct verified results");
Require(view.Filter("(Unnamed)", -1, false).Length == 2
    && view.Filter("Registry / RunOnce", -1, false).Length == 3, "Retain unnamed registrations and separate registry views");

var live = StartupReader.Read();
if (OperatingSystem.IsWindows())
{
    Require(live is not null && live.Rows.Length >= (Environment.Is64BitOperatingSystem ? 8 : 6),
        "The actual read-only Windows schema-2 result must populate each source");
    Console.WriteLine("PASS: actual Windows startup inventory parsed. No live registration names recorded.");
}
else
{
    Require(live is null, "Unsupported host never reports a successful inventory");
    Console.WriteLine("PASS: unsupported host refused; actual Windows inventory not exercised.");
}
Console.WriteLine("PASS: mixed startup coverage, search, sorting, Settings feedback, refresh failure and recovery.");

string Status(string query = "") => view.Status(view.Filter(query, -1, false).Length);

static string Report(string userStatus, params StartupFolders.StartupFolder[] startupFolders) =>
    JsonSerializer.Serialize(new
    {
        schema = 2, scope = "windows-logon-registrations-and-local-startup-folders",
        readOnly = true, enabledState = "not-evaluated", argumentsCollected = false,
        sources = from key in new[] { "Run", "RunOnce" }
                  from view in new[] { "shared", "64-bit", "32-bit" }
                  select new
                  {
                      key, view, scope = view == "shared" ? "current-user" : "machine",
                      status = view == "shared" ? userStatus : "read",
                      entryNames = view == "shared" && userStatus == "read" ? new[] { "" } : Array.Empty<string>(),
                      truncated = false
                  },
        startupFolders
    }, JsonSerializerOptions.Web);

static void Require(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}
