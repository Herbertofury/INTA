using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;

namespace Inta.Desktop
{
    internal sealed partial class Workspace
    {
        private void ShowImageStructureReportReview()
        {
            Title(ImageStructureReportPresentation.Warning);
            Note("Paste the JSON output from CLI Anything forensics-image-structure. This view does not open the image, run ExifTool, or save the report.");
            // WPF can trim a paste one character early at CRLF or a surrogate pair.
            // Leave an overflow character for the strict report reader even then.
            var input = new TextBox { MaxLength = ImageStructureReportPresentation.MaxLength + 2, Height = 90,
                AcceptsReturn = true, IsUndoEnabled = false, TextWrapping = TextWrapping.Wrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
            AutomationProperties.SetName(input, "Paste CLI Anything image structure report");
            AutomationProperties.SetHelpText(input, "Paste only the JSON report from the local CLI operation.");
            detail.Children.Add(input);
            var buttons = new WrapPanel { Margin = new Thickness(0, 8, 0, 0) };
            detail.Children.Add(buttons);
            var result = new StackPanel { Margin = new Thickness(0, 8, 0, 0) };
            detail.Children.Add(result);
            input.TextChanged += delegate { result.Children.Clear(); };
            Action(buttons, "Review image structure", delegate {
                string source = input.Text;
                input.Clear();
                result.Children.Clear();
                var report = ImageStructureReportPresentation.TryRead(source);
                if (report == null)
                {
                    AddFirewallReviewLine(result, "Needs review: paste a complete, supported CLI Anything image report.");
                    return;
                }
                AddFirewallReviewLine(result, "Reported image type: " + report.ImageType);
                foreach (string row in report.Rows) AddFirewallReviewLine(result, row);
            });
        }
    }
}
