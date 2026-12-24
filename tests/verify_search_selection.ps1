# Run with pwsh -NoProfile -File tests/verify_search_selection.ps1.
# Compile the real Desktop event handlers and read-only catalog selection path.
# The core, timer and controls are fakes; no actual tool or action is dispatched.
$ErrorActionPreference='Stop'
$root=Join-Path $PSScriptRoot '../native/workbench/desktop'
function Get-Part([string]$file,[string]$from,[string]$to) {
    $s=[IO.File]::ReadAllText((Join-Path $root $file))
    $a=$s.IndexOf($from,[StringComparison]::Ordinal)
    if($a -lt 0){throw "Missing anchor: $from"}
    $b=$s.IndexOf($to,$a,[StringComparison]::Ordinal)
    if($b -le $a){throw "Missing anchor: $to"}
    $s.Substring($a,$b-$a)
}
$tick=Get-Part 'Workspace.cs' 'debounce.Tick += delegate {' 'BindNavigation(false);'
$nav=Get-Part 'Workspace.cs' 'navigation.SelectionChanged += delegate {' 'entries.SelectionChanged += delegate {'
$clear=Get-Part 'Workspace.cs' 'Find<Button>("Clear").Click += delegate {' 'Find<Button>("Theme")'
$escape=Get-Part 'Workspace.cs' 'if (e.Key == Key.Escape && search.IsKeyboardFocusWithin)' '};'
$listener=Get-Part 'Workspace.cs' 'search.TextChanged += delegate {' 'ConfigureMaintenanceSearch();'
$refresh=Get-Part 'Workspace.cs' 'private async void RefreshPage()' 'private static string Label('
$set=Get-Part 'Workspace.cs' 'private static void Cancel(ref CancellationTokenSource' 'private void Split('
$open=Get-Part 'Workspace.cs' 'private void OpenRecord(' 'private async void LocatePackage('
$catalog=Get-Part 'Workspace.cs' 'private bool IsCatalog' 'private void Status('
$json=Get-Part 'CoreClient.cs' 'internal static Dictionary<string, object> Object(' 'internal sealed class CoreClient'
$code=@"
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
internal static class Json {
$json
public sealed class SearchProof {
    sealed class Box {
        public int Detaches;
        List<Entry> items;
        public List<Entry> ItemsSource { get{return items;} set{if(value==null)Detaches++;items=value;} }
        public List<string> Children=new List<string>();
        public Action TextChanged,SelectionChanged;
        public string Text="";
        public bool IsKeyboardFocusWithin;
        public void Focus(){IsKeyboardFocusWithin=true;}
        object selected;
        public object SelectedItem { get{return items==null?selected:SelectedIndex<0?null:items[SelectedIndex];} set{selected=value;} }
        public int SelectedIndex;
        public void Clear(){if(Text.Length!=0){Text="";TextChanged();}}
        public void ScrollIntoView(Entry row){}
    }
    sealed class Entry { public string Id,Kind,Title,Subtitle; public object Owner,Data; }
    sealed class ScrollViewer { public void ScrollToHome(){} }
    enum Key { Escape }
    sealed class KeyEvent { public Key Key; public bool Handled; }
    sealed class Button { public Action Click; }
    sealed class Delay {
        public Action Tick;
        public int Starts;
        public bool IsEnabled;
        public void Stop(){IsEnabled=false;}
        public void Start(){Starts++;IsEnabled=true;}
    }
    sealed class Source {
        public readonly List<TaskCompletionSource<object>> Reads=new List<TaskCompletionSource<object>>();
        public readonly List<string> Queries=new List<string>();
        public TaskCompletionSource<object> Deferred;
        public Task<object> Read(string[] args,CancellationToken token){
            if(args[0]=="record")return Deferred!=null?Deferred.Task:Task.FromResult<object>(new Dictionary<string,object>());
            if(args[0]!="catalog")throw new InvalidOperationException("Unexpected request");
            Queries.Add(args.Length>1?args[1]:"");
            var data=new TaskCompletionSource<object>(); Reads.Add(data);return data.Task;
        }
        public void Answer(int n,string id){
            Reads[n].SetResult(new[]{new Dictionary<string,object>{{"id",id},{"title",id},{"kind","tool"}}});
        }
    }
    readonly Button clear=new Button();
    readonly Source core=new Source();
    readonly Delay debounce=new Delay();
    readonly Box entries=new Box(), search=new Box(), heading=new Box(), navigation=new Box(),
        detail=new Box(), detailActions=new Box(), count=new Box(), pageActions=new Box();
    readonly string[] Sections={"Directory","Tools","Playbooks","Methods","Diagnostics"};
    string section="Directory",pendingRecord,pendingToolAction,status;
    bool initializing,startupRouteChosen,maintenanceSelectionChanged;
    CancellationTokenSource pageRequest,detailRequest;
    List<Entry> listing;
    T Find<T>(string key) where T:class,new(){return key=="Clear"?clear as T:new T();}
    string Label(string key){return key;}
    object MaintenanceIdentityFor(string key){return null;}
    void ClearMaintenanceFilters(){throw new InvalidOperationException("Not the global search");}
    void SetMaintenanceSearch(object id){}
    void Split(bool value){}
    Task LoadMaintenancePage(object id,CancellationToken token){throw new InvalidOperationException("unexpected route");}
    Task LoadOperationPage(CancellationToken token){pageActions.Children.Add(section);return Task.FromResult(0);}
    void Status(string value){status=value;}
    void Message(string title,string body){ResetDetail();detail.Children.Add(title);}
    Action retry;
    void Action(Box panel,string title,Action click){panel.Children.Add(title);if(title=="Retry")retry=click;}
    void RememberMaintenanceSelection(Entry row){}
    Task ShowOperation(Entry row,CancellationToken token){throw new InvalidOperationException("Unexpected noncatalog detail");}
    void RenderRecord(Entry row,Dictionary<string,object> data){Message(row.Id,"");}
    Task ShowToolActions(Entry row,string op,CancellationToken token){
        detailActions.Children.Add(op??("Review "+row.Id));return Task.FromResult(0);
    }
    SearchProof(){
        $tick
        $nav
        $listener
        $clear
    }
    void Edit(string text){if(search.Text!=text){search.Text=text;search.TextChanged();}}
    void Tick(){if(debounce.IsEnabled)debounce.Tick();}
    void Escape(){
        var e=new KeyEvent{Key=Key.Escape};
        $escape
        Check(e.Handled,"Escape did not reach search");
    }
    void Navigate(string page){navigation.SelectedItem=page;navigation.SelectionChanged();}
    $catalog
    $set
    $refresh
    $open
    static void Check(bool condition,string description){
        if(!condition)throw new InvalidOperationException(description);
    }
    void Pending(string query){
        Check(search.Text==query && debounce.IsEnabled && !initializing && count.Text==""
            && status.StartsWith("Searching") && pageRequest==null && detailRequest==null,"Not pending: "+query);
        Check(listing==null && entries.ItemsSource==null && detail.Children.Count==0
            && detailActions.Children.Count==0 && pageActions.Children.Count==0,"Stale results: "+query);
    }
    void Selected(string id,string label){
        Check(Current!=null && Current.Id==id && detail.Children.Single()==id
            && detailActions.Children.Single()==label && !debounce.IsEnabled && count.Text=="1 entry","Wrong selection: "+id);
    }
    public static string Run(){
        var x=new SearchProof();
        x.OpenRecord("Tools","A","review A");x.core.Answer(0,"A");x.Selected("A","review A");
        var page=x.pageRequest.Token;var detail=x.detailRequest.Token;
        x.search.Focus();x.Edit("B");x.Pending("B");
        Check(page.IsCancellationRequested && detail.IsCancellationRequested && x.search.IsKeyboardFocusWithin,"Scope / focus lost");
        int detached=x.entries.Detaches;
        x.Edit("BC");x.Pending("BC");
        Check(x.debounce.Starts==2 && x.entries.Detaches==detached && x.core.Reads.Count==1,"Repeated reset / early read");
        x.Tick();x.Tick();
        Check(x.core.Reads.Count==2 && x.core.Queries[1]=="BC" && x.section=="Tools","Burst read");
        x.Edit("C");x.Pending("C");x.Tick();x.core.Answer(2,"C");x.core.Answer(1,"BC");x.Selected("C","Review C");
        x.Edit("C");x.Tick();x.Selected("C","Review C");
        x.Edit("D");x.Tick();x.Edit("C");x.core.Reads[3].SetException(new IOException("late"));x.Pending("C");
        x.core.Deferred=new TaskCompletionSource<object>();x.Tick();x.core.Answer(4,"C");
        var late=x.detailRequest.Token;
        x.Edit("E");x.core.Deferred.SetResult(new Dictionary<string,object>());x.core.Deferred=null;
        Check(late.IsCancellationRequested,"Late detail not canceled");x.Pending("E");
        x.search.IsKeyboardFocusWithin=false;x.clear.Click();x.Pending("");x.Tick();x.core.Answer(5,"all");
        Check(x.core.Queries[5]=="" && x.search.IsKeyboardFocusWithin && x.startupRouteChosen,"Clear did not restore full query");
        x.Selected("all","Review all");
        x.Edit("none");x.Tick();x.core.Reads[6].SetResult(new object[0]);
        Check(x.Current==null && x.detail.Children.Single()=="No matching records" && x.detailActions.Children.Count==0,"Empty");
        x.Edit("error");x.Pending("error");x.Tick();x.core.Reads[7].SetException(new IOException("active"));
        Check(x.detailActions.Children.Single()=="Retry","Missing retry");
        x.retry();x.core.Answer(8,"recovered");x.Selected("recovered","Review recovered");
        x.Escape();x.Pending("");x.Edit("away");x.Pending("away");x.Navigate("Diagnostics");x.Tick();
        Check(x.maintenanceSelectionChanged && x.pageActions.Children.Single()=="Diagnostics" && x.core.Reads.Count==9,"Navigation");
        x.Edit("delta");x.Pending("delta");
        Check(x.section=="Directory" && x.heading.Text=="Technician directory","Previous page leaked");
        x.OpenRecord("Tools","B","review B");x.Tick();x.core.Answer(9,"B");x.Selected("B","review B");
        Check(x.core.Reads.Count==10 && x.search.Text=="","Explicit record replaced by pending read");
        return "PASS: immediate invalidation, one read per burst, reverse success/failure, late detail, clear / Escape, empty, retry, navigation, explicit record";
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions @('/langversion:5','/warnaserror+')
[SearchProof]::Run()
