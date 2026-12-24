# pwsh -NoProfile -File tests/verify_initial_filters.ps1
# Exercise the actual route, filter and Clear handlers on delayed fake controls.
# No WinForms, user preference reads, workspaces, providers or real actions.
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..'
$source = [IO.File]::ReadAllText((Join-Path $root 'desktop/INTA.Desktop/MaintenanceWindow.cs'))
$taxonomy = [IO.File]::ReadAllText((Join-Path $root 'native/desktop/interop/MaintenanceTaxonomy.cs'))
$catalog = [IO.File]::ReadAllText((Join-Path $root 'desktop/INTA.Desktop/MaintenanceCatalog.cs')).Replace('namespace INTA.Desktop;', '')
function Part([string]$from, [string]$to) {
    $i = $source.IndexOf($from, [StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing start: $from" }
    $j = $source.IndexOf($to, $i, [StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing end: $to" }
    $source.Substring($i, $j - $i)
}
$radio = Part 'target.CheckedChanged +=' 'links.Controls.Add(target);'
$input = Part '_search.TextChanged +=' 'Resize += (_, _) => SizeRail();'
$late = Part 'if (!IsDisposed' '};'
$open = Part 'private void Open(MaintenanceView id, bool user)' 'private void ShowTools('
$display = Part 'var choices = MaintenanceCatalog.Filter(' '_actions.SuspendLayout();'
$count = Part 'private void ShowCount(' 'private void HideWorkspace('
$choiceControls = Part 'bool hasSelected = _lastTools.TryGetValue(' 'if (!_contrast)'
$storageSource = [IO.File]::ReadAllText((Join-Path $root 'desktop/INTA.Desktop/StorageWindow.cs'))
$scan = $storageSource.IndexOf('private async Task Scan()', [StringComparison]::Ordinal)
if ($scan -lt 0) { throw 'Missing Storage Scan method' }
$numbers = $storageSource.IndexOf('int days =', $scan, [StringComparison]::Ordinal)
if ($numbers -lt 0) { throw 'Missing Storage numeric capture' }
$afterNumbers = $storageSource.IndexOf('bool includeAllocation =', $numbers, [StringComparison]::Ordinal)
if ($afterNumbers -le $numbers) { throw 'Missing end of Storage numeric capture' }
$storageCapture = $storageSource.Substring($numbers, $afterNumbers - $numbers)
$code = @"
#nullable enable
$taxonomy
namespace INTA.Desktop {
$catalog
public static class StorageNumberProof {
    sealed class Numeric { public decimal Value { get; init; } }

    static (int Days, int Limit) Capture(decimal daysValue, decimal limitValue) {
        var _days = new Numeric { Value = daysValue };
        var _limit = new Numeric { Value = limitValue };
        $storageCapture
        return (days, limit);
    }

    public static string Run() {
        int total = 0;
        foreach (string name in new[] { "en-US", "de-DE", "fr-FR" }) {
            var culture = System.Globalization.CultureInfo.GetCultureInfo(name);
            foreach (decimal input in new[] { 1m, 6.49m, 6.5m, 6.51m, 7.9m, 3649.5m, 3650m }) {
                Check(input, Capture(input, 100000m).Days, "F0", culture);
            }
            foreach (decimal input in new[] { 1m, 998.5m, 999.49m, 999.5m, 999999.5m, 1000000m }) {
                Check(input, Capture(7m, input).Limit, "N0", culture);
            }
        }
        return total + "/" + total + " passed: stored decimals match displayed Storage days and limits.";

        void Check(decimal input, int captured, string format, System.Globalization.CultureInfo culture) {
            string shown = input.ToString(format, culture);
            string used = captured.ToString(format, culture);
            if (!String.Equals(shown, used, StringComparison.Ordinal))
                throw new Exception("Storage " + format + " (" + culture.Name + "): displayed " + shown + ", captured " + used);
            total++;
        }
    }
}
public sealed class FilterProof {
    sealed class Box {
        string text = "";
        bool check;
        public event EventHandler? TextChanged, CheckedChanged, Click;
        public string Text { get => text; set { if (text != value) { text = value; TextChanged?.Invoke(this, EventArgs.Empty); } } }
        public bool Checked { get => check; set { if (check != value) { check = value; CheckedChanged?.Invoke(this, EventArgs.Empty); } } }
        public int TextLength => Text.Length;
        public string Name = "";
        public bool Enabled = true, TabStop, Focused;
        public void Clear() => Text = "";
        public void Press() { if (Enabled) Click?.Invoke(this, EventArgs.Empty); }
        public void Focus() => Focused = true;
        public void ScrollControlIntoView(Box _) {}
    }
    enum Appearance { Button }
    readonly record struct Size(int Width, int Height);
    sealed class RadioButton {
        bool check;
        // WinForms starts unchecked and out of the tab order; a changed
        // Checked property updates the tab stop before object initialization continues.
        public bool Checked { get => check; set { if (check != value) { check = value; TabStop = value; } } }
        public bool TabStop { get; set; }
        public string Text { get; init; } = "";
        public string AccessibleName { get; init; } = "";
        public string AccessibleDescription { get; init; } = "";
        public Appearance Appearance { get; init; }
        public bool AutoSize { get; init; }
        public Size MinimumSize { get; init; }
    }
    readonly List<RadioButton> options = [];
    readonly Dictionary<MaintenanceView, MaintenanceTool> _lastTools = [];
    readonly Box _rail = new(), _title = new(), _scope = new(), _search = new(), _clear = new(), _recommended = new(), _toolCount = new();
    readonly Dictionary<MaintenanceView, Box> _destinations = [];
    readonly Dictionary<MaintenanceView, (string Query, bool Recommended)> _filters = [];
    MaintenanceView? _active;
    bool _binding, _changed, IsDisposed, Disposing;
    int renders;
    string visible = "";
    FilterProof() {
        foreach (var destination in MaintenanceCatalog.Views) { var target = new Box(); $radio }
        $input
    }
    void Restore(MaintenanceView restored) { $late }
    $open
    void ShowTools(MaintenanceDestination view) {
        $display
        visible = string.Join(",", choices.Select(c => c.Id)) + (reference ? "Reference" : "");
        options.Clear();
        $choiceControls
            options.Add(option);
        }
        ShowCount(choices.Length, reference, shown is null && choices.Length > 0);
        renders++;
    }
    $count
    public static string Run() {
        int total = 0;
        List<string> failed = [];
        void Check(bool ok, string label) { total++; if (!ok) failed.Add(label); }
        const MaintenanceView opt = MaintenanceView.SystemOptimization, home = MaintenanceView.StartupItems;
        foreach (var (query, rec, expected) in new[] {
            ("", false, "PowerPlans,FavoriteTweaks"), ("", true, "PowerPlans"),
            ("  FAVorite  ", false, "FavoriteTweaks"), ("favorite", true, ""), ("磁盘", false, "")
        }) {
            var f = new FilterProof();
            f._search.Text = query; f._recommended.Checked = rec;
            Check(f.renders == 0 && !f._changed, "no early action");
            f.Restore(opt);
            Check(f._search.Text == query && f._recommended.Checked == rec && f.visible == expected &&
                  f._clear.Enabled == (rec || query != "") && f.renders == 1 && !f._changed, "restore " + query + "/" + rec);
            f.Open(home, true);
            Check(f.visible == "StartupInventory" && !f._clear.Enabled && f._changed, "separate route");
            f._search.Text = "registry"; f._recommended.Checked = true;
            f.Open(opt, true);
            Check(f._search.Text == query && f._recommended.Checked == rec && f.visible == expected, "return " + query + "/" + rec);
            f.Open(home, true);
            Check(f._search.Text == "registry" && f._recommended.Checked && f.visible == "StartupInventory", "return home");
        }
        var manual = new FilterProof();
        manual._search.Text = "power"; manual._recommended.Checked = true;
        manual._destinations[opt].Checked = true;
        manual.Restore(home);
        Check(manual._active == opt && manual._changed && manual.renders == 1 && manual.visible == "PowerPlans" &&
              manual._recommended.Checked && manual._search.Text == "power", "manual wins");
        manual._clear.Press();
        Check(!manual._clear.Enabled && manual._search.Focused && manual.renders == 2 &&
              manual.visible == "PowerPlans,FavoriteTweaks", "Clear and focus");
        var delayed = new FilterProof();
        delayed._search.Text = "stale"; delayed._search.Text = "TaSkBaR"; delayed._recommended.Checked = true;
        delayed._recommended.Checked = false; delayed.Restore(opt);
        Check(delayed._search.Text == "TaSkBaR" && delayed.visible == "FavoriteTweaks", "latest edit");
        delayed._search.Text = "Power";
        delayed.Open(opt, true);
        Check(delayed.renders == 2 && !delayed._changed && delayed.visible == "PowerPlans", "same route");
        var keyboard = new FilterProof();
        keyboard.Restore(opt);
        Check(keyboard.options.Count == 2 &&
            keyboard.options[0].Checked && keyboard.options[0].TabStop &&
            !keyboard.options[1].Checked && !keyboard.options[1].TabStop, "one tab stop for the chosen tool");
        keyboard._search.Text = "favorite";
        Check(keyboard.options.Count == 1 && keyboard.options[0].AccessibleName == "Favorite Tweaks" &&
            keyboard.options[0].TabStop && !keyboard.options[0].Checked &&
            keyboard._toolCount.Text == "1 matching tool · select to open" &&
            keyboard._lastTools[opt] == MaintenanceTool.PowerPlans, "keyboard can reach an unselected filtered tool");
        keyboard._recommended.Checked = true;
        Check(keyboard.options.Count == 0 && keyboard._lastTools[opt] == MaintenanceTool.PowerPlans, "no tab stop for no tools");
        keyboard._clear.Press();
        Check(keyboard._search.Focused && keyboard.options.Count == 2 &&
            keyboard.options[0].Checked && keyboard.options[0].TabStop &&
            !keyboard.options[1].Checked && !keyboard.options[1].TabStop, "clear restores the remembered selection");
        keyboard._search.Text = "power";
        Check(keyboard.options.Count == 0 && keyboard._toolCount.Text == "1 matching tool", "already open sole tool stays unduplicated");
        var reverse = new FilterProof();
        reverse._search.Text = "favorite";
        reverse.Restore(opt);
        reverse._clear.Press();
        Check(reverse.options.Count == 2 &&
            !reverse.options[0].Checked && !reverse.options[0].TabStop &&
            reverse.options[1].Checked && reverse.options[1].TabStop, "a chosen second tool is still the sole tab stop");
        reverse._recommended.Checked = true;
        Check(reverse.options.Count == 1 && reverse.options[0].AccessibleName == "Power plans" &&
            reverse.options[0].TabStop && !reverse.options[0].Checked &&
            reverse._lastTools[opt] == MaintenanceTool.FavoriteTweaks, "keyboard can reach one recommended tool without replacing the choice");
        var first = new FilterProof();
        first._filters[opt] = ("taskbar", false);
        first._search.Text = "Power"; first.Restore(opt);
        Check(first._search.Text == "taskbar" && first.visible == "FavoriteTweaks", "explicit category state");
        var early = new FilterProof();
        early._search.Text = "miss"; early._recommended.Checked = true; early._clear.Press();
        early.Restore(MaintenanceView.DeepCleanup);
        Check(early.visible == "Reference" && !early._clear.Enabled && early._search.Focused && early.renders == 1 && early._filters.Count == 0, "Clear before restore");
        const string recover = "No tools match. Clear filters to see this category's available paths.";
        foreach (var view in new[] { MaintenanceView.DuplicateCleanup, MaintenanceView.PrivacyCleanup, MaintenanceView.SystemMaintenance }) {
            foreach (var (query, rec) in new[] { ("", false), ("zzzz", false), ("", true), ("zzzz", true), ("  ", false) }) {
                var f = new FilterProof();
                f.Restore(view);
                f._search.Text = query;
                f._recommended.Checked = rec;
                Check(f.visible == "" && f._toolCount.Text == "No native tool yet" &&
                      f._clear.Enabled == (rec || query.Length != 0), "no hidden paths: " + view + "/" + query + "/" + rec);
            }
        }
        foreach (var view in new[] { MaintenanceView.DeepCleanup, MaintenanceView.LargeFileCleanup, MaintenanceView.DiskSpaceAnalysis }) {
            var f = new FilterProof();
            f.Restore(view);
            var expected = view == MaintenanceView.DiskSpaceAnalysis ? "1 matching tool" : "1 reference · no native tool";
            f._search.Text = "zzzz";
            Check(f._toolCount.Text == recover, "filtered available path: " + view);
            f._clear.Press();
            Check(f._toolCount.Text == expected && f._search.Focused, "cleared available path: " + view);
        }
        foreach (var closed in new[] { new FilterProof { IsDisposed = true }, new FilterProof { Disposing = true } }) {
            closed.Restore(home);
            Check(closed.renders == 0 && !closed._changed, "closed");
        }
        if (failed.Count != 0) throw new Exception(failed.Count + "/" + total + " failed: " + string.Join("; ", failed));
        return total + "/" + total + " passed: delayed and manual first route, scoped return, Clear, focus, filtered tool tab stops, disposal, and empty-category status.";
    }
}
}
"@
Add-Type -TypeDefinition $code -CompilerOptions '/warnaserror+'
[INTA.Desktop.FilterProof]::Run()
[INTA.Desktop.StorageNumberProof]::Run()
