# pwsh -NoProfile -File tests/verify_favorite_feedback.ps1
# Real label setup, card initializer and pin callback; only fake controls and in-memory save results.
# No WinForms, state directory, Windows Settings or shell operation is compiled.
$ErrorActionPreference = 'Stop'
$s = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../desktop/INTA.Desktop/FavoriteTweaksWindow.cs'))
function Part([string]$from, [string]$to) {
    $i = $s.IndexOf($from, [StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing start: $from" }
    $j = $s.IndexOf($to, $i, [StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing end: $to" }
    $s.Substring($i, $j - $i)
}
$label = Part 'private readonly Label _feedback' 'private readonly Dictionary<FavoriteTweak'
$setup = Part '_feedback.Padding =' 'layout.Controls.Add(_feedback'
$cardPanel = Part 'var panel = new Panel {' 'if (!_highContrast) panel.BackColor'
$pin = Part 'pin.CheckedChanged +=' 'actions.Controls.Add(pin);'
$power = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../desktop/INTA.Desktop/PowerWindow.cs'))
$powerLabel = [regex]::Match($power, '(?m)^    private readonly Label _status = [^\r\n]+;')
$powerStatus = [regex]::Match($power, '(?m)^    private void SetStatus\(string value\)\s*\{[^{}]*\}')
if (-not $powerLabel.Success -or -not $powerStatus.Success) { throw 'Missing Power Plans status source' }
$code = @"
#nullable enable
using System;
using System.Collections.Generic;
using System.Linq;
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
    public static string RunPower() => PowerStatusProof.Run();
    sealed class Pin {
        public bool Checked;
        public event EventHandler? CheckedChanged;
        public void Toggle() { Checked = !Checked; CheckedChanged?.Invoke(this, EventArgs.Empty); }
    }
    sealed class FavoriteTweaks {
        public const string BookmarkDescription = "Bookmark note";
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
