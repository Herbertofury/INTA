# pwsh -NoProfile -File tests/verify_favorite_feedback.ps1
# Real label setup and pin callback; only fake controls and an in-memory save result.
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
$pin = Part 'pin.CheckedChanged +=' 'actions.Controls.Add(pin);'
$code = @"
#nullable enable
using System;
using System.Linq;
public sealed class FeedbackProof {
    enum DockStyle { Fill }
    enum AutomationLiveSetting { Off, Polite }
    record Padding(int L, int T, int R, int B);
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
    sealed class Pin {
        public bool Checked;
        public event EventHandler? CheckedChanged;
        public void Toggle() { Checked = !Checked; CheckedChanged?.Invoke(this, EventArgs.Empty); }
    }
    sealed class FavoriteTweaks {
        public const string BookmarkDescription = "Bookmark note";
        public int Writes;
        public bool Stored, Pinned;
        public bool SetPinned(int card, bool value) { Writes++; Pinned = value; return Stored; }
        public int[] Rows() => [0];
    }
    sealed class Cards {
        public Cards Controls => this;
        public void SetChildIndex(int panel, int index) {}
    }
    readonly FavoriteTweaks _favorites = new();
    readonly Cards _cards = new();
    readonly int[] _panels = [0];
    readonly Pin pin = new();
    $label
    FeedbackProof() {
        const int card = 0;
        $setup
        $pin
    }
    public static string Run() {
        var f = new FeedbackProof();
        var label = f._feedback;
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
            f.pin.Toggle();
            Status(ok ? "saved" : "session only");
            Check(f._favorites.Pinned == f.pin.Checked, "pin state");
            Check(ok ? label.Text == "Favorite changed. No Windows setting was changed." :
                label.Text.Contains("session only") && !label.Text.Contains("Portable"), "save outcome");
        }
        Check(f._favorites.Writes == 5 && updates == 3, "one write per toggle; no duplicate or transient text");
        if (failed.Count != 0) throw new Exception(failed.Count + "/" + total + " failed: " + string.Join("; ", failed));
        return total + "/" + total + " passed: visible and accessible feedback, session fallback, no duplicate transitions.";
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions '/warnaserror+'
[FeedbackProof]::Run()
