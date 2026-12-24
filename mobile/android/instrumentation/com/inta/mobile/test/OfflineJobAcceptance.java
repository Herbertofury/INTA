package com.inta.mobile.test;

import android.app.Activity;
import android.app.Application;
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
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.text.InputType;
import android.text.TextUtils;
import android.view.inputmethod.EditorInfo;
import android.view.View;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicReference;

/** Instrument an isolated Android guest, never install into an owner's app profile. */
public final class OfflineJobAcceptance extends Instrumentation {
    private String stage;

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
            java.nio.file.Path timelineFixture = "jobs-timeline-save-failure".equals(stage) ? seedFailureJob("Synthetic timeline save failure") : null;
            java.nio.file.Path checklistFixture = "jobs-checklist-save-failure".equals(stage) ? seedFailureJob("Synthetic checklist save failure") : null;
            java.nio.file.Path unicodeDraft = "draft-unicode-compatibility".equals(stage) ? seedUnicodeDraft(false)
                : "draft-literal-labels".equals(stage) ? seedUnicodeDraft(true) : null;
            java.nio.file.Path saveDraft = stage.startsWith("draft-save-") ? seedDraftSaveFixture(stage) : null;
            java.nio.file.Path reflowDraft = stage.startsWith("draft-action-reflow") ? seedReflowDraft(stage) : null;
            java.nio.file.Path blockedDraft = "draft-picker-denied".equals(stage) ? seedDraftSaveFixture(stage) : null;
            // The preceding draft-reflow stage creates and selects a fresh paused job.
            // Use the already completed original synthetic job for both clock scales.
            if ("handoff-picker-denied".equals(stage) || stage.startsWith("elapsed-clock-scale-"))
                selectOriginalPickerFixture();
            if (stage.startsWith("jobs-name-")) jobNameProgress("starting name screen");
            Activity activity = startActivitySync(new Intent()
                .setClassName(getTargetContext(), stage.startsWith("diagnostic-")
                    ? "com.inta.mobile.DiagnosticHandoffActivity" : stage.startsWith("jobs-name-")
                    ? "com.inta.mobile.JobsActivity" : stage.startsWith("draft")
                    ? "com.inta.mobile.RepairDraftActivity" : "com.inta.mobile.JobActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            if (stage.startsWith("jobs-name-")) jobNameProgress("name screen launched");
            require(getTargetContext().checkSelfPermission("android.permission.INTERNET")
                == PackageManager.PERMISSION_DENIED, "unexpected network access");
            if ("diagnostic-import".equals(stage)) {
                if (android.os.Build.VERSION.SDK_INT >= 28) {
                    TextView title = find(activity, "PC diagnostics handoff", false);
                    runOnMainSync(() -> {
                        AccessibilityNodeInfo node = title.createAccessibilityNodeInfo();
                        require(title.isAttachedToWindow() && title.isShown()
                                && search(activity.getWindow().getDecorView(), "PC diagnostics handoff", false) == title
                                && node != null && node.getText() != null
                                && "PC diagnostics handoff".contentEquals(node.getText())
                                && node.isImportantForAccessibility() && node.isEnabled()
                                && !node.isClickable() && !node.isFocusable() && node.isHeading(),
                                "PC diagnostics handoff title is not a plain native heading");
                    });
                }
                verifyDiagnosticImport(activity);
            } else if ("diagnostic-stalled-read".equals(stage)) {
                verifyStalledDiagnosticProvider(activity);
                evidence = "Native stalled diagnostic provider: remote open and cancellation held, UI timeout/revoke/reopen responsive, no queued read, explicit authenticated retry.\n";
            } else if ("diagnostic-picker-denied".equals(stage)) {
                verifyDiagnosticPickerDenial(activity);
                evidence = "Native diagnostic picker: injected access denial and missing handler, original deadline retained, expiry respected and explicit retry authenticated.\n";
            } else if ("handoff-picker-denied".equals(stage) || "draft-picker-denied".equals(stage)) {
                verifyExportPickerDenial(activity, blockedDraft);
                evidence = "Native reviewed export picker: injected access denial and missing handler cleared consent; stale result untouched and explicit new review saved.\n";
            } else if (stage.startsWith("elapsed-clock-scale-")) {
                boolean large = stage.endsWith("-large");
                verifyElapsedClockScale(activity, large);
                evidence = "Native elapsed clock at " + (large ? "200%" : "100%")
                    + ": fixed short and long values, narrow and wide widths, no clipped text or ellipsis, normal size restored.\n";
            } else if ("timeline-record".equals(stage)) {
                find(activity, "Offline · No live connection to the PC", false);
                find(activity, "No PC status recorded for this job.", false);
                if (android.os.Build.VERSION.SDK_INT >= 28) {
                    verifyJobHeadings(activity);
                    evidence = "Native job headings verified: 3 headings, 2 plain labels.\n";
                }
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
                verifyElapsedClockLayout(activity);
                evidence += "Native elapsed clock text fits narrow width and restores its normal size.\n";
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
                if ("upgrade-select-a".equals(stage) && android.os.Build.VERSION.SDK_INT >= 28) {
                    require(repairJobsHeadingVerified, "Repair jobs heading assertion did not run");
                    evidence = "Native Repair jobs title verified as a plain accessibility heading.\n";
                }
            } else if ("jobs-name-boundary".equals(stage)) {
                verifyJobNameBoundary(activity);
                evidence = "Native job name boundary: literal overlength paste, extreme replacement refused, exact corrected name saved.\n";
            } else if ("jobs-name-existing".equals(stage)) {
                verifyExistingJobWithInvalidName(activity);
                evidence = "Native job name boundary: existing job selection retained despite invalid new name.\n";
            } else if ("jobs-name-create-storage".equals(stage)) {
                verifyJobStorageError(activity, true);
                evidence = "Native job create storage failure: trusted validation, private path hidden, unchanged index and explicit retry.\n";
            } else if ("jobs-name-switch-storage".equals(stage)) {
                verifyJobStorageError(activity, false);
                evidence = "Native job switch storage failure: private path hidden, unchanged index and explicit retry.\n";
            } else if ("jobs-checklist-save-failure".equals(stage)) {
                verifyChecklistSaveFailure(activity, checklistFixture);
                evidence = "Native checklist save failure: denied write, prior selections and bytes intact, warning survives recreation, explicit retry confirmed, no warning leak to another job.\n";
            } else if ("jobs-timeline-save-failure".equals(stage)) {
                verifyTimelineSaveFailure(activity, timelineFixture);
                evidence = "Native timeline save failure: denied write, unchanged prior bytes, recreated warning, explicit retry confirmed.\n";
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
                int launcherWindow = awaitAppearance("Classic", -1);
                press(activity, "Appearance");
                awaitAppearance("Classic", launcherWindow);
                tapOption("Full Prism");
                awaitProfile(activity, 0);
                awaitAppearance("Full Prism", -1);
                evidence = "Appearance selection verified: Classic checked; launcher Classic then Full Prism.\n";
            } else if (reflowDraft != null) {
                verifyDraftActionReflow(activity, reflowDraft, stage.endsWith("-large"));
                verifyDraftKeyboardReorder(activity, reflowDraft);
                evidence = "Native repair draft actions: narrow/wide LTR and isolated RTL geometry, complete labels, retained focus, touch cancel and reorder at "
                    + (stage.endsWith("-large") ? "200%" : "100%") + " font scale.\n"
                    + "Native keyboard reorder retains moved-row action focus on success and failed save retry.\n";
            } else if (saveDraft != null) {
                boolean correcting = stage.endsWith("-correction");
                boolean stale = stage.contains("-stale-");
                verifyDraftSaveRetry(activity, saveDraft, correcting, stale);
                evidence = "Native draft save refusal: " + (correcting ? "correction" : "add")
                    + (stale ? ", changed revision refused across recreation.\n" : ", retained input across recreation and explicit retry.\n");
            } else if ("draft-literal-labels".equals(stage)) {
                verifyLiteralDraftLabels(activity, unicodeDraft);
                evidence = "Native draft literal labels: paste/IME, bounded overage, whole-edit refusal across recreation, exact correction and reviewed export.\n";
            } else if ("draft-unicode-compatibility".equals(stage)) {
                verifyUnicodeDraft(activity, unicodeDraft);
                evidence = "Native draft Unicode: legacy bytes preserved, incompatible new label refused, explicit corrections and exact reviewed export.\n";
            } else if ("draft".equals(stage)) {
                find(activity, "Saved on this phone.", false);
                edit(activity, 3, "Scan the serviced PC");
                press(activity, "Add to draft");
                find(activity, "1. Run a malware scan · Scan the serviced PC", false);
                requireRepairDraftLiveRegion(activity, "Saved on this phone.", View.ACCESSIBILITY_LIVE_REGION_POLITE);
                // A new valid edit stays quiet, and neither an invalid length
                // message nor its correction should turn typing into announcements.
                edit(activity, 1, "New draft text");
                requireRepairDraftLiveRegion(activity, "Saved on this phone.", View.ACCESSIBILITY_LIVE_REGION_NONE);
                edit(activity, 1, "x".repeat(121));
                requireRepairDraftLiveRegion(activity,
                    "Shorten the label to 120 characters or fewer. Some symbols count as two.", View.ACCESSIBILITY_LIVE_REGION_NONE);
                require(!enabled(activity, "Review draft export"), "invalid draft label enabled export");
                edit(activity, 1, "Review printer queue");
                requireRepairDraftLiveRegion(activity, "Add the step when ready.", View.ACCESSIBILITY_LIVE_REGION_NONE);
                press(activity, "Add to draft");
                find(activity, "2. Apply a repair · Review printer queue", false);
                find(activity, "Add to draft", true);
                runOnMainSync(() -> {
                    View move = byDescription(activity.getWindow().getDecorView(), "Move step 2 up");
                    require(move != null && move.isEnabled() && move.performClick(), "cannot move second repair step");
                });
                find(activity, "1. Apply a repair · Review printer queue", false);
                requireRepairDraftLiveRegion(activity, "Saved on this phone.", View.ACCESSIBILITY_LIVE_REGION_POLITE);
                evidence = "Native repair draft Save results are polite; valid, invalid and corrected typing stays quiet.\n";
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
                requireRepairDraftLiveRegion(activity, "Reviewed draft saved.", View.ACCESSIBILITY_LIVE_REGION_POLITE);
                evidence = "Native repair draft export confirmation is a polite live region.\n";
            } else if (stage.startsWith("interrupted-billing")) {
                verifyInterruptedBilling(activity);
            } else if ("invoice".equals(stage)) {
                find(activity, "Completed. Review recorded time before billing.", false);
                find(activity, "Save invoice draft", true);
                if (android.os.Build.VERSION.SDK_INT >= 28) {
                    TextView view = find(activity, "Invoice draft", false);
                    runOnMainSync(() -> {
                        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
                        require(view.isShown() && view.isAttachedToWindow() && node != null
                                && node.getText() != null && "Invoice draft".contentEquals(node.getText())
                                && node.isImportantForAccessibility() && node.isEnabled()
                                && !node.isClickable() && !node.isFocusable() && node.isHeading(),
                                "Invoice draft is not a plain native heading");
                    });
                    evidence = "Native Invoice draft heading verified.\n";
                }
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
                requireInvoiceLiveRegion(activity, "Unsaved preview · Draft subtotal US$7.92",
                        View.ACCESSIBILITY_LIVE_REGION_NONE);
                press(activity, "Save invoice draft");
                requireInvoiceLiveRegion(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min",
                        View.ACCESSIBILITY_LIVE_REGION_POLITE);
                var invoice = getTargetContext().getNoBackupFilesDir().toPath().resolve("offline-invoice-draft.v1");
                byte[] savedBytes = Files.readAllBytes(invoice);
                require("96.00".equals(enterAmount(activity, "Hourly rate (USD)", "96.00", false)),
                        "Invoice preview edit rejected");
                requireInvoiceLiveRegion(activity, "Unsaved preview · Draft subtotal US$8.00",
                        View.ACCESSIBILITY_LIVE_REGION_NONE);
                require("95.00".equals(enterAmount(activity, "Hourly rate (USD)", "95.00", false)),
                        "Invoice preview re-entry rejected");
                requireInvoiceLiveRegion(activity, "Unsaved preview · Draft subtotal US$7.92",
                        View.ACCESSIBILITY_LIVE_REGION_NONE);
                require(Arrays.equals(savedBytes, Files.readAllBytes(invoice)), "Preview changed the saved invoice");
                require(seconds(activity)==frozen, "billing cannot rewrite recorded time");
                evidence += "Native invoice Save result is a polite live region; previews are quiet and saved bytes unchanged.\n";
            } else if ("invoice-input".equals(stage)) {
                evidence = verifyInvoiceInput(activity);
            } else if ("invoice-verify".equals(stage)) {
                requireInvoiceLiveRegion(activity, "Saved on this phone · Draft subtotal US$7.92 · 5 billable min",
                        View.ACCESSIBILITY_LIVE_REGION_NONE);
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
                if (android.os.Build.VERSION.SDK_INT >= 28) {
                    TextView view = find(activity, "Service handoff", false);
                    runOnMainSync(() -> {
                        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
                        require(view.isAttachedToWindow() && node != null && node.getText() != null
                                && "Service handoff".contentEquals(node.getText())
                                && node.isImportantForAccessibility() && node.isEnabled()
                                && !node.isClickable() && !node.isFocusable() && node.isHeading(),
                                "Service handoff is not a plain native heading");
                    });
                    evidence = "Native Service handoff heading verified.\n";
                }
                verifyHandoff(activity);
                evidence += "Handoff review warned for unsaved invoice edits; export matched the unedited review bytes.\n"
                        + "Native service handoff result exposes a polite live region.\n";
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
            result.putString("stream", "\n" + evidence + "INTA_ANDROID_ACCEPTANCE_OK " + stage + "\n");
            finish(Activity.RESULT_OK, result);
        } catch (Throwable failure) {
            result.putString("stream", "\nINTA_ANDROID_ACCEPTANCE_FAILED " + stage + " " + failure + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private FixtureSelection readJobNameFixture() throws Exception {
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
        read.setAccessible(true);
        return fixtureSelection(read.invoke(null, getTargetContext().getNoBackupFilesDir().toPath()));
    }

    private String pasteBoundaryName(Activity list, String value) {
        AtomicReference<String> actual = new AtomicReference<>();
        awaitDiagnostic("job name editor window focus", () -> {
            AtomicReference<Boolean> focused = new AtomicReference<>(false);
            runOnMainSync(() -> {
                EditText field = (EditText) byDescription(list.getWindow().getDecorView(), "New job name");
                if (field != null && list.hasWindowFocus()) focused.set(field.requestFocus());
            });
            return focused.get();
        });
        runOnMainSync(() -> {
            EditText field = (EditText) byDescription(list.getWindow().getDecorView(), "New job name");
            require(field != null && field.isEnabled(), "missing name editor");
            field.selectAll();
            list.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("synthetic name", value));
            require(field.onTextContextMenuItem(android.R.id.paste), "job name paste not handled");
            actual.set(field.getText().toString());
        });
        return actual.get();
    }

    private void jobNameProgress(String checkpoint) {
        Bundle detail = new Bundle();
        detail.putString("stream", "\nNative name fixture: " + checkpoint + "\n");
        sendStatus(1, detail);
    }

    private void verifyJobNameBoundary(Activity list) throws Exception {
        var index = getTargetContext().getNoBackupFilesDir().toPath().resolve("job-book.v1");
        byte[] before = Files.readAllBytes(index);
        FixtureSelection original = readJobNameFixture();
        String tooLong = "試".repeat(79) + "🎧";
        String exact = "試".repeat(78) + "🎧";
        try {
            find(list, "Create job", true);
            jobNameProgress("job list loaded");
            require(tooLong.equals(pasteBoundaryName(list, tooLong)), "long paste shortened");
            jobNameProgress("81-unit paste retained");
            press(list, "Create job");
            TextView warning = find(list, "Shorten the job name to 80 characters or fewer. Some symbols count as two.", false);
            runOnMainSync(() -> require(warning.isShown(), "missing name-length warning"));
            require(!list.isFinishing() && Arrays.equals(before, Files.readAllBytes(index)), "long paste created a job");
            jobNameProgress("creation refused without index change");
            require(tooLong.equals(pasteBoundaryName(list, "Z".repeat(321))), "extreme replacement changed previous text");
            press(list, "Create job");
            find(list, "Edit not applied. Re-enter a job name of up to 80 characters.", false);
            require(!list.isFinishing() && Arrays.equals(before, Files.readAllBytes(index)), "extreme edit created a job");
            jobNameProgress("extreme replacement refused");
            require(exact.equals(pasteBoundaryName(list, exact)), "valid correction lost characters");
            runOnMainSync(() -> require(!warning.isShown(), "correction did not clear warning"));
            press(list, "Create job");
            awaitDiagnostic("corrected job created", () -> list.isFinishing() || list.isDestroyed());
            FixtureSelection after = readJobNameFixture();
            require(after.confirms(original, exact, true, after), "corrected name not saved exactly");
            jobNameProgress("exact new job confirmed");
        } finally {
            if (android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
    }

    private void verifyExistingJobWithInvalidName(Activity list) throws Exception {
        FixtureSelection before = readJobNameFixture();
        String exact = "試".repeat(78) + "🎧";
        require(before.id.equals(before.uniqueId(exact)), "exact corrected job not current after reopen");
        try {
            find(list, "Create job", true);
            String tooLong = "試".repeat(79) + "🎧";
            require(tooLong.equals(pasteBoundaryName(list, tooLong)), "second long paste shortened");
            jobNameProgress("existing job selection with invalid name");
            press(list, "Repair job");
            awaitDiagnostic("existing job selected", () -> list.isFinishing() || list.isDestroyed());
            FixtureSelection after = readJobNameFixture();
            require("original".equals(after.id) && after.names.equals(before.names),
                    "invalid creation text blocked or changed an existing job selection");
        } finally {
            if (android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
    }

    private java.nio.file.Path seedUnicodeDraft(boolean literal) throws Exception {
        var root = getTargetContext().getNoBackupFilesDir().toPath().toRealPath();
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var create = type.getDeclaredMethod("create", java.nio.file.Path.class, String.class);
        var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
        var directory = type.getDeclaredMethod("directory");
        create.setAccessible(true); read.setAccessible(true); directory.setAccessible(true);
        FixtureSelection before = fixtureSelection(read.invoke(null, root));
        String title = literal ? "Synthetic literal draft" : "Synthetic Unicode draft";
        require(before.uniqueId(title) == null, "Unicode fixture already exists");
        create.invoke(null, root, title);
        Object book = read.invoke(null, root);
        FixtureSelection after = fixtureSelection(book);
        require(after.confirms(before, title, true, after), "incorrect Unicode fixture job");
        var dir = ((java.nio.file.Path) directory.invoke(book)).toRealPath();
        require(dir.equals(root.resolve("repair-jobs").resolve(after.id)) &&
                android.system.Os.getuid() != 0 &&
                android.system.Os.stat(dir.toString()).st_uid == getTargetContext().getApplicationInfo().uid,
                "not a new target-owned fixture");
        var file = dir.resolve("repair-plan-draft.v1");
        try (var out = new java.io.DataOutputStream(Files.newOutputStream(file, java.nio.file.StandardOpenOption.CREATE_NEW))) {
            out.writeInt(0x44520100); out.writeByte(literal ? 1 : 2);
            out.writeUTF("FIX"); out.writeUTF("Legacy\u2028label");
            if (!literal) { out.writeUTF("SCAN"); out.writeUTF("Legacy\ud834label"); }
        }
        return file;
    }

    private EditText literalEditor(Activity activity, boolean dialog) throws Exception {
        var field = activity.getClass().getDeclaredField(dialog ? "correctionField" : "label");
        field.setAccessible(true);
        AtomicReference<EditText> result = new AtomicReference<>();
        awaitDiagnostic("native draft editor focus", () -> {
            runOnMainSync(() -> {
                try {
                    EditText input = (EditText) field.get(activity);
                    if (input != null && input.isAttachedToWindow() && input.isShown() &&
                            input.isEnabled() && input.hasWindowFocus() && input.requestFocus()) result.set(input);
                } catch (IllegalAccessException e) { throw new AssertionError(e); }
            });
            return result.get() != null;
        });
        return result.get();
    }

    private void replaceLiteralLabel(EditText input, String value, boolean paste, String expected) {
        AtomicReference<String> actual = new AtomicReference<>();
        runOnMainSync(() -> {
            input.selectAll();
            if (paste) {
                input.getContext().getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText("Synthetic step", value));
                require(input.onTextContextMenuItem(android.R.id.paste), "native paste not handled");
            } else {
                var connection = input.onCreateInputConnection(new EditorInfo());
                require(connection != null, "native input connection unavailable");
                try { require(connection.commitText(value, 1), "IME commit not handled"); }
                finally { connection.closeConnection(); }
            }
            actual.set(input.getText().toString());
        });
        require(expected.equals(actual.get()), "unexpected draft text after " + (paste ? "paste" : "IME"));
    }

    private Activity recreateLiteralDraft(Activity initial) {
        AtomicReference<Activity> replacement = new AtomicReference<>();
        var watch = new Application.ActivityLifecycleCallbacks() {
            @Override public void onActivityResumed(Activity a) {
                if (a != initial && a.getClass() == initial.getClass()) replacement.set(a);
            }
            @Override public void onActivityCreated(Activity a, Bundle state) { }
            @Override public void onActivityStarted(Activity a) { }
            @Override public void onActivityPaused(Activity a) { }
            @Override public void onActivityStopped(Activity a) { }
            @Override public void onActivitySaveInstanceState(Activity a, Bundle state) { }
            @Override public void onActivityDestroyed(Activity a) { }
        };
        initial.getApplication().registerActivityLifecycleCallbacks(watch);
        try {
            runOnMainSync(initial::recreate);
            awaitDiagnostic("draft recreated", () -> initial.isDestroyed() && replacement.get() != null);
            return replacement.get();
        } finally { initial.getApplication().unregisterActivityLifecycleCallbacks(watch); }
    }

    private void verifyLiteralDraftLabels(Activity draft, java.nio.file.Path file) throws Exception {
        require(file != null, "missing literal draft fixture");
        String exact = "試".repeat(118) + "🎧";
        String longLabel = exact + " - only after approval";
        String oversized = "x".repeat(479) + "🎧";
        byte[] old = Files.readAllBytes(file);
        try {
            jobNameProgress("draft correction starting");
            press(draft, "Correct label on step 1");
            EditText correction = literalEditor(draft, true);
            replaceLiteralLabel(correction, longLabel, true, longLabel);
            runOnMainSync(() -> require(correction.getRootView().findViewById(android.R.id.button1).performClick(), "save correction not handled"));
            runOnMainSync(() -> require(correction.getError() != null, "no label correction guidance"));
            require(Arrays.equals(old, Files.readAllBytes(file)), "over-limit correction changed legacy draft");
            jobNameProgress("draft overlimit refused, recreating correction");
            Activity restoredCorrection = recreateLiteralDraft(draft);
            EditText retainedCorrection = literalEditor(restoredCorrection, true);
            runOnMainSync(() -> require(longLabel.contentEquals(retainedCorrection.getText())
                && retainedCorrection.getError() != null, "correction overage lost after recreation"));
            runOnMainSync(() -> require(retainedCorrection.getRootView().findViewById(android.R.id.button2).performClick(), "cancel correction not handled"));
            require(Arrays.equals(old, Files.readAllBytes(file)), "correction cancel changed legacy draft");
            press(restoredCorrection, "Correct label on step 1");
            EditText fresh = literalEditor(restoredCorrection, true);
            runOnMainSync(() -> require("Legacy\u2028label".contentEquals(fresh.getText()), "cancel lost original label"));
            replaceLiteralLabel(fresh, exact, false, exact);
            runOnMainSync(() -> require(fresh.getRootView().findViewById(android.R.id.button1).performClick(), "valid correction not handled"));
            find(restoredCorrection, "1. Apply a repair · " + exact, false);
            find(restoredCorrection, "Review draft export", true);
            byte[] corrected = Files.readAllBytes(file);
            jobNameProgress("draft exact correction saved");

            EditText entry = literalEditor(restoredCorrection, false);
            replaceLiteralLabel(entry, longLabel, false, longLabel);
            press(restoredCorrection, "Add to draft");
            find(restoredCorrection, "Shorten the label to 120 characters or fewer. Some symbols count as two.", false);
            require(!enabled(restoredCorrection, "Review draft export") && Arrays.equals(corrected, Files.readAllBytes(file)),
                    "over-limit add changed or offered the prior draft");
            replaceLiteralLabel(entry, "Pending", true, "Pending");
            replaceLiteralLabel(entry, oversized, true, "Pending");
            jobNameProgress("draft extreme replacement refused, recreating add editor");
            Activity restored = recreateLiteralDraft(restoredCorrection);
            EditText retained = literalEditor(restored, false);
            runOnMainSync(() -> require("Pending".contentEquals(retained.getText()), "rejected replacement lost previous text"));
            press(restored, "Add to draft");
            find(restored, "Edit not applied. Re-enter a label of up to 120 characters.", false);
            require(!enabled(restored, "Review draft export") && Arrays.equals(corrected, Files.readAllBytes(file)),
                    "recreation saved or offered a rejected replacement");
            String valid = "確認 · Café";
            replaceLiteralLabel(retained, valid, true, valid);
            runOnMainSync(() -> byType(restored.getWindow().getDecorView(), Spinner.class).setSelection(3));
            press(restored, "Add to draft");
            find(restored, "2. Run a malware scan · " + valid, false);
            jobNameProgress("draft corrected add saved");
            verifyTextExport(restored, "Review draft export", "Reviewed draft saved.", report ->
                require(report.equals("INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
                    + "1. Apply a repair — " + exact + "\n2. Run a malware scan — " + valid + "\n"), "unexpected corrected export"));
        } finally {
            if (android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
    }

    private java.nio.file.Path seedDraftSaveFixture(String stageName) throws Exception {
        var root = getTargetContext().getNoBackupFilesDir().toPath().toRealPath();
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
        var create = type.getDeclaredMethod("create", java.nio.file.Path.class, String.class);
        var directory = type.getDeclaredMethod("directory");
        read.setAccessible(true); create.setAccessible(true); directory.setAccessible(true);
        FixtureSelection before = fixtureSelection(read.invoke(null, root));
        String title = "Synthetic " + stageName;
        require(before.uniqueId(title) == null, "save fixture already exists");
        create.invoke(null, root, title);
        Object book = read.invoke(null, root);
        FixtureSelection after = fixtureSelection(book);
        require(after.confirms(before, title, true, after), "not a new save fixture");
        var dir = ((java.nio.file.Path) directory.invoke(book)).toRealPath();
        require(dir.equals(root.resolve("repair-jobs").resolve(after.id)) &&
                android.system.Os.getuid() != 0 &&
                android.system.Os.getuid() == getTargetContext().getApplicationInfo().uid &&
                android.system.Os.stat(dir.toString()).st_uid == android.system.Os.getuid(),
                "not a new target-owned save fixture");
        var file = dir.resolve("repair-plan-draft.v1");
        writeDraftSaveFixture(file, stageName.endsWith("-correction") ? "Legacy\u2028label" : "Existing label");
        return file;
    }

    private void writeDraftSaveFixture(java.nio.file.Path file, String text) throws Exception {
        // This writes only the disposable test's explicitly-created draft.
        var temp = Files.createTempFile(file.getParent(), "fixture-draft-", ".tmp");
        try {
            try (var out = new java.io.DataOutputStream(Files.newOutputStream(temp))) {
                out.writeInt(0x44520100); out.writeByte(1);
                out.writeUTF("FIX"); out.writeUTF(text);
            }
            Files.move(temp, file, java.nio.file.StandardCopyOption.ATOMIC_MOVE,
                    java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } finally { Files.deleteIfExists(temp); }
    }

    private void verifyDraftSaveRetry(Activity activity, java.nio.file.Path file,
            boolean correcting, boolean stale) throws Exception {
        final String retry = "Retry exact · 東京 🎧";
        final String failed = "Draft could not be saved. Previous steps are unchanged.";
        final String retryLabel = "Label not saved. Tap Save label to try again.";
        byte[] before = Files.readAllBytes(file);
        var dir = file.getParent();
        int mode = android.system.Os.stat(dir.toString()).st_mode & 07777;
        EditText input;
        if (correcting) {
            press(activity, "Correct label on step 1");
            input = literalEditor(activity, true);
            replaceLiteralLabel(input, retry, true, retry);
        } else {
            edit(activity, 3, retry);
            input = literalEditor(activity, false);
        }
        try {
            try {
                android.system.Os.chmod(dir.toString(), mode & ~0222);
                boolean denied;
                try { denied = !android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK); }
                catch (android.system.ErrnoException e) {
                    if (e.errno != android.system.OsConstants.EACCES) throw e;
                    denied = true;
                }
                require(denied && Files.isReadable(file), "draft write failure not isolated");
                if (correcting) runOnMainSync(() -> require(input.getRootView()
                    .findViewById(android.R.id.button1).performClick(), "correction save not handled"));
                else press(activity, "Add to draft");
                find(activity, failed, false);
                if (!correcting) requireRepairDraftLiveRegion(activity, failed, View.ACCESSIBILITY_LIVE_REGION_POLITE);
                require(Arrays.equals(before, Files.readAllBytes(file)), "failed save changed previous draft");
                runOnMainSync(() -> {
                    require(input.isShown() && input.isEnabled() && retry.contentEquals(input.getText()),
                            "failed save lost the editor or entered text");
                    if (correcting) require(retryLabel.contentEquals(input.getError())
                        && input.getRootView().findViewById(android.R.id.button1).isEnabled(),
                        "failed correction not ready for explicit retry");
                });
            } finally { android.system.Os.chmod(dir.toString(), mode); }
            require(android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK),
                    "test fixture permission not restored");
            require(Arrays.equals(before, Files.readAllBytes(file)), "failed save retried automatically");
            jobNameProgress("draft save refused, fixture write access restored");
            if (stale) writeDraftSaveFixture(file, correcting ? "Changed\u2028legacy" : "Changed saved label");
            byte[] expected = Files.readAllBytes(file);
            Activity restored = recreateLiteralDraft(activity);
            if (stale) {
                if (correcting) {
                    find(restored, "Correct label on step 1", true);
                    var field = restored.getClass().getDeclaredField("correction");
                    field.setAccessible(true);
                    runOnMainSync(() -> {
                        try {
                            android.app.AlertDialog dialog = (android.app.AlertDialog) field.get(restored);
                            require(dialog == null || !dialog.isShowing(), "stale correction dialog revived");
                        } catch (IllegalAccessException e) { throw new AssertionError(e); }
                    });
                    press(restored, "Correct label on step 1");
                    EditText fresh = literalEditor(restored, true);
                    runOnMainSync(() -> {
                        require("Changed\u2028legacy".contentEquals(fresh.getText()), "new revision reused old correction text");
                        require(fresh.getRootView().findViewById(android.R.id.button2).performClick(), "cancel not handled");
                    });
                } else {
                    find(restored, "The saved plan changed. Review it before adding another step.", false);
                    find(restored, "1. Apply a repair · Changed saved label", false);
                    EditText fresh = literalEditor(restored, false);
                    runOnMainSync(() -> require(fresh.length() == 0, "stale add text revived"));
                }
                require(Arrays.equals(expected, Files.readAllBytes(file)), "stale editor overwrote changed revision");
                return;
            }
            find(restored, failed, false);
            EditText retained = literalEditor(restored, correcting);
            runOnMainSync(() -> {
                require(retry.contentEquals(retained.getText()), "recreation lost unsaved input");
                if (correcting) require(retryLabel.contentEquals(retained.getError()), "recreation lost correction retry warning");
            });
            require(Arrays.equals(before, Files.readAllBytes(file)), "recreation replayed failed save");
            if (correcting) runOnMainSync(() -> require(retained.getRootView()
                .findViewById(android.R.id.button1).performClick(), "explicit correction retry not handled"));
            else press(restored, "Add to draft");
            find(restored, correcting ? "1. Apply a repair · " + retry : "2. Run a malware scan · " + retry, false);
            find(restored, "Saved on this phone.", false);
            try (var in = new java.io.DataInputStream(Files.newInputStream(file))) {
                require(in.readInt() == 0x44520100 && in.readUnsignedByte() == (correcting ? 1 : 2)
                    && "FIX".equals(in.readUTF()), "retry draft structure changed");
                if (!correcting) require("Existing label".equals(in.readUTF()) && "SCAN".equals(in.readUTF()),
                    "retry changed previous step or type");
                require(retry.equals(in.readUTF()) && in.read() == -1, "retry not saved exactly once");
            }
        } finally {
            if (correcting && android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
    }

    private java.nio.file.Path seedReflowDraft(String stageName) throws Exception {
        var file = seedDraftSaveFixture(stageName);
        // Only the fresh synthetic job produced by the fixture is populated.
        try (var out = new java.io.DataOutputStream(Files.newOutputStream(file))) {
            out.writeInt(0x44520100); out.writeByte(3);
            out.writeUTF("FIX"); out.writeUTF("First step");
            out.writeUTF("SCAN"); out.writeUTF("Second step");
            out.writeUTF("OPTIMIZE"); out.writeUTF("Third step");
        }
        return file;
    }

    private static void layoutDraftRow(android.widget.LinearLayout row, int width) {
        for (int i = 0; i < 2; i++) {
            row.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
            row.layout(0, 0, width, row.getMeasuredHeight());
        }
    }

    private static void requireDraftActionFits(android.widget.LinearLayout row, TextView button, String title) {
        var layout = button.getLayout();
        require(title.contentEquals(button.getText()) && button.getLeft() >= 0 && button.getRight() <= row.getWidth()
            && button.getTop() >= 0 && button.getBottom() <= row.getHeight() && layout != null
            && layout.getLineCount() > 0 && layout.getLineEnd(layout.getLineCount()-1) == title.length()
            && layout.getHeight() <= button.getHeight() - button.getCompoundPaddingTop() - button.getCompoundPaddingBottom() + 1,
            "action bounds or complete label missing: " + title);
        for (int i = 0; i < layout.getLineCount(); i++)
            require(layout.getEllipsisCount(i) == 0, "action label ellipsized: " + title);
    }

    private static void tapDraftRow(android.widget.LinearLayout row, View child) {
        float x = (child.getLeft() + child.getRight()) / 2f;
        float y = (child.getTop() + child.getBottom()) / 2f;
        long time = SystemClock.uptimeMillis();
        MotionEvent down = MotionEvent.obtain(time, time, MotionEvent.ACTION_DOWN, x, y, 0);
        MotionEvent up = MotionEvent.obtain(time, time + 10, MotionEvent.ACTION_UP, x, y, 0);
        try {
            require(row.dispatchTouchEvent(down) && row.dispatchTouchEvent(up), "narrow row did not handle touch");
        } finally { down.recycle(); up.recycle(); }
    }

    private void verifyDraftActionReflow(Activity activity, java.nio.file.Path file, boolean large) throws Exception {
        byte[] old = Files.readAllBytes(file);
        require(Math.abs(activity.getResources().getConfiguration().fontScale - (large ? 2f : 1f)) < .02f,
            "unexpected native guest font scale");
        find(activity, "2. Run a malware scan · Second step", false);
        find(activity, "Add to draft", true);
        AtomicReference<View> move = new AtomicReference<>();
        runOnMainSync(() -> {
            View root = activity.getWindow().getDecorView();
            TextView up = (TextView) byDescription(root, "Move step 2 up");
            TextView down = (TextView) byDescription(root, "Move step 2 down");
            TextView remove = (TextView) byDescription(root, "Remove step 2");
            require(up != null && down != null && remove != null && up.isEnabled() && down.isEnabled() && remove.isEnabled(),
                    "middle repair row not fully actionable");
            var row = (android.widget.LinearLayout) up.getParent();
            require(row == down.getParent() && row == remove.getParent(), "action row children not shared");
            int left=row.getLeft(), top=row.getTop(), right=row.getRight(), bottom=row.getBottom();
            int width=row.getMeasuredWidth(), height=row.getMeasuredHeight(), direction=row.getLayoutDirection();
            float dp=row.getResources().getDisplayMetrics().density;
            int narrow=Math.round(160*dp), wide=Math.round(560*dp);
            try {
                row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
                layoutDraftRow(row, wide);
                require(row.getOrientation() == android.widget.LinearLayout.HORIZONTAL &&
                    up.getRight() <= down.getLeft() && down.getRight() <= remove.getLeft(), "wide row not horizontal");
                require(down.requestFocusFromTouch() && down.isFocused(), "native focus not established");
                layoutDraftRow(row, narrow);
                require(row.getOrientation() == android.widget.LinearLayout.VERTICAL
                    && up.getBottom() <= down.getTop() && down.getBottom() <= remove.getTop()
                    && down.isFocused(), "narrow stack or focus failed");
                requireDraftActionFits(row, up, "Up");
                requireDraftActionFits(row, down, "Down");
                requireDraftActionFits(row, remove, "Remove");
                layoutDraftRow(row, wide);
                require(row.getOrientation() == android.widget.LinearLayout.HORIZONTAL && down.isFocused()
                    && row.getChildAt(0) == up && row.getChildAt(1) == down && row.getChildAt(2) == remove,
                    "reflow replaced controls or lost focus");
                requireDraftActionFits(row, up, "Up");
                requireDraftActionFits(row, down, "Down");
                requireDraftActionFits(row, remove, "Remove");
                // Android ignores explicit RTL direction unless the application
                // advertises RTL support. The shipped app currently does not.
                // Verify that baseline, then opt in only this in-process test
                // instance long enough to exercise the real row's RTL layout.
                var info = row.getContext().getApplicationInfo();
                int oldFlags = info.flags;
                require((oldFlags & android.content.pm.ApplicationInfo.FLAG_SUPPORTS_RTL) == 0,
                    "shipped RTL policy changed; qualify the application-wide layout separately");
                row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
                layoutDraftRow(row, wide);
                require(row.getLayoutDirection() == View.LAYOUT_DIRECTION_LTR &&
                    up.getRight() <= down.getLeft() && down.getRight() <= remove.getLeft(),
                    "current manifest compatibility mode did not retain LTR");
                try {
                    info.flags = oldFlags | android.content.pm.ApplicationInfo.FLAG_SUPPORTS_RTL;
                    row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
                    layoutDraftRow(row, wide);
                    row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
                    layoutDraftRow(row, wide);
                    require(row.getLayoutDirection() == View.LAYOUT_DIRECTION_RTL
                        && row.getOrientation() == android.widget.LinearLayout.HORIZONTAL
                        && remove.getRight() <= down.getLeft() && down.getRight() <= up.getLeft(),
                        "isolated RTL wide order invalid; resolved=" + row.getLayoutDirection()
                            + " positions=" + up.getLeft() + "/" + down.getLeft() + "/" + remove.getLeft());
                    layoutDraftRow(row, narrow);
                    require(row.getLayoutDirection() == View.LAYOUT_DIRECTION_RTL
                        && row.getOrientation() == android.widget.LinearLayout.VERTICAL
                        && up.getBottom() <= down.getTop() && down.getBottom() <= remove.getTop(),
                        "isolated RTL narrow order invalid");
                    requireDraftActionFits(row, up, "Up");
                    requireDraftActionFits(row, down, "Down");
                    requireDraftActionFits(row, remove, "Remove");
                } finally {
                    info.flags = oldFlags;
                    row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
                }
                layoutDraftRow(row, narrow);
                require(row.getLayoutDirection() == View.LAYOUT_DIRECTION_LTR &&
                    row.getOrientation() == android.widget.LinearLayout.VERTICAL,
                    "shipped direction or narrow layout not restored");
                tapDraftRow(row, remove);
                move.set(up);
            } finally {
                row.setLayoutDirection(direction);
                row.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
                row.layout(left, top, right, bottom);
                row.requestLayout();
            }
        });
        clickDialog("Keep", "android:id/button2");
        require(Arrays.equals(old, Files.readAllBytes(file)), "canceled narrow remove changed draft");
        runOnMainSync(() -> require(move.get() != null && move.get().performClick(), "reflowed move action not handled"));
        find(activity, "1. Run a malware scan · Second step", false);
        find(activity, "2. Apply a repair · First step", false);
        find(activity, "3. Apply an optimization · Third step", false);
        find(activity, "Saved on this phone.", false);
        try (var in = new java.io.DataInputStream(Files.newInputStream(file))) {
            require(in.readInt() == 0x44520100 && in.readUnsignedByte() == 3
                && "SCAN".equals(in.readUTF()) && "Second step".equals(in.readUTF())
                && "FIX".equals(in.readUTF()) && "First step".equals(in.readUTF())
                && "OPTIMIZE".equals(in.readUTF()) && "Third step".equals(in.readUTF()) && in.read() == -1,
                "reflowed action persisted wrong ordering");
        }
    }


    private View focusDraftAction(Activity activity, String description) throws Exception {
        AtomicReference<View> selected = new AtomicReference<>();
        runOnMainSync(() -> {
            View action = byDescription(activity.getWindow().getDecorView(), description);
            require(action != null && action.isEnabled() && action.requestFocusFromTouch()
                && action.isFocused(), "could not focus native draft action: " + description);
            selected.set(action);
        });
        return selected.get();
    }

    private void requireDraftActionFocus(Activity activity, String description) throws Exception {
        runOnMainSync(() -> {
            View target = byDescription(activity.getWindow().getDecorView(), description);
            View focused = activity.getCurrentFocus();
            require(target != null && target.isAttachedToWindow() && target.isShown() && target.isEnabled()
                && focused == target && target.isFocused(),
                "draft action focus not restored: " + description + "; actual="
                    + (focused == null ? "none" : focused.getContentDescription()));
        });
    }

    private View navigateToAppearanceWhileSaving(Activity activity, java.lang.reflect.Field inputField) {
        AtomicReference<View> appearance = new AtomicReference<>(), initial = new AtomicReference<>();
        long[] beforeInput = new long[1];
        runOnMainSync(() -> {
            View target = search(activity.getWindow().getDecorView(), "Appearance", false);
            View current = activity.getCurrentFocus();
            require(target != null && target.isAttachedToWindow() && target.isShown() && target.isEnabled(),
                "Appearance is not an enabled native target while saving");
            require(current != null && current.isAttachedToWindow() && current.isEnabled() && current.isFocused(),
                "no enabled native automatic fallback to navigate from");
            appearance.set(target);
            initial.set(current);
            try { beforeInput[0] = inputField.getLong(activity); }
            catch (IllegalAccessException error) { throw new AssertionError(error); }
        });
        // Depending on viewport/font size, Android may transfer focus to a
        // different enabled ancestor. Use only real Tab input to reach the
        // existing Appearance action; do not requestFocus on it in the fixture.
        AtomicReference<View> after = new AtomicReference<>();
        StringBuilder trace = new StringBuilder();
        for (int step = 0; step < 8; step++) {
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_TAB);
            runOnMainSync(() -> {
                View current = activity.getCurrentFocus(), target = appearance.get();
                after.set(current);
                Rect bounds = new Rect();
                long generation;
                try { generation = inputField.getLong(activity); }
                catch (IllegalAccessException error) { throw new AssertionError(error); }
                trace.append(" [initial=").append(current == initial.get())
                    .append(" target=").append(current == target)
                    .append(" null=").append(current == null)
                    .append(" scroll=").append(current instanceof android.widget.ScrollView)
                    .append(" button=").append(current instanceof Button)
                    .append(" enabled=").append(current != null && current.isEnabled())
                    .append(" attached=").append(current != null && current.isAttachedToWindow())
                    .append(" focused=").append(current != null && current.isFocused())
                    .append(" targetAttached=").append(target.isAttachedToWindow())
                    .append(" targetShown=").append(target.isShown())
                    .append(" targetRect=").append(target.getGlobalVisibleRect(bounds) && !bounds.isEmpty())
                    .append(" inputDelta=").append(generation - beforeInput[0]).append("]");
            });
            if (after.get() == appearance.get()) break;
        }
        runOnMainSync(() -> {
            try { require(inputField.getLong(activity) > beforeInput[0], "Tab was not delivered to the Activity"); }
            catch (IllegalAccessException error) { throw new AssertionError(error); }
            View target = appearance.get();
            Rect visible = new Rect();
            require(after.get() == target && activity.getCurrentFocus() == target && target.isFocused()
                && target.isEnabled() && target.getGlobalVisibleRect(visible) && !visible.isEmpty(),
                "native Tab did not reach the visible Appearance action; " + trace);
            if (initial.get() != target)
                require(activity.getCurrentFocus() != initial.get(), "native Tab did not move from distinct automatic focus");
        });
        return appearance.get();
    }

    private void verifyDraftKeyboardReorder(Activity activity, java.nio.file.Path file) throws Exception {
        // The existing geometry test just moved the synthetic Second step to slot 1.
        // Move the current middle step down using native input; at the boundary,
        // its Down action is disabled, so its Up action must retain focus.
        focusDraftAction(activity, "Move step 2 down");
        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
        find(activity, "3. Apply a repair · First step", false);
        find(activity, "Saved on this phone.", false);
        requireDraftActionFocus(activity, "Move step 3 up");
        byte[] before = Files.readAllBytes(file);
        try (var in = new java.io.DataInputStream(Files.newInputStream(file))) {
            require(in.readInt() == 0x44520100 && in.readUnsignedByte() == 3
                && "SCAN".equals(in.readUTF()) && "Second step".equals(in.readUTF())
                && "OPTIMIZE".equals(in.readUTF()) && "Third step".equals(in.readUTF())
                && "FIX".equals(in.readUTF()) && "First step".equals(in.readUTF()) && in.read() == -1,
                "keyboard move persisted wrong ordering");
        }
        // Isolate the same synthetic fixture directory, never an owner file.
        var dir = file.getParent();
        int mode = android.system.Os.stat(dir.toString()).st_mode & 07777;
        try {
            android.system.Os.chmod(dir.toString(), mode & ~0222);
            boolean denied;
            try { denied = !android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK); }
            catch (android.system.ErrnoException e) {
                if (e.errno != android.system.OsConstants.EACCES) throw e;
                denied = true;
            }
            require(denied && Files.isReadable(file), "keyboard reorder failure not isolated");
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
            find(activity, "Draft could not be saved. Previous steps are unchanged.", false);
            require(Arrays.equals(before, Files.readAllBytes(file)), "refused keyboard move changed bytes");
            find(activity, "3. Apply a repair · First step", false);
            requireDraftActionFocus(activity, "Move step 3 up");
        } finally { android.system.Os.chmod(dir.toString(), mode); }
        require(android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK),
            "keyboard fixture permission not restored");
        require(Arrays.equals(before, Files.readAllBytes(file)), "refused keyboard move retried itself");
        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
        find(activity, "2. Apply a repair · First step", false);
        find(activity, "Saved on this phone.", false);
        requireDraftActionFocus(activity, "Move step 2 up");
        try (var in = new java.io.DataInputStream(Files.newInputStream(file))) {
            require(in.readInt() == 0x44520100 && in.readUnsignedByte() == 3
                && "SCAN".equals(in.readUTF()) && "Second step".equals(in.readUTF())
                && "FIX".equals(in.readUTF()) && "First step".equals(in.readUTF())
                && "OPTIMIZE".equals(in.readUTF()) && "Third step".equals(in.readUTF()) && in.read() == -1,
                "explicit retry persisted wrong ordering");
        }

        // Hold only the isolated synthetic draft's disk executor so native
        // input during the pending save is deterministic, never a timing race.
        var diskField = activity.getClass().getDeclaredField("DISK");
        diskField.setAccessible(true);
        var disk = (java.util.concurrent.Executor) diskField.get(null);
        var inputField = activity.getClass().getDeclaredField("focusInputGeneration");
        inputField.setAccessible(true);
        var entered = new java.util.concurrent.CountDownLatch(1);
        var release = new java.util.concurrent.CountDownLatch(1);
        byte[] retryBytes = Files.readAllBytes(file);
        disk.execute(() -> {
            entered.countDown();
            try { release.await(15, java.util.concurrent.TimeUnit.SECONDS); }
            catch (InterruptedException error) { Thread.currentThread().interrupt(); }
        });
        AtomicReference<View> elsewhere = new AtomicReference<>();
        try {
            require(entered.await(5, java.util.concurrent.TimeUnit.SECONDS), "test save gate not entered");
            focusDraftAction(activity, "Move step 2 down");
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
            find(activity, "Saving draft…", false);
            elsewhere.set(navigateToAppearanceWhileSaving(activity, inputField));
            require(Arrays.equals(retryBytes, Files.readAllBytes(file)), "test save was not held through Tab");
        } finally { release.countDown(); }
        find(activity, "3. Apply a repair · First step", false);
        find(activity, "Saved on this phone.", false);
        runOnMainSync(() -> require(activity.getCurrentFocus() == elsewhere.get()
            && elsewhere.get().isFocused(), "reorder stole focus from another control after native Tab"));

        // To prove actual movement to a distinct enabled native target, use
        // the existing Appearance dialog. No test-only controls or enabled
        // edit actions are injected, and no preference option is selected.
        var dialogEntered = new java.util.concurrent.CountDownLatch(1);
        var dialogRelease = new java.util.concurrent.CountDownLatch(1);
        byte[] beforeDialog = Files.readAllBytes(file);
        var prefs = getTargetContext().getSharedPreferences("optics-v1", 0);
        int profile = prefs.getInt("profile", 0);
        disk.execute(() -> {
            dialogEntered.countDown();
            try { dialogRelease.await(20, java.util.concurrent.TimeUnit.SECONDS); }
            catch (InterruptedException error) { Thread.currentThread().interrupt(); }
        });
        AtomicReference<AccessibilityNodeInfo> dialogFocus = new AtomicReference<>();
        int[] draftWindow = new int[1];
        try {
            require(dialogEntered.await(5, java.util.concurrent.TimeUnit.SECONDS), "dialog save gate not entered");
            focusDraftAction(activity, "Move step 3 up");
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
            find(activity, "Saving draft…", false);
            require(navigateToAppearanceWhileSaving(activity, inputField) == elsewhere.get(),
                "native navigation changed the Appearance control identity");
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            require(root != null && root.getWindowId() >= 0, "draft window unavailable");
            draftWindow[0] = root.getWindowId();
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_DPAD_CENTER);
            awaitDiagnostic("distinct native Appearance dialog", () -> {
                var active = getUiAutomation().getRootInActiveWindow();
                return active != null && active.getWindowId() != draftWindow[0]
                    && TextUtils.equals(active.getPackageName(), getTargetContext().getPackageName())
                    && profile >= 0 && profile < APPEARANCE_CHOICES.length
                    && appearanceRows(active, 0, APPEARANCE_CHOICES[profile], getTargetContext().getPackageName())
                        == APPEARANCE_CHOICES.length
                    && active.findAccessibilityNodeInfosByText("Close").stream().anyMatch(node ->
                        node.isVisibleToUser() && node.isEnabled() && "Close".equalsIgnoreCase(String.valueOf(node.getText())));
            });
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_TAB);
            awaitDiagnostic("distinct enabled native dialog focus", () -> {
                var active = getUiAutomation().getRootInActiveWindow();
                var focused = active == null ? null : active.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
                if (focused == null || !focused.isFocused() || !focused.isEnabled() || !focused.isVisibleToUser()
                        || focused.getWindowId() == draftWindow[0]) return false;
                dialogFocus.set(focused);
                return true;
            });
            require(Arrays.equals(beforeDialog, Files.readAllBytes(file)), "test save was not held through native dialog navigation");
        } finally { dialogRelease.countDown(); }
        find(activity, "2. Apply a repair · First step", false);
        find(activity, "Saved on this phone.", false);
        var active = getUiAutomation().getRootInActiveWindow();
        var focused = active == null ? null : active.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        require(focused != null && focused.equals(dialogFocus.get()) && focused.isFocused()
            && focused.isEnabled() && focused.isVisibleToUser(), "reorder stole focus from distinct native dialog control");
        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        awaitDiagnostic("return to saved draft without selecting Appearance", () -> {
            var root = getUiAutomation().getRootInActiveWindow();
            return root != null && root.getWindowId() == draftWindow[0];
        });
        require(prefs.getInt("profile", 0) == profile, "test changed Appearance");
        try (var in = new java.io.DataInputStream(Files.newInputStream(file))) {
            require(in.readInt() == 0x44520100 && in.readUnsignedByte() == 3
                && "SCAN".equals(in.readUTF()) && "Second step".equals(in.readUTF())
                && "FIX".equals(in.readUTF()) && "First step".equals(in.readUTF())
                && "OPTIMIZE".equals(in.readUTF()) && "Third step".equals(in.readUTF()) && in.read() == -1,
                "reorder under dialog persisted wrong ordering");
        }
    }


    private void setCorrection(Activity activity, String text) throws Exception {
        var field = activity.getClass().getDeclaredField("correctionField");
        field.setAccessible(true);
        runOnMainSync(() -> {
            try {
                EditText input = (EditText) field.get(activity);
                require(input != null && input.isShown(), "correction editor not shown");
                input.setText(text);
                require(text.contentEquals(input.getText()), "correction changed text");
            } catch (IllegalAccessException e) { throw new AssertionError(e); }
        });
    }

    private void verifyUnicodeDraft(Activity activity, java.nio.file.Path file) throws Exception {
        require(file != null, "missing isolated Unicode fixture");
        byte[] before = Files.readAllBytes(file);
        find(activity, "Correct label on step 1", true);
        find(activity, "Correct label on step 2", true);
        TextView export = find(activity, "Review draft export", false);
        runOnMainSync(() -> require(!export.isEnabled(), "legacy incompatible draft offered export"));
        require(Arrays.equals(before, Files.readAllBytes(file)), "reading legacy labels changed bytes");
        edit(activity, 1, "New\u2029incompatible");
        press(activity, "Add to draft");
        find(activity, "Replace the line break or incomplete character in this label.", false);
        require(Arrays.equals(before, Files.readAllBytes(file)), "incompatible add changed data");
        edit(activity, 1, "");
        String first = "Cafe\u0301 · 東京 · 🎧";
        String second = "🎧".repeat(60);
        press(activity, "Correct label on step 1");
        setCorrection(activity, first);
        clickDialog("Cancel", "android:id/button2");
        require(Arrays.equals(before, Files.readAllBytes(file)), "correction cancellation changed bytes");
        press(activity, "Correct label on step 1");
        setCorrection(activity, first);
        clickDialog("Save label", "android:id/button1");
        find(activity, "1. Apply a repair · " + first, false);
        find(activity, "Correct label on step 2", true);
        runOnMainSync(() -> require(!export.isEnabled(), "partly corrected legacy draft offered export"));
        try (var input = new java.io.DataInputStream(Files.newInputStream(file))) {
            require(input.readInt() == 0x44520100 && input.readUnsignedByte() == 2
                && "FIX".equals(input.readUTF()) && first.equals(input.readUTF())
                && "SCAN".equals(input.readUTF()) && "Legacy\ud834label".equals(input.readUTF())
                && input.read() == -1, "first correction changed untouched legacy label");
        }
        press(activity, "Correct label on step 2");
        setCorrection(activity, second);
        clickDialog("Save label", "android:id/button1");
        find(activity, "2. Run a malware scan · " + second, false);
        find(activity, "Review draft export", true);
        String wanted = "INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
            + "1. Apply a repair — " + first + "\n2. Run a malware scan — " + second + "\n";
        verifyTextExport(activity, "Review draft export", "Reviewed draft saved.",
                report -> require(wanted.equals(report), "reviewed Unicode export was not exact"));
    }

    // Only the disposable fixture is made read-only. The real app index and
    // existing job directories stay writable and are not changed by this test.
    private void verifyJobStorageError(Activity list, boolean create) throws Exception {
        var root = getTargetContext().getNoBackupFilesDir().toPath().toRealPath();
        var appIndex = root.resolve("job-book.v1");
        byte[] appBefore = Files.readAllBytes(appIndex);
        var fixture = Files.createTempDirectory(getTargetContext().getCacheDir().toPath(), "job-error-").toRealPath();
        var index = fixture.resolve("job-book.v1");
        Files.copy(appIndex, index);
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
        read.setAccessible(true);
        FixtureSelection before = fixtureSelection(read.invoke(null, fixture));
        var parent = Files.createDirectory(fixture.resolve("repair-jobs"));
        for (String id : before.names.keySet())
            if (!"original".equals(id)) Files.createDirectory(parent.resolve(id));
        var deniedDir = create ? parent : fixture;
        require(android.system.Os.getuid() != 0
                && android.system.Os.getuid() == getTargetContext().getApplicationInfo().uid
                && android.system.Os.stat(deniedDir.toString()).st_uid == android.system.Os.getuid(),
                "not a disposable target-owned fixture");
        int mode = android.system.Os.stat(deniedDir.toString()).st_mode & 07777;
        byte[] old = Files.readAllBytes(index);
        String target = create ? "Synthetic retry after storage failure" : "試".repeat(78) + "🎧";
        String action = create ? "Create job" : target;
        String message = create ? "Could not create the job. Check storage and try again."
                                : "Could not switch jobs. Check storage and try again.";
        try {
            find(list, "Create job", true);
            if (!create) {
                require(before.uniqueId(target) != null && !before.id.equals(before.uniqueId(target)),
                        "switch fixture needs a distinct known job");
                find(list, target, true);
            }
            // Point the already loaded native screen at an independent copy of
            // its synthetic index. No test hook exists in production.
            var field = list.getClass().getDeclaredField("root");
            field.setAccessible(true);
            runOnMainSync(() -> {
                try { field.set(list, fixture); }
                catch (IllegalAccessException e) { throw new AssertionError(e); }
            });
            if (create) {
                require("Repair job".equals(pasteBoundaryName(list, "Repair job")), "duplicate input changed");
                press(list, action);
                find(list, "A job with that name already exists.", false);
                require(Arrays.equals(old, Files.readAllBytes(index)), "duplicate changed index");
                require(target.equals(pasteBoundaryName(list, target)), "retry name changed");
            }
            try {
                android.system.Os.chmod(deniedDir.toString(), mode & ~0222);
                boolean denied;
                try { denied = !android.system.Os.access(deniedDir.toString(), android.system.OsConstants.W_OK); }
                catch (android.system.ErrnoException e) {
                    if (e.errno != android.system.OsConstants.EACCES) throw e;
                    denied = true;
                }
                require(denied && Files.isReadable(index), "write denial not isolated");
                press(list, action);
                TextView warning = find(list, message, false);
                runOnMainSync(() -> require(warning.isShown() &&
                    warning.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    "storage warning not visible or announced"));
                require(!list.isFinishing() && Arrays.equals(old, Files.readAllBytes(index)),
                        "failed storage operation changed the index");
                if (create) runOnMainSync(() -> {
                    EditText input = (EditText) byDescription(list.getWindow().getDecorView(), "New job name");
                    require(input != null && target.contentEquals(input.getText()), "retry input lost");
                });
            } finally { android.system.Os.chmod(deniedDir.toString(), mode); }
            require(android.system.Os.access(deniedDir.toString(), android.system.OsConstants.W_OK),
                    "fixture write access not restored");
            require(Arrays.equals(old, Files.readAllBytes(index)), "failure was replayed automatically");
            press(list, action);
            awaitDiagnostic("explicit storage retry completed", () -> list.isFinishing() || list.isDestroyed());
            FixtureSelection after = fixtureSelection(read.invoke(null, fixture));
            require(after.confirms(before, target, create, after), "retry did not preserve job identity");
            require(Arrays.equals(appBefore, Files.readAllBytes(appIndex)), "real fixture index was changed");
        } finally {
            if (create && android.os.Build.VERSION.SDK_INT >= 28)
                runOnMainSync(() -> getTargetContext().getSystemService(ClipboardManager.class).clearPrimaryClip());
        }
    }

    // End-of-suite fixture: the new job and every file are owned by this disposable
    // emulator's target app. Never change the app root or an existing job directory.
    private java.nio.file.Path seedFailureJob(String title) throws Exception {
        java.nio.file.Path root = getTargetContext().getNoBackupFilesDir().toPath().toRealPath();
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
        var create = type.getDeclaredMethod("create", java.nio.file.Path.class, String.class);
        var directory = type.getDeclaredMethod("directory");
        read.setAccessible(true); create.setAccessible(true); directory.setAccessible(true);
        FixtureSelection before = fixtureSelection(read.invoke(null, root));
        require(before.uniqueId(title) == null, "timeline fixture job already exists");
        create.invoke(null, root, title);
        Object book = read.invoke(null, root);
        FixtureSelection after = fixtureSelection(book);
        require(after.confirms(before, title, true, after), "timeline fixture identity not new");
        java.nio.file.Path dir = ((java.nio.file.Path) directory.invoke(book)).toRealPath();
        require(dir.equals(root.resolve("repair-jobs").resolve(after.id)) && Files.isDirectory(dir)
                && !Files.exists(dir.resolve("offline-timeline.v1"))
                && android.system.Os.stat(dir.toString()).st_uid == android.system.Os.getuid()
                && android.system.Os.getuid() == getTargetContext().getApplicationInfo().uid
                && android.system.Os.getuid() != 0, "not a fresh target-owned timeline fixture");
        return dir;
    }

    private void verifyChecklistSaveFailure(Activity activity, java.nio.file.Path dir) throws Exception {
        require(dir != null, "missing synthetic checklist fixture");
        find(activity, "Synthetic checklist save failure", false);
        find(activity, "0 of 6 complete", false);
        press(activity, "Confirm scope and back up");
        find(activity, "1 of 6 complete", false);
        require(checked(activity), "initial checklist save missing");
        var file = dir.resolve("offline-job.v2");
        byte[] old = Files.readAllBytes(file);
        int mode = android.system.Os.stat(dir.toString()).st_mode & 07777;
        String warning = "Could not save this checklist change. Previous selections are unchanged.";
        try {
            android.system.Os.chmod(dir.toString(), mode & ~0222);
            boolean denied;
            try { denied = !android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK); }
            catch (android.system.ErrnoException e) {
                if (e.errno != android.system.OsConstants.EACCES) throw e;
                denied = true;
            }
            require(denied && Files.isReadable(file), "fixture did not isolate checklist write denial");
            press(activity, "Scan and remove threats");
            find(activity, warning, false);
            find(activity, "1 of 6 complete", false);
            TextView second = find(activity, "Scan and remove threats", true);
            runOnMainSync(() -> require(second instanceof CheckBox && !((CheckBox)second).isChecked(),
                    "rejected checkbox still checked"));
            require(checked(activity) && Arrays.equals(old, Files.readAllBytes(file)),
                    "failed checklist save altered prior selection or saved bytes");
        } finally {
            android.system.Os.chmod(dir.toString(), mode);
        }
        require(android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK),
                "fixture permissions were not restored");
        Bundle deniedProof = new Bundle();
        deniedProof.putString("stream", "\nChecklist save denial confirmed prior selections and unchanged bytes before recreation.\n");
        sendStatus(1, deniedProof);
        Activity fresh = recreateLiteralDraft(activity);
        find(fresh, "Synthetic checklist save failure", false);
        find(fresh, "1 of 6 complete", false);
        TextView notice = find(fresh, warning, false);
        runOnMainSync(() -> require(notice.isShown()
                && notice.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE,
                "recreated checklist save warning is not a visible polite live region"));
        require(checked(fresh) && Arrays.equals(old, Files.readAllBytes(file)),
                "recreation replayed failed checklist write");
        press(fresh, "Scan and remove threats");
        find(fresh, "2 of 6 complete", false);
        TextView committed = find(fresh, "Scan and remove threats", true);
        runOnMainSync(() -> require(committed instanceof CheckBox && ((CheckBox)committed).isChecked()
                && !notice.isShown(), "explicit retry did not commit and clear warning"));
        require(checked(fresh) && !Arrays.equals(old, Files.readAllBytes(file)),
                "explicit retry did not update synthetic saved selections");

        // A later warning must not leak to a different saved job, even though
        // the old screen is recreated after real job-selector navigation.
        byte[] twoChecks = Files.readAllBytes(file);
        try {
            android.system.Os.chmod(dir.toString(), mode & ~0222);
            press(fresh, "Diagnose and repair the reported issue");
            find(fresh, warning, false);
            find(fresh, "2 of 6 complete", false);
            require(Arrays.equals(twoChecks, Files.readAllBytes(file)),
                    "second failure altered the confirmed checklist");
        } finally {
            android.system.Os.chmod(dir.toString(), mode);
        }
        AtomicReference<Activity> replacement = new AtomicReference<>();
        var watch = new Application.ActivityLifecycleCallbacks() {
            @Override public void onActivityResumed(Activity a) {
                if (a != fresh && a.getClass() == fresh.getClass()) replacement.set(a);
            }
            @Override public void onActivityCreated(Activity a, Bundle state) { }
            @Override public void onActivityStarted(Activity a) { }
            @Override public void onActivityPaused(Activity a) { }
            @Override public void onActivityStopped(Activity a) { }
            @Override public void onActivitySaveInstanceState(Activity a, Bundle state) { }
            @Override public void onActivityDestroyed(Activity a) { }
        };
        fresh.getApplication().registerActivityLifecycleCallbacks(watch);
        ActivityMonitor monitor = addMonitor("com.inta.mobile.JobsActivity", null, false);
        try {
            press(fresh, "Switch or create job");
            Activity list = waitForMonitorWithTimeout(monitor, 10000);
            require(list != null, "synthetic job selector did not open");
            press(list, "Repair job");
            awaitDiagnostic("different job after checklist failure", () -> replacement.get() != null && fresh.isDestroyed());
            Activity other = replacement.get();
            find(other, "Completed. Review recorded time before billing.", false);
            require("original".equals(readJobNameFixture().id), "did not select the original synthetic job");
            runOnMainSync(() -> require(search(other.getWindow().getDecorView(), warning, false) == null,
                    "checklist failure warning leaked into a different job"));
            require(Arrays.equals(twoChecks, Files.readAllBytes(file)), "job switch replayed failed checklist change");
        } finally {
            removeMonitor(monitor);
            fresh.getApplication().unregisterActivityLifecycleCallbacks(watch);
        }
    }

    private void verifyTimelineSaveFailure(Activity activity, java.nio.file.Path dir) throws Exception {
        require(dir != null, "missing synthetic fixture directory");
        find(activity, "Synthetic timeline save failure", false);
        find(activity, "No PC status recorded for this job.", false);
        press(activity, "Record PC status");
        tapOption("Waiting for the PC");
        String confirmed = "Last recorded on this phone: Waiting for the PC";
        find(activity, confirmed, false);
        java.nio.file.Path file = dir.resolve("offline-timeline.v1");
        byte[] old = Files.readAllBytes(file);
        require(old.length >= 5 && old[4] == 1, "expected exactly one synthetic observation");
        int mode = android.system.Os.stat(dir.toString()).st_mode & 07777;
        String warning = "Could not save a new status. " + confirmed;
        try {
            android.system.Os.chmod(dir.toString(), mode & ~0222);
            boolean denied;
            try { denied = !android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK); }
            catch (android.system.ErrnoException e) {
                if (e.errno != android.system.OsConstants.EACCES) throw e;
                denied = true;
            }
            require(denied && Files.isReadable(file), "fixture did not isolate write denial");
            press(activity, "Record PC status");
            tapOption("Reboot expected · not confirmed");
            find(activity, warning, false);
            require(Arrays.equals(old, Files.readAllBytes(file)), "failed save replaced confirmed history");
        } finally {
            android.system.Os.chmod(dir.toString(), mode);
        }
        require(android.system.Os.access(dir.toString(), android.system.OsConstants.W_OK),
                "fixture write permission was not restored");
        AtomicReference<Activity> replacement = new AtomicReference<>();
        var watch = new Application.ActivityLifecycleCallbacks() {
            @Override public void onActivityResumed(Activity a) {
                if (a != activity && a.getClass() == activity.getClass()) replacement.set(a);
            }
            @Override public void onActivityCreated(Activity a, Bundle state) { }
            @Override public void onActivityStarted(Activity a) { }
            @Override public void onActivityPaused(Activity a) { }
            @Override public void onActivityStopped(Activity a) { }
            @Override public void onActivitySaveInstanceState(Activity a, Bundle state) { }
            @Override public void onActivityDestroyed(Activity a) { }
        };
        activity.getApplication().registerActivityLifecycleCallbacks(watch);
        try {
            runOnMainSync(activity::recreate);
            awaitDiagnostic("recreated timeline activity", () -> replacement.get() != null && activity.isDestroyed());
            Activity fresh = replacement.get();
            TextView summary = find(fresh, warning, false);
            runOnMainSync(() -> require(summary.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    "save failure warning is not a polite live region"));
            require(Arrays.equals(old, Files.readAllBytes(file)), "recreation replayed failed save");
            press(fresh, "Record PC status");
            tapOption("Reboot expected · not confirmed");
            find(fresh, "Last recorded on this phone: Reboot expected · not confirmed", false);
            byte[] committed = Files.readAllBytes(file);
            require(committed.length >= 5 && committed[4] == 2 && !Arrays.equals(old, committed),
                    "explicit retry did not commit exactly one observation");
        } finally { activity.getApplication().unregisterActivityLifecycleCallbacks(watch); }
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

    // The unsaved preview must differ from the saved invoice so a stale Save is observable.
    private void verifyEmptyInvoiceEdits(Activity activity, String hourly, String minutes, String save,
            java.nio.file.Path file, byte[] original) throws Exception {
        String preview = "Unsaved preview · Draft subtotal US$25.50";
        require("25.50".equals(enterAmount(activity, hourly, "25.50", false))
                && "60".equals(enterAmount(activity, minutes, "60", false)), "Unsaved setup failed");
        find(activity, preview, false);
        for (String field : new String[]{hourly, minutes}) {
            String prior = field.equals(hourly) ? "25.50" : "60";
            String warning = (field.equals(hourly) ? "Rate" : "Minutes") + " too long. Re-enter up to 10 characters.";
            for (boolean compose : new boolean[]{false, true}) {
                require(prior.equals(enterAmount(activity, field, "99999999999", false)), "Oversize edit changed text");
                find(activity, warning, false);
                AtomicReference<String> visible = new AtomicReference<>();
                runOnMainSync(() -> {
                    EditText edit = (EditText) byDescription(activity.getWindow().getDecorView(), field);
                    edit.setSelection(edit.length());
                    var connection = edit.onCreateInputConnection(new EditorInfo());
                    if (connection == null) return;
                    try {
                        if (compose ? connection.setComposingText("", 1) : connection.commitText("", 1))
                            visible.set(edit.getText().toString());
                    } finally { connection.closeConnection(); }
                });
                require(prior.equals(visible.get()), "Empty IME edit failed or changed text");
                find(activity, warning, false);
                press(activity, save);
                find(activity, save, true);
                require(Arrays.equals(original, Files.readAllBytes(file)), "Empty IME edit allowed a stale invoice save");
                find(activity, warning, false);
                requireInvoiceFieldError(activity, hourly, minutes, field, warning);
                require(prior.equals(enterAmount(activity, field, prior, false)), "Literal re-entry failed");
                find(activity, preview, false);
                requireInvoiceFieldError(activity, hourly, minutes, null, null);
            }
        }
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
                    String message = "95.50".equals(sample[0]) ? "Enter whole billable minutes (0–44,640, up to 5 digits) or leave blank."
                            : "Enter a USD hourly rate with 1–5 whole digits and up to 2 decimal digits (e.g. 95.00).";
                    AtomicReference<TextView> error = new AtomicReference<>();
                    runOnMainSync(() -> error.set(search(activity.getWindow().getDecorView(), message, false)));
                    if (error.get() == null) missingErrors++;
                    requireInvoiceFieldError(activity, hourly, minutes, "95.50".equals(sample[0]) ? minutes : hourly, message);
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
        verifyEmptyInvoiceEdits(activity, hourly, minutes, save, file, original);
        require("95,50".equals(enterAmount(activity, hourly, "95,50", false))
                && "1.5".equals(enterAmount(activity, minutes, "1.5", false)), "Rejection-order setup changed");
        var focused = new AtomicReference<View>();
        runOnMainSync(() -> focused.set(activity.getCurrentFocus()));
        press(activity, save);
        requireInvoiceFieldError(activity, hourly, minutes, hourly, "Enter a USD hourly rate with 1–5 whole digits and up to 2 decimal digits (e.g. 95.00).");
        runOnMainSync(() -> require(focused.get() != null && activity.getCurrentFocus() == focused.get(),
                "Validation moved input focus"));
        require("0.5".equals(enterAmount(activity, minutes, "0.5", false)), "Unrelated edit rejected");
        requireInvoiceFieldError(activity, hourly, minutes, hourly, "Enter a USD hourly rate with 1–5 whole digits and up to 2 decimal digits (e.g. 95.00).");
        require("95.00".equals(enterAmount(activity, hourly, "95.00", false)), "Rate correction rejected");
        requireInvoiceFieldError(activity, hourly, minutes, null, null);
        press(activity, save);
        requireInvoiceFieldError(activity, hourly, minutes, minutes, "Enter whole billable minutes (0–44,640, up to 5 digits) or leave blank.");
        require(Arrays.equals(original, Files.readAllBytes(file)), "Ordered validation changed the saved invoice");
        require("95.00".equals(enterAmount(activity, hourly, "95.00", false))
                && "5".equals(enterAmount(activity, minutes, "5", false)), "Valid correction failed");
        find(activity, "Unsaved preview · Draft subtotal US$7.92", false);
        requireInvoiceFieldError(activity, hourly, minutes, null, null);
        press(activity, save);
        find(activity, saved, false);
        require(Arrays.equals(original, Files.readAllBytes(file)) && seconds(activity) == frozen,
                "Valid corrected invoice or recorded time changed");
        return "Clipboard paste and InputConnection: 10 invalid attempts kept literal values and prior bytes; "
                + "valid decimal preview and corrected Save passed, timer unchanged.\n"
                + "4 empty IME commits/compositions kept the warning and saved bytes after Save; explicit re-entry restored the preview.\n"
                + "Invoice Save verified native field error, rejection order, unchanged focus and clearing after correction.\n";
    }

    private void requireRepairDraftLiveRegion(Activity activity, String text, int expected) {
        TextView status = find(activity, text, false);
        runOnMainSync(() -> {
            AccessibilityNodeInfo node = status.createAccessibilityNodeInfo();
            require(status.isAttachedToWindow() && status.isShown() && node != null
                    && status.getAccessibilityLiveRegion() == expected && node.getLiveRegion() == expected,
                    "Unexpected native repair draft live region: " + text);
        });
    }

    private void requireInvoiceLiveRegion(Activity activity, String text, int expected) {
        TextView status = find(activity, text, false);
        runOnMainSync(() -> {
            AccessibilityNodeInfo node = status.createAccessibilityNodeInfo();
            require(status.isAttachedToWindow() && status.isShown() && node != null
                    && status.getAccessibilityLiveRegion() == expected && node.getLiveRegion() == expected,
                    "Unexpected native invoice live region: " + text);
        });
    }

    private void requireInvoiceFieldError(Activity activity, String hourly, String minutes, String invalid, String message) {
        runOnMainSync(() -> {
            View root = activity.getWindow().getDecorView();
            for (String field : new String[]{hourly, minutes}) {
                EditText edit = (EditText) byDescription(root, field);
                require(edit != null && edit.isAttachedToWindow(), "Missing native invoice field");
                AccessibilityNodeInfo node = edit.createAccessibilityNodeInfo();
                boolean expected = field.equals(invalid);
                CharSequence error = node == null ? null : node.getError();
                require(node != null && node.isEditable() && field.equals(node.getContentDescription())
                        && node.isContentInvalid() == expected
                        && (expected ? error != null && message.contentEquals(error) : error == null),
                        "Unexpected native invoice field error: " + field);
            }
        });
    }

    private void verifyHandoff(Activity activity) throws Exception {
        long recorded = seconds(activity);
        verifyTextExport(activity, "Review handoff export", "Reviewed handoff saved.", report ->
            require(report.startsWith("INTA service handoff\n") && report.contains("[x] Confirm scope and back up")
                && report.contains("Billing profile: Business") && report.contains("Billable minutes: 5")
                && report.contains("Draft subtotal: 7.92"), "unexpected handoff contents"), () -> {
            runOnMainSync(() -> ((EditText) byDescription(activity.getWindow().getDecorView(),
                    "Hourly rate (USD)")).setText("120.00"));
            find(activity, "Unsaved preview · Draft subtotal US$10.00", false);
        });
        require(seconds(activity) == recorded, "export altered the source timer");
        TextView status = find(activity, "Reviewed handoff saved.", false);
        runOnMainSync(() -> {
            AccessibilityNodeInfo node = status.createAccessibilityNodeInfo();
            require(status.isAttachedToWindow() && node != null
                    && status.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE
                    && node.getLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    "service handoff result is not a polite native live region");
        });
        Activity confirmed = recreateLiteralDraft(activity);
        find(confirmed, "Reviewed handoff saved.", false);
        require(seconds(confirmed) == recorded, "confirmed handoff recreation changed time");
        Activity failed = verifyServiceHandoffRecreation(confirmed, recorded, false);
        verifyServiceHandoffRecreation(failed, recorded, true);
        Bundle proof = new Bundle();
        proof.putString("stream", "\nNative service handoff recreation retains confirmed outcome, and simulated lost receipt shows check-destination uncertainty; one provider open per explicit attempt.\n");
        sendStatus(1, proof);
    }

    // Block the accepted output immediately before a provider would return
    // its stream, recreate the real Activity, and then refuse the synthetic
    // output. No actual document, client report or user account is touched.
    private Activity verifyServiceHandoffRecreation(Activity activity, long recorded, boolean loseReceipt) throws Exception {
        Uri uri = Uri.parse("content://com.inta.mobile.test.stalled/handoff-write");
        var resolver = getTargetContext().getContentResolver();
        require(resolver.call(uri, "prepare", null, null).getInt("opens") == 0,
                "service handoff output fixture not fresh");
        IntentFilter create = new IntentFilter(Intent.ACTION_CREATE_DOCUMENT, "text/plain");
        create.addCategory(Intent.CATEGORY_OPENABLE);
        var monitor = addMonitor(create, new ActivityResult(Activity.RESULT_OK, new Intent().setData(uri)), true);
        try {
            press(activity, "Review handoff export");
            clickDialog("Choose save location", "android:id/button1");
            awaitDiagnostic("service export output entered", () -> resolver.call(uri, "state", null, null).getInt("opens") == 1);
            require(monitor.getHits() == 1 && !enabled(activity, "Review handoff export"),
                    "service export was not pending at recreation");
            if (loseReceipt) {
                // Model process-death loss of only the in-memory receipt while
                // retaining the real saved-state uncertainty flag. The original
                // worker unwinds in the same owned emulator; this is not a true
                // process-death acceptance claim.
                var receipt = activity.getClass().getDeclaredField("handoffReceipt");
                receipt.setAccessible(true);
                runOnMainSync(() -> {
                    try { receipt.set(activity, null); }
                    catch (IllegalAccessException e) { throw new AssertionError(e); }
                });
            }
            Activity replacement = recreateLiteralDraft(activity);
            require(!enabled(replacement, "Review handoff export"),
                    "replacement offered another export while provider still pending");
            resolver.call(uri, "release", null, null);
            find(replacement, "Completed. Review recorded time before billing.", false);
            String refused = loseReceipt
                    ? "A service handoff export was in progress. Check the chosen destination before retrying."
                    : "Export failed. Check the chosen destination before retrying.";
            TextView warning = find(replacement, refused, false);
            runOnMainSync(() -> require(warning.isShown()
                    && warning.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE,
                    "replacement lost the confirmed service handoff failure"));
            require(enabled(replacement, "Review handoff export") && seconds(replacement) == recorded
                    && resolver.call(uri, "state", null, null).getInt("opens") == 1
                    && monitor.getHits() == 1, "recreated service export replayed or altered recorded time");
            return replacement;
        } finally {
            resolver.call(uri, "release", null, null);
            removeMonitor(monitor);
        }
    }

    private void verifyTextExport(Activity activity, String button, String completed,
            java.util.function.Consumer<String> checkReport) throws Exception {
        verifyTextExport(activity, button, completed, checkReport, null);
    }

    private void verifyTextExport(Activity activity, String button, String completed,
            java.util.function.Consumer<String> checkReport, Runnable editAfterReviewCancel) throws Exception {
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
            String savedPreview = editAfterReviewCancel == null ? null : handoffReviewMessage();
            if (savedPreview != null) {
                require(savedPreview.startsWith("INTA service handoff\n"), "unedited handoff review added a warning");
                checkReport.accept(savedPreview);
            }
            clickDialog("Cancel", "android:id/button2");
            find(activity, button, true);
            try (InputStream bytes = resolver.openInputStream(uri)) {
                require(bytes != null && Arrays.equals(bytes.readAllBytes(), original), "cancel changed the test file");
            }
            if (editAfterReviewCancel != null) editAfterReviewCancel.run();
            IntentFilter create = new IntentFilter(Intent.ACTION_CREATE_DOCUMENT, "text/plain");
            create.addCategory(Intent.CATEGORY_OPENABLE);
            var monitor = addMonitor(create,
                    new ActivityResult(Activity.RESULT_OK, new Intent().setData(uri)), true);
            try {
                press(activity, button);
                if (savedPreview != null) {
                    require(("Unsaved invoice edits are not included in this export.\n\n" + savedPreview)
                            .equals(handoffReviewMessage()), "handoff warning or saved preview differs after an unsaved edit");
                }
                clickDialog("Choose save location", "android:id/button1");
                find(activity, completed, false);
                require(monitor.getHits() == 1, "Android create-document action was not launched");
            } finally { removeMonitor(monitor); }
            try (InputStream bytes = resolver.openInputStream(uri)) {
                require(bytes != null, "document provider did not return an export");
                byte[] exported = bytes.readAllBytes();
                if (savedPreview != null)
                    require(Arrays.equals(exported, savedPreview.getBytes(StandardCharsets.UTF_8)),
                            "a review-only warning or unsaved invoice edits changed the exported bytes");
                checkReport.accept(new String(exported, StandardCharsets.UTF_8));
            }
        } finally {
            resolver.delete(uri, null, null);
        }
    }

    private String handoffReviewMessage() {
        var automation = getUiAutomation();
        var service = automation.getServiceInfo();
        service.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
        automation.setServiceInfo(service);
        long deadline = SystemClock.uptimeMillis() + 8000;
        do {
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            if (root != null) {
                for (AccessibilityNodeInfo node : root.findAccessibilityNodeInfosByViewId("android:id/message")) {
                    if (node.getText() != null) return node.getText().toString();
                }
            }
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("missing service handoff review message");
    }

    private static final String[] APPEARANCE_CHOICES = {
        "Full Prism", "Professional", "Deep Focus", "Silent Eco", "Classic"
    };

    // The launcher describes the saved choice; only the dialog rows are checkable.
    private static boolean appearanceButtonMatches(AccessibilityNodeInfo root, String selected) {
        AccessibilityNodeInfo button = null;
        for (var node : root.findAccessibilityNodeInfosByText("Appearance")) {
            if (!node.isVisibleToUser() || !TextUtils.equals(Button.class.getName(), node.getClassName())
                    || !TextUtils.equals("Appearance", node.getText())) continue;
            if (button != null || node.getWindowId() != root.getWindowId()
                    || !TextUtils.equals(root.getPackageName(), node.getPackageName())) return false;
            button = node;
        }
        if (button == null || !button.isEnabled() || !button.isClickable() || button.isCheckable()) return false;
        String state = "Selected profile: " + selected;
        if (Build.VERSION.SDK_INT >= 30)
            return TextUtils.equals(state, button.getStateDescription())
                    && TextUtils.isEmpty(button.getContentDescription());
        return TextUtils.equals("Appearance. " + state, button.getContentDescription());
    }

    @SuppressWarnings("deprecation") // Pre-36 exposes the checked state only as a boolean.
    private static boolean appearanceChecked(AccessibilityNodeInfo row, boolean expected) {
        if (Build.VERSION.SDK_INT >= 36)
            return row.getChecked() == (expected ? AccessibilityNodeInfo.CHECKED_STATE_TRUE
                    : AccessibilityNodeInfo.CHECKED_STATE_FALSE);
        return row.isChecked() == expected;
    }

    private static int appearanceRows(AccessibilityNodeInfo node, int next, String selected, String app) {
        if (node.isVisibleToUser() && node.isCheckable()) {
            if (next >= APPEARANCE_CHOICES.length || !node.isEnabled() || !TextUtils.equals(app, node.getPackageName())
                    || !TextUtils.equals(APPEARANCE_CHOICES[next], node.getText())
                    || !appearanceChecked(node, APPEARANCE_CHOICES[next].equals(selected))) return -1;
            next++;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            var child = node.getChild(i);
            if (child == null || child.getWindowId() != node.getWindowId()) return -1;
            next = appearanceRows(child, next, selected, app);
            if (next < 0) return -1;
        }
        return next;
    }

    // A previous launcher window requires the fresh dialog, never the underlying screen.
    private int awaitAppearance(String selected, int launcherWindow) {
        String app = getTargetContext().getPackageName();
        long deadline = SystemClock.uptimeMillis() + 5000;
        boolean dialog = launcherWindow >= 0;
        do {
            var root = getUiAutomation().getRootInActiveWindow();
            if (root != null && root.getWindowId() >= 0
                    && TextUtils.equals(app, root.getPackageName())) {
                if (!dialog && appearanceButtonMatches(root, selected)) return root.getWindowId();
                if (dialog && root.getWindowId() != launcherWindow
                        && appearanceRows(root, 0, selected, app) == APPEARANCE_CHOICES.length) return root.getWindowId();
            }
            SystemClock.sleep(60);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("Missing appearance " + (dialog ? "checked row" : "button state") + ": " + selected);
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

    // Model a delayed duplicate Activity result after the real expired picker
    // has returned and the user explicitly created a replacement pairing.
    // Only the disposable CI provider is used; no external file is opened.
    private void requireStaleDiagnosticResultRejected(Activity activity) {
        Uri uri = Uri.parse("content://com.inta.mobile.test.stalled/stall");
        var resolver = getTargetContext().getContentResolver();
        require(resolver.call(uri, "prepare", null, null).getInt("opens") == 0,
                "stale-result provider fixture not fresh");
        var ready = new AtomicReference<Boolean>();
        var code = new AtomicReference<String>();
        try {
            runOnMainSync(() -> {
                try {
                    var request = activity.getClass().getDeclaredField("PICK");
                    request.setAccessible(true);
                    var result = activity.getClass().getDeclaredMethod("onActivityResult", int.class, int.class, Intent.class);
                    result.setAccessible(true);
                    TextView label = activity.getWindow().getDecorView().findViewWithTag("pairing-code");
                    code.set(label.getText().toString());
                    result.invoke(activity, request.getInt(null), Activity.RESULT_OK, new Intent().setData(uri));
                    ready.set(search(activity.getWindow().getDecorView(), "Choose encrypted report", false).isEnabled());
                    require(code.get().contentEquals(label.getText()), "stale result changed the replacement pairing code");
                } catch (ReflectiveOperationException error) { throw new AssertionError(error); }
            });
            // Give an incorrectly scheduled provider read time to arrive.
            SystemClock.sleep(650);
            int opens = resolver.call(uri, "state", null, null).getInt("opens");
            require(Boolean.TRUE.equals(ready.get()) && opens == 0,
                    "stale unrequested picker result entered current pairing: opens=" + opens + ", choose-ready=" + ready.get());
            require(enabled(activity, "Choose encrypted report") && enabled(activity, "Revoke pairing"),
                    "fresh pairing requires an explicit new choice");
        } finally { resolver.call(uri, "release", null, null); }
    }

    private Activity verifyDiagnosticRecovery(Activity initial) {
        require(android.os.Build.VERSION.SDK_INT == 36 && "ranchu".equals(android.os.Build.HARDWARE),
                "Requires the disposable API 36 emulator");
        press(initial, "Create one-time pairing");
        clickDialog("Create pairing", "android:id/button1");
        press(initial, "Choose encrypted report");
        awaitDiagnostic("system picker", this::inDocumentsUi);
        require(!enabled(initial, "Choose encrypted report"), "second picker could launch before first result");
        cancelDiagnosticPicker(initial);
        require(enabled(initial, "Choose encrypted report") && enabled(initial, "Revoke pairing"),
                "Ordinary cancel ended the pairing");
        runOnMainSync(() -> require(((TextView) initial.getWindow().getDecorView().findViewWithTag("pairing-code"))
                .length() > 0, "Ordinary cancel cleared the pairing code"));

        // Advance only the disposable Activity's monotonic deadline while the
        // real picker owns focus. Never change guest/host clocks or read a key.
        press(initial, "Choose encrypted report");
        awaitDiagnostic("system picker before simulated expiry", this::inDocumentsUi);
        runOnMainSync(() -> {
            try {
                java.lang.reflect.Field expiry = initial.getClass().getDeclaredField("expiresElapsed");
                expiry.setAccessible(true);
                expiry.setLong(initial, SystemClock.elapsedRealtime() - 1L);
            } catch (ReflectiveOperationException error) {
                throw new AssertionError("Could not simulate the diagnostic deadline", error);
            }
        });
        cancelDiagnosticPicker(initial);
        find(initial, "Pairing expired. Create another pairing to receive a new report.", false);
        require(!enabled(initial, "Choose encrypted report") && !enabled(initial, "Revoke pairing")
                && enabled(initial, "Create one-time pairing"), "Expired picker return left controls active");
        runOnMainSync(() -> require(((TextView) initial.getWindow().getDecorView().findViewWithTag("pairing-code"))
                .length() == 0, "Expired picker return left the code visible"));
        press(initial, "Create one-time pairing");
        clickDialog("Create pairing", "android:id/button1");
        require(enabled(initial, "Choose encrypted report") && enabled(initial, "Revoke pairing"),
                "Fresh pairing did not recover after expiry");
        requireStaleDiagnosticResultRejected(initial);
        Bundle expiryProof = new Bundle();
        expiryProof.putString("stream", "\nAPI 36 diagnostic expired picker: simulated elapsed deadline, real cancel return, cleared code, fresh pairing ready, stale callback zero provider opens.\n");
        sendStatus(1, expiryProof);

        // Observe the original screen stopping under real DocumentsUI. Store no code, file or URI.
        var watch = new android.app.Application.ActivityLifecycleCallbacks() {
            volatile boolean stopped, saved, destroyed;
            volatile Activity replacement;
            @Override public void onActivityPostSaveInstanceState(Activity a, Bundle state) {
                if (a == initial) saved = state.getBoolean("pairing-ended") && state.getBoolean("picker-open");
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
        verifyFreshDiagnosticReport(activity);
        Bundle proof = new Bundle();
        proof.putString("stream", "\nAPI 36 diagnostic DocumentsUI: ordinary cancel kept pairing; stopped recreation "
                + "cleared code and showed recovery; fresh synthetic import consumed the new pairing, revoke passed.\n");
        sendStatus(1, proof);
    }

    private void verifyFreshDiagnosticReport(Activity activity) throws Exception {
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
                var slot = activity.getClass().getDeclaredField("PROVIDER");
                slot.setAccessible(true);
                require(((java.util.concurrent.Semaphore)slot.get(null)).availablePermits() == 1,
                        "Authenticated import did not release its provider slot");
            } finally {removeMonitor(monitor);}
            press(activity,"Create one-time pairing");clickDialog("Create pairing","android:id/button1");
            press(activity,"Revoke pairing");require(!enabled(activity,"Choose encrypted report"),"Revoked pairing still active");
        } finally {require(resolver.delete(uri,null,null)==1,"Could not release fixture");}
    }

    private void verifyStalledDiagnosticProvider(Activity activity) throws Exception {
        require(android.os.Build.VERSION.SDK_INT == 36 && "ranchu".equals(android.os.Build.HARDWARE),
                "Only the disposable API36 guest can use this provider fixture");
        Uri uri = Uri.parse("content://com.inta.mobile.test.stalled/stall");
        var resolver = getTargetContext().getContentResolver();
        require(resolver.call(uri, "prepare", null, null).getInt("opens") == 0, "provider fixture not fresh");
        try {
            press(activity, "Create one-time pairing");
            clickDialog("Create pairing", "android:id/button1");
            IntentFilter select = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT, "*/*");
            select.addCategory(Intent.CATEGORY_OPENABLE);
            var monitor = addMonitor(select, new ActivityResult(Activity.RESULT_OK, new Intent().setData(uri)), true);
            try {
                press(activity, "Choose encrypted report");
                try {
                    awaitDiagnostic("provider entered", () -> resolver.call(uri,"state",null,null).getInt("opens") == 1);
                } catch (AssertionError e) {
                    Bundle state = resolver.call(uri,"state",null,null);
                    throw new AssertionError("provider did not enter; typed=" + state.getInt("typed")
                        + ", opens=" + state.getInt("opens") + ", picker=" + monitor.getHits(), e);
                }
                require(monitor.getHits() == 1 &&
                        resolver.call(uri,"state",null,null).getInt("typed") == 1,
                        "provider was not selected by the real typed read route");
            } finally { removeMonitor(monitor); }
            awaitDiagnostic("timeout shown while provider still stalled", () -> {
                var visible = new AtomicReference<Boolean>(false);
                runOnMainSync(() -> visible.set(search(activity.getWindow().getDecorView(),
                    "The report took too long to open. Choose the file again when ready or create a new pairing.", false) != null));
                return visible.get();
            });
            awaitDiagnostic("remote cancellation entered", () -> resolver.call(uri,"state",null,null).getBoolean("cancel-entered"));
            require(!resolver.call(uri,"state",null,null).getBoolean("released"), "provider was released before timeout");
            find(activity, "Create one-time pairing", true);
            require(!enabled(activity, "Choose encrypted report"), "second file allowed during stalled read");
            press(activity, "Revoke pairing");
            find(activity, "Pairing revoked. Previously exported files for this pairing cannot be opened here.", false);
            press(activity, "Create one-time pairing");
            clickDialog("Create pairing", "android:id/button1");
            require(!enabled(activity, "Choose encrypted report"), "fresh pairing queued another provider read");
            Activity fresh = recreateLiteralDraft(activity);
            find(fresh, PAIRING_ENDED, false);
            press(fresh, "Create one-time pairing");
            clickDialog("Create pairing", "android:id/button1");
            require(!enabled(fresh, "Choose encrypted report") &&
                    resolver.call(uri,"state",null,null).getInt("opens") == 1,
                    "reopened screen opened a second stalled file");
            resolver.call(uri, "release", null, null);
            find(fresh, "Choose encrypted report", true);
            require(resolver.call(uri,"state",null,null).getInt("opens") == 1,
                    "provider release retried a file implicitly");
            verifyFreshDiagnosticReport(fresh);
        } finally { resolver.call(uri, "release", null, null); }
    }

    private static final String PICKER_BLOCKED = "This device blocked the document picker. Try again when access is available.";
    private static final String PICKER_MISSING = "This device has no document picker.";

    private void refusePicker(String action, boolean denied, Runnable before, Runnable choose) {
        var hits = new java.util.concurrent.atomic.AtomicInteger();
        ActivityMonitor monitor = new ActivityMonitor() {
            @Override public ActivityResult onStartActivity(Intent intent) {
                if (!action.equals(intent.getAction())) return null;
                hits.incrementAndGet();
                if (before != null) before.run();
                if (denied) throw new SecurityException("Synthetic policy denial at the picker launch boundary");
                throw new android.content.ActivityNotFoundException("Synthetic missing picker handler");
            }
        };
        addMonitor(monitor);
        try {
            choose.run();
            awaitDiagnostic("injected picker launch refusal", () -> hits.get() == 1);
            waitForIdleSync();
        } finally { removeMonitor(monitor); }
        require(hits.get() == 1, "expected one explicit picker launch refusal");
    }

    private void selectOriginalPickerFixture() throws Exception {
        // Original is the completed, synthetic job already exercised by this same guest runner.
        var root = getTargetContext().getNoBackupFilesDir().toPath();
        Class<?> type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
        var choose = type.getDeclaredMethod("choose", java.nio.file.Path.class, String.class);
        choose.setAccessible(true);
        choose.invoke(null, root, "original");
        require("original".equals(readJobNameFixture().id), "not the synthetic original job");
    }

    private void verifyExportPickerDenial(Activity activity, java.nio.file.Path draft) throws Exception {
        boolean repair = draft != null;
        String button = repair ? "Review draft export" : "Review handoff export";
        String completed = repair ? "Reviewed draft saved." : "Reviewed handoff saved.";
        String absent = repair ? "No reviewed export was confirmed." : "No document destination was confirmed.";
        var root = getTargetContext().getNoBackupFilesDir().toPath();
        var local = repair ? draft : root.resolve("offline-job.v2");
        byte[] old = Files.readAllBytes(local);
        var invoice = root.resolve("offline-invoice-draft.v1");
        byte[] oldInvoice = repair ? null : Files.readAllBytes(invoice);
        var pending = activity.getClass().getDeclaredField(repair ? "pendingExport" : "pendingHandoff");
        pending.setAccessible(true);
        find(activity, button, true);
        for (boolean denied : new boolean[]{true, false}) {
            press(activity, button);
            refusePicker(Intent.ACTION_CREATE_DOCUMENT, denied, null,
                    () -> clickDialog("Choose save location", "android:id/button1"));
            find(activity, denied ? PICKER_BLOCKED : PICKER_MISSING, false);
            find(activity, button, true);
            runOnMainSync(() -> {
                try { require(pending.get(activity) == null, "picker refusal retained old consent"); }
                catch (IllegalAccessException e) { throw new AssertionError(e); }
            });
            require(Arrays.equals(old, Files.readAllBytes(local)), "picker refusal changed saved source");
        }
        var resolver = getTargetContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, "inta-picker-denial-" + SystemClock.elapsedRealtime() + ".txt");
        values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        require(uri != null, "could not create disposable destination");
        byte[] sentinel = "Unchanged synthetic destination".getBytes(StandardCharsets.UTF_8);
        try {
            try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
                require(out != null, "fixture stream unavailable"); out.write(sentinel);
            }
            var code = activity.getClass().getDeclaredField(repair ? "CREATE_DRAFT" : "CREATE_HANDOFF");
            code.setAccessible(true);
            int request = code.getInt(null);
            var callback = activity.getClass().getDeclaredMethod("onActivityResult", int.class, int.class, Intent.class);
            callback.setAccessible(true);
            // A late result alone must not authorize writing to this fixture.
            runOnMainSync(() -> {
                try { callback.invoke(activity, request, Activity.RESULT_OK, new Intent().setData(uri)); }
                catch (ReflectiveOperationException e) { throw new AssertionError(e); }
            });
            find(activity, absent, false);
            try (InputStream in = resolver.openInputStream(uri)) {
                require(in != null && Arrays.equals(sentinel, in.readAllBytes()), "stale consent changed destination");
            }
        } finally { resolver.delete(uri, null, null); }
        verifyTextExport(activity, button, completed, report -> require(repair
                ? report.contains("1. Apply a repair — Existing label") && report.startsWith("INTA repair plan draft\nNot approved.")
                : report.startsWith("INTA service handoff\n") && report.contains("Draft subtotal: 7.92"),
                "fresh reviewed export changed expected synthetic report"));
        require(Arrays.equals(old, Files.readAllBytes(local)) && (repair || Arrays.equals(oldInvoice, Files.readAllBytes(invoice))),
                "denied or reviewed export mutated saved source");
    }

    private void verifyDiagnosticPickerDenial(Activity activity) throws Exception {
        press(activity, "Create one-time pairing");
        clickDialog("Create pairing", "android:id/button1");
        find(activity, "Choose encrypted report", true);
        var expiry = activity.getClass().getDeclaredField("expiresElapsed"); expiry.setAccessible(true);
        long originalDeadline = expiry.getLong(activity);
        var originalCode = new AtomicReference<String>();
        var originalStatus = new AtomicReference<String>();
        var field = activity.getClass().getDeclaredField("status"); field.setAccessible(true);
        runOnMainSync(() -> {
            originalCode.set(((TextView)activity.getWindow().getDecorView().findViewWithTag("pairing-code")).getText().toString());
            try { originalStatus.set(((TextView)field.get(activity)).getText().toString()); }
            catch (IllegalAccessException e) { throw new AssertionError(e); }
        });
        for (boolean denied : new boolean[]{true, false}) {
            refusePicker(Intent.ACTION_OPEN_DOCUMENT, denied, null, () -> press(activity,"Choose encrypted report"));
            find(activity, denied ? PICKER_BLOCKED : PICKER_MISSING, false);
            require(enabled(activity,"Choose encrypted report") && enabled(activity,"Revoke pairing") &&
                    expiry.getLong(activity) == originalDeadline, "valid pairing or original deadline lost");
            runOnMainSync(() -> require(originalCode.get().contentEquals(((TextView)activity.getWindow()
                    .getDecorView().findViewWithTag("pairing-code")).getText()), "pairing code changed after refusal"));
        }
        press(activity, "Choose encrypted report");
        awaitDiagnostic("actual system picker after denial", this::inDocumentsUi);
        cancelDiagnosticPicker(activity);
        find(activity, originalStatus.get(), false);
        require(enabled(activity,"Choose encrypted report") && expiry.getLong(activity) == originalDeadline,
                "explicit picker retry reset deadline");
        refusePicker(Intent.ACTION_OPEN_DOCUMENT, true, () -> {
            try { expiry.setLong(activity, SystemClock.elapsedRealtime() - 1L); }
            catch (IllegalAccessException e) { throw new AssertionError(e); }
        }, () -> press(activity, "Choose encrypted report"));
        find(activity, "Pairing expired. Create another pairing to receive a new report.", false);
        require(!enabled(activity,"Choose encrypted report") && enabled(activity,"Create one-time pairing"),
                "denied expired picker left pairing active");
        runOnMainSync(() -> require(((TextView)activity.getWindow().getDecorView().findViewWithTag("pairing-code")).length() == 0,
                "expired pairing code retained"));
        press(activity, "Create one-time pairing");
        clickDialog("Create pairing", "android:id/button1");
        verifyFreshDiagnosticReport(activity);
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
            case "upgrade-create-a": selectVerifiedUpgradeJob(job, a, true); return;
            case "upgrade-create-b": selectVerifiedUpgradeJob(job, b, true); return;
            case "upgrade-select-a": selectVerifiedUpgradeJob(job, a, false); return;
            case "upgrade-return": selectVerifiedUpgradeJob(job, "Repair job", false); return;
            default: break;
        }
        boolean second = stage.endsWith("-b");
        boolean seed = stage.startsWith("upgrade-seed-");
        require(seed || stage.startsWith("upgrade-check-"), "unexpected upgrade stage");
        String name = second ? b : a;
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

    private boolean repairJobsHeadingVerified;

    private void selectUpgradeJob(Activity job, String name, boolean create) {
        selectUpgradeJob(job, name, create, null);
    }

    private void selectUpgradeJob(Activity job, String name, boolean create, UpgradeSelectionObserver observer) {
        Activity list = openFrom(job, "Switch or create job", "com.inta.mobile.JobsActivity");
        if ("upgrade-select-a".equals(stage) && android.os.Build.VERSION.SDK_INT >= 28) {
            TextView title = find(list, "Repair jobs", false);
            runOnMainSync(() -> {
                AccessibilityNodeInfo node = title.createAccessibilityNodeInfo();
                require(title.isAttachedToWindow() && node != null && node.getText() != null
                        && "Repair jobs".contentEquals(node.getText()) && node.isImportantForAccessibility()
                        && node.isEnabled() && !node.isClickable() && !node.isFocusable() && node.isHeading(),
                        "Repair jobs title is not a plain native heading");
            });
            repairJobsHeadingVerified = true;
        }
        if (create) {
            runOnMainSync(() -> ((EditText) byDescription(list.getWindow().getDecorView(), "New job name")).setText(name));
            press(list, "Create job");
        } else {
            press(list, name);
        }
        long deadline = SystemClock.elapsedRealtime() + 5000;
        while (!list.isFinishing() && !list.isDestroyed() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(50);
        require(list.isFinishing() || list.isDestroyed(), "upgrade job selection did not finish");
        if (observer != null) observer.confirm(deadline);
    }

    private void selectVerifiedUpgradeJob(Activity original, String name, boolean create) {
        UpgradeSelectionObserver observer = new UpgradeSelectionObserver(original, name, create);
        Application app = original.getApplication();
        app.registerActivityLifecycleCallbacks(observer);
        try {
            selectUpgradeJob(original, name, create, observer);
        } finally {
            app.unregisterActivityLifecycleCallbacks(observer);
        }
    }

    private static final class FixtureSelection {
        final String id;
        final java.util.Map<String, String> names;

        FixtureSelection(String id, java.util.Map<String, String> names) {
            this.id = id;
            this.names = names;
        }

        String uniqueId(String title) {
            String found = null;
            for (var item : names.entrySet()) {
                if (!title.equals(item.getValue())) continue;
                require(found == null, "duplicate synthetic upgrade fixture title");
                found = item.getKey();
            }
            return found;
        }

        boolean confirms(FixtureSelection before, String title, boolean create, FixtureSelection resumed) {
            if (id == null || !id.equals(uniqueId(title)) || !id.equals(resumed.id)
                    || !names.equals(resumed.names)) return false;
            if ("Repair job".equals(title) && !"original".equals(id)) return false;
            if (!create) return id.equals(before.uniqueId(title)) && names.equals(before.names);
            return !before.names.containsKey(id) && before.uniqueId(title) == null
                    && names.size() == before.names.size() + 1 && names.entrySet().containsAll(before.names.entrySet());
        }
    }

    private static FixtureSelection fixtureSelection(Object book) throws ReflectiveOperationException {
        var current = book.getClass().getDeclaredField("current");
        var jobs = book.getClass().getDeclaredField("jobs");
        current.setAccessible(true);
        jobs.setAccessible(true);
        Object rows = jobs.get(book);
        require(rows instanceof java.util.Map<?, ?>, "invalid synthetic upgrade fixture index");
        var names = new java.util.LinkedHashMap<String, String>();
        for (var item : ((java.util.Map<?, ?>) rows).entrySet()) {
            require(item.getKey() instanceof String && item.getValue() instanceof String,
                    "invalid synthetic upgrade fixture identity");
            names.put((String) item.getKey(), (String) item.getValue());
        }
        String id = (String) current.get(book);
        require(id != null && names.containsKey(id), "missing selected synthetic fixture identity");
        return new FixtureSelection(id, names);
    }

    private final class UpgradeSelectionObserver implements Application.ActivityLifecycleCallbacks {
        private final Activity original;
        private final String name;
        private final boolean create;
        private final FixtureSelection before;
        private final AtomicReference<Activity> resumed = new AtomicReference<>();

        UpgradeSelectionObserver(Activity original, String name, boolean create) {
            this.original = original;
            this.name = name;
            this.create = create;
            before = savedSelection(false);
            String first = before.uniqueId("Upgrade fixture A");
            String second = before.uniqueId("Upgrade fixture B");
            boolean hasOriginal = "original".equals(before.uniqueId("Repair job"));
            boolean expected = create && "Upgrade fixture A".equals(name)
                    ? before.names.size() == 1 && "original".equals(before.id)
                    : create && "Upgrade fixture B".equals(name)
                    ? before.names.size() == 2 && before.id.equals(first) && second == null
                    : !create && before.names.size() == 3 && first != null && second != null
                    && ("Upgrade fixture A".equals(name) && before.id.equals(second)
                            || "Repair job".equals(name) && before.id.equals(first));
            require(hasOriginal && expected, "unexpected pre-selection synthetic upgrade fixture");
        }

        private FixtureSelection savedSelection(boolean requireIndex) {
            var root = getTargetContext().getNoBackupFilesDir().toPath();
            require(!requireIndex || Files.isRegularFile(root.resolve("job-book.v1")),
                    "synthetic upgrade fixture index missing after selection");
            try {
                var type = getTargetContext().getClassLoader().loadClass("com.inta.mobile.JobBook");
                var read = type.getDeclaredMethod("read", java.nio.file.Path.class);
                read.setAccessible(true);
                return fixtureSelection(read.invoke(null, root));
            } catch (ReflectiveOperationException invalid) {
                throw new AssertionError("could not read the synthetic upgrade fixture selection");
            }
        }

        void confirm(long deadline) {
            while (SystemClock.elapsedRealtime() < deadline) {
                Activity next = resumed.get();
                if (next != null) {
                    AtomicReference<FixtureSelection> observed = new AtomicReference<>();
                    runOnMainSync(() -> {
                        if (resumed.get() != next || next.isFinishing() || next.isDestroyed()
                                || !next.hasWindowFocus()) return;
                        try {
                            var book = next.getClass().getDeclaredField("book");
                            var title = next.getClass().getDeclaredField("jobTitle");
                            book.setAccessible(true);
                            title.setAccessible(true);
                            TextView view = (TextView) title.get(next);
                            Object loaded = book.get(next);
                            if (loaded != null && view != null && view.isShown() && name.contentEquals(view.getText()))
                                observed.set(fixtureSelection(loaded));
                        } catch (ReflectiveOperationException incompatible) {
                            throw new AssertionError("could not observe the resumed synthetic job");
                        }
                    });
                    if (observed.get() != null) {
                        require(savedSelection(true).confirms(before, name, create, observed.get()) && resumed.get() == next,
                                "saved and resumed upgrade fixture IDs did not match");
                        return;
                    }
                }
                SystemClock.sleep(50);
            }
            throw new AssertionError("a fresh JobActivity did not resume with the selected synthetic fixture");
        }

        @Override public void onActivityResumed(Activity activity) {
            if (activity != original && activity.getClass() == original.getClass()) resumed.set(activity);
        }

        @Override public void onActivityPaused(Activity activity) { resumed.compareAndSet(activity, null); }
        @Override public void onActivityCreated(Activity activity, Bundle state) { }
        @Override public void onActivityStarted(Activity activity) { }
        @Override public void onActivityStopped(Activity activity) { }
        @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) { }
        @Override public void onActivityDestroyed(Activity activity) { resumed.compareAndSet(activity, null); }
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

    private void verifyJobSwitch(Activity activity) {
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
        ActivityMonitor monitor = addMonitor("com.inta.mobile.JobsActivity", null, false);
        Activity list;
        try {
            press(activity, "Switch or create job");
            list = waitForMonitorWithTimeout(monitor, 10000);
            require(list != null, "job selector did not open");
        } finally { removeMonitor(monitor); }
        if (create) {
            find(list, "Create job", true);
            runOnMainSync(() -> ((EditText) byDescription(list.getWindow().getDecorView(), "New job name")).setText("Laptop 812"));
            press(list, "Create job");
        } else press(list, "Repair job");
        long deadline = SystemClock.elapsedRealtime() + 5000;
        while (!list.isFinishing() && !list.isDestroyed() && SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(50);
        require(list.isFinishing() || list.isDestroyed(), "job selection did not finish");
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

    private void verifyJobHeadings(Activity activity) {
        String[] labels = {"Repair job", "PC status", "Technician checklist",
                "Offline · No live connection to the PC", "0 of 6 complete"};
        runOnMainSync(() -> {
            View root = activity.getWindow().getDecorView();
            for (int index = 0; index < labels.length; index++) {
                String label = labels[index];
                TextView view = search(root, label, false);
                require(view != null && view.isAttachedToWindow(), "missing attached native text: " + label);
                AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
                require(node != null && node.getText() != null && label.contentEquals(node.getText())
                        && node.isImportantForAccessibility() && node.isEnabled()
                        && !node.isClickable() && !node.isFocusable()
                        && node.isHeading() == (index < 3), "unexpected heading semantics: " + label);
            }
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

    private void verifyElapsedClockLayout(Activity activity) {
        runOnMainSync(() -> {
            TextView clock = search(activity.getWindow().getDecorView(), "", true);
            require(clock != null && clock.isAttachedToWindow(), "missing elapsed clock");
            CharSequence text = clock.getText();
            int left = clock.getLeft(), top = clock.getTop();
            int right = clock.getRight(), bottom = clock.getBottom();
            int originalWidth = clock.getMeasuredWidth(), originalHeight = clock.getMeasuredHeight();
            float density = clock.getResources().getDisplayMetrics().density;
            try {
                int narrow = Math.round(160 * density);
                int wide = Math.round(500 * density);
                int max = clock.getAutoSizeMaxTextSize();
                require(clock.getAutoSizeTextType() == TextView.AUTO_SIZE_TEXT_TYPE_UNIFORM
                        && max > 0, "elapsed clock is not configured to fit narrow widths");
                layoutClock(clock, narrow);
                float narrowSize = clock.getTextSize();
                requireClockFits(clock, text);
                require(narrowSize < max, "elapsed clock did not shrink at narrow width");
                layoutClock(clock, wide);
                requireClockFits(clock, text);
                require(Math.abs(clock.getTextSize() - max) <= 1f && clock.getTextSize() > narrowSize,
                        "elapsed clock did not restore its normal text size");
            } finally {
                clock.measure(View.MeasureSpec.makeMeasureSpec(originalWidth, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(originalHeight, View.MeasureSpec.EXACTLY));
                clock.layout(left, top, right, bottom);
                clock.requestLayout();
            }
        });
        waitForIdleSync();
    }

    // No timer starts and no job data is changed: only temporarily set strings on
    // the actual attached elapsed-clock TextView in the disposable emulator.
    private void verifyElapsedClockScale(Activity activity, boolean large) throws Exception {
        require(Math.abs(activity.getResources().getConfiguration().fontScale - (large ? 2f : 1f)) < .02f,
                "unexpected native clock font scale");
        find(activity, "Completed. Review recorded time before billing.", false);
        require("original".equals(readJobNameFixture().id), "clock proof is not using the completed synthetic job");
        var record = getTargetContext().getNoBackupFilesDir().toPath().resolve("offline-job.v2");
        byte[] saved = Files.readAllBytes(record);
        long elapsed = seconds(activity);
        runOnMainSync(() -> {
            TextView clock = search(activity.getWindow().getDecorView(), "", true);
            require(clock != null && clock.isAttachedToWindow(), "missing native elapsed clock");
            CharSequence original = clock.getText();
            int left = clock.getLeft(), top = clock.getTop();
            int right = clock.getRight(), bottom = clock.getBottom();
            int originalWidth = clock.getMeasuredWidth(), originalHeight = clock.getMeasuredHeight();
            float density = clock.getResources().getDisplayMetrics().density;
            int max = clock.getAutoSizeMaxTextSize();
            float requested = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,
                    38f, clock.getResources().getDisplayMetrics());
            require(clock.getAutoSizeTextType() == TextView.AUTO_SIZE_TEXT_TYPE_UNIFORM
                    && Math.abs(max - requested) <= 1f, "clock did not preserve scaled normal text size");
            try {
                for (String value : new String[]{"00:00:00", "1234567890123:59:59"}) {
                    clock.setText(value);
                    layoutClock(clock, Math.round(160 * density));
                    requireClockFits(clock, value);
                    float narrowSize = clock.getTextSize();
                    require(narrowSize < max, "expected narrow clock shrink: " + value);
                    layoutClock(clock, Math.round(500 * density));
                    requireClockFits(clock, value);
                    require(clock.getTextSize() >= narrowSize, "widening reduced clock size: " + value);
                    layoutClock(clock, Math.round(900 * density));
                    requireClockFits(clock, value);
                    require(Math.abs(clock.getTextSize() - max) <= 1f && clock.getTextSize() > narrowSize,
                            "clock did not restore the scaled normal size: " + value);
                    // Shrink again after expansion to catch cached layout state.
                    layoutClock(clock, Math.round(160 * density));
                    requireClockFits(clock, value);
                    require(Math.abs(clock.getTextSize() - narrowSize) <= 1f, "clock narrow reflow was inconsistent");
                }
            } finally {
                clock.setText(original);
                clock.measure(View.MeasureSpec.makeMeasureSpec(originalWidth, View.MeasureSpec.EXACTLY),
                        View.MeasureSpec.makeMeasureSpec(originalHeight, View.MeasureSpec.EXACTLY));
                clock.layout(left, top, right, bottom);
                clock.requestLayout();
            }
        });
        waitForIdleSync();
        require(seconds(activity) == elapsed && Arrays.equals(saved, Files.readAllBytes(record)),
                "clock layout proof changed recorded time or the synthetic job bytes");
    }

    private static void layoutClock(TextView clock, int width) {
        for (int pass = 0; pass < 2; pass++) {
            clock.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
            clock.layout(0, 0, width, clock.getMeasuredHeight());
        }
    }

    private static void requireClockFits(TextView clock, CharSequence text) {
        var layout = clock.getLayout();
        int available = clock.getWidth() - clock.getCompoundPaddingLeft() - clock.getCompoundPaddingRight();
        require(text.toString().contentEquals(clock.getText()) && layout != null
                && layout.getLineCount() == 1 && layout.getLineEnd(0) == text.length()
                && layout.getEllipsisCount(0) == 0
                && clock.getPaint().measureText(text.toString()) <= available + 1f,
                "elapsed clock value was clipped or changed");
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
