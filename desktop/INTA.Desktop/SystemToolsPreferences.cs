#nullable enable
using Inta.Desktop;
using Inta.Desktop.Tweaks;

namespace INTA.Desktop;

// System Tools is also shipped inside Desktop's verified payload. Its own view
// and bookmarks must not add files to that payload or replace Workbench's state.
internal sealed class SystemToolsPreferences
{
    private readonly string _payload, _profile;
    private readonly string? _configured;

    private SystemToolsPreferences(string directory, string? configured, string profile)
        => (_payload, _configured, _profile) = (directory, configured, profile);

    internal static SystemToolsPreferences? ForCurrentPackage() =>
        ForPackage(AppContext.BaseDirectory, Environment.ProcessPath, Environment.GetEnvironmentVariable("INTA_DATA_DIR"),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));

    internal static SystemToolsPreferences? ForPackage(string directory, string? image, string? configured, string profile)
    {
        // The independently distributed INTA.Desktop.exe retains its app-local
        // state contract. A renamed image in a signed payload is still bundled.
        if (!string.Equals(Path.GetFileName(image), "INTA System Tools.exe", StringComparison.OrdinalIgnoreCase)
            && !File.Exists(Path.Combine(directory, "manifest.p7s"))) return null;
        return new(directory, configured, profile);
    }

    private string? Resolve()
    {
        // As in the launcher, a malformed explicit override is not a request
        // to fall back to another profile. Revalidate on each access.
        if (_configured is not null && string.IsNullOrWhiteSpace(_configured)) return null;
        var root = WorkbenchStateDirectory.Resolve(_payload, _configured, _profile);
        return root is null ? null
            : WorkbenchStateDirectory.Resolve(_payload, Path.Combine(root, "system-tools"), _profile);
    }

    internal MaintenanceView? ReadRoute()
    {
        var state = Resolve();
        if (state is not null && !Missing(state, "maintenance-view.v1"))
            return PortableMaintenanceRoute.ReadStateDirectory(state);

        // An older copy may contain local preferences. Import only a valid
        // route, leaving the source untouched even if external saving fails.
        var previous = PortableMaintenanceRoute.Read(_payload);
        if (previous.HasValue && state is not null) SaveRoute(previous.Value);
        return previous;
    }

    internal bool SaveRoute(MaintenanceView view) =>
        Resolve() is { } state && PortableMaintenanceRoute.SaveStateDirectory(state, view);

    internal FavoriteTweaks OpenFavorites()
    {
        // The shared, C# 5-compatible API treats null as session-only.
        var current = FavoriteTweaks.ForStateDirectory(() => Resolve()!);
        var legacy = new FavoriteTweaks(_payload);
        foreach (var card in legacy.Rows())
        {
            bool previous = legacy.Pinned(card);
            if (previous == card.DefaultPinned) continue;
            var state = Resolve();
            if (state is null || Missing(state, $"favorite-tweak-{card.Id}.v1"))
                current.SetPinned(card, previous);
        }
        return current;
    }

    private static bool Missing(string state, string name)
    {
        // An unreadable or malformed newer marker is not permission to
        // overwrite it with an old setting.
        try { File.GetAttributes(Path.Combine(state, name)); return false; }
        catch (FileNotFoundException) { return true; }
        catch (DirectoryNotFoundException) { return true; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            return false;
        }
    }
}
