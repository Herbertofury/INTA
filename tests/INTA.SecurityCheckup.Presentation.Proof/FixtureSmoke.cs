namespace Inta.CheckupFixture;

internal sealed partial class FixtureWindow
{
    // Compiled only into the disposable proof executable. No arguments or
    // external inputs feed the fixture, even in smoke mode.
    private static int RunSmoke()
    {
        try
        {
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            using var form = new FixtureWindow();
            var verified = false;
            form.Shown += (_, _) => form.BeginInvoke(new Action(() =>
            {
                form.VerifyControls();
                verified = true;
                form.Close();
            }));
            Application.Run(form);
            Require(verified, "Fixture closed before verifying the controls");
            Console.WriteLine("PASS: native Security Checkup controls");
            return 0;
        }
        catch (Exception failure)
        {
            Console.Error.WriteLine(failure);
            return 1;
        }
    }

    private void VerifyControls()
    {
        Require(Visible && IsHandleCreated && _reviews.Visible && _reviews.ReadOnly
            && _summary.Visible && _all.CanSelect && _one.CanSelect, "Visible, usable native fixture controls");
        Require(_sample.SelectedIndex == 0 && _finding.Items.Count == 9, "Initial mixed sample selected");
        Require(_summary.Text == "Fix All preview · 2 eligible steps in the sample plan. Nothing will run."
            && _reviews.Rows.Count == 9 && Cell(1, 1) == "Merged" && Cell(1, 3) == "1", "Initial rendered bulk");

        SelectFinding("Second report of the same setting");
        _one.PerformClick();
        Require(_summary.Text == "Fix One preview · 1 eligible step in the sample plan. Nothing will run."
            && _reviews.Rows.Count == 2 && Cell(0, 0) == "Second report of the same setting"
            && Cell(0, 1) == "In preview" && Cell(0, 3) == "1" && Cell(1, 1) == "Merged",
            "Exact alias selected via combo box and Fix One click");
        _all.PerformClick();
        Require(_summary.Text.StartsWith("Fix All preview", StringComparison.Ordinal)
            && _reviews.Rows.Count == 9, "Fix All click restores bulk results");

        _sample.SelectedIndex = 1;
        Require(_summary.Text == "Fix All preview · No eligible repair steps. Review the reasons below."
            && _reviews.Rows.Count == 6 && _finding.Items.Count == 6 && _one.Enabled, "Exclusions-only keeps review controls");
        foreach (DataGridViewRow row in _reviews.Rows)
            Require(row.Cells[2].Value is string { Length: > 0 } && Equals(row.Cells[3].Value, ""), "Exclusion has a reason and no step");
        SelectFinding("Organization-managed setting");
        _one.PerformClick();
        Require(_summary.Text.StartsWith("Fix One preview · No eligible repair steps", StringComparison.Ordinal)
            && _reviews.Rows.Count == 1 && Cell(0, 1) == "Managed policy" && Cell(0, 3) == "", "Exact excluded selection stays excluded");

        _sample.SelectedIndex = 2;
        Require(_summary.Text == "Fix All preview · No findings in this sample."
            && _reviews.Rows.Count == 0 && _finding.Items.Count == 0 && !_finding.Enabled && !_one.Enabled
            && _all.Enabled, "Zero findings are distinct and Fix One is disabled");
        _all.PerformClick();
        Require(_reviews.Rows.Count == 0 && _summary.Text.EndsWith("No findings in this sample.", StringComparison.Ordinal),
            "Bulk can re-preview an empty sample");
    }

    private string? Cell(int row, int column) => _reviews.Rows[row].Cells[column].Value as string;

    private void SelectFinding(string text)
    {
        int index = _finding.FindStringExact(text);
        Require(index >= 0, "Missing exact visible finding: " + text);
        _finding.SelectedIndex = index;
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
