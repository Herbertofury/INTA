using System.Security.Cryptography;
using INTA.Desktop;
using Inta.Desktop.Tweaks;

internal static class SystemToolsProof
{
    private const string Child = "INTA System Tools.exe";
    private const string Route = "maintenance-view.v1";
    private const string Bookmark = "favorite-tweak-taskbar-end-task.v1";
    private static readonly FavoriteTweak EndTask = FavoriteTweaks.TaskbarEndTask;

    internal static void Run(string root)
    {
        var home = Directory.CreateDirectory(Path.Combine(root, "system-tools-package")).FullName;
        var payload = Directory.CreateDirectory(Path.Combine(home, "base")).FullName;
        var profile = Path.Combine(home, "profile");
        var outer = Path.Combine(home, "state");
        var custom = Path.Combine(home, "explicit");
        Require(SystemToolsPreferences.ForPackage(payload, "INTA.Desktop.exe", custom, profile) is null,
            "Standalone preview keeps its existing app-local preferences");
        File.WriteAllText(Path.Combine(payload, "manifest.json"), "{\"files\":[]}");
        File.WriteAllText(Path.Combine(payload, "manifest.p7s"), "fixture only");
        var original = Snapshot(payload);
        Require(SystemToolsPreferences.ForPackage(payload, "renamed.exe", null, profile) is not null,
            "Renaming System Tools does not turn a signed payload into a loose preview");
        CheckLayout(null, Path.Combine(profile, "INTA", "state"));
        File.WriteAllText(Path.Combine(home, "inta-portable.marker"), "fixture");
        CheckLayout(null, outer);
        CheckLayout(custom, custom);

        var blocked = Path.Combine(home, "unavailable");
        File.WriteAllText(blocked, "preserve");
        foreach (var invalid in new[] { "", "  ", "relative", payload, Path.Combine(payload, "prefs"), blocked })
            CheckBlocked(invalid);
        if (!OperatingSystem.IsWindows())
        {
            string redirect = Directory.CreateDirectory(Path.Combine(home, "redirect")).FullName;
            Directory.CreateSymbolicLink(Path.Combine(redirect, "system-tools"), payload);
            CheckBlocked(redirect);
        }
        Require(File.ReadAllText(blocked) == "preserve" && original.SequenceEqual(Snapshot(payload))
            && !Directory.Exists(Path.Combine(payload, "state")), "Nothing entered the payload, even on failure");

        // Simulate the old marker layout before running the child. Nothing
        // below removes old records or relaxes the launcher's file allowlist.
        Require(PortableMaintenanceRoute.Save(payload, MaintenanceView.StartupItems), "Seed legacy route");
        var old = new FavoriteTweaks(payload);
        Require(old.SetPinned(EndTask, false) && old.SetPinned(FavoriteTweaks.TakeOwnership, true), "Seed legacy pins");
        var legacy = Snapshot(payload);
        var upgraded = Path.Combine(home, "upgraded");
        var state = Path.Combine(upgraded, "system-tools");
        var first = Open(upgraded);
        Require(first.ReadRoute() == MaintenanceView.StartupItems, "Read the original child route");
        var favorites = first.OpenFavorites();
        Require(!favorites.Pinned(EndTask) && favorites.Pinned(FavoriteTweaks.TakeOwnership)
            && File.ReadAllText(Path.Combine(state, Route)) == "startup-items"
            && File.ReadAllText(Path.Combine(state, Bookmark)) == "0"
            && File.ReadAllText(Path.Combine(state, "favorite-tweak-take-ownership.v1")) == "1",
            "Migrate only child preferences into external storage");
        Require(first.SaveRoute(MaintenanceView.AppUninstaller) && favorites.SetPinned(EndTask, true)
            && Open(upgraded).ReadRoute() == MaintenanceView.AppUninstaller && Open(upgraded).OpenFavorites().Pinned(EndTask),
            "A newer route and restored default must win on relaunch");
        File.WriteAllText(Path.Combine(state, Route), "corrupt");
        File.WriteAllText(Path.Combine(state, Bookmark), "corrupt");
        Require(Open(upgraded).ReadRoute() is null && Open(upgraded).OpenFavorites().Pinned(EndTask)
            && File.ReadAllText(Path.Combine(state, Route)) == "corrupt"
            && File.ReadAllText(Path.Combine(state, Bookmark)) == "corrupt", "Malformed markers stay untouched; use defaults");
        Require(Open(blocked).ReadRoute() == MaintenanceView.StartupItems && !Open(blocked).OpenFavorites().Pinned(EndTask)
            && legacy.SequenceEqual(Snapshot(payload)), "Read legacy choices even if migration cannot persist; never rewrite payload");
        Console.WriteLine("PASS: System Tools keeps the payload unchanged across restarts, isolates parent preferences, and preserves legacy choices.");

        SystemToolsPreferences Open(string configured) =>
            SystemToolsPreferences.ForPackage(payload, Child, configured, profile) ?? throw new Exception("Missed package");

        void CheckLayout(string configured, string parent)
        {
            Require(PortableMaintenanceRoute.SaveStateDirectory(parent, MaintenanceView.DiskSpaceAnalysis),
                "Existing Workbench route");
            var child = Open(configured);
            var pins = child.OpenFavorites();
            var path = Path.Combine(parent, "system-tools");
            Require(!Directory.Exists(path) && child.ReadRoute() is null && pins.Pinned(EndTask)
                && !Directory.Exists(path), "A passive read neither inherits the parent route nor creates state");
            Require(child.SaveRoute(MaintenanceView.DiskSpaceAnalysis) && pins.SetPinned(EndTask, false),
                "A child may choose the same route without sharing the parent's marker");
            Require(File.ReadAllText(Path.Combine(path, Route)) == "disk-space-analysis"
                && File.ReadAllText(Path.Combine(path, Bookmark)) == "0"
                && !File.Exists(Path.Combine(parent, Bookmark)), "Child markers belong outside the verified files");
            Require(PortableMaintenanceRoute.SaveStateDirectory(parent, MaintenanceView.SystemOptimization),
                "Parent chooses a different route");
            var reopened = Open(configured);
            Require(reopened.ReadRoute() == MaintenanceView.DiskSpaceAnalysis && !reopened.OpenFavorites().Pinned(EndTask)
                && reopened.SaveRoute(MaintenanceView.AppUninstaller)
                && PortableMaintenanceRoute.ReadStateDirectory(parent) == MaintenanceView.SystemOptimization
                && original.SequenceEqual(Snapshot(payload)), "Independent restart preserves all payload paths and bytes");
        }

        void CheckBlocked(string configured)
        {
            var child = Open(configured);
            var pins = child.OpenFavorites();
            Require(child.ReadRoute() is null && !child.SaveRoute(MaintenanceView.StartupItems)
                && !pins.SetPinned(EndTask, false) && !pins.Pinned(EndTask) && Open(configured).OpenFavorites().Pinned(EndTask),
                "Unavailable state stays usable for the session without fallback writes");
        }
    }

    private static string[] Snapshot(string directory) =>
        Directory.EnumerateFiles(directory, "*", SearchOption.AllDirectories)
            .Select(path => Path.GetRelativePath(directory, path) + ":" + Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))))
            .Order(StringComparer.Ordinal).ToArray();

    private static void Require(bool condition, string reason)
    {
        if (!condition) throw new InvalidOperationException(reason);
    }
}
