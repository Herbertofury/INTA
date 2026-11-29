using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace Inta.Desktop
{
    internal static class BoundedReportJson
    {
        internal static T TryRead<T>(string text, int size, Func<XElement, T> read) where T : class
        {
            if (String.IsNullOrEmpty(text) || text.Length > size || !HasSingleRoot(text)) return null;
            try
            {
                byte[] bytes = new UTF8Encoding(false, true).GetBytes(text);
                if (bytes.Length > size) return null;
                var limits = new XmlDictionaryReaderQuotas { MaxDepth = 5, MaxStringContentLength = size,
                    MaxArrayLength = size, MaxBytesPerRead = size, MaxNameTableCharCount = size };
                // This reader preserves duplicate members as elements.
                using (var reader = JsonReaderWriterFactory.CreateJsonReader(bytes, limits))
                    return read(XDocument.Load(reader).Root);
            }
            catch (XmlException) { return null; }
            catch (SerializationException) { return null; }
            catch (InvalidDataException) { return null; }
            catch (ArgumentException) { return null; }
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

        internal static Dictionary<string, XElement> Object(XElement node, params string[] members)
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

        internal static void Kind(XElement node, string type)
        {
            if (node.Attributes().Count() != 1 || (string)node.Attribute("type") != type ||
                ((type == "object" || type == "array") && node.Nodes().Any(n => n.NodeType != XmlNodeType.Element)))
                throw new InvalidDataException();
        }

        internal static string Value(XElement node, string type)
        {
            Kind(node, type);
            if (node.HasElements) throw new InvalidDataException();
            return node.Value;
        }

    }
}
