# Run standalone with pwsh. Only the event wiring is compiled; the watch, pointer,
# dispatcher, timer, process boundary and window below are all in-memory fakes.
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot '../native/workbench/desktop/DevelopmentUpdates.cs'
$text = [IO.File]::ReadAllText($file)
$first = $text.IndexOf('var restart = Find<Button>("Restart");', [StringComparison]::Ordinal)
$end = $text.IndexOf([char]10 + '        }', $first, [StringComparison]::Ordinal)
if ($first -lt 0 -or $end -le $first) { throw 'Update watcher source not found.' }
$callbacks = $text.Substring($first, $end - $first)
$source = @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using ProcessStartInfo = System.Diagnostics.ProcessStartInfo;
public sealed class UpdateEvents {
    enum Visibility { Collapsed, Visible }
    sealed class Button {
        public Visibility Visibility { get; set; }
        public event Action Click;
        public void Press() { if (Visibility == Visibility.Visible) Click(); }
    }
    sealed class Timer {
        public event Action Tick;
        public bool Armed;
        public void Start() { Armed = true; }
        public void Stop() { Armed = false; }
        public void Fire() { if (Armed) Tick(); }
    }
    sealed class Host {
        public event Action Closed;
        public Host Dispatcher { get { return this; } }
        public bool HasShutdownStarted { get { return false; } }
        public void BeginInvoke(Action callback) { callback(); }
        public void Close() { Closed(); }
    }
    sealed class FileSystemWatcher {
        public NotifyFilters NotifyFilter { get; set; }
        public bool EnableRaisingEvents { get; set; }
        public event FileSystemEventHandler Changed, Created, Deleted;
        public event RenamedEventHandler Renamed;
        public FileSystemWatcher(string folder, string name) {}
        public void Change() { Changed(this,null); }
        public void Create() { Created(this,null); }
        public void Delete() { if (Deleted != null) Deleted(this,null); }
        public void Rename() { Renamed(this,null); }
        public void Dispose() { EnableRaisingEvents = false; }
    }
    static class Directory { public static void CreateDirectory(string unused) {} }
    static class Process {
        internal static int Requests;
        public static IDisposable Start(ProcessStartInfo unused) { Requests++; return null; }
    }
    static class File {
        internal static string Id = "";
        public static string ReadAllText(string unused) {
            if (Id == "denied") throw new UnauthorizedAccessException();
            if (Id == "policy") throw new System.Security.SecurityException();
            if (Id == "missing") throw new FileNotFoundException();
            return Id;
        }
    }
    // Capture the value now, but choose when and in which order reads finish.
    static class Task {
        internal static readonly List<Action> Pending = new List<Action>();
        public static System.Threading.Tasks.Task<string> Run(Func<string> read) {
            var source = new TaskCompletionSource<string>();
            try { var id = read(); Pending.Add(delegate { source.SetResult(id); }); }
            catch (Exception e) { Pending.Add(delegate { source.SetException(e); }); }
            return source.Task;
        }
        public static void Complete(int index=0) { var task=Pending[index]; Pending.RemoveAt(index); task(); }
    }
    readonly Timer updateDebounce = new Timer();
    readonly Host window = new Host();
    readonly Button button = new Button();
    FileSystemWatcher updateWatcher;
    bool changingSetting;
    int activeExports;
    static readonly string A = new string('a',64), B = new string('b',64), C = new string('c',64);
    T Find<T>(string unused) where T:class { return button as T; }
    void Status(string unused) {}
    void Bind() {
        string pointer = "fixture/active.txt", launcher = "fixture/launcher", booted = A;
        $callbacks
    }
    static void Check(bool ok, string why) { if (!ok) throw new InvalidOperationException(why); }
    void Expect(bool shown, string why) {
        Check((button.Visibility == Visibility.Visible) == shown && Process.Requests == 0, why);
    }
    void Settle() { updateDebounce.Fire(); if (Task.Pending.Count != 0) Task.Complete(); }
    public void Run() {
        File.Id=B; Bind(); Settle(); Expect(true,"B available");
        File.Id="missing"; updateWatcher.Delete(); Settle(); Expect(false,"Deleted offer survived");
        foreach (var invalid in new[]{"denied","policy","missing",B.ToUpperInvariant(),"invalid",A}) {
            File.Id=B; updateWatcher.Create(); Settle(); Expect(true,"Recreated");
            File.Id=invalid; updateWatcher.Change(); Settle(); Expect(false,"Invalid offer survived");
        }
        File.Id=B; updateWatcher.Rename(); updateDebounce.Fire();
        File.Id=A; updateWatcher.Change(); updateDebounce.Fire();
        Task.Complete(1); Task.Complete(); Expect(false,"Late B revived after rollback");
        File.Id=B; updateWatcher.Change(); Settle();
        File.Id=A; updateWatcher.Change(); Expect(false,"Stale during debounce"); Settle();
        File.Id=B; updateWatcher.Change(); Settle();
        File.Id="missing"; button.Press(); Task.Complete(); Expect(false,"Vanished before click");
        File.Id=B; updateWatcher.Change(); Settle();
        File.Id=C; button.Press(); Task.Complete(); Expect(true,"Different ID opened on first click");
        changingSetting=true; button.Press(); changingSetting=false;
        Check(Task.Pending.Count == 0,"Busy recheck");
        button.Press(); activeExports=1; Task.Complete(); activeExports=0; Expect(true,"New export ignored");
        button.Press(); File.Id=A; updateWatcher.Change(); Settle(); Task.Complete();
        Expect(false,"Outdated click survived");
        File.Id=B; updateWatcher.Change(); updateDebounce.Fire(); window.Close();
        updateWatcher.Change(); Task.Complete(); Expect(false,"Late event after close");
        Check(!updateWatcher.EnableRaisingEvents && !updateDebounce.Armed,"Closed watcher rearmed");
        var current = new UpdateEvents();
        File.Id=B+"\r\n"; current.Bind(); current.Settle(); current.button.Press(); current.button.Press(); Task.Complete();
        Check(Process.Requests == 1 && Task.Pending.Count == 0 && !current.updateWatcher.EnableRaisingEvents,
            "Unchanged offer should request the original launcher once");
    }
}
"@
Add-Type -TypeDefinition $source -CompilerOptions @('/langversion:5', '/warnaserror+')
[UpdateEvents]::new().Run()
Write-Output 'PASS: matched, removed, invalid, superseded and disposed update offers; no process or live watcher.'
