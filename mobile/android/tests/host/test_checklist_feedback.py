#!/usr/bin/env python3
"""Host contract for the checklist-save UI. No Android runtime, real jobs or storage.

Run: python3 -B mobile/android/tests/host/test_checklist_feedback.py --root .
A deliberately small adapter compiles the real JobActivity checkbox/save/render
routines and the real JobTimer against inert views, queues and injected I/O.
This does not model Android focus or screen-reader speech.
"""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

SOURCE = Path("mobile/android/src/com/inta/mobile")
_JAVA_TEXT = re.compile(r'''//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*' '''.rstrip())


def masked(source):
    """Keep offsets/line endings, ignore Java comments and quoted braces."""
    return _JAVA_TEXT.sub(lambda hit: re.sub(r"[^\n]", " ", hit[0]), source)


def members(source, signature, minimum=1, maximum=1):
    clean = masked(source)
    hits = list(re.finditer(signature, clean, re.MULTILINE))
    if not minimum <= len(hits) <= maximum:
        raise ValueError(f"Java member anchor changed: {signature!r}; found {len(hits)}")
    out = []
    for hit in hits:
        opening = hit.end() - 1
        if clean[opening] != "{":
            raise ValueError(f"Method anchor lacked opening brace: {hit[0]!r}")
        depth = 0
        for cursor in range(opening, len(clean)):
            depth += (clean[cursor] == "{") - (clean[cursor] == "}")
            if depth == 0:
                out.append(source[hit.start():cursor + 1] + "\n")
                break
        else:
            raise ValueError(f"Unclosed member at {hit[0]!r}")
    return out


def singleton(scope, pattern, detail):
    hits = list(re.finditer(pattern, masked(scope), re.MULTILINE))
    if len(hits) != 1:
        raise ValueError(f"{detail} anchor changed; expected 1, found {len(hits)}")
    return hits[0].start()


def exact_routines(src):
    on_create, = members(src, r"^    @Override protected void onCreate\(Bundle \w+\) \{")
    a = singleton(on_create, r"^        progress = label\(checklist,", "onCreate checklist progress")
    b = singleton(on_create, r"^        complete = button\(checklist,", "onCreate checklist end")
    if not a < b:
        raise ValueError("Checklist progress comes after the checklist end")
    return {
        "CHECKLIST": on_create[a:b].rstrip(),
        "WRITE": members(src, r"^    private static boolean write\(JobStore local, JobTimer value\) \{")[0],
        "SAVE": "\n".join(members(src, r"^    private void save\(JobTimer next(?:, boolean checklistChange)?\) \{",
                                  minimum=1, maximum=2)),
        "RENDER": members(src, r"^    private void render\(\) \{")[0],
        "LABEL": members(src, r"^    private TextView label\(LinearLayout parent, String text, int sp, int color, boolean bold\) \{")[0],
    }


def tool(name):
    java_home = os.environ.get("JAVA_HOME")
    pinned = Path(java_home) / "bin" / name if java_home else None
    return str(pinned) if pinned and pinned.is_file() else shutil.which(name)


def invoke(cmd, cwd, env, phase):
    run = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=25)
    if run.returncode != 0:
        raise ValueError(f"{phase} failed ({run.returncode})\n{run.stdout}{run.stderr}".rstrip())
    return run.stdout.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True, help="Workspace containing mobile/android/src")
    args = parser.parse_args()
    src = args.root.resolve() / SOURCE
    try:
        java = tool("java")
        javac = tool("javac")
        if not java:
            raise ValueError("A local JDK (java and compiler module or javac) is required")
        java_file = TEMPLATE
        routines = exact_routines((src / "JobActivity.java").read_text(encoding="utf-8"))
        for key, code in routines.items():
            anchor = f"@@{key}@@"
            if java_file.count(anchor) != 1:
                raise ValueError(f"test adapter has a missing/nonunique {key} slot")
            java_file = java_file.replace(anchor, code)
        with tempfile.TemporaryDirectory(prefix="inta-checklist-host-") as tmp:
            work = Path(tmp)
            for folder in ("home", "temp", "classes"):
                (work / folder).mkdir()
            (work / "InertChecklist.java").write_text(java_file, encoding="utf-8")
            (work / "JobTimer.java").write_bytes((src / "JobTimer.java").read_bytes())
            env = {
                "PATH": os.defpath, "HOME": str(work / "home"), "TMPDIR": str(work / "temp"),
                "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "TZ": "UTC",
            }
            vm_opts = ["-XX:-UsePerfData", "-XX:+UseSerialGC", "-Xmx128m",
                       "-Djava.io.tmpdir=" + env["TMPDIR"], "-Duser.home=" + env["HOME"]]
            if javac:
                compiler = [javac, "--release", "11", "-Xlint:all"]
            else:
                compiler = [java, *vm_opts, "-m", "jdk.compiler/com.sun.tools.javac.Main",
                            "-source", "11", "-target", "11", "-Xlint:all,-options"]
            invoke([*compiler, "-Werror", "-proc:none", "-encoding", "UTF-8", "-d", "classes",
                    "InertChecklist.java", "JobTimer.java"], work, env, "host compile")
            print(invoke([java, *vm_opts, "-cp", "classes", "com.inta.mobile.InertChecklist"],
                         work, env, "checklist failure/restore contract"))
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        print(f"FAIL checklist feedback: {error}", file=sys.stderr)
        return 1
    return 0


TEMPLATE = r'''package com.inta.mobile;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
public final class InertChecklist {
    static final int WHITE=0xfff5f7fa,MUTED=0xffa8b1c1,ACCENT=0xff9af4d8;
    static final String[] STEPS={"a","b","c","d","e","f"};
    static final String GENERIC="Job could not be read or saved. No time update confirmed.";
    static final String LOCAL="Could not save this checklist change. Previous selections are unchanged.";
    static class View {
        static final int VISIBLE=0,GONE=8,ACCESSIBILITY_LIVE_REGION_POLITE=1;
        int visibility=VISIBLE,region;
        boolean enabled=true;
        void setVisibility(int v){visibility=v;}
        int getVisibility(){return visibility;}
        void setAccessibilityLiveRegion(int r){region=r;}
        void setEnabled(boolean b){enabled=b;}
    }
    static class TextView extends View {
        int politeUpdates;
        String text="";
        TextView(){}
        TextView(InertChecklist a){}
        void setText(String s){text=s;if(region==ACCESSIBILITY_LIVE_REGION_POLITE&&visibility==VISIBLE&&!s.isEmpty())politeUpdates++;}
        void setTextSize(int size){}
        void setTextColor(int color){}
        void setPadding(int x,int y,int z,int w){}
        void setTypeface(Object type,int style){}
    }
    static final class Typeface {static final Object DEFAULT=new Object();static final int BOLD=1;}
    static final class ColorStateList {static Object valueOf(int color){return new Object();}}
    static final class CheckBox extends TextView {
        boolean checked;
        CheckBox(InertChecklist a){}
        interface Checked{void change(CheckBox box,boolean value);}
        Checked callback;
        void setButtonTintList(Object x){}
        void setMinimumHeight(int n){}
        void setOnCheckedChangeListener(Checked l){callback=l;}
        void setChecked(boolean b){if(b==checked)return;checked=b;if(callback!=null)callback.change(this,b);}
    }
    static final class LinearLayout extends View {
        static final class LayoutParams {LayoutParams(int w,int h){}}
        final List<TextView> children=new ArrayList<>();
        void addView(TextView v,LayoutParams p){children.add(v);}
    }
    static final class JobStore {
        int attempts;
        boolean ok;
        JobTimer saved;
        void write(JobTimer next) throws IOException {attempts++;if(!ok)throw new IOException("fictional write refusal");saved=next;}
    }
    static final class SystemClock {static long elapsedRealtime(){return 800;}}
    static final class Queue {
        final ArrayDeque<Runnable> list=new ArrayDeque<>();
        void execute(Runnable r){list.add(r);}
        void post(Runnable r){list.add(r);}
        void removeCallbacks(Object x){}
        void postDelayed(Object x,int ms){}
        void step(){list.removeFirst().run();}
    }
    final Queue DISK=new Queue(),ui=new Queue();
    final Object tick=new Object();
    final JobStore store=new JobStore();
    final TextView clock=new TextView(),detail=new TextView(),complete=new TextView(),timer=new TextView(),billingTimeWarning=new TextView();
    TextView progress;
    final CheckBox[] checks=new CheckBox[6];
    int boot=7,billingLoads;
    boolean pending,failed,updating,billingLoaded,billingPending,visible=true,destroyed;
    JobTimer state=JobTimer.empty();
    final LinearLayout billing=new LinearLayout(),checklist=new LinearLayout();
    TextView checklistFeedback,focus;
    int dp(int n){return n;}
    void showClock(){} void updateHandoff(){} void renderTimeline(){}
    void loadBilling(JobTimer v){billingLoads++;billingLoaded=true;}
    boolean isDestroyed(){return destroyed;}
    void open(){
@@CHECKLIST@@
        focus=checks[3];store.saved=state;render();
    }
@@WRITE@@
@@SAVE@@
@@RENDER@@
@@LABEL@@
    static void require(boolean condition,String msg){if(!condition)throw new AssertionError(msg);}
    void endOne(boolean saveOk,int previousAttempts){
        store.ok=saveOk;
        require(pending&&DISK.list.size()==1&&ui.list.isEmpty(),"did not enqueue exactly once");
        DISK.step();
        require(store.attempts==previousAttempts+1&&ui.list.size()==1,"wrong write/result count");
        ui.step();require(!pending&&DISK.list.isEmpty()&&ui.list.isEmpty(),"followup write or callback");
    }
    boolean notice(){return checklistFeedback!=null&&checklistFeedback.visibility==View.VISIBLE&&LOCAL.equals(checklistFeedback.text);}
    void checkControls(){
        open();require(!notice()&&!failed&&state.steps==0,"changed initialization");
        checks[3].setChecked(true);require(!checks[3].checked&&!notice(),"speculative checkbox or notice during write");
        endOne(false,0);require(store.saved.steps==0&&!checks[3].checked&&"0 of 6 complete".equals(progress.text),"unconfirmed state changed");
        require(notice(), "failed checklist write had no checklist-local warning");
        require("Paused on this phone.".equals(detail.text),"checklist error was mislabeled as a timer error");
        require(checklist.children.get(checklist.children.size()-1)==checklistFeedback
                && checklistFeedback.region==View.ACCESSIBILITY_LIVE_REGION_POLITE
                && checklistFeedback.politeUpdates==1,"wrong notice scope or duplicate update");
        for(int j=0;j<8;j++)render();
        require(focus==checks[3]&&store.attempts==1&&!pending,"focus/retry drift");
        require(checklistFeedback.politeUpdates==1&&notice(),"routine render repeated/dropped warning");
        checks[3].setChecked(true);require(!notice(),"retry should clear previous feedback");
        endOne(true,1);
        require(checks[3].checked&&state.steps==8&&store.saved.steps==8
                &&"1 of 6 complete".equals(progress.text)&&!notice()&&focus==checks[3],"success did not confirm exactly once");
        save(state.start(800,7));endOne(false,2);
        require(state.steps==8&&state.phase==JobTimer.Phase.PAUSED&&failed&&GENERIC.equals(detail.text)&&!notice(),"timer failure semantics changed");
        checks[4].setChecked(true);endOne(false,3);
        require(state.steps==8&&failed&&GENERIC.equals(detail.text)&&notice(),"prior timer error was accidentally cleared");
        require(checklistFeedback.politeUpdates==2,"second real failure was not announced once");
        save(state.start(801,7));endOne(true,4);
        require(state.phase==JobTimer.Phase.RUNNING&&!failed&&notice(),"timer success erased previous unapplied checklist disclosure");
        checks[4].setChecked(true);endOne(true,5);
        require(state.steps==24&&store.saved.steps==24&&!notice()&&focus==checks[3],"confirmed/retry behavior changed");
        checks[2].setChecked(true);
        store.ok=false;DISK.step();destroyed=true;ui.step();
        require(store.attempts==7&&state.steps==24&&!notice(),"stale callback changed disposed UI");
        System.out.println("PASS checklist feedback: 7 explicit writes, 2 modeled polite warnings, no extra writes or callbacks.");
    }
    void checkProgressAvailability(){
        state=null;
        open();
        String loading=progress.text;
        require(!timer.enabled&&!complete.enabled,"loading enabled a job action");
        for(CheckBox box:checks)require(!box.enabled,"loading enabled a checklist action");
        failed=true;render();
        String unavailable=progress.text;
        require(!timer.enabled&&!complete.enabled&&GENERIC.equals(detail.text)&&!notice(),"read failure changed controls/details");
        for(CheckBox box:checks)require(!box.enabled,"read failure enabled a checklist action");
        require("Opening local checklist…".equals(loading)
                &&"Checklist unavailable. Progress could not be read.".equals(unavailable),
                "unknown progress was reported as a count: "+loading+" / "+unavailable);
        require(store.attempts==0&&DISK.list.isEmpty()&&ui.list.isEmpty(),"render enqueued a write");

        state=JobTimer.empty();failed=false;render();
        require("0 of 6 complete".equals(progress.text)&&timer.enabled&&complete.enabled,"true zero changed");
        state=state.check(0,true).check(1,true);store.saved=state;render();
        require("2 of 6 complete".equals(progress.text),"existing count was hidden");
        checks[3].setChecked(true);endOne(false,0);
        require("2 of 6 complete".equals(progress.text)&&notice()&&store.saved.steps==3
                &&checks[0].checked&&checks[1].checked&&!checks[3].checked,"failed write lost the confirmed count or local warning");
        System.out.println("PASS checklist progress: loading and unavailable are not zero; real zero and previous confirmed count preserved.");
    }
    public static void main(String[] args){
        new InertChecklist().checkControls();
        new InertChecklist().checkProgressAvailability();
    }
}
'''


if __name__ == "__main__":
    raise SystemExit(main())
