using System;
using System.Collections.Generic;
using System.IO;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;

namespace Inta.Desktop
{
    // Pasted output only. This model never acquires or authenticates evidence.
    internal sealed class FirewallReportPresentation
    {
        internal const int MaxLength = 4096;
        internal const string Warning = "Unverified pasted report. No live collection or repair.";
        private static readonly string[] Names = { "Domain", "Private", "Public" };
        private static readonly string[] Dates = { "yyyy-MM-dd'T'HH:mm:ss.FFFFFFFzzz", "yyyy-MM-dd'T'HH:mm:sszzz" };
        private static readonly IDictionary<string, string> Evidence = new Dictionary<string, string>(StringComparer.Ordinal) {
            { "observed", "value present in report" }, { "not-configured", "not configured" },
            { "unsupported", "provider unsupported" }, { "unavailable", "provider unavailable" },
            { "denied", "access denied" }, { "timed-out", "provider timed out" },
            { "invalid", "invalid evidence" }, { "stale", "stale evidence" }
        };

        internal readonly string Timing;
        internal readonly IList<string> Rows;

        private FirewallReportPresentation(string timing, string[] rows)
        { Timing = timing; Rows = Array.AsReadOnly(rows); }

        internal static FirewallReportPresentation TryRead(string text, DateTimeOffset now)
        {
            return BoundedReportJson.TryRead(text, MaxLength, root => Read(root, now));
        }

        private static FirewallReportPresentation Read(XElement root, DateTimeOffset now)
        {
            if (root == null || root.Name != "root") return null;
            var report = BoundedReportJson.Object(root, "schema", "readOnly", "source", "policySource",
                "sampledAtUtc", "remediationAvailable", "profiles");
            if (BoundedReportJson.Value(report["schema"], "number") != "1" || Bool(report["readOnly"]) != true ||
                Bool(report["remediationAvailable"]) != false ||
                BoundedReportJson.Value(report["source"], "string") != "windows-firewall-active-store")
                return null;

            var policy = BoundedReportJson.Value(report["policySource"], "string");
            if (policy != "none" && policy != "local-invocation") return null;
            DateTimeOffset? stamp = Timestamp(report["sampledAtUtc"]);
            bool old = stamp.HasValue && (now < stamp.Value || now - stamp.Value >= TimeSpan.FromMinutes(1));
            string timing = !stamp.HasValue ? "No usable capture time in report." :
                old ? "Needs review: report timestamp is stale or in the future." : "Report timestamp was within one minute when reviewed.";
            BoundedReportJson.Kind(report["profiles"], "array");
            XElement[] entries = report["profiles"].Elements().ToArray();
            if (entries.Length != Names.Length || entries.Any(entry => entry.Name != "item")) return null;

            var rows = new string[Names.Length];
            bool anyExpectation = false;
            for (int i = 0; i < rows.Length; i++)
            {
                var row = BoundedReportJson.Object(entries[i], "profile", "observedEnabled", "expectedEnabled", "verdict", "evidence");
                bool? observed = Bool(row["observedEnabled"]), expected = Bool(row["expectedEnabled"]);
                string evidence = BoundedReportJson.Value(row["evidence"], "string"), reason;
                if (BoundedReportJson.Value(row["profile"], "string") != Names[i] || !Evidence.TryGetValue(evidence, out reason) ||
                    (evidence == "observed") != observed.HasValue ||
                    (evidence == "observed" || evidence == "not-configured") != stamp.HasValue)
                    return null;

                anyExpectation |= expected.HasValue;
                string verdict = !observed.HasValue ? "needs-review" : !expected.HasValue ? "observed" :
                    observed.Value == expected.Value ? "matches-expectation" : "differs-from-expectation";
                if (BoundedReportJson.Value(row["verdict"], "string") != verdict) return null;
                string decision = "Needs review";
                if (!old && observed.HasValue)
                    decision = !expected.HasValue ? "Observation only" : observed == expected ?
                        "Reported value matches stated expectation" : "Reported value differs from stated expectation";
                rows[i] = Names[i] + ": Reported " + Setting(observed, "unknown") + " · Expected " +
                    Setting(expected, "not supplied") + " · " + decision + " (" + (old ? "stale or future report" + (observed.HasValue ? "" : "; " + reason) : reason) + ")";
            }
            return anyExpectation == (policy == "local-invocation") ? new FirewallReportPresentation(timing, rows) : null;
        }

        private static string Setting(bool? value, string otherwise)
        { return !value.HasValue ? otherwise : value.Value ? "enabled" : "disabled"; }

        private static bool? Bool(XElement node)
        {
            if ((string)node.Attribute("type") == "null" && BoundedReportJson.Value(node, "null") == "") return null;
            string value = BoundedReportJson.Value(node, "boolean");
            if (value == "true") return true;
            if (value == "false") return false;
            throw new InvalidDataException();
        }

        private static DateTimeOffset? Timestamp(XElement node)
        {
            if ((string)node.Attribute("type") == "null" && BoundedReportJson.Value(node, "null") == "") return null;
            DateTimeOffset stamp;
            if (!DateTimeOffset.TryParseExact(BoundedReportJson.Value(node, "string"), Dates, CultureInfo.InvariantCulture,
                DateTimeStyles.None, out stamp) || stamp.Offset != TimeSpan.Zero)
                throw new InvalidDataException();
            return stamp;
        }
    }
}
