using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;

namespace Inta.Desktop
{
    internal sealed class MaintenanceEvidence
    {
        internal readonly string SelectedFolder;
        internal readonly Dictionary<string, object> Report;
        internal static readonly string[] DiskKeys = { "fileCount", "logicalBytes", "sizeByCategory", "topDirectories", "directoryGroupCount" };
        internal const string LargestKey = "largest";
        internal const string DuplicatesKey = "duplicateGroups";

        private MaintenanceEvidence(string folder, Dictionary<string, object> report)
        { SelectedFolder = folder; Report = report; }

        internal static MaintenanceEvidence Read(string selectedFolder, Dictionary<string, object> report)
        {
            object kind, schema, largest, duplicates;
            if (String.IsNullOrEmpty(selectedFolder) || report == null ||
                !report.TryGetValue("kind", out kind) || !String.Equals(kind as string, "space-analysis", StringComparison.Ordinal) ||
                !report.TryGetValue("schemaVersion", out schema) || !(schema is int || schema is long) ||
                Convert.ToInt64(schema, CultureInfo.InvariantCulture) != 1L ||
                !report.TryGetValue(LargestKey, out largest) || !(largest is IList) ||
                !report.TryGetValue(DuplicatesKey, out duplicates) || !(duplicates is IList))
                throw new System.IO.InvalidDataException("The local core did not return a supported space analysis report.");
            return new MaintenanceEvidence(selectedFolder, report);
        }

        private long Count(string key)
        {
            object value = Get(key);
            return value is int || value is long ? Convert.ToInt64(value, CultureInfo.InvariantCulture) : 0L;
        }

        internal string DuplicateCoverageNote
        {
            get
            {
                long skipped = Count("duplicateFilesOverBudget");
                if (skipped > 0)
                {
                    long budget = Count("duplicateHashBudgetBytes");
                    const long mib = 1024 * 1024;
                    string limit = budget > 0 && budget % mib == 0 ? (budget / mib) + " MiB " : "";
                    return String.Format(CultureInfo.CurrentCulture,
                        "Partial duplicate check: skipped {0:N0} {1} over the {2}hash budget. Folder totals still include their sizes.",
                        skipped, skipped == 1 ? "file" : "files", limit);
                }
                if (Object.Equals(Get("duplicateScanTruncated"), true) || Object.Equals(Get("scanTruncated"), true)
                    || Count("readErrors") > 0)
                    return "Partial duplicate check: the scan reached a limit or could not read every file.";
                return null;
            }
        }

        internal string EmptyDuplicateNote
        {
            get
            {
                return DuplicateCoverageNote == null
                    ? "No equal-content candidates were observed in the files checked."
                    : "No matches confirmed. This partial check cannot rule out duplicates.";
            }
        }

        internal object Get(string key)
        {
            object value;
            return Report.TryGetValue(key, out value) ? value : null;
        }
    }
}
