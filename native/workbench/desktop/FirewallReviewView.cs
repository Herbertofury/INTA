using System;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;

namespace Inta.Desktop
{
    internal sealed partial class Workspace
    {
        private void ShowFirewallReportReview()
        {
            Title(FirewallReportPresentation.Warning);
            Note("Run inta-agent --firewall-review separately and paste its JSON here. This signed Workbench cannot run the separate Local Agent. Browser data is not read or cleared in this view.");
            // WPF can trim a paste one character early at CRLF or a surrogate pair.
            // Leave an overflow character for the strict report reader even then.
            var input = new TextBox { MaxLength = FirewallReportPresentation.MaxLength + 2, Height = 90, AcceptsReturn = true,
                IsUndoEnabled = false, TextWrapping = TextWrapping.Wrap, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
            AutomationProperties.SetName(input, "Paste Local Agent firewall report");
            AutomationProperties.SetHelpText(input, "Paste only the JSON output. It does not authorize a repair.");
            detail.Children.Add(input);
            var controls = new WrapPanel { Margin = new Thickness(0, 8, 0, 0) };
            detail.Children.Add(controls);
            var result = new StackPanel { Margin = new Thickness(0, 8, 0, 0) };
            detail.Children.Add(result);
            input.TextChanged += delegate { result.Children.Clear(); };
            Action(controls, "Review pasted report", delegate {
                string text = input.Text;
                input.Clear();
                result.Children.Clear();
                var review = FirewallReportPresentation.TryRead(text, DateTimeOffset.UtcNow);
                if (review == null)
                {
                    AddFirewallReviewLine(result, "Needs review: no valid report. Paste fresh, complete Local Agent JSON.");
                    return;
                }
                AddFirewallReviewLine(result, review.Timing);
                foreach (string row in review.Rows) AddFirewallReviewLine(result, row);
            });
        }

        private static void AddFirewallReviewLine(Panel target, string text)
        {
            var line = new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 2, 0, 6) };
            line.SetResourceReference(TextBlock.ForegroundProperty, "Text");
            AutomationProperties.SetName(line, text);
            target.Children.Add(line);
        }
    }
}
