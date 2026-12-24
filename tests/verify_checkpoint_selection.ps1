# Synthetic deferred lists and button labels only. No real core or operation
# implementation is compiled, and no Resume callback is invoked.
$ErrorActionPreference='Stop'
$desktop=Join-Path $PSScriptRoot '../native/workbench/desktop'
function Get-Part([string]$file,[string]$begin,[string]$end) {
    $text=[IO.File]::ReadAllText((Join-Path $desktop $file)).Replace("`r","")
    $i=$text.IndexOf($begin,[StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing anchor: $begin" }
    $j=$text.IndexOf($end,$i,[StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing anchor: $end" }
    $text.Substring($i,$j-$i)
}
$load=Get-Part 'Operations.cs' 'if (section == "Scenarios")' 'if (section == "Managed toolbox")'
$saved=Get-Part 'Operations.cs' 'private async void ShowCheckpoints()' "`n    }`n}"
$rows=Get-Part 'Workspace.cs' 'private void SetRows(' 'private Entry Current'
$cancel=Get-Part 'Workspace.cs' 'private static void Cancel(ref CancellationTokenSource' 'private void ResetDetail()'
$json=Get-Part 'CoreClient.cs' 'internal static Dictionary<string, object> Object(' 'internal sealed class CoreClient'
$source=@"
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
namespace System.Windows.Controls { public sealed class WrapPanel {} }
internal static class Json {
$json
public sealed class CheckpointFixture {
    sealed class Entry { public string Kind, Id, Title, Subtitle; public object Owner; public Dictionary<string, object> Data; }
    sealed class Box {
        public List<Entry> ItemsSource;
        public int SelectedIndex;
        public string Text;
        public List<object> Children=new List<object>();
        public void ScrollIntoView(Entry row){}
    }
    sealed class Button {
        public bool IsEnabled=true;
        public Action Click;
    }
    sealed class Lists {
        public TaskCompletionSource<object> Library=new TaskCompletionSource<object>();
        public List<TaskCompletionSource<object>> History=new List<TaskCompletionSource<object>>();
        public Task<object> Read(string[] args,CancellationToken token) {
            if(args.SequenceEqual(new[]{"scenario","list"}))return Library.Task;
            if(!args.SequenceEqual(new[]{"scenario","checkpoints"}))throw new InvalidOperationException("Lists only");
            var task=new TaskCompletionSource<object>();History.Add(task);return task.Task;
        }
    }
    readonly Lists core=new Lists();
    readonly Box entries=new Box(), count=new Box(), pageActions=new Box(), detail=new Box(), detailActions=new Box();
    readonly List<string> labels=new List<string>();
    readonly List<string> messages=new List<string>();
    readonly string section="Scenarios";
    bool initializing;
    string pendingRecord,pendingToolAction,heading,status;
    List<Entry> listing;
    CancellationTokenSource detailRequest;
    Button saved;
    Button Action(object panel,string title,Action callback){
        if(panel==pageActions){
            if(title!="Saved checkpoints") throw new InvalidOperationException("Unexpected page action");
            return saved=new Button{Click=callback};
        }
        labels.Add(title);
        return new Button();
    }
    void History(){if(saved!=null && saved.IsEnabled)saved.Click();}
    void Title(string text){heading=text;}
    void Note(string text){messages.Add(text);}
    void Status(string text){status=text;}
    void Field(string label,object data){}
    void Paragraph(string text,string colour,int size,bool strong){messages.Add(text);}
    void ResetDetail(){labels.Clear();messages.Clear();detail.Children.Clear();}
    void Message(string title,string body){ResetDetail();Title(title);Note(body);}
    void AddBack(){}
    void RefreshPage(){throw new InvalidOperationException("No page navigation");}
    void RunOperation(string title,string[] command,bool write){throw new InvalidOperationException("No operations");}
    void ShowSelection(string operation){
        if(initializing)throw new InvalidOperationException("List not ready");
        Cancel(ref detailRequest);
        Message("Preview","Label only");
    }
    $cancel
    $rows
    $saved
    async Task Load(CancellationToken token) {
        $load
    }
    static Dictionary<string,object> Scenario(){
        return new Dictionary<string,object>{{"id","fixture"},{"title","First"},{"stages",new[]{"A","B"}}};
    }
    static Dictionary<string,object> Record(string id="fixture",string a="complete",string b="skipped"){
        var progress=new Dictionary<string,object>();
        if(a!=null)progress["A"]=a;
        if(b!=null)progress["B"]=b;
        return new Dictionary<string,object>{{"runId","11111111-1111-4111-b111-111111111111"},{"scenario",id},{"stages",progress},{"planMatches",true}};
    }
    static void Check(bool ok,string message){if(!ok)throw new InvalidOperationException(message);}
    void Render(params object[] records){
        History();
        core.History.Last().SetResult(records);
        Check(heading=="Saved checkpoints" && status==records.Length+" saved checkpoints.","History view missing");
    }
    void AssertReadOnly(Dictionary<string,object> record){
        Render(record);
        Check(!labels.Any() && messages.Any(line=>line.Contains("Read-only")),"Invalid saved plan did not stay read-only");
    }
    public static void Run(){
        var x=new CheckpointFixture();
        var load=x.Load(CancellationToken.None);
        x.History();
        Check(x.saved!=null && !x.saved.IsEnabled && x.core.History.Count==0,"History race during library load");
        x.core.Library.SetResult(new[]{Scenario()}); load.GetAwaiter().GetResult();
        Check(x.saved.IsEnabled && x.heading=="Preview","Preview or history control missing");
        x.Render(Record(),Record("fixture","skipped","complete"),Record("fixture","skipped","skipped"));
        Check(!x.labels.Any() && x.messages.Count==3,"Completed history lost or actionable");
        x.Render(Record("fixture","failed"),Record("fixture","complete",null),Record("fixture",null,null));
        Check(x.labels.SequenceEqual(Enumerable.Repeat("Resume fixture",3)),"Mapped unfinished progress not offered");
        x.AssertReadOnly(Record("retired","failed"));
        x.AssertReadOnly(Record("fixture","unexpected"));
        foreach(var flag in new object[]{false,null,"true"}) {
            var old=Record("fixture","failed");
            if(flag==null)old.Remove("planMatches"); else old["planMatches"]=flag;
            x.AssertReadOnly(old);
        }
        var malformed=Record("fixture","failed"); malformed["runId"]="invalid"; x.AssertReadOnly(malformed);
        malformed=Record("fixture","failed"); malformed["stages"]=null; x.AssertReadOnly(malformed);
        malformed=Record("fixture","failed"); malformed["stages"]=new Dictionary<string,object>{{"retired","failed"}};
        x.AssertReadOnly(malformed);
        foreach(string target in new[]{"select","closed","newer","error"}){
            foreach(bool fail in new[]{false,true}) {
                x.History(); var pending=x.core.History.Last();
                if(target=="select")x.ShowSelection(null);
                else if(target=="closed")Cancel(ref x.detailRequest);
                else if(target=="newer")x.Render(Record());
                else {
                    x.History(); x.core.History.Last().SetException(new IOException("unavailable"));
                    Check(x.heading=="Unable to read checkpoints","Current error lost");
                }
                string view=x.heading, state=x.status;
                if(fail)pending.SetException(new IOException("late"));
                else pending.SetResult(new[]{Record("fixture","failed")});
                Check(x.heading==view && x.status==state && x.labels.Count==0,"Obsolete history escaped: "+target);
            }
        }
        foreach(bool fail in new[]{false,true}){
            var y=new CheckpointFixture();
            var request=y.Load(CancellationToken.None);
            if(fail)y.core.Library.SetException(new IOException("no list"));
            else y.core.Library.SetResult(new object[0]);
            try{request.GetAwaiter().GetResult();}catch(IOException){if(!fail)throw;}
            Check(request.IsFaulted==fail && y.saved.IsEnabled,"Unavailable library hid history or lost its error");
            y.Render(Record("fixture","failed"));
            Check(y.labels.Single()=="Reload scenarios" && y.messages.Any(line=>line.Contains("Read-only")),
                "History must remain readable without assuming the plan is current");
        }
        var z=new CheckpointFixture();
        using(var page=new CancellationTokenSource()){
            var pending=z.Load(page.Token);
            page.Cancel(); z.core.Library.SetResult(new[]{Scenario()}); pending.GetAwaiter().GetResult();
            z.History();
            Check(!z.saved.IsEnabled && z.core.History.Count==0 && z.heading==null,"Cancelled page repainted");
        }
    }
}
"@
Add-Type -TypeDefinition $source -CompilerOptions @('/langversion:5','/warnaserror+')
[CheckpointFixture]::Run()
Write-Output 'PASS: pending, failed, empty and cancelled library; mapped and read-only history; reverse results and errors. Labels only, no operations.'
