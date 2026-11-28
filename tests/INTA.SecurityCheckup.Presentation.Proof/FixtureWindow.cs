using System.Windows.Forms.Automation;

namespace Inta.CheckupFixture;

internal sealed partial class FixtureWindow : Form
{
    private readonly ComboBox _sample = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 170,
        AccessibleName = "Synthetic sample" };
    private readonly ComboBox _finding = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 220,
        AccessibleName = "Exact finding for Fix One" };
    private readonly Button _one = new() { Text = "Preview Fix &One", AccessibleName = "Preview Fix One", AutoSize = true };
    private readonly Button _all = new() { Text = "Preview Fix &All", AccessibleName = "Preview Fix All", AutoSize = true };
    private readonly Label _summary = new() { AutoSize = true, LiveSetting = AutomationLiveSetting.Polite };
    private readonly DataGridView _reviews = new()
    {
        AccessibleName = "Sample decisions and reasons", Dock = DockStyle.Fill, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
        ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false, RowHeadersVisible = false,
        AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.AllCells
    };
    private SecurityCheckupFixture _fixture = new(FixtureCase.Mixed);

    [STAThread]
    private static int Main()
    {
        ApplicationConfiguration.Initialize();
#if FIXTURE_SMOKE
        return RunSmoke();
#else
        Application.Run(new FixtureWindow());
        return 0;
#endif
    }

    private FixtureWindow()
    {
        Text = "INTA · Security Checkup sample";
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(865, 571);
        MinimumSize = new Size(590, 400);
        Font = new Font("Segoe UI", 10F);
        var highContrast = SystemInformation.HighContrast;
        BackColor = highContrast ? SystemColors.Window : Color.FromArgb(17, 19, 25);
        ForeColor = highContrast ? SystemColors.WindowText : Color.FromArgb(238, 242, 248);

        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, Padding = new Padding(16) };
        for (var i = 0; i < 4; i++) layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.Controls.Add(new Label { Text = "Security Checkup sample", AutoSize = true,
            Font = new Font(Font.FontFamily, 20F, FontStyle.Bold) }, 0, 0);
        var boundary = new Label { Text = SecurityCheckupFixture.Boundary, AutoSize = true, Margin = new Padding(3, 3, 3, 11) };
        layout.Controls.Add(boundary, 0, 1);

        var controls = new FlowLayoutPanel { AutoSize = true, WrapContents = true, Dock = DockStyle.Fill, Margin = Padding.Empty };
        controls.Controls.AddRange([_sample, _all, _finding, _one]);
        layout.Controls.Add(controls, 0, 2);
        layout.Controls.Add(_summary, 0, 3);
        layout.Controls.Add(_reviews, 0, 4);
        Controls.Add(layout);
        layout.Resize += (_, _) =>
        {
            var width = Math.Max(1, layout.ClientSize.Width - layout.Padding.Horizontal - 8);
            boundary.MaximumSize = _summary.MaximumSize = new Size(width, 0);
        };

        foreach (var (caption, weight, minimum) in new[] { ("Finding", 28F, 125), ("Decision", 19F, 94), ("Reason", 44F, 225), ("Step", 9F, 42) })
            _reviews.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = caption, SortMode = DataGridViewColumnSortMode.NotSortable,
                FillWeight = weight, MinimumWidth = minimum });
        _reviews.DefaultCellStyle.WrapMode = DataGridViewTriState.True;
        if (!highContrast)
        {
            var surface = Color.FromArgb(29, 33, 44);
            _reviews.BackgroundColor = _reviews.DefaultCellStyle.BackColor = surface;
            _reviews.DefaultCellStyle.ForeColor = ForeColor;
            _reviews.DefaultCellStyle.SelectionBackColor = Color.FromArgb(62, 81, 119);
            _reviews.DefaultCellStyle.SelectionForeColor = Color.White;
            _reviews.EnableHeadersVisualStyles = false;
            _reviews.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(43, 49, 66);
            _reviews.ColumnHeadersDefaultCellStyle.ForeColor = ForeColor;
            foreach (Control control in controls.Controls) { control.BackColor = surface; control.ForeColor = ForeColor; }
        }

        _sample.Items.AddRange(["Mixed findings", "Exclusions only", "No findings"]);
        _sample.SelectedIndexChanged += (_, _) =>
        {
            _fixture = new((FixtureCase)_sample.SelectedIndex);
            _finding.DataSource = _fixture.Choices.ToArray();
            _finding.Enabled = _one.Enabled = _fixture.Choices.Count != 0;
            PaintReview(_fixture.PreviewAll());
        };
        _all.Click += (_, _) => PaintReview(_fixture.PreviewAll());
        _one.Click += (_, _) =>
        {
            if (_finding.SelectedItem is FindingChoice finding) PaintReview(_fixture.PreviewOne(finding.Id));
        };
        _sample.SelectedIndex = (int)FixtureCase.Mixed;
    }

    private void PaintReview(ReviewView review)
    {
        _summary.Text = review.Title + " · " + review.Summary;
        _reviews.Rows.Clear();
        foreach (var row in review.Rows) _reviews.Rows.Add(row.Finding, row.Status, row.Reason, row.Step?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "");
        _reviews.ClearSelection();
    }
}
