using System;

namespace Inta.Desktop
{
    internal static class ManagedPackageDetail
    {
        // Listing observes a file; the existing operations still verify it independently.
        internal static bool AddInspectionActions(object state, Action<string, Action, bool> add,
            Action verify, Action probe)
        {
            bool present = String.Equals(state as string, "present", StringComparison.Ordinal);
            add("Verify package", verify, present);
            add("Run version probe", probe, present);
            return present;
        }
    }
}
