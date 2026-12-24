# Run with pwsh -NoProfile -File tests/verify_cleanup_selection.ps1
# Compile the shipped C# 5 selection callbacks against an inert selector, grid
# and deferred lookup. No WPF application, cleanup provider or move handler.
$ErrorActionPreference = 'Stop'
$desktop = Join-Path (Split-Path $PSScriptRoot -Parent) 'native/workbench/desktop'
$ui = Get-Content -LiteralPath (Join-Path $desktop 'Cleanup.cs') -Raw -Encoding UTF8
$client = Get-Content -LiteralPath (Join-Path $desktop 'CoreClient.cs') -Raw -Encoding UTF8
function Section([string]$text, [string]$start, [string]$end) {
    $a = $text.IndexOf($start, [StringComparison]::Ordinal)
    if ($a -lt 0) { throw "Missing source section: $start" }
    $b = $text.IndexOf($end, $a, [StringComparison]::Ordinal)
    if ($b -lt 0) { throw "Missing end of source section: $end" }
    return $text.Substring($a, $b - $a)
}
$row = Section $ui 'private sealed class CleanupFile' 'private static bool ConfirmCleanup'
$json = Section $client 'internal static Dictionary<string, object> Object(' 'internal sealed class CoreClient'
$events = Section $ui 'string current=null;' 'audit.Click'
if ($events.Contains('--approve') -or $events.Contains('ConfirmCleanup(')) { throw 'Unexpected action handler.' }
$fixture = @'
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

internal static class Json {
__JSON__
public static class CleanupSelectionProof {
    __ROW__
    private sealed class Control {
        public bool IsEnabled;
        public string Text, SelectedValuePath;
        public object ItemsSource;
        public event Action SelectionChanged;
        public event Action Click { add { } remove { } }
        private object value;
        public object SelectedValue {
            get { return value; }
            set {
                if (Object.Equals(this.value, value)) return;
                this.value = value;
                SelectionChanged();
            }
        }
        public int SelectedIndex { set { Require(value == -1, "Expected deselection"); SelectedValue = null; } }
        public void Arrow(int direction) {
            if (IsEnabled) SelectedValue = direction > 0 ? "B" : "A";
        }
    }
    private sealed class Grid {
        public bool IsEnabled;
        public readonly List<object> SelectedItems = new List<object>();
        public event Action SelectionChanged;
        private object rows;
        public object ItemsSource {
            get { return rows; }
            set { rows = value; SelectedItems.Clear(); SelectionChanged(); }
        }
        public void SelectFirst() { SelectedItems.Add(((IEnumerable)rows).Cast<object>().First()); SelectionChanged(); }
    }
    private sealed class Lookup {
        public TaskCompletionSource<object> Pending;
        public string Requested;
        public Task<object> Read(string[] args, CancellationToken token) {
            Require(args.Length == 3 && args[0] == "cleanup" && args[1] == "review", "Unexpected request");
            Require(Pending == null || Pending.Task.IsCompleted, "Overlapping lookups");
            Requested = args[2];
            Pending = new TaskCompletionSource<object>();
            return Pending.Task;
        }
    }
    private static void Require(bool ok, string message) { if (!ok) throw new Exception(message); }
    private static string ChooseFolder(string ignored) { throw new Exception("No folder selection permitted"); }
    private static object Reply(string id, string state, string mode) {
        var row = new Dictionary<string,object> {
            {"id", "item-" + id}, {"state", state}, {"path", "synthetic-" + id}
        };
        object files = new object[] { row };
        if (mode == "empty") files = new object[0];
        if (mode == "malformed") files = false;
        if (mode == "duplicate") files = new object[] { row, row };
        if (mode == "missing") row.Remove("id");
        return new Dictionary<string,object> { {"id", id}, {"root", "root-" + id}, {"files", files} };
    }
    private static void Exercise(string state) {
        var core = new Lookup();
        var grid = new Grid();
        var reviews = new Control();
        var status = new Control();
        var folder = new Control();
        var quarantine = new Control();
        var restore = new Control();
        var audit = new Control();
        __EVENTS__
        Action noTarget = delegate {
            Require(current == null && grid.ItemsSource == null && grid.SelectedItems.Count == 0, "Stale rows or review");
            Require(!audit.IsEnabled && !quarantine.IsEnabled && !restore.IsEnabled, "Stale action");
        };
        Action<string> pending = delegate(string id) {
            Require(busy && !reviews.IsEnabled && !grid.IsEnabled && core.Requested == id, "Wrong pending request");
            noTarget();
        };
        Action<string> accept = delegate(string id) {
            pending(id);
            core.Pending.SetResult(Reply(id, state, "good"));
            Require(!busy && current == id && audit.IsEnabled && grid.SelectedItems.Count == 0, "Wrong loaded review");
            grid.SelectFirst();
            Require(((CleanupFile)grid.SelectedItems.Single()).Id == "item-" + id, "Wrong target");
            Require(restore.IsEnabled == (state == "quarantined") && quarantine.IsEnabled != restore.IsEnabled, "Wrong eligibility");
        };
        buttons();
        reviews.SelectedValue = "A"; accept("A");
        reviews.Arrow(1); reviews.Arrow(-1); accept("B");
        reviews.Arrow(-1); accept("A");
        foreach (string mode in new[] { "unavailable", "malformed", "wrong", "missing", "duplicate", "late" }) {
            reviews.SelectedValue = "B"; pending("B");
            if (mode == "late") reviews.SelectedValue = "A";
            if (mode == "unavailable") core.Pending.SetException(new IOException("Unavailable B"));
            else core.Pending.SetResult(Reply(mode == "wrong" ? "A" : "B", state, mode));
            noTarget();
            Require(!busy && reviews.IsEnabled && reviews.SelectedValue == null, "Retry blocked");
            reviews.SelectedValue = "B"; accept("B");
            reviews.SelectedValue = "A"; accept("A");
        }
        reviews.SelectedValue = "B"; pending("B");
        core.Pending.SetResult(Reply("B", state, "empty"));
        Require(current == "B" && !busy && audit.IsEnabled && !restore.IsEnabled && !quarantine.IsEnabled, "Empty result");
        Require(!((IEnumerable)grid.ItemsSource).Cast<object>().Any(), "Empty result retained rows");
        reviews.SelectedIndex = -1; noTarget();
    }
    public static void Run() {
        var prior = SynchronizationContext.Current;
        try {
            SynchronizationContext.SetSynchronizationContext(null);
            foreach (string state in new[] { "planned", "quarantined", "restored" }) Exercise(state);
        } finally { SynchronizationContext.SetSynchronizationContext(prior); }
    }
}
'@
Add-Type -TypeDefinition $fixture.Replace('__JSON__', $json).Replace('__ROW__', $row).Replace('__EVENTS__', $events) -CompilerOptions @('/langversion:5','/warnaserror+')
[CleanupSelectionProof]::Run()
Write-Output 'PASS: deferred lookups, three eligibility states, selector arrows, empty result, six failure/retry paths and A-B-A. No cleanup actions.'
