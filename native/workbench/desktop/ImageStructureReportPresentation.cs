using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;
using ReportJson = Inta.Desktop.BoundedReportJson;

namespace Inta.Desktop
{
    internal sealed class ImageStructureReportPresentation
    {
        internal const int MaxLength = 16 * 1024;
        internal const string Warning = "Unverified pasted image report. No image or metadata is collected here.";
        private const string Scope = "shareable-image-structure";
        private static readonly Dictionary<string, Tuple<int, int>> Ranges =
            new Dictionary<string, Tuple<int, int>>(StringComparer.Ordinal) {
                { "File:ImageWidth", Tuple.Create(1, 1000000) }, { "File:ImageHeight", Tuple.Create(1, 1000000) },
                { "PNG:ImageWidth", Tuple.Create(1, 1000000) }, { "PNG:ImageHeight", Tuple.Create(1, 1000000) },
                { "File:BitsPerSample", Tuple.Create(1, 64) }, { "File:ColorComponents", Tuple.Create(1, 64) },
                { "PNG:BitDepth", Tuple.Create(1, 64) }, { "PNG:ColorType", Tuple.Create(0, 6) },
                { "IFD0:Orientation", Tuple.Create(1, 8) }, { "IFD1:Orientation", Tuple.Create(1, 8) },
                { "XMP-tiff:Orientation", Tuple.Create(1, 8) }
            };
        internal readonly string ImageType;
        internal readonly IList<string> Rows;

        private ImageStructureReportPresentation(string imageType, List<string> rows)
        { ImageType = imageType; Rows = rows.AsReadOnly(); }

        internal static ImageStructureReportPresentation TryRead(string text)
        { return ReportJson.TryRead(text, MaxLength, Read); }

        private static ImageStructureReportPresentation Read(XElement root)
        {
            if (root == null || root.Name != "root") return null;
            var fields = ReportJson.Object(root, "schema", "scope", "imageType", "tags", "operation", "status", "readOnly");
            string image = ReportJson.Value(fields["imageType"], "string");
            if ((image != "JPEG" && image != "PNG") || ReportJson.Value(fields["schema"], "number") != "1" ||
                ReportJson.Value(fields["scope"], "string") != Scope || ReportJson.Value(fields["operation"], "string") != "forensics-image-structure" ||
                ReportJson.Value(fields["status"], "string") != "ready" || ReportJson.Value(fields["readOnly"], "boolean") != "true")
                return null;
            ReportJson.Kind(fields["tags"], "array");
            XElement[] tags = fields["tags"].Elements().ToArray();
            if (tags.Length < 2 || tags.Length > 64) return null;
            var rows = new List<string>(tags.Length);
            var seen = new HashSet<Tuple<string, string, int>>();
            bool width = false, height = false;
            foreach (var tag in tags)
            {
                if (tag.Name != "item") return null;
                var fact = ReportJson.Object(tag, "group", "tag", "copy", "value");
                string group = ReportJson.Value(fact["group"], "string"), name = ReportJson.Value(fact["tag"], "string");
                Tuple<int, int> range;
                int data, copy = 0;
                if (!Ranges.TryGetValue(group + ":" + name, out range) ||
                    !ParseInteger(ReportJson.Value(fact["value"], "number"), range.Item1, range.Item2, out data))
                    return null;
                if ((string)fact["copy"].Attribute("type") == "null")
                {
                    if (ReportJson.Value(fact["copy"], "null") != "") return null;
                }
                else if (!ParseInteger(ReportJson.Value(fact["copy"], "number"), 1, 64, out copy)) return null;
                if (!seen.Add(Tuple.Create(group, name, copy))) return null;
                width |= name == "ImageWidth";
                height |= name == "ImageHeight";
                rows.Add(group + " · " + name + (copy == 0 ? "" : " (copy " + copy.ToString(CultureInfo.InvariantCulture) + ")") +
                    ": " + data.ToString(CultureInfo.InvariantCulture));
            }
            return width && height ? new ImageStructureReportPresentation(image, rows) : null;
        }

        private static bool ParseInteger(string text, int min, int max, out int result)
        {
            return Int32.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out result) &&
                result >= min && result <= max && text == result.ToString(CultureInfo.InvariantCulture);
        }
    }
}
