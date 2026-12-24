# C#5 production list and detail control flow. Only inert labels, cancellation and
# deferred fake lists are used; no diagnostic, preview or setting action is compiled.
$ErrorActionPreference='Stop'
$desktop=Join-Path $PSScriptRoot '../native/workbench/desktop'
function Get-Part([string]$file,[string]$begin,[string]$end) {
    $text=[IO.File]::ReadAllText((Join-Path $desktop $file))
    $i=$text.IndexOf($begin,[StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing anchor: $begin" }
    $j=$text.IndexOf($end,$i,[StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing anchor: $end" }
    $text.Substring($i,$j-$i)
}
$list = Get-Part 'MaintenanceWorkspace.cs' 'case MaintenanceView.SystemOptimization:' 'case MaintenanceView.SystemMaintenance:'
$rows = Get-Part 'MaintenanceWorkspace.cs' 'private List<Entry> BuildOptimizationRows()' 'private void RememberMaintenanceSelection'
$profiles = Get-Part 'SettingProfiles.cs' 'private async void ShowProfiles()' 'private async Task ShowProfile('
$profileDetail = Get-Part 'SettingProfiles.cs' 'private async Task ShowProfile(' 'private void ConfirmProfile('
$cancel = Get-Part 'Workspace.cs' 'private static void Cancel(ref CancellationTokenSource' 'private void ResetDetail()'
$selection = Get-Part 'Workspace.cs' 'private async void ShowSelection(string operation)' 'ResetDetail(); Status("Loading " + item.Title'
$selection=$selection.Replace('async void ShowSelection(string operation)','void ShowSelection()')
$op = Get-Part 'Operations.cs' 'private async void RunOperation(' 'if (setting) LockNavigation(true);'
$op = $op.Substring($op.IndexOf('Cancel(ref detailRequest);', [StringComparison]::Ordinal))
$json = Get-Part 'CoreClient.cs' 'internal static Dictionary<string, object> Object(' 'internal sealed class CoreClient'
$tax = [IO.File]::ReadAllText((Join-Path $desktop '../../desktop/interop/MaintenanceTaxonomy.cs'))
$source = @"
using INTA.Desktop;
using System.IO;
using System.Collections;
using System.Threading;
using System.Threading.Tasks;
$tax
internal static class Json {
$json
public sealed class OptimizationFixture {
    sealed class Entry {
        public string Id, Kind, Title, Subtitle;
        public object Data, Owner;
        public bool RecommendedMaintenanceTool;
    }
    sealed class Box {
        public string Text="";
        public bool? IsChecked=false;
        public List<Entry> ItemsSource;
        public Entry SelectedItem;
        public List<object> Children=new List<object>();
        public void Clear(){Text="";}
        public void ScrollIntoView(Entry row){}
    }
    sealed class Lists {
        public TaskCompletionSource<object> Ready=new TaskCompletionSource<object>();
        public List<TaskCompletionSource<object>> Profiles=new List<TaskCompletionSource<object>>();
        public Task<object> Read(string[] args,CancellationToken token){
            if(args.SequenceEqual(new[]{"tweak","list"}))return Ready.Task;
            if(!args.SequenceEqual(new[]{"tweak","profiles"}))throw new InvalidOperationException("Lists only");
            var item=new TaskCompletionSource<object>(); Profiles.Add(item); return item.Task;
        }
        public void Fill(){
            Ready.SetResult(new[]{new Dictionary<string,object>{{"id","z"},{"setting","Zeta"}},
                                  new Dictionary<string,object>{{"id","b"},{"setting","Beta"}}});
        }
        public void Answer(int n,string id){
            Profiles[n].SetResult(new[]{new Dictionary<string,object>{{"id",id},{"name","Profile"},{"settings",new object[0]}}});
        }
    }
    readonly Lists core=new Lists();
    readonly Box maintenanceSearch=new Box(), maintenanceRecommended=new Box(), entries=new Box(), heading=new Box(),
        count=new Box(), pageActions=new Box();
    readonly Dictionary<string,Entry> optimizationRows=new Dictionary<string,Entry>();
    readonly Dictionary<MaintenanceView,string> maintenanceSelections=new Dictionary<MaintenanceView,string>();
    readonly Dictionary<MaintenanceView,Tuple<string,bool>> maintenanceFilters=new Dictionary<MaintenanceView,Tuple<string,bool>>();
    readonly MaintenanceIdentity route=MaintenanceTaxonomy.Get(MaintenanceView.SystemOptimization);
    CancellationTokenSource detailRequest,pageRequest=new CancellationTokenSource();
    List<Entry> listing,maintenanceRows,profileRows;
    bool initializing,loadingMaintenanceFilter;
    string optimizationMode, detail="";
    Entry Current { get {return entries.SelectedItem;} }
    Entry MaintenanceAction(string id,string name,string scope,bool recommended) {
        return new Entry{Id=id,Kind="maintenance",Title=name,Subtitle=scope,RecommendedMaintenanceTool=recommended};
    }
    Entry MaintainDiagnostic(string id,bool recommended) { return MaintenanceAction(id,id,id,recommended); }
    IEnumerable<Entry> FavoriteTweakRows() { yield return MaintenanceAction("favorite","Favorite","",false); }
    void RememberMaintenanceSelection(Entry item){maintenanceSelections[route.Id]=item.Id;}
    void Message(string title,string reason){detail=title;}
    void Status(string message){lastStatus=message;}
    string lastStatus="";
    void Action(Box panel,string label,Action click){panel.Children.Add(click);}
    $cancel
    $selection
        detail=item.Id;
    }
    CancellationToken BeginPending() { $op return token; }
    async Task Load(){
        var identity=route;var token=pageRequest.Token;
        switch(identity.Id) {
            $list
            default: throw new InvalidOperationException();
        }
        RenderMaintenanceRows(identity);
    }
    $rows
    $profiles
    void Pick(string id){
        if(initializing||loadingMaintenanceFilter)throw new InvalidOperationException("Busy");
        entries.SelectedItem=listing.Single(row=>row.Id==id);ShowSelection();
    }
    static void Check(bool ok,string why){if(!ok)throw new InvalidOperationException(why);}
    public static void Run() {
        foreach (string id in new[]{"power","performance","setting-profiles"}) {
            var x=new OptimizationFixture();
            var load=x.Load(); x.Pick(id);
            var row=x.Current;
            if(id=="setting-profiles")x.ShowProfiles();
            else {
                x.BeginPending();
                x.maintenanceSearch.Text=id;
                x.maintenanceRecommended.IsChecked=true;
                x.RenderMaintenanceRows(x.route);
            }
            var owner=x.detailRequest.Token;
            x.detail="pending";
            x.core.Fill(); load.GetAwaiter().GetResult();
            Check(row==x.Current && !owner.IsCancellationRequested && x.detail=="pending","Late settings replaced "+id);
            if(id=="setting-profiles"){
                x.core.Answer(0,"ready");
                Check(x.Current.Id=="ready","Valid profile request dropped");
            } else Check(x.listing.Single()==row && x.maintenanceSearch.Text==id,"Filter changed");
        }
        foreach (string mode in new[]{"profiles","favorites"}) {
            var x=new OptimizationFixture();
            var load=x.Load();
            x.Pick("setting-profiles");
            if(mode=="profiles") { x.ShowProfiles(); x.core.Answer(0,"profile"); }
            else x.OpenOptimizationSubview(mode,"Favorites");
            var row=x.Current;
            x.core.Fill(); load.GetAwaiter().GetResult();
            Check(x.listing.Single()==row && x.Current==row,"Late settings escaped into subview");
            ((Action)x.pageActions.Children.Single())();
            Check(String.Join(",",x.listing.Select(e=>e.Id))=="favorite,power,performance,favorite-tweaks,setting-profiles,b,z",
                "Back lost or duplicated sorted settings");
        }
        foreach (string target in new[]{"select","filter","close","page","newer","newer-failed"}) {
            foreach (bool fail in new[]{false,true}) {
                var x=new OptimizationFixture();
                var load=x.Load(); x.core.Fill(); load.GetAwaiter().GetResult();
                x.Pick("setting-profiles"); x.ShowProfiles();
                if(target=="select")x.Pick("power");
                if(target=="filter"){ x.maintenanceSearch.Text="power"; x.RenderMaintenanceRows(x.route); }
                if(target=="close"||target=="page")Cancel(ref x.pageRequest);
                if(target=="close")Cancel(ref x.detailRequest);
                if(target.StartsWith("newer")) {
                    x.ShowProfiles();
                    if(target=="newer")x.core.Answer(1,"newest");
                    else x.core.Profiles[1].SetException(new IOException("newest unavailable"));
                }
                string before=x.detail, status=x.lastStatus, search=x.maintenanceSearch.Text;
                var row=x.Current;
                if(fail)x.core.Profiles[0].SetException(new IOException("older unavailable"));
                else x.core.Answer(0,"obsolete");
                Check(x.detail==before && x.Current==row && x.maintenanceSearch.Text==search && x.lastStatus==status,
                    "Late profile result escaped into "+target);
                if(target=="newer")Check(x.Current.Id=="newest","Latest list lost");
                if(target=="newer-failed")Check(before=="Unable to load profiles","Original error missing");
            }
        }
        foreach (string destination in new[]{"profiles","favorites","closed"}) {
            var x=new OptimizationFixture();
            var start=x.Load();
            if(destination=="closed"){ Cancel(ref x.pageRequest); Cancel(ref x.detailRequest); x.ShowProfiles(); }
            else if(destination=="profiles"){ x.Pick("setting-profiles"); x.ShowProfiles(); x.core.Answer(0,"profile"); }
            else x.OpenOptimizationSubview("favorites","Favorites");
            var row=x.Current;
            x.lastStatus="new view";
            x.core.Ready.SetException(new IOException("settings unavailable"));
            start.GetAwaiter().GetResult();
            Check(x.Current==row && x.lastStatus=="new view","List error leaked into "+destination);
            if(destination=="closed")Check(x.core.Profiles.Count==0,"Closed page started a profile list");
        }
        var fallback=new OptimizationFixture();
        var initial=fallback.Load();
        fallback.core.Ready.SetException(new IOException("unavailable"));
        initial.GetAwaiter().GetResult();
        Check(fallback.lastStatus.Contains("did not respond") && fallback.listing.Count==5,"Initial fallback missing");
        var bad=new OptimizationFixture();
        var loading=bad.Load(); bad.Pick("power");
        var ownerToken=bad.BeginPending(); bad.lastStatus="pending";
        bad.core.Ready.SetResult(new object[]{new Dictionary<string,object>{{"id","partial"}},null});
        loading.GetAwaiter().GetResult();
        Check(bad.optimizationRows.Count==0 && bad.Current.Id=="power","Invalid response poisoned the settings cache");
        Check(!ownerToken.IsCancellationRequested && bad.lastStatus=="pending" && bad.count.Text.Contains("unavailable"),
            "Late settings error overwrote active work");
        bad.core.Ready=new TaskCompletionSource<object>();
        var retry=bad.Load(); bad.core.Fill(); retry.GetAwaiter().GetResult();
        Check(bad.optimizationRows.Count==2 && bad.listing.Last().Id=="z","Retry lost settings");
    }
}
public sealed class ProfileDetailFixture {
    sealed class Entry { public string Id; }
    sealed class Button { public bool IsEnabled=true; }
    sealed class PreviewOnly {
        public object Result;
        public Task<object> Read(string[] args,CancellationToken token){
            if(!args.SequenceEqual(new[]{"tweak","profile","preview","fixture"}))throw new InvalidOperationException("Preview only");
            return Task.FromResult(Result);
        }
    }
    readonly PreviewOnly core=new PreviewOnly();
    readonly List<Button> detailActions=new List<Button>();
    readonly List<string> notes=new List<string>();
    string status="";
    void Note(string message){notes.Add(message);}
    void Status(string message){status=message;}
    Button Action(List<Button> panel,string text,System.Action click){
        var b=new Button();panel.Add(b);return b;
    }
    void ConfirmProfile(Entry item,bool undo){throw new InvalidOperationException("No setting action");}
    $profileDetail
    static void Check(bool ok,string why){if(!ok)throw new InvalidOperationException(why);}
    static Dictionary<string,object> Row(string disposition,bool unavailable){
        return new Dictionary<string,object>{{"setting","Fixture preference"},{"disposition",disposition},
            {"registryPath","Fixture"},{"valueName","Example"},{"registryValue",null},{"targetRegistryValue",1},
            {"valueUnavailable",unavailable}};
    }
    static ProfileDetailFixture Make(bool unavailable,bool canUndo,string phase){
        var x=new ProfileDetailFixture();
        x.core.Result=new Dictionary<string,object>{{"settings",new[]{Row("change",unavailable)}},
            {"phase",phase},{"undoAvailable",canUndo}};
        return x;
    }
    public static void Run(){
        var item=new Entry{Id="fixture"};
        var incomplete=Make(true,true,"prepared");
        incomplete.ShowProfile(item,CancellationToken.None).GetAwaiter().GetResult();
        Check(incomplete.detailActions.Count==2 && !incomplete.detailActions[0].IsEnabled && incomplete.detailActions[1].IsEnabled,"Incomplete recovery controls");
        Check(incomplete.notes.Any(n=>n.Contains("Current value unavailable")) && !incomplete.notes.Any(n=>n.Contains("default")) && incomplete.status.Contains("snapshot"),"Unavailable row looked like default");
        var available=Make(false,false,null);
        available.ShowProfile(item,CancellationToken.None).GetAwaiter().GetResult();
        Check(available.detailActions.Count==2 && available.detailActions[0].IsEnabled && !available.detailActions[1].IsEnabled && available.notes.Any(n=>n.Contains("default")),"Normal review changed");
        var restoring=Make(false,true,"restoring");
        restoring.ShowProfile(item,CancellationToken.None).GetAwaiter().GetResult();
        Check(!restoring.detailActions[0].IsEnabled && restoring.detailActions[1].IsEnabled,"Restoring apply enabled");
        var cancelled=Make(true,true,"prepared");
        using(var c=new CancellationTokenSource()){
            c.Cancel();
            cancelled.ShowProfile(item,c.Token).GetAwaiter().GetResult();
        }
        Check(cancelled.notes.Count==0 && cancelled.detailActions.Count==0 && cancelled.status=="","Cancelled preview published");
    }
}
"@
Add-Type -TypeDefinition $source -CompilerOptions @('/langversion:5','/warnaserror+')
[OptimizationFixture]::Run()
[ProfileDetailFixture]::Run()
Write-Output 'PASS: existing detail owners, filters, subviews, overlapping profile lists, cancellation, and partial list failure. No diagnostics or changes.'
