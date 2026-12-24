# pwsh -NoProfile -File tests/verify_program_refresh.ps1
# Compile the view against fake virtual cells and a deferred in-memory provider.
# Only the two record definitions come from the provider; its Windows API code is never loaded.
$ErrorActionPreference='Stop'
$root=Join-Path $PSScriptRoot '..'
$view=[IO.File]::ReadAllText((Join-Path $root 'desktop/INTA.Desktop/ProgramsWindow.cs'))
$types=[IO.File]::ReadAllText((Join-Path $root 'agent/INTA.LocalAgent/WindowsPrograms.cs'))
function Part([string]$s,[string]$from,[string]$to) {
    $a=$s.IndexOf($from,[StringComparison]::Ordinal)
    if($a -lt 0){throw "Missing anchor: $from"}
    $b=$s.IndexOf($to,$a,[StringComparison]::Ordinal)
    if($b -le $a){throw "Missing anchor: $to"}
    $s.Substring($a,$b-$a)
}
$records=Part $types 'internal sealed record ProgramRow' 'internal static class WindowsPrograms'
$state=Part $view 'private ProgramRow[]' 'internal ProgramsWindow()'
$events=Part $view '_list.CellValueNeeded +=' '_read.Click +='
$methods=$view.Substring($view.IndexOf('private async Task Read()',[StringComparison]::Ordinal)).TrimEnd()
$methods=$methods.Substring(0,$methods.Length-1)
$code=@"
#nullable enable
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
$records
internal static class WindowsPrograms {
    public static TaskCompletionSource<ProgramSnapshot> Next=new();
    internal static ProgramSnapshot Read()=>Next.Task.WaitAsync(TimeSpan.FromSeconds(5)).GetAwaiter().GetResult();
}
public sealed class ProgramRefreshProof {
    enum SortOrder { None,Ascending,Descending }
    sealed class DataGridViewColumn(int index) {
        public int Index=>index;
        public DataGridViewColumn HeaderCell=>this;
        public SortOrder SortGlyphDirection { get; set; }
    }
    sealed class Cell(int row,int col) {
        public int ColumnIndex=>col;
        public int RowIndex=>row;
        public object? Value {get;set;}
    }
    sealed class Control {
        public string Text="",AccessibleName="";
        public bool Enabled=true;
        public int RowCount;
        public Action<object,Cell> CellValueNeeded=(_,_)=>{},ColumnHeaderMouseClick=(_,_)=>{};
        public Action<object,EventArgs> TextChanged=(_,_)=>{},Click=(_,_)=>{};
        public DataGridViewColumn[] Columns=Enumerable.Range(0,4).Select(i=>new DataGridViewColumn(i)).ToArray();
        public void Invalidate(){}
    }
    bool Disposing {get;set;}
    bool IsDisposed {get;set;}
    readonly Control _query=new(),_read=new(),_status=new(),_list=new();
    static readonly string[] SortNames=["Program","Version","Publisher","Registration scope"];
    readonly Control[] _sortButtons=SortNames.Select(name=>new Control{Text=name,AccessibleName="Sort by "+name}).ToArray();
    $state
    ProgramRefreshProof(){
        $events
    }
    $methods
    string? Value(int row,int col){var e=new Cell(row,col);_list.CellValueNeeded(this,e);return e.Value as string;}
    void Query(string text){_query.Text=text;_query.TextChanged(this,EventArgs.Empty);}
    Task Begin(){WindowsPrograms.Next=new();return Read();}
    static ProgramSnapshot Rows(bool capped=false,int errors=0)=>new([
        new("Alpha","2","Shared","Machine"),
        new("Alpha","1","Other","Current"),
        new("Beta","3","Shared","Machine")],1,errors,capped);
    static void Check(bool ok,string why){if(!ok)throw new InvalidOperationException(why);}
    void CheckStatus(string text){
        Check(_status.AccessibleName==_status.Text && _status.Text.Contains(text),"Wrong status: "+text);
    }
    void CheckUnavailable(string state,bool canRetry){
        CheckStatus(state);
        Check(_list.RowCount==0 && Value(0,0)==null && Value(1,1)==null && !_status.Text.Contains(" of ")
            && !_status.Text.Contains("private") && _read.Enabled==canRetry,"Unavailable inventory exposed data or counts");
    }
    void Sort(int column)=>_list.ColumnHeaderMouseClick(this,new Cell(-1,column));
    public static async Task<string> Run(){
        var x=new ProgramRefreshProof();
        var task=x.Begin();WindowsPrograms.Next.SetResult(Rows());await task;
        x.CheckStatus("Inventory complete");x.CheckStatus("Scan 1");x.CheckStatus("3 of 3");
        Check(x.Value(0,0)=="Alpha" && x.Value(1,0)=="Alpha" && x.Value(0,3)!=x.Value(1,3)
            && x.Value(-1,0)==null && x.Value(3,0)==null,"Duplicates / virtual-cell bounds");
        x._sortButtons[1].Click(x,EventArgs.Empty);
        Check(x.Value(0,1)=="1" && x.Value(2,1)=="3"
            && x._sortButtons[1].AccessibleName=="Sort by Version (ascending)"
            && x._list.Columns[1].SortGlyphDirection==SortOrder.Ascending,"Accessible ascending version sort");
        x.Sort(1);Check(x.Value(0,1)=="3" && x.Value(2,1)=="1"
            && x._sortButtons[1].AccessibleName=="Sort by Version (descending)"
            && x._list.Columns[1].SortGlyphDirection==SortOrder.Descending,"Shared header/button sort state");
        x._sortButtons[2].Click(x,EventArgs.Empty);
        Check(x.Value(0,2)=="Other" && x._sortButtons[1].AccessibleName=="Sort by Version"
            && x._list.Columns[1].SortGlyphDirection==SortOrder.None,"Changing columns clears previous indicator");
        x.Sort(1);x._sortButtons[1].Click(x,EventArgs.Empty);
        Check(x.Value(0,1)=="3" && x.Value(2,1)=="1","Mouse and accessible button alternate consistently");
        x.Query(" current ");x.CheckStatus("1 of 3");Check(x.Value(0,3)=="Current","Scope");
        x.Query("2");Check(x.Value(0,1)=="2","Version");
        x.Query("sHaReD");x.CheckStatus("2 of 3");Check(x.Value(0,2)=="Shared","Publisher");

        task=x.Begin();x.CheckUnavailable("Reading",false);x.Query("beta");x.CheckUnavailable("Reading",false);
        Check(x.Read().IsCompletedSuccessfully,"Double refresh started");
        WindowsPrograms.Next.SetException(new InvalidOperationException("private"));await task;
        x.CheckUnavailable("Refresh",true);x.Query("alpha");x.CheckUnavailable("Refresh",true);
        task=x.Begin();WindowsPrograms.Next.SetResult(Rows(true));await task;
        x.CheckStatus("Partial inventory");x.CheckStatus("limit reached");x.CheckStatus("0 unreadable");x.CheckStatus("Scan 2");
        Check(x._list.RowCount==2 && x.Value(0,1)=="2" && x.Value(1,1)=="1","Lost query or sort on retry");
        x.Query("");x.CheckStatus("3 of 3");Check(x.Value(0,0)=="Beta","Clear");

        task=x.Begin();WindowsPrograms.Next.SetResult(Rows(false,2));await task;
        x.CheckStatus("2 unreadable");x.CheckStatus("Partial inventory");
        Check(!x._status.Text.Contains("limit reached"),"Errors mistaken for a cap");
        task=x.Begin();WindowsPrograms.Next.SetResult(Rows(true,2));await task;
        x.CheckStatus("2 unreadable");x.CheckStatus("limit reached");x.CheckStatus("1 hidden");
        task=x.Begin();WindowsPrograms.Next.SetResult(new([],0,0,false));await task;
        x.CheckStatus("Inventory complete");x.CheckStatus("0 of 0");
        foreach(Exception error in new Exception[]{new IOException("private"),new UnauthorizedAccessException("private"),
            new System.Security.SecurityException("private"),new ArgumentException("private")}){
            task=x.Begin();WindowsPrograms.Next.SetException(error);await task;x.CheckUnavailable("Refresh",true);
        }
        task=x.Begin();WindowsPrograms.Next.SetResult(Rows());await task;x.CheckStatus("Scan 6");x.CheckStatus("3 of 3");
        task=x.Begin();x.Disposing=true;WindowsPrograms.Next.SetResult(Rows());await task;x.CheckUnavailable("Reading",false);
        var y=new ProgramRefreshProof();
        task=y.Begin();y.IsDisposed=true;WindowsPrograms.Next.SetException(new IOException("private"));await task;
        y.CheckUnavailable("Reading",false);
        return "PASS: virtual cells, duplicates, query, sort, pending, double refresh, failed read, retry, cap, errors, zero, privacy and close";
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions @('/langversion:latest','/warnaserror+')
[ProgramRefreshProof]::Run().GetAwaiter().GetResult()
