using INTA.Desktop;
using INTA.LocalAgent;
using System.Text.Json;

var expected = new[]
{
    ("Storage", "Deep Cleanup", "deep-cleanup"), ("Storage", "Large File Cleanup", "large-file-cleanup"),
    ("Storage", "Duplicate Cleanup", "duplicate-cleanup"), ("Storage", "Disk Space Analysis", "disk-space-analysis"),
    ("Privacy & Security", "Privacy Cleanup", "privacy-cleanup"), ("System Tools", "App Uninstaller", "app-uninstaller"),
    ("System Tools", "Startup Items", "startup-items"), ("System Tools", "System Optimization", "system-optimization"),
    ("System Tools", "System Maintenance", "system-maintenance")
};
var views = MaintenanceCatalog.Views;
Require(expected.SequenceEqual(views.Select(v => (v.Group, v.Name, v.Key))), "Nine exact independently ordered routes");
Require(views.Select(v => v.Id).Distinct().Count() == 9, "Unique category IDs");
Require(MaintenanceCatalog.Operations.Select(o => o.Id).Distinct().Count() == MaintenanceCatalog.Operations.Count, "One home per real operation");
Require(MaintenanceCatalog.Operations.Count == 5, "Only verified native paths appear");
Require(MaintenanceCatalog.Filter(MaintenanceView.SystemOptimization, "  Windows  TASKBAR ", false)
    .Select(o => o.Id).SequenceEqual([MaintenanceTool.FavoriteTweaks]), "Multi-term search matches metadata in the current view");
Require(MaintenanceCatalog.Filter(MaintenanceView.SystemOptimization, "taskbar", true).Length == 0, "Filters combine");
Require(MaintenanceCatalog.Filter(MaintenanceView.SystemOptimization, "", true)
    .Select(o => o.Id).SequenceEqual([MaintenanceTool.PowerPlans]), "Only recommendation in Optimization is its native read-only starter tool");
Require(MaintenanceCatalog.Filter(MaintenanceView.StartupItems, "power", false).Length == 0, "Filtering never changes view");
foreach (var v in views)
{
    Require(MaintenanceCatalog.Restore(v.Key) == v.Id, "Restore exact canonical key");
    var all = MaintenanceCatalog.Filter(v.Id, "", false);
    var filtered = MaintenanceCatalog.Filter(v.Id, "", true);
    Require(filtered.All(x => x.Recommended && x.Home == v.Id && all.Contains(x)), "Recommended is a same-view subset");
    Require(all.SequenceEqual(MaintenanceCatalog.Filter(v.Id, "", false)), "Clearing restores exactly the original results");
    if (all.Length == 0) Require(v.Review.Length > 0 && v.Scope.StartsWith("Not yet available"), "No fake native capability");
}
var viaKeyboard = MaintenanceView.DeepCleanup;
foreach (var view in views)
{
    Require(viaKeyboard == view.Id, "Keyboard order reaches every category across group boundaries");
    viaKeyboard = MaintenanceCatalog.Move(viaKeyboard, NavigationTravel.Next);
}
Require(viaKeyboard == MaintenanceView.DeepCleanup, "Keyboard wraps once, with no hidden navigation destinations");
Require(MaintenanceCatalog.Move(viaKeyboard, NavigationTravel.Previous) == MaintenanceView.SystemMaintenance, "Previous wraps backward");
Require(MaintenanceCatalog.Move(MaintenanceView.PrivacyCleanup, NavigationTravel.First) == MaintenanceView.DeepCleanup, "Home goes to first");
Require(MaintenanceCatalog.Move(MaintenanceView.PrivacyCleanup, NavigationTravel.Last) == MaintenanceView.SystemMaintenance, "End goes to last");
var deep = MaintenanceCatalog.Get(MaintenanceView.DeepCleanup);
Require(MaintenanceCatalog.MatchesReference(deep, "disk usage", false), "Real cross-link can match search");
Require(!MaintenanceCatalog.MatchesReference(deep, "uninstall", false), "Nonmatching cross-link hides");
Require(!MaintenanceCatalog.MatchesReference(deep, "", true), "Cross-links are not recommendations");
const string previewName = "Folder usage preview";
foreach (var reference in new[] { deep, MaintenanceCatalog.Get(MaintenanceView.LargeFileCleanup) })
{
    Require(MaintenanceCatalog.MatchesReference(reference, previewName, false)
        && MaintenanceCatalog.MatchesReference(reference, " PREVIEW  folder ", false),
        "Search can find the existing read-only reference by its destination tool name");
    Require(MaintenanceCatalog.Filter(reference.Id, previewName, false).Length == 0
        && !MaintenanceCatalog.MatchesReference(reference, previewName, true),
        "The reference remains separate from category tools and recommendations");
    Require(MaintenanceCatalog.MatchesReference(reference, "allocation", false)
        && MaintenanceCatalog.MatchesReference(reference, "  ALLOCATION folder  ", false),
        "Search can find the existing read-only reference by destination tool metadata");
    Require(MaintenanceCatalog.Filter(reference.Id, "allocation", false).Length == 0
        && !MaintenanceCatalog.MatchesReference(reference, "allocation", true)
        && !MaintenanceCatalog.MatchesReference(reference, "active Windows power scheme", false),
        "Metadata matches don't fabricate category tools or recommended or unrelated references");
    Require(!MaintenanceCatalog.MatchesReference(reference, "Favorite Tweaks", false),
        "A reference does not match tools from unrelated categories");
}
Require(!MaintenanceCatalog.MatchesReference(MaintenanceCatalog.Get(MaintenanceView.DuplicateCleanup), previewName, false),
    "Search does not create a reference where the catalog defines none");

await VerifyStorageReceiptFields();

var root = Path.Combine(Path.GetTempPath(), "inta-navigation-proof-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
try
{
    await VerifyStorage(Directory.CreateDirectory(Path.Combine(root, "storage")).FullName);
    var state = Path.Combine(root, "state");
    var preference = Path.Combine(state, "maintenance-view.v1");
    Require(NavigationPreference.Read(root) == MaintenanceCatalog.Default, "Fresh app starts on Startup Items");
    Require(!Directory.Exists(state), "Read does not write anything");
    foreach (var v in views)
    {
        Require(NavigationPreference.Save(root, v.Id), "Saved to portable directory");
        Require(NavigationPreference.Read(root) == v.Id, "Restored after restart");
    }
    File.WriteAllText(preference, new string('a', 128));
    Require(NavigationPreference.Read(root) == MaintenanceCatalog.Default, "Oversized records never parsed");
    File.WriteAllText(preference, "../../../elsewhere");
    Require(NavigationPreference.Read(root) == MaintenanceCatalog.Default, "Unknown and path-like values never interpreted");
    Require(Directory.GetFiles(state).Length == 1, "No temporary file remains");
    if (!OperatingSystem.IsWindows())
    {
        File.Delete(preference);
        var external = Path.Combine(root, "external");
        File.WriteAllText(external, "app-uninstaller");
        File.CreateSymbolicLink(preference, external);
        Require(NavigationPreference.Read(root) == MaintenanceCatalog.Default, "Redirected preference is not read");
        Require(!NavigationPreference.Save(root, MaintenanceView.PrivacyCleanup) && File.ReadAllText(external) == "app-uninstaller", "Redirected preference is not overwritten");
    }
}
finally { Directory.Delete(root, recursive: true); }
Console.WriteLine("PASS: nine exact routes; five unique native operations; scoped search and recommendations; honest unsupported paths; portable restoration and unsafe-state fallback.");

static void Require(bool value, string message) { if (!value) throw new InvalidOperationException(message); }

static async Task VerifyStorageReceiptFields()
{
    var empty = new FolderSnapshot(
        SchemaVersion: 1, ResultType: "storage-preview", ObservedAt: DateTimeOffset.UnixEpoch,
        MinimumAgeDays: 7, EntryLimit: 5, EntriesScanned: 0, FilesScanned: 0, LogicalBytes: 0,
        OlderFiles: 0, OlderLogicalBytes: 0, SpecialEntriesSkipped: 0, ReadErrors: 0,
        DepthLimitedDirectories: 0, EntryLimitReached: false, Partial: false, Allocation: null);
    var max = empty with { EntryLimit = 1_000_000 };
    Require(max.Summary().StartsWith("Preview complete:", StringComparison.Ordinal)
        && (max with { EntryLimitReached = true }).Summary().Contains(
            $"Entry limit reached ({max.EntryLimit:N0}). Choose a smaller folder.", StringComparison.Ordinal)
        && (max with { EntryLimit = max.EntryLimit - 1, EntryLimitReached = true }).Summary().Contains(
            "Increase Maximum entries or choose a smaller folder.", StringComparison.Ordinal),
        "Only capped results already at the maximum should omit the option to increase it");
    Console.WriteLine("PASS: capped Desktop Storage Preview guidance respects the configured maximum.");

    var web = JsonSerializerOptions.Web;
    var omittedAllocation = JsonSerializer.SerializeToNode(empty, web)!.AsObject();
    omittedAllocation.Remove("allocation");
    Require(FolderSnapshot.Parse(omittedAllocation.ToJsonString(), 7, 5, false) == empty
        && FolderSnapshot.Parse(JsonSerializer.Serialize(empty, web), 7, 5, false) == empty,
        "A complete empty receipt allows omitted or null allocation");
    var partial = empty with { ReadErrors = 1, Partial = true };
    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(partial, web), 7, 5, false) == partial,
        "Explicit partial coverage round-trips unchanged");
    var allocation = new AllocationSummary().Finish(false);
    var measured = empty with { Allocation = allocation };
    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(measured, web), 7, 5, true) == measured,
        "Explicit allocation still round-trips when requested");

    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(measured, web), 7, 5, true)
            .Summary().StartsWith("Preview complete:"),
        "Measured zero still counts as complete");
    var partialAllocation = new AllocationSummary();
    partialAllocation.Unavailable();
    var partiallyMeasured = empty with { Allocation = partialAllocation.Finish(false) };
    var parsedPartial = FolderSnapshot.Parse(JsonSerializer.Serialize(partiallyMeasured, web), 7, 5, true);
    Require(parsedPartial == partiallyMeasured
        && parsedPartial.Summary().Contains("Disk allocation could not be fully measured."),
        "A legitimate partial allocation receipt preserves its exact coverage and explanation");

    var measuredNode = JsonSerializer.SerializeToNode(measured, web)!.AsObject();
    foreach (string field in new[] {
        "observedAllocationBytes", "identifiedFiles", "repeatedPathnames", "unavailablePathnames",
        "conflictingIdentities", "filesWithUnseenAliases", "allocationWithUnseenAliases",
        "partial", "reclaimableSpaceInferred"
    })
    {
        var incomplete = measuredNode.DeepClone().AsObject();
        Require(incomplete["allocation"]!.AsObject().Remove(field), "Typed allocation receipt did not emit " + field);
        RefuseIncompleteAllocation(incomplete.ToJsonString(), field);
    }
    var bareAllocation = measuredNode.DeepClone().AsObject();
    bareAllocation["allocation"] = new System.Text.Json.Nodes.JsonObject();
    RefuseIncompleteAllocation(bareAllocation.ToJsonString(), "all allocation fields");

    void RefuseIncompleteAllocation(string json, string omission)
    {
        try
        {
            FolderSnapshot.Parse(json, 7, 5, true);
            throw new InvalidOperationException("Receipt silently defaulted " + omission);
        }
        catch (JsonException) { }
    }

    foreach (string field in new[] {
        "schemaVersion", "resultType", "observedAt", "minimumAgeDays", "entryLimit", "entriesScanned",
        "filesScanned", "logicalBytes", "olderFiles", "olderLogicalBytes", "specialEntriesSkipped",
        "readErrors", "depthLimitedDirectories", "entryLimitReached", "partial"
    })
    {
        var incomplete = omittedAllocation.DeepClone().AsObject();
        Require(incomplete.Remove(field), "Typed receipt did not emit " + field);
        try
        {
            FolderSnapshot.Parse(incomplete.ToJsonString(), 7, 5, false);
            throw new InvalidOperationException("Receipt silently defaulted " + field);
        }
        catch (Exception error) when (error is JsonException or InvalidDataException) { }
    }
    var mixed = empty with
    {
        EntriesScanned = 5, FilesScanned = 2, LogicalBytes = 13, OlderFiles = 1, OlderLogicalBytes = 4,
        EntryLimitReached = true, ReadErrors = 1, DepthLimitedDirectories = 1,
        SpecialEntriesSkipped = 1, Partial = true
    };
    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(mixed, web), 7, 5, false) == mixed,
        "Mixed partial observations still preserve complete aggregate evidence");
    string summary = mixed.Summary();
    Require(summary.StartsWith("Partial preview:") &&
        summary.Contains("Entry limit reached (5)") &&
        summary.Contains("Some entries could not be read.") &&
        summary.Contains("Depth limit reached.") &&
        summary.Contains("Special entries were skipped."),
        "Each applicable coverage warning remains visible");
    var mixedAllocation = mixed with { Allocation = partialAllocation.Finish(true) };
    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(mixedAllocation, web), 7, 5, true) == mixedAllocation
        && mixedAllocation.Summary().Contains("Disk allocation could not be fully measured.")
        && mixedAllocation.Summary().Contains("Some entries could not be read."),
        "Allocation limits are disclosed alongside traversal limits");
    var specialOnly = empty with { EntriesScanned = 1, SpecialEntriesSkipped = 1 };
    Require(FolderSnapshot.Parse(JsonSerializer.Serialize(specialOnly, web), 7, 5, false) == specialOnly
        && specialOnly.Summary().Contains("Special entries were skipped."),
        "The provider excludes special entries from traversal Partial; Desktop still discloses them");

    FolderSnapshot[] inconsistent = [
        empty with { EntriesScanned = -1 },
        empty with { EntriesScanned = 6 },
        empty with { FilesScanned = -1 },
        empty with { LogicalBytes = -1 },
        empty with { OlderFiles = -1 },
        empty with { OlderLogicalBytes = -1 },
        empty with { SpecialEntriesSkipped = -1 },
        empty with { ReadErrors = -1 },
        empty with { DepthLimitedDirectories = -1 },
        empty with { FilesScanned = 1 },
        empty with { EntriesScanned = 1, FilesScanned = 1, SpecialEntriesSkipped = 1 },
        empty with { EntriesScanned = 1, SpecialEntriesSkipped = Int32.MaxValue, DepthLimitedDirectories = Int32.MaxValue, Partial = true },
        mixed with { OlderFiles = 3 },
        mixed with { OlderLogicalBytes = 14 },
        mixed with { OlderFiles = 2 },
        empty with { LogicalBytes = 1 },
        mixed with { OlderFiles = 0 },
        empty with { ReadErrors = 2, Partial = true },
        empty with { EntryLimitReached = true, Partial = true },
        mixed with { Partial = false },
        empty with { Partial = true },
        empty with { ObservedAt = DateTimeOffset.UnixEpoch.ToOffset(TimeSpan.FromHours(1)) }
    ];
    foreach (var invalid in inconsistent)
    {
        try
        {
            FolderSnapshot.Parse(JsonSerializer.Serialize(invalid, web), 7, 5, false);
            throw new InvalidOperationException("Inconsistent native storage totals passed.");
        }
        catch (InvalidDataException) { }
    }
    var preview = new StoragePreviewState();
    await preview.ScanAsync(_ => FolderSnapshot.Parse(JsonSerializer.Serialize(mixed with { Partial = false }, web), 7, 5, false));
    Require(preview.Result is null && preview.Status == "Could not preview the selected local folder.",
        "Contradictory totals cannot appear as a successful preview");
    Console.WriteLine("PASS: Storage receipt aggregate relationships and combined coverage warnings.");

    const string bare = """{"schemaVersion":1,"resultType":"storage-preview","minimumAgeDays":7,"entryLimit":5}""";
    await preview.ScanAsync(_ => FolderSnapshot.Parse(bare, 7, 5, false));
    Require(preview.Result is null && preview.Status == "Could not preview the selected local folder.",
        "A receipt with missing evidence cannot report a complete zero scan");
    Console.WriteLine("PASS: synthetic Storage receipts reject omitted required fields and preserve valid empty, partial and allocation receipts.");
}

static async Task VerifyStorage(string folder)
{
    var old = Path.Combine(folder, "old");
    var recent = Path.Combine(folder, "recent");
    File.WriteAllBytes(old, [1, 2, 3, 4]);
    File.WriteAllBytes(recent, [5, 6, 7, 8, 9, 10, 11, 12, 13]);
    File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddDays(-8));
    var originalTime = File.GetLastWriteTimeUtc(old);
    FolderSnapshot Read(int days, int limit, CancellationToken token)
    {
        if (OperatingSystem.IsWindows()) return FolderSnapshot.Read(folder, days, limit, false, token);
        // Exercise the same local reader and receipt parser without weakening the
        // Desktop drive check or claiming Windows allocation or UI coverage here.
        using var output = new StringWriter();
        using var error = new StringWriter();
        Require(StoragePreview.Run([folder, days.ToString(), limit.ToString()], output, error, false, token) == 0,
            "Local read-only metadata fixture");
        return FolderSnapshot.Parse(output.ToString(), days, limit, false);
    }

    var preview = new StoragePreviewState();
    await preview.ScanAsync(token => Read(7, 2, token));
    var original = preview.Result ?? throw new InvalidOperationException("Missing fixture totals");
    Require(original is { FilesScanned: 2, LogicalBytes: 13, OlderFiles: 1, OlderLogicalBytes: 4 }
        && preview.Status.StartsWith("Preview complete:"), "Exactly reaching the cap is complete if no entries remain");
    var receipt = JsonSerializer.Serialize(original, JsonSerializerOptions.Web);
    foreach (var (age, cap, allocation) in new[] { (8, 2, false), (7, 1, false), (7, 2, true) })
    {
        await preview.ScanAsync(_ => FolderSnapshot.Parse(receipt, age, cap, allocation));
        Require(preview.Result is null && preview.Status.StartsWith("Could not preview"),
            "A mismatched age, limit or allocation receipt must not appear as current");
    }
    var missing = new AllocationSummary();
    missing.Unavailable();
    Require((original with { Allocation = missing.Finish(false) }).Summary().StartsWith("Partial preview:") &&
        (original with { SpecialEntriesSkipped = 1 }).Summary().StartsWith("Partial preview:"),
        "Allocation gaps and excluded entries are not complete coverage");
    await preview.ScanAsync(_ => original);
    preview.InputsChanged(true);
    Require(preview.Result is null && preview.Status.StartsWith("Select Preview"), "An edit clears a successful receipt");
    await preview.ScanAsync(token => Read(7, 1, token));
    Require(preview.Result is { EntryLimitReached: true, EntriesScanned: 1 } &&
        preview.Status.StartsWith("Partial preview:") && preview.Status.Contains("Entry limit reached (1)"),
        "An actual cap explains the missing entries");
    preview.InputsChanged(false);
    Require(preview.Result is null && preview.Status.StartsWith("Choose a local folder"), "An empty path clears partial totals");

    foreach (var mode in new[] { "edit", "edit-error", "cancel" })
    {
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var resume = new ManualResetEventSlim();
        var pending = preview.ScanAsync(token =>
        {
            started.SetResult();
            if (!resume.Wait(TimeSpan.FromSeconds(10))) throw new TimeoutException("Reader was not released");
            Require(token.IsCancellationRequested, "Cancel obsolete reads");
            if (mode == "edit-error") throw new IOException("Old read failed");
            return original; // A worker can finish even after cancellation was requested.
        });
        await started.Task.WaitAsync(TimeSpan.FromSeconds(10));
        if (mode == "cancel") preview.Cancel();
        else { preview.InputsChanged(false); preview.InputsChanged(true); }
        resume.Set();
        await pending;
        Require(preview.Result is null && preview.Status.StartsWith(mode == "cancel" ? "Preview canceled" : "Select Preview"),
            "A late completion must not override the current input or cancellation state");
    }
    await preview.ScanAsync(token => Read(10, 2, token));
    Require(preview.Result is { OlderFiles: 0, FilesScanned: 2 }, "A fresh scan uses the new threshold after cancellation");
    Require(File.GetLastWriteTimeUtc(old) == originalTime && File.ReadAllBytes(old).SequenceEqual(new byte[] { 1, 2, 3, 4 })
        && File.ReadAllBytes(recent).SequenceEqual(new byte[] { 5, 6, 7, 8, 9, 10, 11, 12, 13 }),
        "Changing preview inputs never mutates the fixture");
    Console.WriteLine("PASS: scoped Desktop storage totals, exact and exceeded caps, edits, late success/error, cancellation and fresh rescan.");
}
