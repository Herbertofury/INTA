using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using INTA.LocalAgent;

namespace INTA.Desktop;

internal sealed record FolderSnapshot(
    [property: JsonRequired] int SchemaVersion,
    [property: JsonRequired] string ResultType,
    [property: JsonRequired] DateTimeOffset ObservedAt,
    [property: JsonRequired] int MinimumAgeDays,
    [property: JsonRequired] int EntryLimit,
    [property: JsonRequired] int EntriesScanned,
    [property: JsonRequired] int FilesScanned,
    [property: JsonRequired] long LogicalBytes,
    [property: JsonRequired] int OlderFiles,
    [property: JsonRequired] long OlderLogicalBytes,
    [property: JsonRequired] int SpecialEntriesSkipped,
    [property: JsonRequired] int ReadErrors,
    [property: JsonRequired] int DepthLimitedDirectories,
    [property: JsonRequired] bool EntryLimitReached,
    [property: JsonRequired] bool Partial,
    AllocationReceipt? Allocation)
{
    internal const int MaximumEntryLimit = 1_000_000;

    internal static FolderSnapshot Read(string folder, int days, int limit, bool allocation, CancellationToken token)
    {
        if (!Path.IsPathFullyQualified(folder))
            throw new ArgumentException("Select an absolute local folder.");
        var root = Path.GetPathRoot(folder);
        if (root is null || root.Length != 3 || root[1] != ':' ||
            new DriveInfo(root).DriveType is not (DriveType.Fixed or DriveType.Removable or DriveType.Ram))
            throw new ArgumentException("Select a folder on a local drive. Network locations are not scanned.");
        using var output = new StringWriter();
        using var error = new StringWriter();
        string[] args = [folder, days.ToString(CultureInfo.InvariantCulture), limit.ToString(CultureInfo.InvariantCulture)];
        if (StoragePreview.Run(args, output, error, allocation, token) != 0)
            throw new ArgumentException("Windows could not read this folder. Pick an ordinary existing local folder, not a drive root or link.");
        return Parse(output.ToString(), days, limit, allocation);
    }

    internal static FolderSnapshot Parse(string json, int days, int limit, bool allocation)
    {
        var report = JsonSerializer.Deserialize<FolderSnapshot>(json, JsonSerializerOptions.Web);
        if (report is null || report.SchemaVersion != 1 || report.ResultType != "storage-preview" ||
            report.MinimumAgeDays != days || report.EntryLimit != limit || (report.Allocation is not null) != allocation ||
            !report.HasConsistentTotals())
            throw new InvalidDataException("Unexpected storage inventory result.");
        return report;
    }

    // Keep the native receipt's aggregate relationships aligned with the
    // pinned CLI's existing storage-preview contract. Special entries are
    // excluded from traversal Partial but still disclosed in Desktop.
    private bool HasConsistentTotals()
    {
        return ObservedAt.Offset == TimeSpan.Zero && MinimumAgeDays is >= 1 and <= 3650 &&
            EntryLimit is >= 1 and <= MaximumEntryLimit &&
            EntriesScanned >= 0 && EntriesScanned <= EntryLimit &&
            FilesScanned >= 0 && LogicalBytes >= 0 && OlderFiles >= 0 && OlderLogicalBytes >= 0 &&
            SpecialEntriesSkipped >= 0 && ReadErrors >= 0 && DepthLimitedDirectories >= 0 &&
            (long)FilesScanned + SpecialEntriesSkipped + DepthLimitedDirectories <= EntriesScanned &&
            OlderFiles <= FilesScanned && OlderLogicalBytes <= LogicalBytes &&
            (OlderFiles != FilesScanned || OlderLogicalBytes == LogicalBytes) &&
            (FilesScanned != 0 || LogicalBytes == 0) && (OlderFiles != 0 || OlderLogicalBytes == 0) &&
            ReadErrors <= (long)EntriesScanned + 1 &&
            (!EntryLimitReached || EntriesScanned == EntryLimit) &&
            Partial == (EntryLimitReached || ReadErrors > 0 || DepthLimitedDirectories > 0);
    }

    internal string Summary()
    {
        var notes = new List<string>();
        if (EntryLimitReached)
            notes.Add(EntryLimit >= MaximumEntryLimit
                ? $"Entry limit reached ({EntryLimit:N0}). Choose a smaller folder."
                : $"Entry limit reached ({EntryLimit:N0}). Increase Maximum entries or choose a smaller folder.");
        if (ReadErrors > 0) notes.Add("Some entries could not be read.");
        if (DepthLimitedDirectories > 0) notes.Add("Depth limit reached. Preview a deeper folder separately.");
        if (SpecialEntriesSkipped > 0) notes.Add("Special entries were skipped.");
        if (Allocation?.Partial == true) notes.Add("Disk allocation could not be fully measured.");
        if (notes.Count == 0 && Partial) notes.Add("Not all entries were examined.");
        string totals = $"{FilesScanned} {(FilesScanned == 1 ? "file" : "files")}, {LogicalBytes} logical bytes.";
        return notes.Count == 0 ? $"Preview complete: {totals} Nothing changed."
            : $"Partial preview: {totals} {String.Join(" ", notes)} Nothing changed.";
    }
}

// The UI owns this state; only the metadata reader runs on a worker thread.
internal sealed class StoragePreviewState
{
    private CancellationTokenSource? _pending;
    private bool _edited;
    internal FolderSnapshot? Result { get; private set; }
    internal string Status { get; private set; } = "Choose a folder. Nothing is scanned automatically.";

    internal void InputsChanged(bool hasFolder)
    {
        _edited = true;
        _pending?.Cancel();
        Result = null;
        Status = hasFolder ? "Select Preview to calculate totals for these settings." : "Choose a local folder before previewing.";
    }

    internal void Cancel()
    {
        if (_pending is null || _edited) return;
        Status = "Canceling…";
        _pending.Cancel();
    }

    internal async Task ScanAsync(Func<CancellationToken, FolderSnapshot> read)
    {
        if (_pending is not null) return;
        using var cancellation = new CancellationTokenSource();
        _pending = cancellation;
        _edited = false;
        Result = null;
        Status = "Reading folder metadata…";
        try
        {
            var result = await Task.Run(() => read(cancellation.Token), cancellation.Token);
            // A queued completion can arrive after a new edit, even if the reader
            // finished before seeing the cancellation. Never publish that receipt.
            cancellation.Token.ThrowIfCancellationRequested();
            Result = result;
            Status = result.Summary();
        }
        catch (Exception e) when (e is OperationCanceledException or ArgumentException or IOException
            or UnauthorizedAccessException or InvalidDataException or JsonException)
        {
            if (!_edited)
                Status = cancellation.IsCancellationRequested || e is OperationCanceledException
                    ? "Preview canceled. Nothing changed."
                    : e is ArgumentException ? e.Message : "Could not preview the selected local folder.";
        }
        finally { _pending = null; }
    }
}
