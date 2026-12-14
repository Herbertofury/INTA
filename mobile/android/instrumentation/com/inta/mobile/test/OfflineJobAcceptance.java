package com.inta.mobile.test;

import android.app.Activity;
import android.app.Instrumentation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.View;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.EditorInfo;
import android.view.inspector.WindowInspector;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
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
        String evidence = "";
        try {
            if ("interrupted-billing".equals(stage)) seedInterruptedBilling();
            Path fixture = "jobs-draft-labels".equals(stage) ? seedLegacyLabel() : null;
            Activity activity = startActivitySync(new Intent()
                .setClassName(getTargetContext(), "diagnostic-import".equals(stage)
                    ? "com.inta.mobile.DiagnosticHandoffActivity" : stage.startsWith("draft") || fixture != null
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
            } else if ("jobs-name-create".equals(stage) || "jobs-name-reopen".equals(stage)) {
                verifyJobNames(activity);
            } else if (fixture != null) {
                verifyLabelInput(activity, fixture);
                evidence = "Draft input: clipboard, IME, correction cancel, 120-unit pair, "
                    + "142-unit edit, atomic rejection across recreation, unchanged bytes and exact reviewed export passed.\n";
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
            } else if ("invoice-input".equals(stage)) {
                evidence = verifyInvoiceInput(activity);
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
            result.putString("stream", "\n" + selectionReceipt + evidence + "INTA_ANDROID_ACCEPTANCE_OK " + stage + "\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable failure) {
            result.putString("stream", "\nINTA_ANDROID_ACCEPTANCE_FAILED " + stage + " " + failure + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    // Synthetic plaintext only. Exercise Android's editing paths instead of setText,
    // which bypasses the numeric key listener during programmatic field updates.
    private String enterAmount(Activity activity, String field, String value, boolean paste) {
        AtomicReference<String> visible = new AtomicReference<>();
        runOnMainSync(() -> {
            EditText edit = (EditText) byDescription(activity.getWindow().getDecorView(), field);
            if (edit == null || !edit.isEnabled() || !edit.requestFocus()) return;
            edit.selectAll();
            if (paste) {
                ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
                clipboard.setPrimaryClip(ClipData.newPlainText("INTA test amount", value));
                if (!edit.onTextContextMenuItem(android.R.id.paste)) return;
            } else {
                EditorInfo info = new EditorInfo();
                var connection = edit.onCreateInputConnection(info);
                if (connection == null) return;
                try {
                    if ((info.inputType & InputType.TYPE_MASK_CLASS) != InputType.TYPE_CLASS_NUMBER
                            || !connection.commitText(value, 1)) return;
                } finally { connection.closeConnection(); }
            }
            visible.set(edit.getText().toString());
        });
        require(visible.get() != null, "Unavailable edit route: " + (paste ? "clipboard" : "IME"));
        return visible.get();
    }

    private String verifyInvoiceInput(Activity activity) throws Exception {
        final String hourly = "Hourly rate (USD)", minutes = "Billable minutes (optional)";
        final String save = "Save invoice draft";
        final String saved = "Saved on this phone · Draft subtotal US$7.92 · 5 billable min";
        find(activity, saved, false);
        find(activity, save, true);
        long frozen = seconds(activity);
        var file = getTargetContext().getNoBackupFilesDir().toPath().resolve("offline-invoice-draft.v1");
        byte[] original = Files.readAllBytes(file);
        String[][] rejected = {{"95,50", "60"}, {"95.50", "1.5"}, {"-12.35", "60"},
                {"95.50", "-10"}, {"12.34.56", "60"}};
        int changedText = 0, changedFile = 0, missingErrors = 0;
        String firstDifference = "";
        try {
            for (boolean paste : new boolean[]{true, false}) {
                require("95.50".equals(enterAmount(activity, hourly, "95.50", paste))
                        && "60".equals(enterAmount(activity, minutes, "60", paste)), "Valid route failed");
                find(activity, "Unsaved preview · Draft subtotal US$95.50", false);
                for (String[] sample : rejected) {
                    byte[] prior = Files.readAllBytes(file);
                    String rate = enterAmount(activity, hourly, sample[0], paste);
                    String duration = enterAmount(activity, minutes, sample[1], paste);
                    if (!sample[0].equals(rate) || !sample[1].equals(duration)) {
                        if (changedText++ == 0) firstDifference = "; " + sample[0] + " at " + sample[1]
                                + " min became " + rate + " at " + duration + " min";
                    }
                    press(activity, save);
                    find(activity, save, true); // Wait for any erroneous background write to finish.
                    if (!Arrays.equals(prior, Files.readAllBytes(file))) changedFile++;
                    String message = "95.50".equals(sample[0]) ? "Enter whole billable minutes or leave blank."
                            : "Enter a USD hourly rate, e.g. 95.00.";
                    AtomicReference<TextView> error = new AtomicReference<>();
                    runOnMainSync(() -> error.set(search(activity.getWindow().getDecorView(), message, false)));
                    if (error.get() == null) missingErrors++;
                }
            }
        } finally {
            if (android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> activity.getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
        require(changedText == 0 && changedFile == 0 && missingErrors == 0,
                "10 synthetic paste/InputConnection attempts: altered text=" + changedText
                + ", changed saved records=" + changedFile + ", missing validation=" + missingErrors + firstDifference);
        require(Arrays.equals(original, Files.readAllBytes(file)), "Invalid amount overwrote the saved invoice");
        require("95.00".equals(enterAmount(activity, hourly, "95.00", false))
                && "5".equals(enterAmount(activity, minutes, "5", false)), "Valid correction failed");
        find(activity, "Unsaved preview · Draft subtotal US$7.92", false);
        press(activity, save);
        find(activity, saved, false);
        require(Arrays.equals(original, Files.readAllBytes(file)) && seconds(activity) == frozen,
                "Valid corrected invoice or recorded time changed");
        return "Clipboard paste and InputConnection: 10 invalid attempts kept literal values and prior bytes; "
                + "valid decimal preview and corrected Save passed, timer unchanged.\n";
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

    private static final String PAIRING_ENDED = "The previous pairing ended when this screen reopened. "
            + "Create a new pairing, then export a new report on the PC.";

    private boolean inDocumentsUi() {
        var root = getUiAutomation().getRootInActiveWindow();
        if (root == null) return false;
        String name = String.valueOf(root.getPackageName());
        return "com.android.documentsui".equals(name) || "com.google.android.documentsui".equals(name);
    }

    private static void awaitDiagnostic(String what, java.util.function.BooleanSupplier ready) {
        long deadline = SystemClock.uptimeMillis() + 12_000;
        do {
            if (ready.getAsBoolean()) return;
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("Timed out: " + what);
    }

    private void cancelDiagnosticPicker(Activity activity) {
        require(inDocumentsUi(), "No system picker to cancel");
        for (int i = 0; i < 4 && inDocumentsUi(); i++) {
            require(getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK),
                    "Could not cancel the system picker");
            SystemClock.sleep(650);
        }
        awaitDiagnostic("diagnostics screen after cancellation", () -> {
            var focused = new AtomicReference<Boolean>();
            runOnMainSync(() -> focused.set(activity.hasWindowFocus()));
            return focused.get();
        });
    }

    private Activity verifyDiagnosticRecovery(Activity initial) {
        require(android.os.Build.VERSION.SDK_INT == 36 && "ranchu".equals(android.os.Build.HARDWARE),
                "Requires the disposable API 36 emulator");
        press(initial, "Create one-time pairing");
        clickDialog("Create pairing", "android:id/button1");
        press(initial, "Choose encrypted report");
        awaitDiagnostic("system picker", this::inDocumentsUi);
        cancelDiagnosticPicker(initial);
        require(enabled(initial, "Choose encrypted report") && enabled(initial, "Revoke pairing"),
                "Ordinary cancel ended the pairing");
        runOnMainSync(() -> require(((TextView) initial.getWindow().getDecorView().findViewWithTag("pairing-code"))
                .length() > 0, "Ordinary cancel cleared the pairing code"));

        // Observe the original screen stopping under real DocumentsUI. Store no code, file or URI.
        var watch = new android.app.Application.ActivityLifecycleCallbacks() {
            volatile boolean stopped, saved, destroyed;
            volatile Activity replacement;
            @Override public void onActivityPostSaveInstanceState(Activity a, Bundle state) {
                if (a == initial) saved = state.getBoolean("pairing-ended");
            }
            @Override public void onActivityPostCreated(Activity a, Bundle state) {
                if (a != initial && a.getClass() == initial.getClass()) replacement = a;
            }
            @Override public void onActivityStopped(Activity a) { if (a == initial) stopped = true; }
            @Override public void onActivityDestroyed(Activity a) { if (a == initial) destroyed = true; }
            @Override public void onActivityCreated(Activity a, Bundle state) { }
            @Override public void onActivityStarted(Activity a) { }
            @Override public void onActivityResumed(Activity a) { }
            @Override public void onActivityPaused(Activity a) { }
            @Override public void onActivitySaveInstanceState(Activity a, Bundle state) { }
        };
        initial.getApplication().registerActivityLifecycleCallbacks(watch);
        try {
            press(initial, "Choose encrypted report");
            awaitDiagnostic("stopped pairing under picker", () -> watch.stopped && watch.saved && inDocumentsUi());
            runOnMainSync(initial::recreate);
            awaitDiagnostic("replacement diagnostic screen", () -> watch.destroyed && watch.replacement != null);
            Activity fresh = watch.replacement;
            cancelDiagnosticPicker(fresh);
            find(fresh, PAIRING_ENDED, false);
            require(!enabled(fresh, "Choose encrypted report") && !enabled(fresh, "Revoke pairing")
                    && enabled(fresh, "Create one-time pairing"), "Previous pairing remained active");
            runOnMainSync(() -> require(((TextView) fresh.getWindow().getDecorView().findViewWithTag("pairing-code"))
                    .length() == 0, "Previous code remained visible"));
            return fresh;
        } finally { initial.getApplication().unregisterActivityLifecycleCallbacks(watch); }
    }

    private void verifyDiagnosticImport(Activity initial) throws Exception {
        Activity activity = verifyDiagnosticRecovery(initial);
        press(activity,"Create one-time pairing");
        clickDialog("Create pairing","android:id/button1");
        find(activity,"Choose encrypted report",true);
        runOnMainSync(() -> require(search(activity.getWindow().getDecorView(), PAIRING_ENDED, false) == null,
                "New pairing still shows an interruption"));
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
        Bundle proof = new Bundle();
        proof.putString("stream", "\nAPI 36 diagnostic DocumentsUI: ordinary cancel kept pairing; stopped recreation "
                + "cleared code and showed recovery; fresh synthetic import consumed the new pairing, revoke passed.\n");
        sendStatus(1, proof);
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

    private Path syntheticJob(String name) throws Exception {
        // Only the isolated emulator gets these synthetic jobs.
        java.nio.file.Path root = getTargetContext().getNoBackupFilesDir().toPath();
        Class<?> book = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var create = book.getDeclaredMethod("create", java.nio.file.Path.class, String.class);
        var read = book.getDeclaredMethod("read", java.nio.file.Path.class);
        var directory = book.getDeclaredMethod("directory");
        create.setAccessible(true);
        read.setAccessible(true);
        directory.setAccessible(true);
        create.invoke(null, root, name);
        return (Path) directory.invoke(read.invoke(null, root));
    }

    private Path seedLegacyLabel() throws Exception {
        Path file = syntheticJob("Draft input fixture").resolve("repair-plan-draft.v1");
        try (var out = new java.io.DataOutputStream(Files.newOutputStream(file, java.nio.file.StandardOpenOption.CREATE_NEW))) {
            out.writeInt(0x44520100);
            out.writeByte(1);
            out.writeUTF("FIX");
            out.writeUTF("Legacy\u2028step");
        }
        return file;
    }

    // Only synthetic clipboard data in the disposable API 36 test profile.
    private EditText labelEditor(boolean dialog) {
        AtomicReference<EditText> field = new AtomicReference<>();
        long deadline = SystemClock.uptimeMillis() + 8000;
        do {
            runOnMainSync(() -> {
                for (View root : WindowInspector.getGlobalWindowViews()) {
                    if (!root.hasWindowFocus() || (root.findViewById(android.R.id.button1) != null) != dialog) continue;
                    EditText input = byType(root, EditText.class);
                    if (input != null && input.isEnabled() && input.requestFocus()) field.set(input);
                }
            });
            if (field.get() != null) return field.get();
            SystemClock.sleep(50);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("unavailable draft input, correction=" + dialog);
    }

    private void replaceLabel(EditText input, String value, boolean paste, String expected) {
        AtomicReference<String> actual = new AtomicReference<>();
        runOnMainSync(() -> {
            input.selectAll();
            if (paste) {
                input.getContext().getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText("Synthetic step", value));
                if (!input.onTextContextMenuItem(android.R.id.paste)) return;
            } else {
                var connection = input.onCreateInputConnection(new EditorInfo());
                if (connection == null) return;
                try { if (!connection.commitText(value, 1)) return; }
                finally { connection.closeConnection(); }
            }
            actual.set(input.getText().toString());
        });
        require(expected.equals(actual.get()), "unexpected draft text after " + (paste ? "paste" : "IME"));
    }

    private void verifyLabelInput(Activity draft, Path file) throws Exception {
        String exact = "x".repeat(118) + "\ud83c\udfa7";
        String longLabel = exact + " - only after approval";
        String oversized = "x".repeat(479) + "\ud83c\udfa7";
        byte[] old = Files.readAllBytes(file);
        press(draft, "Correct label on step 1");
        EditText correction = labelEditor(true);
        replaceLabel(correction, longLabel, true, longLabel);
        runOnMainSync(() -> correction.getRootView().findViewById(android.R.id.button1).performClick());
        runOnMainSync(() -> require(correction.getError() != null, "no label correction guidance"));
        require(labelEditor(true) == correction && Arrays.equals(old, Files.readAllBytes(file)),
            "over-limit correction closed the dialog or altered the legacy draft");
        runOnMainSync(() -> correction.getRootView().findViewById(android.R.id.button2).performClick());
        press(draft, "Correct label on step 1");
        EditText fresh = labelEditor(true);
        runOnMainSync(() -> require("Legacy\u2028step".contentEquals(fresh.getText()), "cancel lost the original label"));
        replaceLabel(fresh, exact, false, exact);
        runOnMainSync(() -> fresh.getRootView().findViewById(android.R.id.button1).performClick());
        find(draft, "1. Apply a repair · " + exact, false);
        find(draft, "Review draft export", true);
        byte[] corrected = Files.readAllBytes(file);

        EditText entry = labelEditor(false);
        replaceLabel(entry, longLabel, false, longLabel);
        press(draft, "Add to draft");
        find(draft, "Shorten the label to 120 characters or fewer. Some symbols count as two.", false);
        require(!enabled(draft, "Review draft export") && Arrays.equals(corrected, Files.readAllBytes(file)),
            "over-limit add changed or offered the prior draft");
        replaceLabel(entry, "Pending", true, "Pending");
        replaceLabel(entry, oversized, true, "Pending");
        ActivityMonitor monitor = addMonitor(draft.getClass().getName(), null, false);
        Activity restored;
        try {
            runOnMainSync(draft::recreate);
            restored = waitForMonitorWithTimeout(monitor, 10000);
        } finally { removeMonitor(monitor); }
        require(restored != null && restored != draft && draft.isDestroyed(), "draft was not recreated");
        find(restored, "Pending", false);
        press(restored, "Add to draft");
        find(restored, "Edit not applied. Re-enter a label of up to 120 characters.", false);
        require(!enabled(restored, "Review draft export") && Arrays.equals(corrected, Files.readAllBytes(file)),
            "recreation saved or offered a rejected replacement");
        String valid = "確認 · Café";
        replaceLabel(labelEditor(false), valid, true, valid);
        runOnMainSync(() -> byType(restored.getWindow().getDecorView(), Spinner.class).setSelection(3));
        press(restored, "Add to draft");
        find(restored, "2. Run a malware scan · " + valid, false);
        verifyTextExport(restored, "Review draft export", "Reviewed draft saved.", report ->
            require(report.equals("INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
                + "1. Apply a repair — " + exact + "\n2. Run a malware scan — " + valid + "\n"), "unexpected corrected export"));
    }

    private void seedInterruptedBilling() throws Exception {
        Path job = syntheticJob("Recovered billing fixture");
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

    private static final String MULTILINGUAL = "Cafe\u0301  👩‍🔧 · صيانة";

    private void pasteJobName(Activity list, String title) {
        var pasted = new AtomicReference<>(false);
        runOnMainSync(() -> {
            EditText input = (EditText) byDescription(list.getWindow().getDecorView(), "New job name");
            if (input == null || !input.requestFocus()) return;
            input.selectAll();
            var clipboard = list.getSystemService(android.content.ClipboardManager.class);
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Synthetic job", title));
            pasted.set(input.onTextContextMenuItem(android.R.id.paste));
        });
        require(pasted.get() && title.equals(jobName(list)), "Synthetic job name did not paste literally");
    }

    private void verifyJobNames(Activity job) throws Exception {
        boolean create = "jobs-name-create".equals(stage);
        if (!create) find(job, MULTILINGUAL, false); // Fresh process, not the submitting Activity.
        Activity list = openFrom(job, "Switch or create job", "com.inta.mobile.JobsActivity");
        find(list, "Create job", true);
        var focused = new AtomicReference<>(false);
        long focusDeadline = SystemClock.uptimeMillis() + 5000;
        do {
            runOnMainSync(() -> focused.set(list.hasWindowFocus()));
            if (focused.get()) break;
            SystemClock.sleep(50);
        } while (SystemClock.uptimeMillis() < focusDeadline);
        require(focused.get(), "Job selector never focused for clipboard test");
        try {
            if (create) {
                pasteJobName(list, MULTILINGUAL);
                press(list, "Create job");
                selectionReceipt = "Submitted literal decomposed accent, double space, ZWJ emoji and RTL text.\n";
            } else {
                find(list, MULTILINGUAL, true);
                var index = getTargetContext().getNoBackupFilesDir().toPath().resolve("job-book.v1");
                byte[] before = java.nio.file.Files.readAllBytes(index);
                String[] rejected = {"\u00a0", "\u200b", MULTILINGUAL + "\u00a0", "Café  👩‍🔧 · صيانة"};
                for (int i = 0; i < rejected.length; ++i) {
                    pasteJobName(list, rejected[i]);
                    press(list, "Create job");
                    find(list, "Create job", true);
                    find(list, i < 2 ? "Enter a job name with visible text." : "A job with that name already exists.", false);
                    require(!list.isFinishing() && rejected[i].equals(jobName(list))
                            && Arrays.equals(before, java.nio.file.Files.readAllBytes(index)),
                            "Invalid or duplicate name changed the job index or lost the input");
                }
                // Rejection does not block explicit selection by the existing button.
                press(list, MULTILINGUAL);
                selectionReceipt = "Cold launch and selector kept the exact name. Two blank and two duplicate "
                        + "pastes refused, unchanged index bytes; original selection still works.\n";
            }
            long deadline = SystemClock.uptimeMillis() + 10000;
            while (!list.isFinishing() && !list.isDestroyed() && SystemClock.uptimeMillis() < deadline)
                SystemClock.sleep(50);
            require(list.isFinishing() || list.isDestroyed(), "Name fixture did not return to the job");
        } finally {
            if (android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(android.content.ClipboardManager.class)
                        .clearPrimaryClip());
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
