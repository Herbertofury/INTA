# Run standalone with pwsh. Exercise the real list and selection callbacks in memory;
# the preview, confirmation, change handler and Windows provider are not compiled.
$ErrorActionPreference = 'Stop'
$desktop = Join-Path $PSScriptRoot '../native/workbench/desktop'
function Get-FixtureSlice([string]$file, [string]$begin, [string]$end) {
    $body = [IO.File]::ReadAllText((Join-Path $desktop $file))
    $at = $body.IndexOf($begin, [StringComparison]::Ordinal)
    if ($at -lt 0) { throw "Missing $begin in $file" }
    $to = $body.IndexOf($end, $at, [StringComparison]::Ordinal)
    if ($to -le $at) { throw "Missing $end in $file" }
    $body.Substring($at, $to - $at)
}
$entry = Get-FixtureSlice 'Startup.cs' 'private sealed class StartupEntry' 'private static bool ConfirmStartup'
$callbacks = Get-FixtureSlice 'Startup.cs' 'bool busy = false;' 'change.Click +='
$json = Get-FixtureSlice 'CoreClient.cs' 'internal static Dictionary<string, object> Object(' 'internal sealed class CoreClient'
$source = @"
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
internal static class Json {
$json
public static class StartupReviewFixture {
$entry
    sealed class Button {
        public bool IsEnabled = true;
        public event Action Click;
        public void Press() { Require(IsEnabled, "Refresh disabled"); Click(); }
    }
    sealed class Grid {
        public bool IsEnabled = true;
        public List<StartupEntry> ItemsSource { get; set; }
        object selected;
        public object SelectedItem { get { return selected; } set { selected=value; SelectionChanged(); } }
        public event Action SelectionChanged;
    }
    sealed class Status { public string Text { get; set; } }
    sealed class ListOnly {
        public TaskCompletionSource<object> Pending;
        public Task<object> Read(string[] args, CancellationToken unused) {
            Require(args.SequenceEqual(new[]{"startup", "list"}), "List only");
            Pending = new TaskCompletionSource<object>();
            return Pending.Task;
        }
        public void Return(params string[] names) {
            var rows = names.Select(s => new Dictionary<string,object> {
                {"id",s.Substring(0,1)}, {"name",s}, {"state","conflict"}, {"action",null}
            }).ToArray();
            Pending.SetResult(new Dictionary<string,object> { {"entries",rows} });
        }
    }
    static void Require(bool ok, string message) { if (!ok) throw new InvalidOperationException(message); }
    public static void Run() {
        var grid = new Grid();
        var status = new Status();
        var refresh = new Button();
        var change = new Button { IsEnabled = false };
        var core = new ListOnly();
$callbacks
        Action unavailable = delegate {
            Require(grid.ItemsSource == null && grid.SelectedItem == null && !change.IsEnabled, "Stale sign-in review");
        };
        Action retryable = delegate {
            unavailable();
            Require(refresh.IsEnabled && grid.IsEnabled && status.Text.Contains("Refresh"), "Missing retry");
        };
        refresh.Press(); core.Return("Beta", "Alpha");
        Require(grid.ItemsSource[0].Name == "Alpha" && !change.IsEnabled, "Sorted unselected result");
        grid.SelectedItem = grid.ItemsSource[0];
        Require(change.IsEnabled, "Missing review");
        refresh.Press(); unavailable();
        Require(!refresh.IsEnabled && !grid.IsEnabled && !status.Text.Contains("reviewed"), "Busy state");
        core.Pending.SetException(new InvalidOperationException("Inventory changed"));
        retryable();
        Require(status.Text.Contains("Inventory changed"), "Lost read error");
        refresh.Press(); core.Return("Alpha", "Beta");
        Require(grid.SelectedItem == null && !change.IsEnabled, "Unrequested selection after retry");
        grid.SelectedItem = grid.ItemsSource[1];
        refresh.Press(); core.Return("Beta updated");
        Require(grid.SelectedItem == grid.ItemsSource.Single() && change.IsEnabled, "Reload by ID");
        refresh.Press(); core.Return("Alpha");
        Require(grid.SelectedItem == null && !change.IsEnabled, "Selection did not disappear");
        grid.SelectedItem = grid.ItemsSource[0];
        refresh.Press(); core.Pending.SetResult(new Dictionary<string,object>());
        retryable();
        refresh.Press(); core.Return();
        Require(grid.ItemsSource.Count == 0 && !change.IsEnabled && refresh.IsEnabled, "Valid empty result");
    }
}
"@
Add-Type -TypeDefinition $source -CompilerOptions @('/langversion:5', '/warnaserror+')
[StartupReviewFixture]::Run()
Write-Output 'PASS: pending and failed sign-in lists clear stale rows; retry, selection by ID and empty lists work. List-only fixture.'
