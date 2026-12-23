package com.inta.mobile.test;

import android.accessibilityservice.AccessibilityService;
import android.app.Activity;
import android.app.Instrumentation;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/** Run in the test APK's own process, not the app whose saved task is being restored. */
public final class InvoiceTaskAcceptance extends Instrumentation {
    private static final String STAGE = "jobs-invoice-restore";
    private static final String APP = "com.inta.mobile";
    private static final String RATE = "Hourly rate (USD)";
    private static final String MINUTES = "Billable minutes (optional)";
    private static final String PROFILE = "Business billing (unchecked: residential)";
    private static final String SAVED = "Saved on this phone · Draft subtotal US$7.92 · 5 billable min";
    private static final String EDITED = "Unsaved preview · Draft subtotal US$24.05";
    private static final String LAUNCH = "am start -W -a android.intent.action.MAIN"
            + " -c android.intent.category.LAUNCHER -n com.inta.mobile/.JobActivity";
    private static final Pattern TASK = Pattern.compile(" u0 com[.]inta[.]mobile/[.]JobActivity t([0-9]+)[}]");

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        require(arguments != null && STAGE.equals(arguments.getString("stage")), "Unexpected stage");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            String avd = shell("getprop ro.boot.qemu.avd_name");
            require(Build.VERSION.SDK_INT == 36 && "ranchu".equals(Build.HARDWARE)
                    && "x86_64".equals(Build.SUPPORTED_ABIS[0]) && "1".equals(shell("getprop ro.kernel.qemu"))
                    && avd.startsWith("inta-test-") && !"inta-test-owner".equals(avd)
                    && "com.inta.mobile.test".equals(getTargetContext().getPackageName()),
                    "Requires the disposable API 36 emulator and separate test process");
            result.putString("stream", "\n" + verify() + "\nINTA_ANDROID_ACCEPTANCE_OK " + STAGE + "\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable failure) {
            result.putString("stream", "\nINTA_ANDROID_ACCEPTANCE_FAILED " + STAGE + ": " + failure + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private String verify() throws IOException {
        shell(LAUNCH);
        saved();
        String pid = runningPid();
        String task = taskId(activities());
        edit();
        require(getUiAutomation().performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME), "Home failed");
        long deadline = SystemClock.uptimeMillis() + 15000;
        while (true) {
            String state = activities();
            if (state.contains("state=STOPPED") && state.contains("mHaveState=true")
                    && task.equals(taskId(state))) break;
            require(SystemClock.uptimeMillis() < deadline, "No saved, stopped invoice task");
            SystemClock.sleep(150);
        }
        // Kill only the cached app process. Force-stop would discard the task we need to test.
        require(pid.equals(runningPid()), "Unexpected process before background kill");
        shell("am kill --user 0 " + APP);
        deadline = SystemClock.uptimeMillis() + 10000;
        while (!shell("pidof " + APP).isEmpty()) {
            require(SystemClock.uptimeMillis() < deadline, "Old process still alive");
            SystemClock.sleep(150);
        }
        require(task.equals(taskId(activities())), "The original task disappeared");
        shell("am task focus " + task);
        edited();
        String restored = runningPid();
        require(!pid.equals(restored) && task.equals(taskId(activities())), "Not the original task in a new process");

        // Only the committed invoice may be included in a handoff. Cancel at review.
        click("Review handoff export");
        view("last saved invoice in review", n -> text(n).contains("Billing profile: Business")
                && text(n).contains("Hourly rate: 95.00") && text(n).contains("Billable minutes: 5")
                && text(n).contains("Draft subtotal: 7.92") && !text(n).contains("24.05"));
        click("Cancel");
        click("Switch or create job");
        click("Stay");
        edited();
        click("Switch or create job");
        click("Open jobs");
        label("Create job");
        click("Repair job");
        saved();

        // Separate cold launch: abandoning a task must not make an edit durable.
        edit();
        shell("am force-stop --user 0 " + APP);
        shell(LAUNCH);
        saved();
        return "API 36 invoice task " + task + ": PID " + pid + " absent, restored as " + restored
                + "; unsaved rate/minutes/profile preserved, saved handoff unchanged, selection and cold launch discarded edits.";
    }

    private void edit() {
        replace(RATE, "120.25");
        replace(MINUTES, "012");
        click(PROFILE);
        edited();
    }

    private void edited() {
        label(EDITED);
        require("120.25".equals(text(field(RATE))) && "012".equals(text(field(MINUTES)))
                && !checked(), "Edited fields changed");
    }

    private void saved() {
        label(SAVED);
        require("95.00".equals(text(field(RATE))) && "5".equals(text(field(MINUTES)))
                && checked(), "The saved invoice changed");
    }

    @SuppressWarnings("deprecation")
    private boolean checked() { return label(PROFILE).isChecked(); }

    private void replace(String field, String value) {
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value);
        require(field(field).performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args), "Could not edit " + field);
    }

    private void click(String label) {
        require(label(label).performAction(AccessibilityNodeInfo.ACTION_CLICK), "Could not press " + label);
    }

    private AccessibilityNodeInfo field(String description) {
        return view(description, n -> n.isEditable() && description.equals(String.valueOf(n.getContentDescription())));
    }

    private AccessibilityNodeInfo label(String label) {
        return view(label, n -> label.equalsIgnoreCase(text(n)));
    }

    private static String text(AccessibilityNodeInfo n) { return String.valueOf(n.getText()); }

    private AccessibilityNodeInfo view(String what, Predicate<AccessibilityNodeInfo> match) {
        long deadline = SystemClock.uptimeMillis() + 12000;
        int direction = AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
        do {
            var root = getUiAutomation().getRootInActiveWindow();
            if (root != null && APP.equals(String.valueOf(root.getPackageName()))) {
                var found = find(root, match);
                if (found != null && found.isEnabled()) return found;
                var scroll = find(root, n -> "android.widget.ScrollView".equals(String.valueOf(n.getClassName())));
                if (scroll != null && !scroll.performAction(direction))
                    direction = direction == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                            ? AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD : AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
            }
            SystemClock.sleep(320);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("Missing " + what);
    }

    private static AccessibilityNodeInfo find(AccessibilityNodeInfo n, Predicate<AccessibilityNodeInfo> match) {
        if (n == null) return null;
        if (n.isVisibleToUser() && match.test(n)) return n;
        for (int i = 0; i < n.getChildCount(); ++i) {
            var found = find(n.getChild(i), match);
            if (found != null) return found;
        }
        return null;
    }

    private String runningPid() throws IOException {
        String pid = shell("pidof " + APP);
        require(pid.matches("[1-9][0-9]*") && Integer.parseInt(pid) != android.os.Process.myPid(), "No separate app PID");
        return pid;
    }

    private static String taskId(String dump) {
        var match = TASK.matcher(dump);
        require(match.find(), "Missing app task");
        return match.group(1);
    }

    private String activities() throws IOException { return shell("dumpsys activity -a -p " + APP + " activities"); }

    private String shell(String command) throws IOException {
        try (var in = new ParcelFileDescriptor.AutoCloseInputStream(getUiAutomation().executeShellCommand(command))) {
            return new String(in.readNBytes(131072), StandardCharsets.UTF_8).trim();
        }
    }

    private static void require(boolean ok, String why) { if (!ok) throw new AssertionError(why); }
}
