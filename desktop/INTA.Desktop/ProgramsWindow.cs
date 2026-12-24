using INTA.LocalAgent;

namespace INTA.Desktop;

internal sealed class ProgramsWindow : Form
{
    private readonly TextBox _query = new() { Width = 255, AccessibleName = "Search desktop programs",
        PlaceholderText = "Search names or publishers" };
    private readonly Button _read = new() { Text = "&Refresh", AccessibleName = "Refresh desktop programs", AutoSize = true };
    private static readonly string[] SortNames = ["Program", "Version", "Publisher", "Registration scope"];
    private readonly Button[] _sortButtons = SortNames.Select(name => new Button
    {
        Text = name, AccessibleName = "Sort by " + name, AutoSize = true, TabStop = true
    }).ToArray();
    private readonly Label _status = new() { Text = "Ready to read desktop program registrations.", AutoSize = true };
    private readonly DataGridView _list = new()
    {
        Dock = DockStyle.Fill, ReadOnly = true, AccessibleName = "Desktop program registrations", RowHeadersVisible = false,
        AllowUserToAddRows = false, AllowUserToDeleteRows = false, VirtualMode = true,
        AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, SelectionMode = DataGridViewSelectionMode.FullRowSelect
    };
    // An unavailable snapshot is not a successful inventory with zero registrations.
    private ProgramRow[]? _all;
    private ProgramRow[] _shown = [];
    private string _summary = "Ready";
    private int _revision, _sortColumn = -1;
    private bool _descending;

    internal ProgramsWindow()
    {
        Text = "INTA Desktop · Installed programs";
        StartPosition = FormStartPosition.CenterParent;
        Width = 980;
        Height = 650;
        MinimumSize = new Size(720, 480);
        Font = new Font("Segoe UI", 10F);
        bool contrast = SystemInformation.HighContrast;
        BackColor = contrast ? SystemColors.Window : Color.FromArgb(17, 19, 25);
        ForeColor = contrast ? SystemColors.WindowText : Color.FromArgb(238, 242, 248);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24), ColumnCount = 1, RowCount = 6 };
        for (int i = 0; i < 4; i++) layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100)); layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(new Label { Text = "Installed programs", AutoSize = true, Font = new Font(Font.FontFamily, 26F, FontStyle.Bold) }, 0, 0);
        layout.Controls.Add(new Label { Text = "DESKTOP REGISTRATIONS ONLY  /  LOCAL  /  READ-ONLY", AutoSize = true, Margin = new Padding(3, 4, 3, 12) }, 0, 1);
        var controls = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, Padding = new Padding(0, 0, 0, 8) };
        controls.Controls.AddRange([_query, _read]); layout.Controls.Add(controls, 0, 2);
        var sorts = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, WrapContents = true,
            Padding = new Padding(0, 0, 0, 8) };
        sorts.Controls.Add(new Label { Text = "Sort:", AutoSize = true, Margin = new Padding(3, 8, 3, 3) });
        sorts.Controls.AddRange(_sortButtons);
        layout.Controls.Add(sorts, 0, 3);
        foreach (var h in SortNames)
            _list.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = h, SortMode = DataGridViewColumnSortMode.Programmatic });
        _list.RowTemplate.Height = 29;
        if (!contrast)
        {
            var surface = Color.FromArgb(29, 33, 44);
            _list.BackgroundColor = surface; _list.EnableHeadersVisualStyles = false; _list.GridColor = Color.FromArgb(54, 61, 75);
            _list.DefaultCellStyle.BackColor = surface; _list.DefaultCellStyle.ForeColor = ForeColor;
            _list.DefaultCellStyle.SelectionBackColor = Color.FromArgb(62, 81, 119); _list.DefaultCellStyle.SelectionForeColor = Color.White;
            _list.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(43, 49, 66); _list.ColumnHeadersDefaultCellStyle.ForeColor = ForeColor;
            _query.BackColor = surface; _query.ForeColor = ForeColor;
            foreach (var button in _sortButtons.Append(_read))
            {
                button.FlatStyle = FlatStyle.Flat; button.UseVisualStyleBackColor = false;
                button.BackColor = surface; button.ForeColor = ForeColor;
            }
        }
        layout.Controls.Add(_list, 0, 4); layout.Controls.Add(_status, 0, 5); Controls.Add(layout);
        layout.Resize += (_, _) =>
        {
            int width = Math.Max(1, layout.ClientSize.Width - layout.Padding.Horizontal - _status.Margin.Horizontal - 1);
            if (_status.MaximumSize.Width != width) _status.MaximumSize = new Size(width, 0);
        };
        _list.CellValueNeeded += (_, e) =>
        {
            if (e.RowIndex < 0 || e.RowIndex >= _shown.Length) return;
            var row = _shown[e.RowIndex];
            e.Value = e.ColumnIndex switch { 0 => row.Name, 1 => row.Version, 2 => row.Publisher, _ => row.Scope };
        };
        _list.ColumnHeaderMouseClick += (_, e) =>
        {
            if (e.ColumnIndex < 0) return;
            SortBy(e.ColumnIndex);
        };
        for (int i = 0; i < _sortButtons.Length; i++)
        {
            int column = i;
            _sortButtons[i].Click += (_, _) => SortBy(column);
        }
        _query.TextChanged += (_, _) => Filter();
        _read.Click += async (_, _) => await Read();
        Shown += async (_, _) => await Read();
    }

    private async Task Read()
    {
        if (!_read.Enabled) return;
        _read.Enabled = false;
        _all = null;
        _summary = "Reading desktop registrations…"; Filter();
        try
        {
            var data = await Task.Run(ReadSnapshot);
            if (Disposing || IsDisposed) return;
            if (data is null)
            {
                _summary = "Unable to read desktop registrations. Select Refresh to try again.";
                Filter();
                return;
            }
            _all = data.Rows;
            _revision++;
            string coverage = data.Capped ? "Partial inventory · Registration scan limit reached"
                : data.Errors > 0 ? "Partial inventory" : "Inventory complete";
            _summary = $"{coverage} · Scan {_revision} · {data.Skipped} hidden/unnamed or removed · {data.Errors} unreadable";
            Filter();
        }
        finally { if (!Disposing && !IsDisposed) _read.Enabled = true; }
    }

    private static ProgramSnapshot? ReadSnapshot()
    {
        try { return WindowsPrograms.Read(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException
                                  or InvalidOperationException or ArgumentException)
        {
            return null;
        }
    }

    // Header clicks and keyboard-reachable sort buttons share one state.
    private void SortBy(int columnIndex)
    {
        if (columnIndex < 0 || columnIndex >= SortNames.Length) return;
        _descending = _sortColumn == columnIndex && !_descending;
        _sortColumn = columnIndex;
        foreach (DataGridViewColumn column in _list.Columns)
            column.HeaderCell.SortGlyphDirection = column.Index != _sortColumn ? SortOrder.None :
                _descending ? SortOrder.Descending : SortOrder.Ascending;
        for (int i = 0; i < _sortButtons.Length; i++)
        {
            bool selected = i == _sortColumn;
            _sortButtons[i].Text = SortNames[i] + (selected ? _descending ? " ↓" : " ↑" : "");
            _sortButtons[i].AccessibleName = "Sort by " + SortNames[i] +
                (selected ? _descending ? " (descending)" : " (ascending)" : "");
        }
        Filter();
    }

    private void Filter()
    {
        var text = _query.Text.Trim();
        bool Match(string value) => value.Contains(text, StringComparison.OrdinalIgnoreCase);
        var filtered = _all ?? [];
        if (text.Length != 0)
            filtered = filtered.Where(x => Match(x.Name) || Match(x.Version) || Match(x.Publisher) || Match(x.Scope)).ToArray();
        string Key(ProgramRow x) => _sortColumn switch { 0 => x.Name, 1 => x.Version, 2 => x.Publisher, _ => x.Scope };
        _shown = _sortColumn < 0 ? filtered : (_descending ? filtered.OrderByDescending(Key, StringComparer.CurrentCultureIgnoreCase)
            : filtered.OrderBy(Key, StringComparer.CurrentCultureIgnoreCase)).ToArray();
        _list.RowCount = _shown.Length;
        _list.Invalidate();
        _status.Text = _all is null ? _summary : $"{_summary} · {_shown.Length} of {_all.Length} registrations";
        _status.AccessibleName = _status.Text;
    }
}
