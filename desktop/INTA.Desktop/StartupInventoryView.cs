using System.Text.Json;
using INTA.LocalAgent;

namespace INTA.Desktop;

internal sealed record StartupRow(string Item, string Scope, string Source, string Observation);
internal sealed record StartupSnapshot(StartupRow[] Rows, string Coverage);

internal static class StartupReader
{
    internal static StartupSnapshot? Read()
    {
        using var data = new StringWriter();
        using var errors = new StringWriter();
        try
        {
            return StartupInventory.Run(["--include-folders"], data, errors) == 0 ? Parse(data.ToString()) : null;
        }
        catch (Exception e) when (e is IOException or InvalidOperationException or JsonException or
            UnauthorizedAccessException or System.Security.SecurityException)
        {
            return null;
        }
    }

    internal static StartupSnapshot? Parse(string json)
    {
        try
        {
            using var report = JsonDocument.Parse(json);
            var root = report.RootElement;
            if (root.GetProperty("schema").GetInt32() != 2 || !root.GetProperty("readOnly").GetBoolean() ||
                Get(root, "scope") != "windows-logon-registrations-and-local-startup-folders" ||
                root.GetProperty("argumentsCollected").GetBoolean() || Get(root, "enabledState") != "not-evaluated")
                return null;

            var registry = root.GetProperty("sources");
            var folders = root.GetProperty("startupFolders");
            if (registry.GetArrayLength() == 0 || folders.GetArrayLength() == 0) return null;

            var rows = new List<StartupRow>();
            int unavailable = 0, skipped = 0, capped = 0;
            foreach (var group in registry.EnumerateArray())
                Add(group, $"Registry / {Get(group, "key")} · {Get(group, "view")}");
            foreach (var group in folders.EnumerateArray()) Add(group, "Startup folder");

            // Count source outcomes before search. A filter can hide every warning row.
            var gaps = new List<string>();
            if (unavailable > 0) gaps.Add($"{unavailable} unavailable");
            if (skipped > 0) gaps.Add($"{skipped} not scanned");
            if (capped > 0) gaps.Add($"{capped} truncated");
            int sources = registry.GetArrayLength() + folders.GetArrayLength();
            return new(rows.ToArray(), gaps.Count == 0
                ? $"{sources} sources checked"
                : $"Partial inventory ({sources} sources): {string.Join(", ", gaps)}");

            void Add(JsonElement group, string source)
            {
                string scope = Get(group, "scope") switch
                {
                    "current-user" => "Current user",
                    "all-users" => "All users",
                    "machine" => "Machine",
                    _ => throw new JsonException("Unknown startup source scope.")
                };
                var status = Get(group, "status");
                var entries = group.GetProperty("entryNames");
                var truncated = group.GetProperty("truncated").GetBoolean();
                if ((status != "read" && entries.GetArrayLength() != 0) || (truncated && entries.GetArrayLength() == 0))
                    throw new JsonException("Inconsistent startup source result.");
                if (status == "location-not-scanned") skipped++;
                else if (status is not ("read" or "not-present")) unavailable++;

                foreach (var entry in entries.EnumerateArray())
                    rows.Add(new(entry.GetString() is { Length: > 0 } name ? name : "(Unnamed)", scope, source,
                        "Present · enabled state unknown"));
                if (entries.GetArrayLength() == 0)
                    rows.Add(new("No entries shown", scope, source, status switch
                    {
                        "read" => "Empty source",
                        "not-present" => "Source not present",
                        "location-not-scanned" => "Location not scanned",
                        _ => "Source unavailable"
                    }));
                if (truncated)
                {
                    capped++;
                    rows.Add(new("More entries not shown", scope, source, "Sample limit reached"));
                }
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or FormatException)
        {
            // A malformed response must not replace a known snapshot or expose its contents.
            return null;
        }
    }

    private static string Get(JsonElement group, string name) => group.GetProperty(name).GetString() ?? "";
}

internal sealed class StartupInventoryView
{
    private StartupRow[] _all = [];
    private int _scans;
    private string _lastScan = "";
    private string _progress = "Ready to scan on this PC.";
    private string _settings = "";

    internal void BeginRefresh()
    {
        _settings = "";
        _progress = _scans == 0 ? "Reading local startup sources…" : "Refreshing… Showing previous results. ";
    }

    internal void FinishRefresh(StartupSnapshot? result, DateTime at)
    {
        if (result is null)
        {
            _progress = _scans == 0 ? "Couldn’t read startup sources. Try Refresh."
                : "Refresh failed. Showing previous results. ";
            return;
        }
        _all = result.Rows;
        _progress = "";
        _scans++;
        _lastScan = $"{result.Coverage} · Scan {_scans} at {at:t}";
    }

    internal void SettingsRequested(bool opened) => _settings = opened
        ? " · Requested Windows Startup Settings. Refresh after making changes."
        : " · Windows couldn’t open Startup Settings. Open Settings → Apps → Startup manually.";

    internal string Status(int visible) => $"{_progress}{_lastScan} · {visible} of {_all.Length} rows{_settings}";

    internal StartupRow[] Filter(string text, int sortColumn, bool descending)
    {
        var query = text.Trim();
        bool Match(string value) => value.Contains(query, StringComparison.OrdinalIgnoreCase);
        var filtered = query.Length == 0 ? _all : _all.Where(x =>
            Match(x.Item) || Match(x.Scope) || Match(x.Source) || Match(x.Observation)).ToArray();
        string Key(StartupRow row) => sortColumn switch
        {
            0 => row.Item, 1 => row.Scope, 2 => row.Source, _ => row.Observation
        };
        return sortColumn < 0 ? filtered : (descending
            ? filtered.OrderByDescending(Key, StringComparer.CurrentCultureIgnoreCase)
            : filtered.OrderBy(Key, StringComparer.CurrentCultureIgnoreCase)).ToArray();
    }
}
