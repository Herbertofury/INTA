# pwsh -NoProfile -File tests/verify_favorite_feedback.ps1
# Real label setup, card initializer, pin callback and launch feedback; only fake controls and in-memory results.
# No WinForms, state directory, Windows Settings or real shell command is compiled.
$ErrorActionPreference = 'Stop'
$s = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../desktop/INTA.Desktop/FavoriteTweaksWindow.cs')).Replace("`r`n", "`n")
function Part([string]$from, [string]$to, [string]$source = $s) {
    $i = $source.IndexOf($from, [StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing start: $from" }
    $j = $source.IndexOf($to, $i, [StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing end: $to" }
    $source.Substring($i, $j - $i)
}
$label = Part 'private readonly Label _feedback' 'private readonly Dictionary<FavoriteTweak'
$setup = Part '_feedback.Padding =' 'layout.Controls.Add(_feedback'
$cardPanel = Part 'var panel = new Panel {' 'if (!_highContrast) panel.BackColor'
$pin = Part 'pin.CheckedChanged +=' 'actions.Controls.Add(pin);'
$routeActions = Part ('if (isEndTask)' + [char]10 + '        {') 'var pin = new CheckBox'
$routeResult = Part 'private void OpenRoute(' ([string][char]10 + '}')
$workbench = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../native/workbench/desktop/FavoriteTweaksView.cs')).Replace([string][char]13, '')
$workbenchActions = Part 'var settings = FavoriteTweaks.SettingsUri(version);' 'Action(detailActions, LocalFavorites.Pinned(card)' $workbench
$interop = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../native/desktop/interop/FavoriteTweaks.cs')).Replace([string][char]13, '')
$routeHelpers = Part 'internal static string SettingsUri' 'internal static string EndTaskStatus' $interop
$routeConstants = [regex]::Matches($interop, '(?m)^        internal const string (?:EndTaskUnavailable|SettingsAction|EndTaskHelp) = [^\n]+;')
if ($routeConstants.Count -ne 3) { throw 'Missing Favorite Tweaks route constants' }
$power = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../desktop/INTA.Desktop/PowerWindow.cs'))
$powerLabel = [regex]::Match($power, '(?m)^    private readonly Label _status = [^\r\n]+;')
$powerStatus = [regex]::Match($power, '(?m)^    private void SetStatus\(string value\)\s*\{[^{}]*\}')
if (-not $powerLabel.Success -or -not $powerStatus.Success) { throw 'Missing Power Plans status source' }
$powerRead = Part 'private async Task ReadAsync()' 'private void SetStatus(' $power
$provider = 'await Task.Run(PowerSnapshot.Read)'
if ([regex]::Matches($powerRead, [regex]::Escape($provider)).Count -ne 1) { throw 'Missing or repeated Power Plans provider boundary' }
$powerRead = $powerRead.Replace($provider, 'await Next()')
$code = @"
#nullable enable
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
public sealed class FeedbackProof {
    enum DockStyle { Fill }
    enum AutoSizeMode { GrowAndShrink }
    enum AutomationLiveSetting { Off, Polite }
    record Padding(int L, int T, int R, int B) {
        public Padding(int all) : this(all, all, all, all) { }
    }
    sealed class Label {
        public DockStyle Dock { get; set; }
        public bool AutoSize { get; set; }
        public Padding? Padding { get; set; }
        public AutomationLiveSetting LiveSetting { get; set; }
        string text = "";
        public string AccessibleName { get; set; } = "";
        public event EventHandler? TextChanged;
        public string Text { get => text; set { if (text != value) { text = value; TextChanged?.Invoke(this, EventArgs.Empty); } } }
    }
    sealed class PowerStatusProof {
        $($powerLabel.Value)
        $($powerStatus.Value)
        public static string Run() {
            var proof = new PowerStatusProof();
            var label = proof._status;
            var announcements = new List<string>();
            label.TextChanged += (_, _) => {
                if (label.LiveSetting == AutomationLiveSetting.Polite) announcements.Add(label.AccessibleName);
            };
            foreach (string message in new[] { "Reading", "Reading", "Ready", "Reading", "Unavailable" })
                proof.SetStatus(message);
            if (label.Text != "Unavailable" || !announcements.SequenceEqual(new[] { "Reading", "Ready", "Reading", "Unavailable" }))
                throw new Exception("Power Plans status must emit only changed, current, politely named text");
            return "PASS: Power Plans status uses current accessible names and no duplicate live transitions.";
        }
    }
    sealed class PowerRefreshProof {
        sealed class Button { public bool Enabled = true; }
        sealed class Column { public string HeaderText = "Observation"; }
        sealed class ColumnsList {
            public Column? Observation { get; set; } = new();
            public Column? this[string name] => name == "Observation" ? Observation : null;
        }
        sealed class Grid {
            public readonly ColumnsList Columns = new();
            public readonly RowsList Rows = new();
        }
        sealed class RowsList : List<string[]> {
            public void Add(string name, string id, string observation) => Add(new[] { name, id, observation });
        }
        sealed record Row(Guid Id, string Name);
        sealed record Snapshot(string Status, Guid ActiveId, Row[] Plans);
        readonly Grid _grid = new();
        readonly Button _refresh = new();
        int _scans, reads;
        bool IsDisposed, Disposing;
        TaskCompletionSource<Snapshot> pending = NewRead();
        static TaskCompletionSource<Snapshot> NewRead() => new(TaskCreationOptions.RunContinuationsAsynchronously);
        Task<Snapshot> Next() { reads++; return pending.Task; }
        $($powerLabel.Value)
        $powerRead
        $($powerStatus.Value)
        string? Header => _grid.Columns["Observation"]?.HeaderText;
        static void Require(bool ok, string reason) {
            if (!ok) throw new Exception("Power Plans refresh: " + reason);
        }
        public static async Task<string> Run() {
            var w = new PowerRefreshProof();
            var id = Guid.Empty;
            var first = w.ReadAsync();
            Require(!first.IsCompleted && !w._refresh.Enabled && w.Header == "Observation"
                && w._status.Text == "Reading the Windows power inventory…", "first load wording");
            w.pending.SetResult(new("ready", id, new[] { new Row(id, "First plan") }));
            await first;
            var old = w._grid.Rows.Single();
            Require(old[2] == "Active" && w._refresh.Enabled, "first result");

            w.pending = NewRead();
            var refresh = w.ReadAsync();
            Require(!refresh.IsCompleted && w.ReadAsync().IsCompletedSuccessfully && w.reads == 2, "one read");
            Require(ReferenceEquals(w._grid.Rows.Single(), old) && old[2] == "Active"
                && w.Header == "Previous observation"
                && w._status.Text == "Refreshing Windows power plans… The list shows the previous scan."
                && w._status.AccessibleName == w._status.Text, "previous rows clearly identified");
            w.pending.SetResult(new("incomplete", id, new[] { new Row(id, "Second plan") }));
            await refresh;
            Require(w._grid.Rows.Single()[2] == "State not confirmed" && w.Header == "Observation"
                && w._refresh.Enabled && w._scans == 2, "returned result");

            w.pending = NewRead();
            var failure = w.ReadAsync();
            w.pending.SetException(new IOException());
            await failure;
            Require(w._grid.Rows.Count == 0 && w.Header == "Observation" && w._refresh.Enabled
                && w._status.Text == "Unable to read Windows power plans.", "failure cleanup");

            foreach (bool disposing in new[] { false, true }) {
                w._grid.Rows.Add("Retained", "", "Installed");
                w.pending = NewRead();
                var closing = w.ReadAsync();
                var label = w._status.Text;
                w.IsDisposed = !disposing;
                w.Disposing = disposing;
                if (disposing) w.pending.SetException(new JsonException());
                else w.pending.SetResult(new("ready", id, Array.Empty<Row>()));
                await closing;
                Require(!w._refresh.Enabled && w.Header == "Previous observation"
                    && w._status.Text == label && w._grid.Rows.Single()[0] == "Retained", "no late UI updates");
                w.IsDisposed = w.Disposing = false;
                w._refresh.Enabled = true;
                w._grid.Rows.Clear();
            }
            var missing = new PowerRefreshProof();
            missing._grid.Columns.Observation = null;
            missing._grid.Rows.Add("Retained without column", "", "Installed");
            var withoutColumn = missing.ReadAsync();
            Require(!withoutColumn.IsCompleted && missing.Header == null && !missing._refresh.Enabled
                && missing._grid.Rows.Single()[0] == "Retained without column"
                && missing._status.Text == "Refreshing Windows power plans… The list shows the previous scan."
                && missing._status.AccessibleName == missing._status.Text, "missing column still discloses previous scan");
            missing.pending.SetResult(new("ready", id, new[] { new Row(id, "Fresh plan") }));
            await withoutColumn;
            Require(missing.Header == null && missing._refresh.Enabled
                && missing._grid.Rows.Single()[0] == "Fresh plan", "missing column does not block completion");
            return "PASS: Power Plans labels retained rows during refresh and guards completion.";
        }
    }
    public static string RunPowerRefresh() => Task.Run(PowerRefreshProof.Run).GetAwaiter().GetResult();
    public static string RunPower() => PowerStatusProof.Run();
    sealed class Pin {
        public bool Checked;
        public event EventHandler? CheckedChanged;
        public void Toggle() { Checked = !Checked; CheckedChanged?.Invoke(this, EventArgs.Empty); }
    }
    sealed class FavoriteTweaks {
        public const string BookmarkDescription = "Bookmark note";
        public static readonly object TaskbarEndTask = new();
        $($routeConstants.Value -join [char]10)
        $routeHelpers
        public int Writes;
        public bool Stored;
        public readonly bool[] Pins = new bool[2];
        public bool SetPinned(int card, bool value) { Writes++; Pins[card] = value; return Stored; }
        public int[] Rows() => new[] { 0, 1 }.OrderByDescending(card => Pins[card]).ToArray();
    }
    sealed class Panel {
        public bool AutoSize { get; set; }
        public int TabIndex { get; set; } = -1;
        public AutoSizeMode AutoSizeMode { get; set; }
        public Padding? Padding { get; set; }
        public Padding? Margin { get; set; }
        public string[] Stops = [];
    }
    sealed class Cards {
        public Cards Controls => this;
        readonly List<Panel> cards = new();
        public void Add(Panel panel) {
            // WinForms assigns the next tab index only if not explicitly set.
            if (panel.TabIndex < 0) panel.TabIndex = cards.Count == 0 ? 0 : cards.Max(p => p.TabIndex) + 1;
            cards.Add(panel);
        }
        public void SetChildIndex(Panel panel, int index) {
            if (!cards.Remove(panel)) throw new InvalidOperationException("Missing fake panel");
            cards.Insert(index, panel); // Moving a card does not set its TabIndex.
        }
        public string[] Visual() => cards.SelectMany(p => p.Stops).ToArray();
        public string Next(string? active, bool forward) {
            var order = forward
                ? cards.OrderBy(p => p.TabIndex).SelectMany(p => p.Stops).ToArray()
                : cards.AsEnumerable().Reverse().OrderByDescending(p => p.TabIndex).SelectMany(p => p.Stops.Reverse()).ToArray();
            // Directed Form.Select enters at the first stop in that direction.
            if (active is null) return order[0];
            int at = Array.IndexOf(order, active);
            if (at < 0) throw new InvalidOperationException("Missing active fake control");
            // Form.ProcessTabKey wraps once a control in the form has focus.
            return order[(at + 1) % order.Length];
        }
    }
    readonly FavoriteTweaks _favorites = new();
    readonly Cards _cards = new();
    readonly Panel[] _panels = new Panel[2];
    readonly Pin[] _pins = [new(), new()];
    $label
    FeedbackProof(bool first = false, bool second = false, bool settings = true) {
        $setup
        _favorites.Pins[0] = first;
        _favorites.Pins[1] = second;
        foreach (int card in _favorites.Rows()) {
            $cardPanel
            _panels[card] = panel;
            panel.Stops = card == 1 ? ["ownership-pin"] : settings
                ? ["settings", "guidance", "taskbar-pin"] : ["guidance", "taskbar-pin"];
            _cards.Add(panel);
            _pins[card].Checked = _favorites.Pins[card];
            AttachPin(card, _pins[card]);
        }
    }
    void AttachPin(int card, Pin pin) {
        $pin
    }
    sealed class ProcessStartInfo {
        public string FileName { get; init; } = "";
        public bool UseShellExecute { get; init; }
    }
    sealed class Process : IDisposable {
        public static string Outcome = "";
        public static readonly List<ProcessStartInfo> Calls = [];
        public static int Disposed;
        public static Process? Start(ProcessStartInfo info) {
            Calls.Add(info);
            return Outcome switch {
                "reused" => null,
                "win32" => throw new Win32Exception(5),
                "invalid" => throw new InvalidOperationException("fake launch rejection"),
                "started" => new Process(),
                _ => throw new Exception("Unknown fake launch outcome")
            };
        }
        public void Dispose() => Disposed++;
    }
    sealed class RouteActions {
        public readonly List<(string Name, Action Click)> Controls = [];
    }
    sealed class RouteProof {
        readonly FavoriteTweaks _favorites = new();
        readonly Version _version;
        $label
        RouteProof(Version version) {
            _version = version;
            $setup
        }
        static (string, Action) ActionButton(string name, Action click) => (name, click);
        RouteActions Register(bool isEndTask) {
            var actions = new RouteActions();
            $routeActions
            return actions;
        }
        $routeResult
        public static string Verify() {
            int cases = 0;
            foreach (int build in new[] { 19045, 22621, 26200 }) {
                var proof = new RouteProof(new Version(10, 0, build));
                if (proof.Register(false).Controls.Count != 0)
                    throw new Exception("The unavailable ownership card must not request a route.");
                var buttons = proof.Register(true).Controls;
                var expected = build == 19045 ? new[] { "Microsoft guidance" }
                    : new[] { "Open Windows settings", "Microsoft guidance" };
                if (!buttons.Select(b => b.Name).SequenceEqual(expected))
                    throw new Exception("Favorite Tweaks route availability or action name changed.");
                foreach (var button in buttons)
                foreach (string outcome in new[] { "started", "reused", "win32", "invalid" }) {
                    Process.Outcome = outcome;
                    Process.Calls.Clear();
                    Process.Disposed = 0;
                    button.Click();
                    bool settings = button.Name == "Open Windows settings";
                    string route = settings ? "ms-settings:developers" : "https://learn.microsoft.com/en-us/windows/advanced-settings/";
                    string fallback = build >= 26200 ? "Settings > System > Advanced > Taskbar > End Task"
                        : "Settings > System > For developers > End Task";
                    string message = outcome is "started" or "reused"
                        ? (settings ? "Requested Windows Settings. INTA did not change the preference."
                            : "Requested Microsoft guidance in your browser.")
                        : (settings ? "Windows Settings did not open. Go to " + fallback + " manually."
                            : "Microsoft guidance could not open in your browser.");
                    if (Process.Calls.Count != 1 || Process.Calls[0].FileName != route || !Process.Calls[0].UseShellExecute ||
                        Process.Disposed != (outcome == "started" ? 1 : 0) || proof._favorites.Writes != 0 ||
                        proof._feedback.Text != message ||
                        proof._feedback.AccessibleName != "Favorite Tweaks status: " + message)
                        throw new Exception("Favorite Tweaks route feedback did not match the fake handoff outcome.");
                    cases++;
                }
            }
            return "PASS: " + cases + " fake Favorite Tweaks route requests retained routes, failure guidance and honest status.";
        }
    }
    public static string RunRoutes() => RouteProof.Verify();
    sealed class WorkbenchRouteProof {
        string status = "";
        Uri? guidance;
        void Status(string message) => status = message;
        void OpenWeb(Uri uri) => guidance = uri;
        static void Action(RouteActions panel, string name, System.Action click) => panel.Controls.Add((name, click));
        RouteActions Register(Version version, object card) {
            var detailActions = new RouteActions();
            $workbenchActions
            return detailActions;
        }
        public static string Verify() {
            int cases = 0;
            const string initial = "Local Windows preference · no automatic change.";
            const string requested = "Requested Windows Settings. INTA did not change the preference.";
            foreach (int build in new[] { 19045, 22621, 26200 }) {
                var proof = new WorkbenchRouteProof();
                var version = new Version(10, 0, build);
                if (proof.Register(version, new object()).Controls.Count != 0)
                    throw new Exception("The unavailable Workbench ownership card offered a route.");
                var buttons = proof.Register(version, FavoriteTweaks.TaskbarEndTask).Controls;
                var expected = build == 19045 ? new[] { "Microsoft guidance" }
                    : new[] { "Open Windows settings", "Microsoft guidance" };
                if (!buttons.Select(button => button.Name).SequenceEqual(expected))
                    throw new Exception("Workbench Favorite routes or action labels changed.");
                proof.Status(initial);
                Process.Calls.Clear();
                buttons.Last().Click();
                if (proof.guidance?.AbsoluteUri != "https://learn.microsoft.com/en-us/windows/advanced-settings/" ||
                    proof.status != initial || Process.Calls.Count != 0)
                    throw new Exception("Workbench guidance changed its route or claimed it was opened.");
                if (build == 19045) continue;
                foreach (string outcome in new[] { "started", "reused", "win32", "invalid" }) {
                    proof.Status(initial);
                    Process.Outcome = outcome;
                    Process.Calls.Clear();
                    Exception? rejection = null;
                    try { buttons[0].Click(); }
                    catch (Exception error) when (error is Win32Exception or InvalidOperationException) { rejection = error; }
                    // On failure the unchanged Workspace Action wrapper owns the error label.
                    bool expectedRejection = outcome switch {
                        "win32" => rejection is Win32Exception,
                        "invalid" => rejection is InvalidOperationException,
                        _ => rejection is null
                    };
                    if (Process.Calls.Count != 1 || Process.Calls[0].FileName != "ms-settings:developers" ||
                        !Process.Calls[0].UseShellExecute || !expectedRejection ||
                        proof.status != (rejection is null ? requested : initial))
                        throw new Exception("Workbench Settings handoff reported the wrong status for a fake outcome.");
                    cases++;
                }
            }
            return "PASS: " + cases + " fake Workbench Settings requests distinguish handoff from opening.";
        }
    }
    public static string RunWorkbenchRoutes() => WorkbenchRouteProof.Verify();
    public static string Run() {
        var f = new FeedbackProof();
        var label = f._feedback;
        var pin = f._pins[0];
        int total = 0, updates = 0;
        var failed = new System.Collections.Generic.List<string>();
        void Check(bool ok, string note) { total++; if (!ok) failed.Add(note); }
        void Status(string note) => Check(label.AccessibleName.Contains("Favorite Tweaks status") &&
            label.Text != "" && label.AccessibleName.EndsWith(label.Text, StringComparison.Ordinal), note);
        Status("initial description");
        Check(f._favorites.Writes == 0 && label.Text == FavoriteTweaks.BookmarkDescription, "no initial save");
        Check(label.LiveSetting == AutomationLiveSetting.Polite, "polite status");
        label.TextChanged += (_, _) => updates++;
        foreach (bool ok in new[] { false, false, true, true, false }) {
            f._favorites.Stored = ok;
            pin.Toggle();
            Status(ok ? "saved" : "session only");
            Check(f._favorites.Pins[0] == pin.Checked, "pin state");
            Check(ok ? label.Text == "Favorite changed. No Windows setting was changed." :
                label.Text.Contains("session only") && !label.Text.Contains("Portable"), "save outcome");
        }
        Check(f._favorites.Writes == 5 && updates == 3, "one write per toggle; no duplicate or transient text");
        foreach (bool first in new[] { false, true })
        foreach (bool second in new[] { false, true })
        foreach (bool settings in new[] { false, true })
        foreach (bool save in new[] { false, true })
        foreach (int card in new[] { 0, 1 }) {
            var fixture = new FeedbackProof(first, second, settings);
            fixture._favorites.Stored = save;
            CheckOrder("initial");
            fixture._pins[card].Toggle();
            CheckOrder("after toggle");
            fixture._pins[card].Toggle();
            CheckOrder("after toggling back");
            Check(fixture._favorites.Writes == 2, "one fake save per reorder");

            void CheckOrder(string phase) {
                bool ownershipFirst = !fixture._pins[0].Checked && fixture._pins[1].Checked;
                string[] taskbar = settings ? ["settings", "guidance", "taskbar-pin"] : ["guidance", "taskbar-pin"];
                string[] expected = ownershipFirst ? ["ownership-pin", .. taskbar] : [.. taskbar, "ownership-pin"];
                var scenario = string.Format("{0}, first={1}, second={2}, settings={3}, save={4}, toggle={5}",
                    phase, first, second, settings, save, card);
                Check(fixture._cards.Visual().SequenceEqual(expected), "visual order: " + scenario);
                foreach (bool forward in new[] { true, false }) {
                    var order = forward ? expected : expected.Reverse().ToArray();
                    var key = forward ? "Tab" : "Shift+Tab";
                    Check(fixture._cards.Next(null, forward) == order[0], key + " entry: " + scenario);
                    for (int i = 0; i < order.Length; i++)
                        Check(fixture._cards.Next(order[i], forward) == order[(i + 1) % order.Length],
                            key + " cycling from " + order[i] + ": " + scenario);
                }
            }
        }
        if (failed.Count != 0) throw new Exception(failed.Count + "/" + total + " failed: " + string.Join("; ", failed));
        return total + "/" + total + " passed: visible and accessible feedback, session fallback, no duplicate transitions, directed card entry and existing Tab wrap.";
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions '/warnaserror+'
[FeedbackProof]::Run()
[FeedbackProof]::RunPower()
[FeedbackProof]::RunPowerRefresh()
[FeedbackProof]::RunRoutes()
[FeedbackProof]::RunWorkbenchRoutes()
