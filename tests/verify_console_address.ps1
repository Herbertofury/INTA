# Compile only the validation and field callbacks. All inputs are literal
# samples and paste events are fake. No window, clipboard or network is used.
$ErrorActionPreference='Stop'
$src=[IO.File]::ReadAllText((Join-Path $PSScriptRoot '../native/workbench/desktop/ToolActions.cs'))
function Get-Part([string]$begin,[string]$end) {
    $i=$src.IndexOf($begin,[StringComparison]::Ordinal)
    if ($i -lt 0) { throw "Missing anchor: $begin" }
    $j=$src.IndexOf($end,$i,[StringComparison]::Ordinal)
    if ($j -le $i) { throw "Missing anchor: $end" }
    $src.Substring($i,$j-$i)
}
$validator=Get-Part 'private const int ConsoleAddressLimit' 'private string ChooseConsoleUrl('
$events=Get-Part 'string selected = null;' 'buttons.Children.Add(cancel);'
$code=@"
using System;
using System.Linq;
using System.Text.RegularExpressions;
public static class AddressReview {
    $validator
    sealed class Control {
        public string Text="";
        public bool IsEnabled, DialogResult;
        public int SelectionStart, SelectionLength;
        public Action Click, TextChanged;
        public Action<object,DataObjectPastingEventArgs> Paste;
    }
    static class DataFormats { public const string Text="Text", UnicodeText="UnicodeText"; }
    static class DataObject {
        public static void AddPastingHandler(Control field,Action<object,DataObjectPastingEventArgs> handler){field.Paste=handler;}
    }
    sealed class DataObjectPastingEventArgs {
        public bool Cancelled;
        public string FormatToApply, Value;
        public DataObjectPastingEventArgs DataObject { get{return this;} }
        public void CancelCommand(){Cancelled=true;}
        public object GetData(string format){
            if(format!=DataFormats.UnicodeText && format!=DataFormats.Text)throw new InvalidOperationException("Nontext opened");
            return Value;
        }
    }
    static void Check(bool ok,string reason){if(!ok)throw new InvalidOperationException(reason);}
    public static string Review(string text,string paste=null,int start=0,int length=0,string format=DataFormats.UnicodeText,
                                bool refuse=false,string changed=null){
        var field=new Control(); var hint=new Control{Text="guidance"}; var review=new Control(); var dialog=new Control();
        $events
        field.Text=text; field.TextChanged();
        if(paste!=null){
            field.SelectionStart=start;field.SelectionLength=length;
            var args=new DataObjectPastingEventArgs{FormatToApply=format,Value=paste};
            field.Paste(field,args);
            Check(args.Cancelled==refuse,"Wrong paste disposition");
            if(refuse){
                Check(field.Text==text && !review.IsEnabled && hint.Text!="guidance","Refusal left a live or changed destination");
                Check(field.SelectionStart==start && field.SelectionLength==length,"Refusal moved the selection");
            } else {
                string candidate=field.Text.Remove(start,length).Insert(start,paste);
                Check(candidate.Length<=ConsoleAddressLimit,"Would clip pasted text");
                field.Text=candidate; field.TextChanged();
            }
        }
        if(changed!=null)field.Text=changed;
        review.Click();
        return dialog.DialogResult ? selected : null;
    }
    public static void Run(){
        const string home="https://desk.invalid/";
        string full=home.PadRight(2048,'x');
        string utf8=full.Substring(0,2045)+"\u754c";
        string host=String.Join(".",Enumerable.Repeat(new string('a',63),3))+"."+new string('b',53)+".invalid";
        Check(host.Length==253 && Review("https://"+host)=="https://"+host,"Maximum DNS host lost");
        Check(Review("https://"+host.Insert(192,"b"))==null,"Oversized DNS host accepted");
        foreach(var ok in new[]{home,"https://ADMIN.desk.invalid:8443/help","https://desk.invalid:1/",
            "https://desk.invalid:65535/",home+"D\u00e9mo",utf8,full,full.Substring(0,2047),
            "https://"+new string('a',63)+".invalid/"}){
            Check(Review(ok)==ok && Review("",ok)==ok,"Valid address changed");
        }
        foreach(var bad in new[]{"", "http://desk.invalid/", "https://desk.invalid:0/", "https://desk.invalid:65536/",
            "https://desk_box.invalid/","https://-desk.invalid/","https://desk.invalid./","https://desk.invalid:/",
            "https://"+new string('a',64)+".invalid/", "https://M\u00fcnchen.invalid/"," "+home,home+" ",
            home+"?view",home+"#part",home+"%20",home+"\\",home+"bad\nline",home+"\ud800",full+"x",utf8+"x"}){
            Check(Review(bad)==null && Review(home,changed:bad)==null,"Invalid address reached review");
        }
        foreach(var paste in new[]{full+"x",utf8+"x",full+"?view",full+"\ud83c\udf10",
            full.Substring(0,2047)+"\ud83c\udf10",home+"\r\nnext",home+"\n",home+"\t",home+"\u2028"}){
            Check(Review(home,paste,0,home.Length,refuse:true)==null,"Rejected paste used the old address");
        }
        Check(Review(full,"y",2047,1,DataFormats.Text)==full.Substring(0,2047)+"y","Full-length edit failed");
        Check(Review(full,"yy",2047,1,refuse:true)==null,"Selection overflow accepted");
        Check(Review(utf8,"ab",2045,1)==full.Substring(0,2045)+"ab","Byte budget ignored selection");
        Check(Review(home,"service",8,4)=="https://service.invalid/","Host replacement changed");
        Check(Review(home,"desk",8,4)==home,"Identical paste changed the address");
        Check(Review(home,home,0,home.Length,"Other",true)==null,"Nontext paste accepted");
    }
}
"@
Add-Type -TypeDefinition $code -CompilerOptions @('/langversion:5','/warnaserror+')
[AddressReview]::Run()
Write-Output 'PASS: exact console review, raw host and port, UTF-8 budget, paste replacement/refusal and final recheck. No clipboard or network.'
