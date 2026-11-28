using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Xml;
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
            if (String.IsNullOrEmpty(text) || text.Length > MaxLength || !HasSingleRoot(text)) return null;
            try
            {
                byte[] bytes = new UTF8Encoding(false, true).GetBytes(text);
                if (bytes.Length > MaxLength) return null;
                var limits = new XmlDictionaryReaderQuotas { MaxDepth = 5, MaxStringContentLength = MaxLength,
                    MaxArrayLength = MaxLength, MaxBytesPerRead = MaxLength, MaxNameTableCharCount = MaxLength };
                // This reader preserves duplicate members as elements.
                using (var reader = JsonReaderWriterFactory.CreateJsonReader(bytes, limits))
                    return Read(XDocument.Load(reader).Root, now);
            }
            catch (XmlException) { return null; }
            catch (SerializationException) { return null; }
            catch (InvalidDataException) { return null; }
            catch (ArgumentException) { return null; }
        }

        private static FirewallReportPresentation Read(XElement root, DateTimeOffset now)
        {
            if (root == null || root.Name != "root") return null;
            var report = Object(root, "schema", "readOnly", "source", "policySource",
                "sampledAtUtc", "remediationAvailable", "profiles");
            if (Value(report["schema"], "number") != "1" || Bool(report["readOnly"]) != true ||
                Bool(report["remediationAvailable"]) != false ||
                Value(report["source"], "string") != "windows-firewall-active-store")
                return null;

            var policy = Value(report["policySource"], "string");
            if (policy != "none" && policy != "local-invocation") return null;
            DateTimeOffset? stamp = Timestamp(report["sampledAtUtc"]);
            bool old = stamp.HasValue && (now < stamp.Value || now - stamp.Value >= TimeSpan.FromMinutes(1));
            string timing = !stamp.HasValue ? "No usable capture time in report." :
                old ? "Needs review: report timestamp is stale or in the future." : "Report timestamp was within one minute when reviewed.";
            Kind(report["profiles"], "array");
            XElement[] entries = report["profiles"].Elements().ToArray();
            if (entries.Length != Names.Length || entries.Any(entry => entry.Name != "item")) return null;

            var rows = new string[Names.Length];
            bool anyExpectation = false;
            for (int i = 0; i < rows.Length; i++)
            {
                var row = Object(entries[i], "profile", "observedEnabled", "expectedEnabled", "verdict", "evidence");
                bool? observed = Bool(row["observedEnabled"]), expected = Bool(row["expectedEnabled"]);
                string evidence = Value(row["evidence"], "string"), reason;
                if (Value(row["profile"], "string") != Names[i] || !Evidence.TryGetValue(evidence, out reason) ||
                    (evidence == "observed") != observed.HasValue ||
                    (evidence == "observed" || evidence == "not-configured") != stamp.HasValue)
                    return null;

                anyExpectation |= expected.HasValue;
                string verdict = !observed.HasValue ? "needs-review" : !expected.HasValue ? "observed" :
                    observed.Value == expected.Value ? "matches-expectation" : "differs-from-expectation";
                if (Value(row["verdict"], "string") != verdict) return null;
                string decision = "Needs review";
                if (!old && observed.HasValue)
                    decision = !expected.HasValue ? "Observation only" : observed == expected ?
                        "Reported value matches stated expectation" : "Reported value differs from stated expectation";
                rows[i] = Names[i] + ": Reported " + Setting(observed, "unknown") + " · Expected " +
                    Setting(expected, "not supplied") + " · " + decision + " (" + (old ? "stale or future report" : reason) + ")";
            }
            return anyExpectation == (policy == "local-invocation") ? new FirewallReportPresentation(timing, rows) : null;
        }

        // The framework reader may stop after its first mapped object. Reject
        // appended roots and trailing commas before delegating JSON grammar.
        private static bool HasSingleRoot(string text)
        {
            int first = 0;
            while (first < text.Length && Space(text[first])) first++;
            if (first == text.Length || text[first] != '{') return false;
            int depth = 0;
            bool quoted = false, escaped = false;
            char last = '\0';
            for (int i = first; i < text.Length; i++)
            {
                char c = text[i];
                if (quoted)
                {
                    if (escaped) escaped = false;
                    else if (c == '\\') escaped = true;
                    else if (c == '"') { quoted = false; last = c; }
                    continue;
                }
                if (Space(c)) continue;
                if (c == '"') quoted = true;
                else if (c == '{' || c == '[') depth++;
                else if (c == '}' || c == ']')
                {
                    if (last == ',') return false;
                    if (--depth == 0)
                    {
                        if (c != '}') return false;
                        for (int j = i + 1; j < text.Length; j++) if (!Space(text[j])) return false;
                        return true;
                    }
                }
                last = c;
            }
            return false;
        }

        private static bool Space(char c)
        { return c == ' ' || c == '\t' || c == '\n' || c == '\r'; }

        private static string Setting(bool? value, string otherwise)
        { return !value.HasValue ? otherwise : value.Value ? "enabled" : "disabled"; }

        private static Dictionary<string, XElement> Object(XElement node, params string[] members)
        {
            Kind(node, "object");
            var result = new Dictionary<string, XElement>(StringComparer.Ordinal);
            foreach (XElement member in node.Elements())
            {
                string name = member.Name.ToString();
                if (!members.Contains(name, StringComparer.Ordinal) || result.ContainsKey(name))
                    throw new InvalidDataException();
                result.Add(name, member);
            }
            if (result.Count != members.Length) throw new InvalidDataException();
            return result;
        }

        private static void Kind(XElement node, string type)
        {
            if (node.Attributes().Count() != 1 || (string)node.Attribute("type") != type ||
                ((type == "object" || type == "array") && node.Nodes().Any(n => n.NodeType != XmlNodeType.Element)))
                throw new InvalidDataException();
        }

        private static string Value(XElement node, string type)
        {
            Kind(node, type);
            if (node.HasElements) throw new InvalidDataException();
            return node.Value;
        }

        private static bool? Bool(XElement node)
        {
            if ((string)node.Attribute("type") == "null" && Value(node, "null") == "") return null;
            string value = Value(node, "boolean");
            if (value == "true") return true;
            if (value == "false") return false;
            throw new InvalidDataException();
        }

        private static DateTimeOffset? Timestamp(XElement node)
        {
            if ((string)node.Attribute("type") == "null" && Value(node, "null") == "") return null;
            DateTimeOffset stamp;
            if (!DateTimeOffset.TryParseExact(Value(node, "string"), Dates, CultureInfo.InvariantCulture,
                DateTimeStyles.None, out stamp) || stamp.Offset != TimeSpan.Zero)
                throw new InvalidDataException();
            return stamp;
        }
    }
}
