package com.inta.mobile.test;

import android.app.Activity;
import android.app.Instrumentation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.View;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicReference;

/** Instrument an isolated Android guest, never install into an owner's app profile. */
public final class OfflineJobAcceptance extends Instrumentation {
    private String stage;
    private volatile Activity selector, parent;
    private volatile int jobStarts;
    private volatile String restoredSelection;
    private String selectionReceipt = "";

    @Override public void callActivityOnCreate(Activity activity, Bundle state) {
        super.callActivityOnCreate(activity, state);
        if (!"jobs-create".equals(stage) && !"jobs-switch".equals(stage) && !"jobs-isolation".equals(stage)) return;
        if ("com.inta.mobile.JobsActivity".equals(activity.getClass().getName())) {
            restoredSelection = state == null ? null : state.getString("requested-job");
            selector = activity;
        } else if ("com.inta.mobile.JobActivity".equals(activity.getClass().getName())) {
            ++jobStarts;
            parent = activity;
        }
    }

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        stage = args == null ? "" : args.getString("stage", "");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            if ("interrupted-billing".equals(stage)) seedInterruptedBilling();
            Activity activity = startActivitySync(new Intent()
                .setClassName(getTargetContext(), "diagnostic-import".equals(stage)
                    ? "com.inta.mobile.DiagnosticHandoffActivity" : stage.startsWith("draft")
                    ? "com.inta.mobile.RepairDraftActivity" : "com.inta.mobile.JobActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            require(getTargetContext().checkSelfPermission("android.permission.INTERNET")
                == PackageManager.PERMISSION_DENIED, "unexpected network access");
            if ("diagnostic-import".equals(stage)) {
                verifyDiagnosticImport(activity);
            } else if ("timeline-record".equals(stage)) {
                find(activity, "Offline · No live connection to the PC", false);
                find(activity, "No PC status recorded for this job.", false);
                press(activity, "Record PC status");
                tapOption("Waiting for the PC");
                find(activity, "Last recorded on this phone: Waiting for the PC", false);
                press(activity, "Record PC status");
                tapOption("Reboot expected · not confirmed");
                find(activity, "Last recorded on this phone: Reboot expected · not confirmed", false);
                press(activity, "Record PC status");
                tapOption("Progress unknown · no percentage available");
                find(activity, "Last recorded on this phone: Progress unknown · no percentage available", false);
                find(activity, "0 of 6 complete", false);
                find(activity, "Paused on this phone.", false);
            } else if ("timeline-reopen".equals(stage)) {
                find(activity, "Offline · No live connection to the PC", false);
                find(activity, "Last recorded on this phone: Progress unknown · no percentage available", false);
                press(activity, "View PC status history");
                verifyTimelineDialog();
                clickDialog("Done", "android:id/button1");
                find(activity, "0 of 6 complete", false);
                find(activity, "Paused on this phone.", false);
            } else if (stage.startsWith("upgrade-")) {
                verifyUpgrade(activity);
            } else if ("jobs-isolation".equals(stage)) {
                verifyIsolation(activity);
            } else if (stage.startsWith("jobs-")) {
                verifyJobSwitch(activity);
            } else if ("optics".equals(stage)) {
                var field = getTargetContext().getClassLoader().loadClass("com.inta.mobile.OpticalField");
                var nativeLoaded = field.getDeclaredField("NATIVE");
                nativeLoaded.setAccessible(true);
                require(nativeLoaded.getBoolean(null), "Android failed to load the packaged Rust field");
                var renderer = field.getDeclaredMethod("cell", int.class, int.class, int.class,
                        int.class, int.class, long.class, long.class);
                renderer.setAccessible(true);
                int active = 0;
                long event = 32768L | (32768L << 16) | (250L << 32) | (255L << 48);
                for (int y = 0; y < 12; y++) for (int x = 0; x < 24; x++) {
                    int idle = (Integer)renderer.invoke(null, x, y, 24, 12, 0, 0L, 0L);
                    int moving = (Integer)renderer.invoke(null, x, y, 24, 12, 0, event, 0L);
                    if (idle != moving) active++;
                }
                require(active > 8, "native interaction did not change the Android glyph field");
                press(activity, "Appearance");
                tapOption("Classic");
                awaitProfile(activity, 4);
                press(activity, "Appearance");
                tapOption("Full Prism");
                awaitProfile(activity, 0);
            } else if ("draft".equals(stage)) {
                find(activity, "Saved on this phone.", false);
                edit(activity, 3, "Scan the serviced PC");
                press(activity, "Add to draft");
                find(activity, "1. Run a malware scan · Scan the serviced PC", false);
                edit(activity, 1, "Review printer queue");
                press(activity, "Add to draft");
                find(activity, "2. Apply a repair · Review printer queue", false);
                find(activity, "Add to draft", true);
                runOnMainSync(() -> {
                    View move = byDescription(activity.getWindow().getDecorView(), "Move step 2 up");
                    require(move != null && move.isEnabled() && move.performClick(), "cannot move second repair step");
                });
                find(activity, "1. Apply a repair · Review printer queue", false);
            } else if ("draft-verify".equals(stage)) {
                find(activity, "1. Apply a repair · Review printer queue", false);
                find(activity, "2. Run a malware scan · Scan the serviced PC", false);
                find(activity, "Put steps in order before picking and approving a PC. Nothing runs from this draft.", false);
                verifyTextExport(activity, "Review draft export", "Reviewed draft saved.", report ->
                    require(report.startsWith("INTA repair plan draft\nNot approved.")
                        && report.indexOf("1. Apply a repair") >= 0
                        && report.indexOf("1. Apply a repair") < report.indexOf("2. Run a malware scan"),
                        "draft export preserves approval warning and saved order"));
                find(activity, "1. Apply a repair · Review printer queue", false);
            } else if (stage.startsWith("interrupted-billing")) {
                verifyInterruptedBilling(activity);
            } else if ("invoice".equals(stage)) {
                find(activity, "Completed. Review recorded time before billing.", false);
                find(activity, "Save invoice draft", true);
                long frozen=seconds(activity);
                runOnMainSync(() -> {
                    View root=activity.getWindow().getDecorView();
                    EditText rate=(EditText)byDescription(root, "Hourly rate (USD)");
                    EditText minutes=(EditText)byDescription(root, "Billable minutes (optional)");
                    require(rate != null && minutes != null && rate.isShown(), "billing form missing");
                    rate.setText("95.00");
                    minutes.setText("5");
                });
                press(activity, "Business billing (unchecked: residential)");
                find(activity, "Unsaved preview · Draft subtotal US$7.92", false);
                press(activity, "Save invoice draft");
                find(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min", false);
                require(seconds(activity)==frozen, "billing cannot rewrite recorded time");
            } else if ("invoice-verify".equals(stage)) {
                find(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min", false);
                runOnMainSync(() -> {
                    View root=activity.getWindow().getDecorView();
                    EditText rate=(EditText)byDescription(root, "Hourly rate (USD)");
                    EditText minutes=(EditText)byDescription(root, "Billable minutes (optional)");
                    CheckBox profile=(CheckBox)search(root, "Business billing (unchecked: residential)", false);
                    require(rate != null && "95.00".contentEquals(rate.getText()), "rate did not survive cold launch");
                    require(minutes != null && "5".contentEquals(minutes.getText()), "manual minutes did not survive");
                    require(profile != null && profile.isChecked(), "business category did not survive");
                });
            } else if ("handoff".equals(stage)) {
                verifyHandoff(activity);
            } else if ("start".equals(stage)) {
                find(activity, "Paused on this phone.", false);
                TextView billing=find(activity,"Invoice draft",false);
                runOnMainSync(() -> require(!billing.isShown(),"unfinished jobs must not show billing"));
                require(!enabled(activity, "Review handoff export"), "unfinished job export was enabled");
                press(activity, "Start timer");
                find(activity, "Pause timer", true);
                press(activity, "Confirm scope and back up");
                find(activity, "1 of 6 complete", false);
                require(checked(activity), "visible checklist selection not persisted");
            } else if ("resume".equals(stage)) {
                find(activity, "Pause timer", true);
                require(checked(activity), "cold start lost the checklist");
                require(seconds(activity) > 0, "cold start lost the running interval");
                press(activity, "Pause timer");
                find(activity, "Start timer", true);
                final long paused = seconds(activity);
                SystemClock.sleep(1150);
                require(seconds(activity) == paused, "paused timer changed");
                for (String step : new String[]{"Scan and remove threats", "Diagnose and repair the reported issue",
                        "Apply verified updates and drivers", "Retest, reboot if needed, and clean up",
                        "Review billable time and prepare invoice"}) {
                    press(activity, step);
                }
                find(activity, "6 of 6 complete", false);
                press(activity, "Mark job complete");
                find(activity, "Completed. Review recorded time before billing.", false);
                require(seconds(activity) == paused, "completion changed paused time");
            } else if ("verify-completed".equals(stage)) {
                find(activity, "Completed. Review recorded time before billing.", false);
                find(activity, "6 of 6 complete", false);
                require(!enabled(activity, "Mark job complete"), "completed job remained mutable");
                require(seconds(activity) > 0, "completed record lost time");
            } else {
                throw new IllegalArgumentException("unknown acceptance stage");
            }
            result.putString("stream", "\n" + selectionReceipt + "INTA_ANDROID_ACCEPTANCE_OK " + stage + "\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable failure) {
            result.putString("stream", "\nINTA_ANDROID_ACCEPTANCE_FAILED " + stage + " " + failure + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private void verifyHandoff(Activity activity) throws Exception {
        long recorded = seconds(activity);
        verifyTextExport(activity, "Review handoff export", "Reviewed handoff saved.", report ->
            require(report.startsWith("INTA service handoff\n") && report.contains("[x] Confirm scope and back up")
                && report.contains("Billing profile: Business") && report.contains("Billable minutes: 5")
                && report.contains("Draft subtotal: 7.92"), "unexpected handoff contents"));
        require(seconds(activity) == recorded, "export altered the source timer");
    }

    private void verifyTextExport(Activity activity, String button, String completed,
            java.util.function.Consumer<String> checkReport) throws Exception {
        var resolver = getTargetContext().getContentResolver();
        ContentValues file = new ContentValues();
        file.put(MediaStore.Downloads.DISPLAY_NAME, "inta-ci-handoff-" + SystemClock.elapsedRealtime() + ".txt");
        file.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        file.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, file);
        require(uri != null, "could not allocate an isolated export file");
        try {
            byte[] original = "Untouched acceptance-test destination".getBytes(StandardCharsets.UTF_8);
            try (OutputStream bytes = resolver.openOutputStream(uri, "wt")) {
                require(bytes != null, "document provider could not create the test file");
                bytes.write(original);
            }
            press(activity, button);
            clickDialog("Cancel", "android:id/button2");
            find(activity, button, true);
            try (InputStream bytes = resolver.openInputStream(uri)) {
                require(bytes != null && Arrays.equals(bytes.readAllBytes(), original), "cancel changed the test file");
            }
            IntentFilter create = new IntentFilter(Intent.ACTION_CREATE_DOCUMENT, "text/plain");
            create.addCategory(Intent.CATEGORY_OPENABLE);
            var monitor = addMonitor(create,
                    new ActivityResult(Activity.RESULT_OK, new Intent().setData(uri)), true);
            try {
                press(activity, button);
                clickDialog("Choose save location", "android:id/button1");
                find(activity, completed, false);
                require(monitor.getHits() == 1, "Android create-document action was not launched");
            } finally { removeMonitor(monitor); }
            try (InputStream bytes = resolver.openInputStream(uri)) {
                require(bytes != null, "document provider did not return an export");
                String report = new String(bytes.readAllBytes(), StandardCharsets.UTF_8);
                checkReport.accept(report);
            }
        } finally {
            resolver.delete(uri, null, null);
        }
    }

    private void awaitProfile(Activity activity, int expected) {
        var prefs = getTargetContext().getSharedPreferences("optics-v1", 0);
        long deadline = SystemClock.uptimeMillis() + 5000;
        do {
            AtomicReference<Boolean> ready = new AtomicReference<>(false);
            runOnMainSync(() -> ready.set(!activity.isDestroyed() && prefs.getInt("profile", -1) == expected));
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (ready.get() && root != null && root.findAccessibilityNodeInfosByText("Repair job").stream()
                    .anyMatch(item -> item.isVisibleToUser() && "Repair job".contentEquals(item.getText() == null ? "" : item.getText()))) return;
            SystemClock.sleep(60);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("appearance did not settle at " + expected + ", stored " + prefs.getInt("profile", -1));
    }

    private void verifyTimelineDialog() {
        String prefix = "Technician observations from this phone, newest entry first. No live PC data.";
        long deadline = SystemClock.uptimeMillis() + 6000;
        do {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (root != null) for (AccessibilityNodeInfo item : root.findAccessibilityNodeInfosByText(prefix)) {
                if (item.getText() == null) continue;
                String history = item.getText().toString();
                if (!history.startsWith(prefix)) continue;
                int unknown = history.indexOf("Progress unknown");
                int reboot = history.indexOf("Reboot expected");
                int waiting = history.indexOf("Waiting for the PC");
                require(unknown > 0 && reboot > unknown && waiting > reboot && history.contains("Phone time:")
                        && history.contains(" UTC"), "The restored timeline lacks ordered, timestamped manual notes");
                return;
            }
            SystemClock.sleep(75);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("PC status history did not show the three saved observations");
    }

    private void tapOption(String name) {
        long deadline = SystemClock.uptimeMillis() + 8000;
        do {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (root != null) {
                for (AccessibilityNodeInfo item : root.findAccessibilityNodeInfosByText(name)) {
                    if (!name.contentEquals(item.getText() == null ? "" : item.getText()) || !item.isVisibleToUser()) continue;
                    Rect bounds = new Rect();
                    item.getBoundsInScreen(bounds);
                    if (bounds.isEmpty()) continue;
                    long now = SystemClock.uptimeMillis();
                    for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                        MotionEvent touch = MotionEvent.obtain(now, SystemClock.uptimeMillis(), action,
                                bounds.centerX(), bounds.centerY(), 0);
                        try { sendPointerSync(touch); } finally { touch.recycle(); }
                    }
                    return;
                }
            }
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("appearance option was not visible: " + name);
    }

    private void verifyDiagnosticImport(Activity activity) throws Exception {
        press(activity,"Create one-time pairing");
        clickDialog("Create pairing","android:id/button1");
        find(activity,"Choose encrypted report",true);
        var code=new AtomicReference<String>();
        runOnMainSync(() -> code.set(((TextView)activity.getWindow().getDecorView().findViewWithTag("pairing-code")).getText().toString()));
        String[] parts=code.get().split("\\.");
        require(parts.length==3 && "INTA1".equals(parts[0]) && parts[2].matches("[0-9a-f]{32}"),"Missing ephemeral pairing");
        long issued=Long.parseLong(parts[1]);byte[] key=new byte[16];
        for(int n=0;n<key.length;n++) key[n]=(byte)Integer.parseInt(parts[2].substring(n*2,n*2+2),16);
        var hash=java.security.MessageDigest.getInstance("SHA-256");hash.update("INTA-DIAGNOSTIC-SESSION-1".getBytes(StandardCharsets.US_ASCII));
        byte[] nonce=new byte[12];new java.security.SecureRandom().nextBytes(nonce);
        byte[] header=java.nio.ByteBuffer.allocate(44).put("INTADG01".getBytes(StandardCharsets.US_ASCII)).putLong(issued)
                .put(hash.digest(key),0,16).put(nonce).array();
        var cipher=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(javax.crypto.Cipher.ENCRYPT_MODE,new javax.crypto.spec.SecretKeySpec(key,"AES"),new javax.crypto.spec.GCMParameterSpec(128,nonce));
        Arrays.fill(key,(byte)0);cipher.updateAAD(header);
        byte[] plain=java.nio.ByteBuffer.allocate(27).putLong(issued).putLong(8L<<30).putLong(4L<<30).put((byte)50).put((byte)1).put((byte)100).array();
        byte[] sealed=java.nio.ByteBuffer.allocate(87).put(header).put(cipher.doFinal(plain)).array();
        var resolver=getTargetContext().getContentResolver();
        var values=new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME,"inta-diagnostic-test-"+SystemClock.elapsedRealtime()+".intadiag");
        values.put(MediaStore.Downloads.MIME_TYPE,"application/octet-stream");
        values.put(MediaStore.Downloads.IS_PENDING,1);
        Uri uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
        require(uri!=null,"Could not create the scoped fixture");
        try {
            try(var out=resolver.openOutputStream(uri,"wt")){require(out!=null,"Could not write fixture");out.write(sealed);}
            IntentFilter select=new IntentFilter(Intent.ACTION_OPEN_DOCUMENT,"*/*");select.addCategory(Intent.CATEGORY_OPENABLE);
            var monitor=addMonitor(select,new ActivityResult(Activity.RESULT_OK,new Intent().setData(uri)),true);
            try {
                press(activity,"Choose encrypted report");find(activity,"Report authenticated. The pairing has been consumed.",false);
                require(monitor.getHits()==1 && !enabled(activity,"Choose encrypted report"),"SAF or one-use invariant failed");
            } finally {removeMonitor(monitor);}
            press(activity,"Create one-time pairing");clickDialog("Create pairing","android:id/button1");
            press(activity,"Revoke pairing");require(!enabled(activity,"Choose encrypted report"),"Revoked pairing still active");
        } finally {require(resolver.delete(uri,null,null)==1,"Could not release fixture");}
    }

    private void clickDialog(String name, String buttonId) {
        var automation = getUiAutomation();
        var service = automation.getServiceInfo();
        service.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
        automation.setServiceInfo(service);
        long deadline = SystemClock.uptimeMillis() + 8000;
        do {
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            if (root != null) {
                for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId(buttonId)) {
                    CharSequence text = node.getText();
                    if (text != null && name.equalsIgnoreCase(text.toString())
                            && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return;
                }
            }
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("missing confirmation button: " + name);
    }

    private void edit(Activity activity, int type, String name) {
        find(activity, "Add to draft", true);
        runOnMainSync(() -> {
            View root = activity.getWindow().getDecorView();
            Spinner picker = byType(root, Spinner.class);
            EditText input = byType(root, EditText.class);
            require(picker != null && input != null, "draft editor controls missing");
            picker.setSelection(type);
            input.setText(name);
        });
    }

    private static View byDescription(View view, String value) {
        if (value.contentEquals(view.getContentDescription() == null ? "" : view.getContentDescription())) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); ++i) {
                View found = byDescription(group.getChildAt(i), value);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static <T extends View> T byType(View view, Class<T> kind) {
        if (kind.isInstance(view)) return kind.cast(view);
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); ++i) {
                T found = byType(group.getChildAt(i), kind);
                if (found != null) return found;
            }
        }
        return null;
    }

    private void verifyUpgrade(Activity job) {
        String a = "Upgrade fixture A", b = "Upgrade fixture B";
        switch (stage) {
            case "upgrade-create-a": selectUpgradeJob(job, a, true); return;
            case "upgrade-create-b": selectUpgradeJob(job, b, true); return;
            case "upgrade-select-a": selectUpgradeJob(job, a, false); return;
            case "upgrade-return": selectUpgradeJob(job, "Repair job", false); return;
            default: break;
        }
        boolean second = stage.endsWith("-b");
        boolean seed = stage.startsWith("upgrade-seed-");
        require(seed || stage.startsWith("upgrade-check-"), "unexpected upgrade stage");
        checkUpgradeFixture(job, second ? b : a, second, seed);
    }

    private Activity checkUpgradeFixture(Activity job, String name, boolean second, boolean seed) {
        String price = second ? "60.00" : "30.00", minutes = second ? "5" : "4";
        String subtotal = second ? "5.00" : "2.00";
        find(job, name, false);
        if (seed) {
            find(job, "0 of 6 complete", false);
            press(job, "Start timer");
            find(job, "Pause timer", true);
            SystemClock.sleep(1250);
            press(job, "Pause timer");
            for (String step : new String[]{"Confirm scope and back up", "Scan and remove threats",
                    "Diagnose and repair the reported issue", "Apply verified updates and drivers",
                    "Retest, reboot if needed, and clean up", "Review billable time and prepare invoice"}) {
                press(job, step);
            }
            press(job, "Mark job complete");
            find(job, "Save invoice draft", true);
            runOnMainSync(() -> {
                View root = job.getWindow().getDecorView();
                ((EditText) byDescription(root, "Hourly rate (USD)")).setText(price);
                ((EditText) byDescription(root, "Billable minutes (optional)")).setText(minutes);
            });
            if (second) press(job, "Business billing (unchecked: residential)");
            press(job, "Save invoice draft");
        }
        find(job, "6 of 6 complete", false);
        require(checked(job) && seconds(job) > 0, "upgrade fixture lost checklist or timer");
        find(job, "Completed. Review recorded time before billing.", false);
        find(job, "Saved on this phone · Draft subtotal US$" + subtotal + " · " + minutes + " billable min", false);
        runOnMainSync(() -> {
            View root = job.getWindow().getDecorView();
            require(price.contentEquals(((EditText) byDescription(root, "Hourly rate (USD)")).getText()),
                "named-job rate did not survive");
            require(minutes.contentEquals(((EditText) byDescription(root, "Billable minutes (optional)")).getText()),
                "named-job billed minutes did not survive");
            require(((CheckBox) search(root, "Business billing (unchecked: residential)", false)).isChecked() == second,
                "named-job billing preset did not survive");
        });

        Activity draft = openFrom(job, "Draft a repair plan", "com.inta.mobile.RepairDraftActivity");
        if (seed) {
            edit(draft, 3, name + " scan");
            press(draft, "Add to draft");
            edit(draft, 1, name + " review");
            press(draft, "Add to draft");
            if (second) {
                // Add saves off the UI thread and rebuilds the rows on completion.
                find(draft, "2. Apply a repair · " + name + " review", false);
                find(draft, "Add to draft", true);
                var clicked = new AtomicReference<>(false);
                runOnMainSync(() -> {
                    View move = byDescription(draft.getWindow().getDecorView(), "Move step 2 up");
                    clicked.set(move != null && move.isEnabled() && move.performClick());
                });
                require(clicked.get(), "cannot reorder the saved upgrade draft");
            }
        }
        find(draft, (second ? "2." : "1.") + " Run a malware scan · " + name + " scan", false);
        find(draft, (second ? "1." : "2.") + " Apply a repair · " + name + " review", false);
        return draft;
    }

    private Activity openFrom(Activity source, String button, String target) {
        ActivityMonitor monitor = addMonitor(target, null, false);
        try {
            press(source, button);
            Activity activity = waitForMonitorWithTimeout(monitor, 10000);
            require(activity != null, "upgrade screen did not open");
            return activity;
        } finally { removeMonitor(monitor); }
    }

    private void selectUpgradeJob(Activity job, String name, boolean create) {
        Activity list = openFrom(job, "Switch or create job", "com.inta.mobile.JobsActivity");
        if (create) {
            runOnMainSync(() -> ((EditText) byDescription(list.getWindow().getDecorView(), "New job name")).setText(name));
            press(list, "Create job");
        } else {
            press(list, name);
        }
        long deadline = SystemClock.elapsedRealtime() + 5000;
        while (!list.isFinishing() && !list.isDestroyed() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(50);
        require(list.isFinishing() || list.isDestroyed(), "upgrade job selection did not finish");
    }

    private static final String BILLING_WARNING = "Unverified time was excluded. Review billable minutes.";

    private void seedInterruptedBilling() throws Exception {
        // Only the isolated emulator gets this synthetic third job.
        java.nio.file.Path root = getTargetContext().getNoBackupFilesDir().toPath();
        Class<?> book = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var create = book.getDeclaredMethod("create", java.nio.file.Path.class, String.class);
        var read = book.getDeclaredMethod("read", java.nio.file.Path.class);
        var directory = book.getDeclaredMethod("directory");
        create.setAccessible(true);
        read.setAccessible(true);
        directory.setAccessible(true);
        create.invoke(null, root, "Recovered billing fixture");
        java.nio.file.Path job = (java.nio.file.Path) directory.invoke(read.invoke(null, root));
        try (var out = new java.io.DataOutputStream(java.nio.file.Files.newOutputStream(
                job.resolve("offline-job.v2"), java.nio.file.StandardOpenOption.CREATE_NEW))) {
            out.writeInt(0x494E5402);
            out.writeLong(1);
            out.writeLong(2);
            out.writeLong(20 * 60 * 1000);
            out.writeLong(1);
            out.writeInt(0);
            out.writeByte(1);
            out.writeByte(1);
            out.writeByte(0);
        }
        java.nio.file.Files.write(job.resolve("offline-clock-owner.v1"), new byte[]{4, 2},
            java.nio.file.StandardOpenOption.CREATE_NEW);
    }

    private void verifyInterruptedBilling(Activity activity) throws Exception {
        if ("interrupted-billing-normal".equals(stage)) {
            find(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min", false);
            runOnMainSync(() -> {
                TextView warning = search(activity.getWindow().getDecorView(), BILLING_WARNING, false);
                require(warning == null || !warning.isShown(), "warning leaked into a different normal job");
            });
            return;
        }
        find(activity, "Recovered billing fixture", false);
        find(activity, "1 of 6 complete", false);
        if ("interrupted-billing".equals(stage)) {
            find(activity, "The clock changed. Unverified time was not counted.", false);
            require(seconds(activity) == 1200, "verified time changed before billing");
            press(activity, "Mark job complete");
            clickDialog("Finish job", "android:id/button1");
        }
        find(activity, "Completed. Unverified time was not counted.", false);
        TextView warning = find(activity, BILLING_WARNING, false);
        runOnMainSync(() -> require(warning.isShown(), "warning hidden beside invoice fields"));
        find(activity, "Save invoice draft", true);
        if ("interrupted-billing".equals(stage)) {
            runOnMainSync(() -> {
                View root = activity.getWindow().getDecorView();
                ((EditText) byDescription(root, "Hourly rate (USD)")).setText("30.00");
            });
            find(activity, "Unsaved preview · Draft subtotal US$10.00", false);
            runOnMainSync(() -> {
                View root = activity.getWindow().getDecorView();
                ((EditText) byDescription(root, "Billable minutes (optional)")).setText("15");
            });
            find(activity, "Unsaved preview · Draft subtotal US$7.50", false);
            press(activity, "Save invoice draft");
        }
        find(activity, "Saved on this phone · Draft subtotal US$7.50 · 15 billable min", false);
        require(seconds(activity) == 1200, "billable override changed recorded time");
        if ("interrupted-billing-reopen".equals(stage)) {
            verifyTextExport(activity, "Review handoff export", "Reviewed handoff saved.", report ->
                require(report.contains("Recorded time: 00:20:00")
                    && report.contains("Unverified time from a previous clock was excluded.")
                    && report.contains("Billable minutes: 15")
                    && report.contains("Draft subtotal: 7.50"), "handoff lost timing provenance"));
            selectUpgradeJob(activity, "Repair job", false);
        }
    }

    private void verifyJobSwitch(Activity activity) throws Exception {
        if ("jobs-return".equals(stage)) {
            find(activity, "6 of 6 complete", false);
            find(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min", false);
            find(activity, "Last recorded on this phone: Progress unknown · no percentage available", false);
            return;
        }
        boolean create = "jobs-create".equals(stage);
        if (create) {
            find(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min", false);
        } else {
            require("jobs-switch".equals(stage), "unknown work order test");
            find(activity, "Laptop 812", false);
            find(activity, "No PC status recorded for this job.", false);
            find(activity, "0 of 6 complete", false);
            press(activity, "Confirm scope and back up");
            find(activity, "1 of 6 complete", false);
        }
        Activity list = openFrom(activity, "Switch or create job", "com.inta.mobile.JobsActivity");
        find(list, "Create job", true);
        if (create) {
            enterJobName(list, "Unsubmitted café Ω");
            Activity restored = recreatePicker(list);
            find(restored, "Create job", true);
            require(jobName(restored).equals("Unsubmitted café Ω"), "rotation lost the unsubmitted job name");
            runOnMainSync(restored::finish);
            waitForIdleSync();
            list = openFrom(activity, "Switch or create job", "com.inta.mobile.JobsActivity");
            find(list, "Create job", true);
            require(jobName(list).isEmpty() && jobStarts == 1, "canceled input leaked or switched jobs");
            enterJobName(list, "Laptop 812");
        }

        selectDuringRecreation(activity, list, create, create ? "Laptop 812" : "Repair job");
        selectionReceipt = (create ? "Create: retained input, discarded on fresh open. " : "Switch: ")
                + "Recreated during commit; same selected ID on disk and one parent reload.\n";
    }

    private Activity selectDuringRecreation(Activity activity, Activity list, boolean create, String expected) throws Exception {
        int starts = jobStarts;
        require(activity == parent, "unexpected parent before switching");
        // Hold the existing synchronized writer until Android has destroyed the submitting
        // instance. This is the real index and queue; no production hooks or result stubs.
        Class<?> book = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        Activity replacement;
        synchronized (book) {
            press(list, create ? "Create job" : expected);
            replacement = recreatePicker(list);
            find(replacement, "Opening job…", false);
            require(restoredSelection != null && !enabled(replacement, "Create job"), "pending job lost or replayable");
            require(getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK),
                    "Back unavailable");
            SystemClock.sleep(500);
            require(!replacement.isFinishing() && jobStarts == starts, "Back returned a stale job during commit");
        }
        long deadline = SystemClock.uptimeMillis() + 10000;
        while (parent == activity && SystemClock.uptimeMillis() < deadline) SystemClock.sleep(50);
        Activity active = parent;
        require(active != null && active != activity && activity.isDestroyed(), "job result did not refresh the parent");
        find(active, "Switch or create job", true);
        find(active, expected, false);
        find(active, create ? "0 of 6 complete" : "6 of 6 complete", false);
        waitForIdleSync();
        require(jobStarts == starts + 1 && replacement.isFinishing(), "expected exactly one successful parent reload");

        var root = getTargetContext().getNoBackupFilesDir().toPath();
        var read = book.getDeclaredMethod("read", java.nio.file.Path.class);
        var current = book.getDeclaredField("current");
        var jobs = book.getDeclaredField("jobs");
        read.setAccessible(true);
        current.setAccessible(true);
        jobs.setAccessible(true);
        Object persisted = read.invoke(null, root);
        var entries = (java.util.Map<?, ?>) jobs.get(persisted);
        require(restoredSelection.equals(current.get(persisted)) && expected.equals(entries.get(restoredSelection))
                && java.util.Collections.frequency(entries.values(), expected) == 1
                && !entries.containsValue("Unsubmitted café Ω"), "unexpected job identity or duplicate submission");
        return active;
    }

    // Both named jobs were created by the previous preview before the in-place
    // upgrade. Do not seed new data or use shortcuts to the selected-job index.
    private void verifyIsolation(Activity a) throws Exception {
        var records = new java.util.LinkedHashMap<java.nio.file.Path, byte[]>();
        var root = getTargetContext().getNoBackupFilesDir().toPath().resolve("repair-jobs");
        try (var directories = java.nio.file.Files.newDirectoryStream(root)) {
            for (var directory : directories)
                for (String file : new String[]{"offline-invoice-draft.v1", "repair-plan-draft.v1"}) {
                    var path = directory.resolve(file);
                    records.put(path, java.nio.file.Files.readAllBytes(path));
                }
        }
        require(records.size() == 4 && jobStarts == 1, "expected two upgraded jobs and one initial screen");
        find(a, "Upgrade fixture A", false);
        find(a, "Saved on this phone · Draft subtotal US$2.00 · 4 billable min", false);
        runOnMainSync(() -> {
            View view = a.getWindow().getDecorView();
            ((EditText) byDescription(view, "Hourly rate (USD)")).setText("120.25");
            ((EditText) byDescription(view, "Billable minutes (optional)")).setText("012");
        });
        find(a, "Unsaved preview · Draft subtotal US$24.05", false);
        ActivityMonitor monitor = addMonitor("com.inta.mobile.JobsActivity", null, false);
        Activity picker;
        try {
            press(a, "Switch or create job");
            clickDialog("Open jobs", "android:id/button1");
            picker = waitForMonitorWithTimeout(monitor, 10000);
            require(picker != null, "could not confirm leaving invoice A");
        } finally { removeMonitor(monitor); }
        Activity b = selectDuringRecreation(a, picker, false, "Upgrade fixture B");
        verifyFixtureExports(b, true);
        for (var entry : records.entrySet())
            require(Arrays.equals(entry.getValue(), java.nio.file.Files.readAllBytes(entry.getKey())),
                    "opening B changed a saved invoice or plan");

        Activity again = openFrom(b, "Switch or create job", "com.inta.mobile.JobsActivity");
        Activity original = selectDuringRecreation(b, again, false, "Upgrade fixture A");
        verifyFixtureExports(original, false);
        for (var entry : records.entrySet())
            require(Arrays.equals(entry.getValue(), java.nio.file.Files.readAllBytes(entry.getKey())),
                    "return to A changed a saved invoice or plan");
        require(jobStarts == 3, "expected one reload per confirmed switch");
        selectionReceipt = "A -> B -> A: recreated both pending switches, one reload each. "
                + "Exact saved handoffs and ordered plans only; A edit discarded, four files unchanged.\n";
    }

    private void verifyFixtureExports(Activity job, boolean second) throws Exception {
        String name = second ? "Upgrade fixture B" : "Upgrade fixture A";
        find(job, "Review handoff export", true);
        long time = seconds(job);
        String expected = "Job: " + name + "\n\nINTA service handoff\n\nStatus: Completed locally\n"
                + String.format(java.util.Locale.ROOT, "Recorded time: %02d:%02d:%02d\n\n",
                        time / 3600, time / 60 % 60, time % 60)
                + "Technician checklist\n[x] Confirm scope and back up\n[x] Scan and remove threats\n"
                + "[x] Diagnose and repair the reported issue\n[x] Apply verified updates and drivers\n"
                + "[x] Retest, reboot if needed, and clean up\n[x] Review billable time and prepare invoice\n"
                + "\nSaved billing draft (USD)\nBilling profile: " + (second ? "Business" : "Residential")
                + "\nHourly rate: " + (second ? "60.00" : "30.00") + "\nBillable minutes: " + (second ? "5" : "4")
                + "\nDraft subtotal: " + (second ? "5.00" : "2.00") + "\n";
        verifyTextExport(job, "Review handoff export", "Reviewed handoff saved.", text ->
                require(expected.equals(text), "unexpected handoff for " + name));

        Activity draft = checkUpgradeFixture(job, name, second, false);
        String scan = "Run a malware scan — " + name + " scan\n", review = "Apply a repair — " + name + " review\n";
        String plan = "INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
                + "1. " + (second ? review : scan) + "2. " + (second ? scan : review);
        verifyTextExport(draft, "Review draft export", "Reviewed draft saved.", text ->
                require(plan.equals(text), "unexpected ordered plan for " + name));
        runOnMainSync(draft::finish);
        waitForIdleSync();
    }

    private Activity recreatePicker(Activity original) {
        require(selector == original, "unexpected picker instance");
        runOnMainSync(original::recreate);
        long deadline = SystemClock.uptimeMillis() + 10000;
        while (selector == original && SystemClock.uptimeMillis() < deadline) SystemClock.sleep(50);
        waitForIdleSync();
        require(selector != original && original.isDestroyed(), "picker did not recreate");
        return selector;
    }

    private void enterJobName(Activity list, String value) {
        runOnMainSync(() -> ((EditText) byDescription(list.getWindow().getDecorView(), "New job name")).setText(value));
    }

    private String jobName(Activity list) {
        AtomicReference<String> value = new AtomicReference<>();
        runOnMainSync(() -> value.set(((EditText) byDescription(list.getWindow().getDecorView(), "New job name"))
                .getText().toString()));
        return value.get();
    }

    private void press(Activity activity, String label) {
        TextView view = find(activity, label, true);
        runOnMainSync(() -> {
            boolean handled = view.performClick();
            // A checkbox toggles before dispatching an optional click listener.
            // The queue assertions verify the durable selection instead.
            require(view instanceof CheckBox || handled, "click not handled: " + label);
        });
    }

    private boolean checked(Activity activity) {
        TextView view = find(activity, "Confirm scope and back up", false);
        AtomicReference<Boolean> result = new AtomicReference<>(false);
        runOnMainSync(() -> result.set(view instanceof CheckBox && ((CheckBox) view).isChecked()));
        return result.get();
    }

    private boolean enabled(Activity activity, String label) {
        TextView view = find(activity, label, false);
        AtomicReference<Boolean> result = new AtomicReference<>(false);
        runOnMainSync(() -> result.set(view.isEnabled()));
        return result.get();
    }

    private TextView find(Activity activity, String text, boolean mustBeEnabled) {
        long deadline = SystemClock.uptimeMillis() + 10_000;
        do {
            AtomicReference<TextView> result = new AtomicReference<>();
            runOnMainSync(() -> {
                TextView view = search(activity.getWindow().getDecorView(), text, false);
                if (view != null && (!mustBeEnabled || view.isEnabled())) result.set(view);
            });
            if (result.get() != null) return result.get();
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("missing native text: " + text);
    }

    private long seconds(Activity activity) {
        AtomicReference<String> clock = new AtomicReference<>();
        runOnMainSync(() -> {
            TextView found = search(activity.getWindow().getDecorView(), "", true);
            if (found != null) clock.set(found.getText().toString());
        });
        String text = clock.get();
        require(text != null, "missing clock text");
        String[] fields = text.split(":");
        return Long.parseLong(fields[0]) * 3600 + Long.parseLong(fields[1]) * 60 + Long.parseLong(fields[2]);
    }

    private static TextView search(View view, String text, boolean clock) {
        if (view instanceof TextView) {
            TextView label = (TextView) view;
            String value = label.getText().toString();
            if (clock ? value.matches("[0-9]{2,}:[0-9]{2}:[0-9]{2}") : text.equals(value)) return label;
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int index = 0; index < group.getChildCount(); index++) {
                TextView found = search(group.getChildAt(index), text, clock);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
