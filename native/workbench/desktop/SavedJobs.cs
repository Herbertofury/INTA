using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;

namespace Inta.Desktop
{
    internal sealed partial class Workspace
    {
        private async Task LoadSavedJobs(CancellationToken token)
        {
            var result = await core.Read(new[] { "saved-jobs", "list" }, token);
            if (token.IsCancellationRequested) return;
            SetRows(Json.Array(result).Select(Json.Object).Select(d => new Entry {
                Id = Json.Text(d, "id"), Title = Json.Text(d, "title"), Kind = "saved-job",
                Subtitle = "Offline draft  \u00b7  " + Json.Text(d, "playbook_title")
            }));
            if (listing.Count == 0) {
                Message("No jobs saved here yet", "Open a Playbook and choose Save local job. Nothing is imported from your phone.");
                Status("No local jobs saved.");
            }
        }

        private async Task ShowSavedJob(string id, CancellationToken token)
        {
            var saved = Json.Object(await core.Read(new[] { "saved-jobs", "show", id }, token));
            if (token.IsCancellationRequested) return;
            ResetDetail();
            Title(Json.Text(saved, "title"));
            Note("Saved offline draft. Reopening does not start a timer, apply a fix, or create an invoice.");
            Field("Playbook", Json.Text(saved, "playbook_title"));
            Field("Saved at (UTC)", Json.Text(saved, "saved_at"));
            var body = Json.Text(saved, "notes");
            Paragraph("Saved job notes", "Muted", 13, true);
            if (body.Length == 0) Note("No notes were saved.");
            else {
                var display = new TextBox { Text = body, IsReadOnly = true, TextWrapping = TextWrapping.Wrap,
                    Background = (Brush)window.FindResource("Canvas"), Foreground = (Brush)window.FindResource("Text"),
                    Padding = new Thickness(9), VerticalScrollBarVisibility = ScrollBarVisibility.Auto, MaxHeight = 280 };
                AutomationProperties.SetName(display, "Read-only saved job notes");
                detail.Children.Add(display);
            }
            Action(detailActions, "Open linked Playbook", delegate {
                OpenRecord("Playbooks", Json.Text(saved, "playbook_id"));
            });
            Status("Local job opened. No changes were made.");
        }

        private async void CreateSavedJob(Entry playbook)
        {
            var panel = new StackPanel { Margin = new Thickness(20) };
            var form = new Window { Owner = window, Title = "Save local job",
                Background = (Brush)window.FindResource("Surface"), Foreground = (Brush)window.FindResource("Text"),
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Content = panel, Width = 530, SizeToContent = SizeToContent.Height, ResizeMode = ResizeMode.NoResize };
            panel.Children.Add(new TextBlock { Text = "Save a private draft linked to this Playbook. Nothing runs, starts billing, or imports phone data.",
                TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 14) });
            var title = new TextBox { Text = playbook.Title, MaxLength = 120, Padding = new Thickness(7),
                Margin = new Thickness(0, 4, 0, 14) };
            AutomationProperties.SetName(title, "Local job title");
            panel.Children.Add(new TextBlock { Text = "Job title" });
            panel.Children.Add(title);
            var note = new TextBox { AcceptsReturn = true, MaxLength = 4000, MinHeight = 115, MaxHeight = 185,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto, TextWrapping = TextWrapping.Wrap,
                Padding = new Thickness(7), Margin = new Thickness(0, 4, 0, 14) };
            AutomationProperties.SetName(note, "Local job notes");
            panel.Children.Add(new TextBlock { Text = "Notes (optional)" });
            panel.Children.Add(note);
            var actions = new WrapPanel { HorizontalAlignment = HorizontalAlignment.Right };
            var save = new Button { Content = "Save job", IsDefault = true, Margin = new Thickness(0, 0, 7, 0) };
            var cancel = new Button { Content = "Cancel", IsCancel = true };
            title.TextChanged += delegate { save.IsEnabled = !String.IsNullOrWhiteSpace(title.Text); };
            save.Click += delegate { if (!String.IsNullOrWhiteSpace(title.Text)) form.DialogResult = true; };
            actions.Children.Add(save); actions.Children.Add(cancel); panel.Children.Add(actions);
            form.ContentRendered += delegate { title.Focus(); title.SelectAll(); };
            if (form.ShowDialog() != true) return;
            string request = Json.Serializer().Serialize(new Dictionary<string, string> {
                { "playbook_id", playbook.Id }, { "title", title.Text }, { "notes", note.Text }
            });
            ++activeExports;
            try {
                Status("Saving local job\u2026");
                var result = Json.Object(await core.SaveLocalJob(request, lifetime.Token));
                if (lifetime.IsCancellationRequested) return;
                if (Current == playbook && IsCatalog) OpenRecord("Saved jobs", Json.Text(result, "id"));
                else Status("Job saved. Open Saved jobs to find it.");
            }
            catch (OperationCanceledException) { }
            catch (Exception e) {
                if (!lifetime.IsCancellationRequested) Status("Save could not be confirmed. Check Saved jobs before retrying. " + e.GetBaseException().Message);
            }
            finally { --activeExports; }
        }
    }
}
