using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;

namespace Inta.Desktop
{
    internal sealed class NewsPreferences
    {
        public int Version { get; set; }
        public string Layout { get; set; }
        public string[] Following { get; set; }
        public string[] Muted { get; set; }
        public string[] Saved { get; set; }
        public Dictionary<string, object>[] SavedArticles { get; set; }
    }

    internal sealed partial class Workspace
    {
        private static readonly string[] NewsLayouts = { "Magazine", "Grid", "List" };
        private static readonly string[] NewsBuckets = { "Latest", "Following", "Saved", "Sources" };
        private static readonly Dictionary<string, string> NewsCategories = new Dictionary<string, string> {
            { "advisory", "Official advisories" }, { "vendor", "Product updates" }, { "reporting", "Reporting" },
            { "status", "Service health" }, { "community", "Community" }, { "compliance", "Standards and compliance" }
        };
        private const int NewsPageSize = 18;
        private CancellationTokenSource newsRefresh;
        private NewsPreferences newsPreferences;
        private Dictionary<string, object> newsEdition;
        private DateTimeOffset newsEditionTime, newsLastCheck;
        private string newsEditionStatus = "bundled";
        private TextBox newsSearch;
        private ComboBox newsBucket, newsSourceCategory, newsLayout;
        private StackPanel newsResults;
        private TextBlock newsEditionText, newsResultsCount;
        private Button newsRefreshButton;
        private int newsShown = NewsPageSize;

        private async Task LoadNewsPage(CancellationToken token)
        {
            if (newsEdition == null)
            {
                var first = Json.Object(await core.Read(new[] { "news", "snapshot" }, token));
                if (token.IsCancellationRequested) return;
                AcceptNewsEdition(first);
            }
            if (newsPreferences == null) newsPreferences = ReadNewsPreferences();

            var masthead = new StackPanel { Margin = new Thickness(16, 12, 16, 12) };
            masthead.Children.Add(NewsText("Technician briefing", "Text", 22, true));
            newsEditionText = NewsText(String.Empty, "Muted", 13, false);
            masthead.Children.Add(newsEditionText);
            var hero = NewsCard(masthead);
            hero.SetResourceReference(Border.BorderBrushProperty, "Accent");
            hero.BorderThickness = new Thickness(2, 0, 0, 0);
            detail.Children.Add(hero);

            var controls = new WrapPanel { Margin = new Thickness(0, 6, 0, 3) };
            newsSearch = new TextBox { MinWidth = 170, MaxLength = 160, Padding = new Thickness(5), VerticalContentAlignment = VerticalAlignment.Center };
            AutomationProperties.SetName(newsSearch, "Search articles and sources");
            NewsControl(controls, "Search", newsSearch);
            newsBucket = NewsSelector(controls, "Show", NewsBuckets, 0);
            newsSourceCategory = NewsSelector(controls, "Topic", new[] { "All topics" }.Concat(NewsCategories.Values), 0);
            newsLayout = NewsSelector(controls, "Layout", NewsLayouts, Array.IndexOf(NewsLayouts, newsPreferences.Layout));
            newsRefreshButton = Action(controls, "Refresh edition", delegate { RefreshVisibleNews(true); });
            newsRefreshButton.VerticalAlignment = VerticalAlignment.Bottom;
            detail.Children.Add(controls);

            newsResultsCount = NewsText(String.Empty, "Muted", 13, false);
            detail.Children.Add(newsResultsCount);
            newsResults = new StackPanel();
            detail.Children.Add(newsResults);
            newsSearch.TextChanged += delegate { ResetNewsResults(); };
            newsBucket.SelectionChanged += delegate { ResetNewsResults(); };
            newsSourceCategory.SelectionChanged += delegate { ResetNewsResults(); };
            newsLayout.SelectionChanged += delegate {
                newsPreferences.Layout = (string)newsLayout.SelectedItem;
                WriteNewsPreferences(); ResetNewsResults();
            };
            UpdateNewsEdition(); ResetNewsResults();
            Status("Browse published articles, manage sources or open saved stories.");
            RefreshVisibleNews(false);
        }

        private async void RefreshVisibleNews(bool forced)
        {
            if (section != "News" || newsEdition == null || newsEditionText == null || newsRefresh != null
                || !window.IsActive || !window.IsVisible || window.WindowState == WindowState.Minimized
                || (!forced && DateTimeOffset.UtcNow - newsLastCheck < TimeSpan.FromMinutes(10))) return;
            var request = new CancellationTokenSource();
            newsRefresh = request;
            var token = request.Token;
            newsRefreshButton.IsEnabled = false;
            newsEditionText.Text = "Checking for a newer edition…";
            try {
                var incoming = Json.Object(await core.Read(new[] { "news", "refresh" }, token));
                token.ThrowIfCancellationRequested();
                newsLastCheck = DateTimeOffset.UtcNow;
                if (AcceptNewsEdition(incoming)) ResetNewsResults();
            }
            catch (OperationCanceledException) { }
            catch (Exception) {
                if (!token.IsCancellationRequested) {
                    newsLastCheck = DateTimeOffset.UtcNow;
                    newsEditionStatus = "unavailable";
                }
            }
            finally {
                if (Object.ReferenceEquals(newsRefresh, request)) {
                    Cancel(ref newsRefresh);
                    UpdateNewsEdition();
                }
            }
        }

        private bool AcceptNewsEdition(Dictionary<string, object> edition)
        {
            var digest = Json.Object(Json.Get(edition, "digest"));
            DateTimeOffset received;
            if (!DateTimeOffset.TryParse(Json.Text(digest, "generatedAt"), CultureInfo.InvariantCulture,
                DateTimeStyles.RoundtripKind, out received)) throw new InvalidDataException("The News edition date is invalid.");
            newsEditionStatus = Json.Text(edition, "editionStatus");
            if (newsEdition != null && received < newsEditionTime) {
                if (newsEditionStatus == "published") newsEditionStatus = "published-older";
                return false;
            }
            newsEdition = edition;
            newsEditionTime = received;
            return true;
        }

        private void UpdateNewsEdition()
        {
            string edition = "Edition " + newsEditionTime.ToLocalTime().ToString("MMM d, yyyy · HH:mm", CultureInfo.CurrentCulture);
            switch (newsEditionStatus) {
                case "published": newsEditionText.Text = edition + " · checked publisher snapshot"; break;
                case "published-older": newsEditionText.Text = edition + " · published copy is older"; break;
                case "unavailable": newsEditionText.Text = edition + " · update unavailable"; break;
                default: newsEditionText.Text = edition + " · available offline"; break;
            }
            newsRefreshButton.IsEnabled = true;
        }

        private void ResetNewsResults()
        {
            newsShown = NewsPageSize;
            RenderNews();
        }

        private void RenderNews()
        {
            newsResults.Children.Clear();
            var catalog = Json.Object(Json.Get(newsEdition, "catalog"));
            var sources = Json.Array(Json.Get(catalog, "sources")).Select(Json.Object)
                .ToDictionary(source => Json.Text(source, "id"), StringComparer.Ordinal);
            string topic = newsSourceCategory.SelectedIndex > 0
                ? NewsCategories.First(pair => pair.Value == (string)newsSourceCategory.SelectedItem).Key : null;
            string needle = newsSearch.Text.Trim();
            string mode = (string)newsBucket.SelectedItem;
            if (mode == "Sources") {
                var visibleSources = sources.Values.Where(source => (topic == null || topic == Json.Text(source, "category"))
                    && NewsContains(needle, Json.Text(source,"name"), Json.Text(source,"description")))
                    .OrderBy(source => Json.Text(source, "name")).ToList();
                newsResultsCount.Text = visibleSources.Count + " sources";
                if (visibleSources.Count == 0) newsResults.Children.Add(NewsText("No matching sources.", "Muted", 14, false));
                foreach (var source in visibleSources) newsResults.Children.Add(NewsSourceCard(source));
                return;
            }

            var digest = Json.Object(Json.Get(newsEdition, "digest"));
            var published = Json.Array(Json.Get(digest, "items")).Select(Json.Object);
            var candidates = mode == "Saved" ? newsPreferences.SavedArticles.Concat(published)
                .GroupBy(article => Json.Text(article,"id")).Select(matches => matches.First()) : published;
            var articles = candidates.Where(article => {
                string sourceId = Json.Text(article, "sourceId");
                Dictionary<string, object> source;
                return sources.TryGetValue(sourceId, out source)
                    && (mode == "Saved" || !newsPreferences.Muted.Contains(sourceId))
                    && (mode != "Saved" || newsPreferences.Saved.Contains(Json.Text(article,"id")))
                    && (mode != "Following" || newsPreferences.Following.Contains(sourceId))
                    && (topic == null || topic == Json.Text(source,"category"))
                    && NewsContains(needle, Json.Text(article, "title"), Json.Text(article,"summary"), Json.Text(source,"name"));
            }).ToList();
            newsResultsCount.Text = articles.Count + (articles.Count == 1 ? " article" : " articles");
            if (articles.Count == 0) {
                string empty = mode == "Following" ? "Follow a publisher under Sources to build this edition."
                    : mode == "Saved" ? "Save articles to read them here." : "No articles match your search.";
                newsResults.Children.Add(NewsText(empty, "Muted", 14, false));
                return;
            }
            string layout = newsPreferences.Layout;
            var grid = new UniformGrid { Columns = 2 };
            newsResults.Children.Add(grid);
            for (int i = 0; i < Math.Min(newsShown, articles.Count); ++i) {
                var article = articles[i];
                bool lead = layout == "Magazine" && i == 0;
                var card = NewsArticleCard(article, sources[Json.Text(article, "sourceId")], lead, layout == "List");
                if (lead) newsResults.Children.Insert(0, card);
                else if (layout == "List") newsResults.Children.Add(card);
                else grid.Children.Add(card);
            }
            if (newsShown < articles.Count) {
                var more = new WrapPanel();
                Action(more, "More articles", delegate { newsShown += NewsPageSize; RenderNews(); });
                newsResults.Children.Add(more);
            }
        }

        private Border NewsArticleCard(Dictionary<string, object> article, Dictionary<string, object> source, bool lead, bool compact)
        {
            string id = Json.Text(article, "id");
            var body = new StackPanel { Margin = new Thickness(compact ? 9 : 13) };
            body.Children.Add(NewsText(Json.Text(source,"name") + " · " + Json.Text(article,"date"), "Accent", 12, true));
            body.Children.Add(NewsLink(Json.Text(article,"title"), Json.Text(article,"url"), lead ? 22 : compact ? 14 : 16));
            string summary = Json.Text(article, "summary");
            if (summary.Length > 0 && !compact) body.Children.Add(NewsText(summary, "Muted", 13, false));
            var actions = new WrapPanel { Margin = new Thickness(0, 3, 0, 0) };
            bool saved = newsPreferences.Saved.Contains(id);
            Action(actions, saved ? "Remove bookmark" : "Save article", delegate {
                newsPreferences.Saved = NewsToggle(newsPreferences.Saved, id);
                newsPreferences.SavedArticles = (saved ? newsPreferences.SavedArticles
                    .Where(old => Json.Text(old,"id") != id) : new[] { article }.Concat(newsPreferences.SavedArticles)).ToArray();
                WriteNewsPreferences(); RenderNews();
            });
            var media = Json.Get(article, "media") as IList;
            foreach (var item in (media ?? new object[0]).OfType<Dictionary<string,object>>().Take(8)) {
                string kind = Json.Text(item, "kind");
                Uri target;
                if ((kind != "audio" && kind != "video" && kind != "image") || !NewsHttps(Json.Text(item,"url"), out target)) continue;
                Action(actions, kind == "audio" ? "Open audio" : kind == "video" ? "Open video" : "Open image",
                    delegate { OpenWeb(target); });
            }
            body.Children.Add(actions);
            return NewsCard(body);
        }

        private Border NewsSourceCard(Dictionary<string, object> source)
        {
            var body = new StackPanel { Margin = new Thickness(13) };
            string id = Json.Text(source,"id");
            body.Children.Add(NewsLink(Json.Text(source,"name"), Json.Text(source,"url"), 16));
            body.Children.Add(NewsText(Json.Text(source,"description"), "Muted", 13, false));
            var actions = new WrapPanel();
            Action(actions, newsPreferences.Following.Contains(id) ? "Unfollow" : "Follow", delegate {
                newsPreferences.Following = NewsToggle(newsPreferences.Following, id);
                WriteNewsPreferences(); RenderNews();
            });
            Action(actions, newsPreferences.Muted.Contains(id) ? "Unmute" : "Mute", delegate {
                newsPreferences.Muted = NewsToggle(newsPreferences.Muted, id);
                WriteNewsPreferences(); RenderNews();
            });
            Uri feed;
            if (NewsHttps(Json.Text(source,"feed"), out feed)) Action(actions, "Open RSS", delegate { OpenWeb(feed); });
            body.Children.Add(actions);
            return NewsCard(body);
        }

        private static string[] NewsToggle(string[] values, string id)
        {
            return values.Contains(id) ? values.Where(value => value != id).ToArray() : values.Concat(new[] { id }).ToArray();
        }

        private static bool NewsContains(string needle, params string[] fields)
        {
            string text = String.Join(" ", fields);
            return needle.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries)
                .All(term => text.IndexOf(term, StringComparison.CurrentCultureIgnoreCase) >= 0);
        }

        private static TextBlock NewsText(string label, string color, double size, bool emphasis)
        {
            var block = new TextBlock { Text = label, FontSize = size, TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 0, 0, 5), FontWeight = emphasis ? FontWeights.SemiBold : FontWeights.Normal };
            block.SetResourceReference(TextBlock.ForegroundProperty, color);
            return block;
        }

        private static Border NewsCard(UIElement body)
        {
            var card = new Border { Child = body, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(8),
                Margin = new Thickness(0, 0, 7, 7) };
            card.SetResourceReference(Border.BackgroundProperty, "Surface");
            card.SetResourceReference(Border.BorderBrushProperty, "Border");
            return card;
        }

        private static bool NewsHttps(string input, out Uri link)
        {
            return Uri.TryCreate(input, UriKind.Absolute, out link) && link.Scheme == Uri.UriSchemeHttps
                && !String.IsNullOrEmpty(link.Host) && String.IsNullOrEmpty(link.UserInfo);
        }

        private TextBlock NewsLink(string title, string url, double size)
        {
            var text = NewsText(String.Empty, "Text", size, true);
            Uri link;
            if (NewsHttps(url, out link)) {
                var run = new Hyperlink(new Run(title)) { ToolTip = link.Host };
                run.SetResourceReference(Hyperlink.ForegroundProperty, "Text");
                run.Click += delegate { OpenWeb(link); };
                text.Inlines.Add(run);
            } else text.Text = title;
            return text;
        }

        private static void NewsControl(Panel panel, string label, Control input)
        {
            var group = new StackPanel { Margin = new Thickness(0, 0, 9, 6) };
            group.Children.Add(NewsText(label, "Muted", 12, true));
            group.Children.Add(input);
            panel.Children.Add(group);
        }

        private static ComboBox NewsSelector(Panel panel, string label, IEnumerable<string> options, int index)
        {
            var field = new ComboBox { ItemsSource = options.ToArray(), SelectedIndex = Math.Max(0,index), MinWidth = 106,
                Padding = new Thickness(3) };
            field.SetResourceReference(FrameworkElement.StyleProperty, "NewsSelector");
            AutomationProperties.SetName(field, label);
            NewsControl(panel, label, field);
            return field;
        }

        private static string[] NewsPreferenceIds(IEnumerable<string> ids)
        {
            return (ids ?? new string[0]).Where(id => !String.IsNullOrEmpty(id) && id.Length <= 96).Distinct().Take(1024).ToArray();
        }

        private string NewsSettingsPath()
        {
            string state = WorkbenchStateDirectory.Resolve(baseDirectory);
            if (state == null) throw new IOException("The local state directory is unavailable.");
            string file = Path.Combine(state, "news-preferences.json");
            if (File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("The news settings file is redirected.");
            return file;
        }

        private NewsPreferences ReadNewsPreferences()
        {
            NewsPreferences current = null;
            try {
                string file = NewsSettingsPath();
                if (File.Exists(file) && new FileInfo(file).Length <= 8 * 1024 * 1024)
                    current = Json.Serializer().Deserialize<NewsPreferences>(File.ReadAllText(file));
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (InvalidOperationException) { }
            catch (ArgumentException) { }
            if (current == null || current.Version != 1) current = new NewsPreferences { Version = 1 };
            if (!NewsLayouts.Contains(current.Layout)) current.Layout = NewsLayouts[0];
            current.Following = NewsPreferenceIds(current.Following);
            current.Muted = NewsPreferenceIds(current.Muted);
            current.Saved = NewsPreferenceIds(current.Saved);
            current.SavedArticles = (current.SavedArticles ?? new Dictionary<string,object>[0])
                .Where(article => article != null && current.Saved.Contains(Json.Text(article,"id"))).ToArray();
            return current;
        }

        private void WriteNewsPreferences()
        {
            string draft = null;
            try {
                string file = NewsSettingsPath();
                string directory = Path.GetDirectoryName(file);
                Directory.CreateDirectory(directory);
                string pending = Path.Combine(directory, "news-" + Guid.NewGuid().ToString("N") + ".tmp");
                using (var output = new FileStream(pending, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    draft = pending;
                    using (var writer = new StreamWriter(output)) writer.Write(Json.Serializer().Serialize(newsPreferences));
                }
                if (File.Exists(file)) File.Replace(draft, file, null);
                else File.Move(draft, file);
            }
            catch (Exception error) { Status("News settings saved for this session. " + error.Message); }
            finally {
                if (draft != null && File.Exists(draft)) {
                    try { File.Delete(draft); }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                }
            }
        }
    }
}
