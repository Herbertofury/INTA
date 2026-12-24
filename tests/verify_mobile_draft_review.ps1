# Exercise the review callback only. Inert picker, deferred labels and display
# controls stand in for the chosen file, parser and WPF modal window.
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
$body=Get-Part 'MobileHandoff.cs' 'internal sealed partial class Workspace' 'private void ExportMobileSnapshot()'
$body=$body.Substring($body.IndexOf('{')+1)
$cancel=Get-Part 'Workspace.cs' 'private static void Cancel(ref CancellationTokenSource' 'private void ResetDetail()'
$code=@"
using System;
using System.Threading;
using System.Collections.Generic;
using System.Threading.Tasks;
public sealed class DraftProof {
    sealed class Row { public string Kind="Step",Label; }
    static class MobileDraftReader {
        public static List<Row> ReadFile(string path){throw new InvalidOperationException("No parser or file access");}
    }
    static class Task {
        public static readonly List<TaskCompletionSource<List<Row>>> Pending=new List<TaskCompletionSource<List<Row>>>();
        public static System.Threading.Tasks.Task<List<Row>> Run(Func<List<Row>> read,CancellationToken token=default(CancellationToken)){
            var item=new TaskCompletionSource<List<Row>>(); Pending.Add(item); return item.Task;
        }
    }
    static readonly List<string> Seen=new List<string>();
    static bool choose=true;
    static Action inPicker, inReview;
    sealed class OpenFileDialog {
        public string Title,Filter,FileName="label";
        public bool CheckFileExists,Multiselect;
        public bool ShowDialog(Window unused){if(inPicker!=null)inPicker();return choose;}
    }
    class Brush {}
    class Thickness {public Thickness(params int[] dims){}}
    enum WindowStartupLocation { CenterOwner }
    enum TextWrapping { Wrap }
    class StackPanel { public Thickness Margin; public List<object> Children=new List<object>(); }
    class TextBlock {public string Text; public TextWrapping TextWrapping; public Thickness Margin,Padding; public int MaxWidth;}
    class Button {
        public string Content;
        public bool IsCancel;
        public Thickness Margin;
        public Action Click;
        public void Focus(){}
    }
    class ListBox {
        public int MaxHeight;
        public Brush Background,Foreground;
        public List<TextBlock> Items=new List<TextBlock>();
    }
    static class AutomationProperties { public static void SetName(ListBox list,string label){} }
    class Window {
        public Window Owner;
        public string Title;
        public Brush Background,Foreground;
        public int Width,Height;
        public WindowStartupLocation WindowStartupLocation;
        public StackPanel Content;
        public Action ContentRendered;
        public bool DialogResult;
        public Brush FindResource(string key){return new Brush();}
        public void ShowDialog(){
            ContentRendered();
            var list=(ListBox)Content.Children[2];
            foreach(var entry in list.Items)Seen.Add(entry.Text);
            if(inReview!=null)inReview();
        }
    }
    readonly Window window=new Window();
    CancellationTokenSource pageRequest=new CancellationTokenSource(), detailRequest=new CancellationTokenSource();
    readonly CancellationTokenSource lifetime=new CancellationTokenSource();
    readonly TextBlock status=new TextBlock();
    int statusChanges;
    void Status(string text){++statusChanges;status.Text=text;}
    $cancel
    $body
    static void Answer(int index,string label,bool fail=false){
        if(fail)Task.Pending[index].SetException(new FormatException("inert"));
        else Task.Pending[index].SetResult(new List<Row>{new Row{Label=label}});
    }
    static DraftProof Start(){
        Task.Pending.Clear(); Seen.Clear(); choose=true; inPicker=null; inReview=null;
        var x=new DraftProof(); x.ReviewPhoneRepairDraft();return x;
    }
    static void Check(bool ok,string reason){if(!ok)throw new InvalidOperationException(reason);}
    void ChangeView(bool page){
        Cancel(ref detailRequest);detailRequest=new CancellationTokenSource();
        if(page){Cancel(ref pageRequest);pageRequest=new CancellationTokenSource();}
        Status("new view");
    }
    public static void Run(){
        foreach(var target in new[]{"newer","newer-failed","page","selection","close","cancel","picker"}){
            foreach(var failure in new[]{false,true}){
                var x=Start();
                if(target=="newer"||target=="newer-failed"){
                    x.ReviewPhoneRepairDraft();Answer(1,"B",target=="newer-failed");
                }
                if(target=="page"||target=="selection")x.ChangeView(target=="page");
                if(target=="close"){Cancel(ref x.pageRequest);Cancel(ref x.detailRequest);x.lifetime.Cancel();x.Status("closed");}
                if(target=="cancel"||target=="picker"){
                    var owner=x.detailRequest;
                    choose=false;
                    if(target=="picker")inPicker=delegate{Answer(0,"A",failure);};
                    x.ReviewPhoneRepairDraft();
                    Check(owner==x.detailRequest && !owner.IsCancellationRequested && Task.Pending.Count==1,
                        "Cancelled picker disturbed current view or started another read");
                    Check(!x.status.Text.StartsWith("Reading"),"Cancelled review left a pending status");
                }
                string before=x.status.Text; int changes=x.statusChanges;
                if(target!="picker")Answer(0,"A",failure);
                Check(x.statusChanges==changes && x.status.Text==before,"Late read overwrote "+target);
                Check(Seen.Count==(target=="newer"?1:0),"Late review appeared after "+target);
                if(target=="newer")Check(Seen[0].EndsWith("B"),"Wrong label");
                if(target=="newer-failed")Check(before.StartsWith("Draft not opened."),"Active failure hidden");
            }
        }
        var rapid=Start();rapid.ReviewPhoneRepairDraft();rapid.ReviewPhoneRepairDraft();
        Answer(2,"A"); int shown=rapid.statusChanges; Answer(0,"A");Answer(1,"B",true);
        Check(Seen.Count==1 && Seen[0].EndsWith("A") && rapid.statusChanges==shown,"Earlier identical picker won");
        var proof=Start();Answer(0,"A",true);
        Check(Seen.Count==0 && proof.status.Text.StartsWith("Draft not opened."),"Failure not visible");
        proof.ReviewPhoneRepairDraft();
        Task.Pending[1].SetResult(new List<Row>{new Row{Label="one"},new Row{Label="two"}});
        Check(Seen.Count==2 && Seen[0].StartsWith("1.") && Seen[0].EndsWith("one")
            && Seen[1].StartsWith("2.") && Seen[1].EndsWith("two"),"Retry or row order broken");
        string valid=proof.status.Text;
        choose=false;proof.ReviewPhoneRepairDraft();
        Check(proof.status.Text==valid && Task.Pending.Count==2,"Cancel lost the valid review");
        var open=Start();
        inPicker=delegate{open.ChangeView(true);};
        open.ReviewPhoneRepairDraft();Answer(0,"A");
        Check(Task.Pending.Count==1 && Seen.Count==0 && open.status.Text=="new view","Stale picker started a read");
        var modal=Start();inReview=delegate{modal.ChangeView(false);};Answer(0,"A");
        Check(Seen.Count==1 && modal.status.Text=="new view","Modal return overwrote newer view");
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions @('/langversion:5','/warnaserror+')
[DraftProof]::Run()
Write-Output 'PASS: superseded and cancelled pickers, view changes, errors, close, active retry and display order. Inert labels only.'
