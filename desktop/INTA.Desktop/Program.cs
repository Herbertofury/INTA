using System.ComponentModel;
using System.Diagnostics;
using System.Windows.Forms.Automation;
using INTA.LocalAgent;

namespace INTA.Desktop;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MaintenanceWindow());
    }
}

internal sealed class StartupWindow : Form
{
    private readonly bool _contrast = SystemInformation.HighContrast;
    private readonly TextBox _filter = new() { AccessibleName = "Find a startup registration", PlaceholderText = "Search names, sources, or scope", Width = 225, TabIndex = 0 };
    private readonly Button _refresh = new() { Text = "&Refresh", AccessibleName = "Refresh", AutoSize = true, TabIndex = 1 };
    private readonly Button _settings = new() { Text = "&Open Windows Startup Settings", AccessibleName = "Open Windows Startup Settings", AutoSize = true, TabIndex = 2 };
    private readonly Label _status = new() { AutoSize = true, Text = "Ready to scan on this PC.", LiveSetting = AutomationLiveSetting.Polite };
    private readonly DataGridView _grid = new()
    {
        AccessibleName = "Read-only startup registrations",
        Dock = DockStyle.Fill,
        VirtualMode = true,
        AllowUserToAddRows = false,
        AllowUserToDeleteRows = false,
        RowHeadersVisible = false,
        ReadOnly = true,
        SelectionMode = DataGridViewSelectionMode.FullRowSelect,
        AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill,
        ClipboardCopyMode = DataGridViewClipboardCopyMode.EnableAlwaysIncludeHeaderText,
    };
    private readonly StartupInventoryView _inventory = new();
    private StartupRow[] _visible = [];
    private int _sortColumn = -1;
    private bool _sortDescending;

    internal StartupWindow()
    {
        Text = "INTA Desktop · Startup inventory";
        StartPosition = FormStartPosition.CenterScreen;
        Width = 1030;
        Height = 680;
        MinimumSize = new Size(760, 500);
        Font = new Font("Segoe UI", 10F);
        BackColor = _contrast ? SystemColors.Window : Color.FromArgb(17, 19, 25);
        ForeColor = _contrast ? SystemColors.WindowText : Color.FromArgb(238, 242, 248);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24), ColumnCount = 1, RowCount = 5 };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(new Label { AutoSize = true, Text = "Startup inventory", Font = new Font(Font.FontFamily, 26F, FontStyle.Bold) }, 0, 0);
        layout.Controls.Add(new Label { AutoSize = true, Text = "READ-ONLY  /  REGISTRY + STARTUP FOLDERS", Margin = new Padding(3, 4, 3, 14) }, 0, 1);
        var actions = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, WrapContents = true, Padding = new Padding(0, 0, 0, 8) };
        actions.Controls.AddRange([_filter, _refresh, _settings]);
        layout.Controls.Add(actions, 0, 2);
        layout.Controls.Add(_grid, 0, 3);
        _status.Margin = new Padding(3, 12, 3, 0);
        layout.Controls.Add(_status, 0, 4);
        Controls.Add(layout);
        layout.Resize += (_, _) =>
        {
            int width = Math.Max(1, layout.ClientSize.Width - layout.Padding.Horizontal - _status.Margin.Horizontal - 1);
            if (_status.MaximumSize.Width != width) _status.MaximumSize = new Size(width, 0);
        };
        StyleControls();
        AddColumn("Registration", 39);
        AddColumn("Scope", 14);
        AddColumn("Source", 24);
        AddColumn("Observation", 23);
        _grid.CellValueNeeded += (_, e) =>
        {
            if (e.RowIndex < 0 || e.RowIndex >= _visible.Length) return;
            var row = _visible[e.RowIndex];
            e.Value = e.ColumnIndex switch { 0 => row.Item, 1 => row.Scope, 2 => row.Source, _ => row.Observation };
        };
        _grid.ColumnHeaderMouseClick += (_, e) =>
        {
            if (e.ColumnIndex < 0) return;
            _sortDescending = _sortColumn == e.ColumnIndex && !_sortDescending;
            _sortColumn = e.ColumnIndex;
            foreach (DataGridViewColumn column in _grid.Columns)
                column.HeaderCell.SortGlyphDirection = column.Index != _sortColumn ? SortOrder.None :
                    _sortDescending ? SortOrder.Descending : SortOrder.Ascending;
            ApplyFilter();
        };
        _filter.TextChanged += (_, _) => ApplyFilter();
        _refresh.Click += async (_, _) => await RefreshInventory();
        _settings.Click += (_, _) => OpenSettings();
        Shown += async (_, _) => await RefreshInventory();
    }

    private void AddColumn(string name, float share) => _grid.Columns.Add(new DataGridViewTextBoxColumn
    {
        Name = name, HeaderText = name, FillWeight = share, SortMode = DataGridViewColumnSortMode.Programmatic
    });

    private void StyleControls()
    {
        _grid.RowTemplate.Height = 30;
        if (_contrast) return;
        var surface = Color.FromArgb(29, 33, 44);
        var foreground = ForeColor;
        _grid.BackgroundColor = surface;
        _grid.EnableHeadersVisualStyles = false;
        _grid.GridColor = Color.FromArgb(54, 61, 75);
        _grid.DefaultCellStyle.BackColor = surface;
        _grid.DefaultCellStyle.ForeColor = foreground;
        _grid.DefaultCellStyle.SelectionBackColor = Color.FromArgb(62, 81, 119);
        _grid.DefaultCellStyle.SelectionForeColor = Color.White;
        _grid.ColumnHeadersDefaultCellStyle.BackColor = Color.FromArgb(43, 49, 66);
        _grid.ColumnHeadersDefaultCellStyle.ForeColor = foreground;
        _filter.BackColor = surface;
        _filter.ForeColor = foreground;
        foreach (var button in new[] { _refresh, _settings })
        {
            button.FlatStyle = FlatStyle.Flat;
            button.UseVisualStyleBackColor = false;
            button.BackColor = surface;
            button.ForeColor = foreground;
        }
    }

    private async Task RefreshInventory()
    {
        if (!_refresh.Enabled) return;
        _refresh.Enabled = false;
        _inventory.BeginRefresh();
        UpdateStatus();
        try
        {
            var next = await Task.Run(StartupReader.Read);
            if (IsDisposed || Disposing) return;
            _inventory.FinishRefresh(next, DateTime.Now);
            ApplyFilter();
        }
        finally
        {
            if (!IsDisposed && !Disposing) _refresh.Enabled = true;
        }
    }

    private void ApplyFilter()
    {
        _visible = _inventory.Filter(_filter.Text, _sortColumn, _sortDescending);
        _grid.RowCount = _visible.Length;
        _grid.Invalidate();
        UpdateStatus();
    }

    private void UpdateStatus()
    {
        var status = _inventory.Status(_visible.Length);
        _status.AccessibleName = status;
        _status.Text = status;
    }

    private void OpenSettings()
    {
        try
        {
            using var opened = Process.Start(new ProcessStartInfo(StartupFolders.SettingsUri) { UseShellExecute = true });
            _inventory.SettingsRequested(opened: true);
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException)
        {
            _inventory.SettingsRequested(opened: false);
        }
        UpdateStatus();
    }
}
