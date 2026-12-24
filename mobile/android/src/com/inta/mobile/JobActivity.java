package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.View;
import android.provider.Settings;
import android.view.WindowInsets;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

public final class JobActivity extends Activity {
    private static final int WHITE = 0xfff5f7fa, MUTED = 0xffa8b1c1;
    private static final int CARD = 0xf3151b25, ACCENT = 0xff9af4d8;
    private static final String[] STEPS = {
        "Confirm scope and back up",
        "Scan and remove threats",
        "Diagnose and repair the reported issue",
        "Apply verified updates and drivers",
        "Retest, reboot if needed, and clean up",
        "Review billable time and prepare invoice"
    };
    private static final Executor DISK = Executors.newSingleThreadExecutor();
    private static final int CREATE_HANDOFF = 31;
    private static final int SELECT_JOB = 32;
    private static final String HANDOFF_INCOMPLETE = "Complete the job to export its recorded time and checklist.";
    private static final String HANDOFF_SAVED = "Reviewed handoff saved.";
    private static final String HANDOFF_FAILED = "Export failed. Check the chosen destination before retrying.";
    private static final String HANDOFF_STALE = "This job or its saved handoff changed. Review the current job before exporting.";
    private static final String HANDOFF_INTERRUPTED = "A service handoff export was in progress. Check the chosen destination before retrying.";
    private static final String CHECKLIST_FAILURE = "Could not save this checklist change. Previous selections are unchanged.";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final CheckBox[] checks = new CheckBox[STEPS.length];
    private TextView clock, detail, progress, jobTitle, checklistFeedback;
    private Button selectJob;
    private JobBook book;
    private Button timer, complete;
    private LinearLayout billing;
    private EditText rate, billableMinutes;
    private InvoiceDraft.FieldError billingError;
    private String billingErrorInput;
    private boolean billingErrorOverflow;
    private CheckBox business;
    private TextView billingStatus, billingTimeWarning;
    private Button saveInvoice;
    private boolean billingLoaded, billingPending, billingDamaged, invoiceEdited;
    private static final int BILLING_FIELD_LIMIT = 10;
    private Bundle restoredBilling;
    private boolean rateTooLong, minutesTooLong;
    private Button handoff;
    private TextView handoffStatus;
    private InvoiceDraft savedInvoice;
    private String pendingHandoff;
    private boolean writingHandoff, staleHandoff, interruptedHandoff;
    private HandoffReceipt handoffReceipt;
    private TextView timelineSummary, timelineTime;
    private Button timelineRecord, timelineHistory;
    private JobTimeline timeline;
    private boolean timelineSaving, timelineFailed;
    private TimelineReceipt timelineReceipt;
    private ChecklistReceipt checklistReceipt;
    private JobStore store;
    private JobTimer state;
    private int boot;
    private boolean visible, updating, pending, failed;
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!visible || state == null || state.phase != JobTimer.Phase.RUNNING) return;
            showClock();
            ui.postDelayed(this, 1000);
        }
    };

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) {
            pendingHandoff = saved.getString("pending-handoff");
            interruptedHandoff = saved.getBoolean("handoff-writing");
            restoredBilling = saved.getBundle("invoice-edit");
        }
        ScrollView scroll = new ScrollView(this);
        OpticalField optics = new OpticalField(this);
        optics.addView(scroll);
        scroll.setFillViewport(true);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var area = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(area.left, area.top, area.right, area.bottom);
            } else {
                applyLegacyInsets(view, insets);
            }
            return insets;
        });
        LinearLayout body = column();
        body.setPadding(dp(20), dp(19), dp(20), dp(24));
        scroll.addView(body);
        LinearLayout brand = new LinearLayout(this);
        brand.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.mipmap.inta_application);
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams markSize = new LinearLayout.LayoutParams(dp(34), dp(34));
        markSize.setMarginEnd(dp(8));
        brand.addView(mark, markSize);
        label(brand, "INTA MOBILE  /  OFFLINE PREVIEW", 12, ACCENT, true);
        body.addView(brand);
        jobTitle = heading(body, "Repair job", 33);
        label(body, "Track work here while the serviced PC restarts.", 15, MUTED, false);
        optics.addAppearanceButton(body);
        selectJob = button(body, "Switch or create job", this::openJobs);
        LinearLayout timerCard = card(body);
        label(timerCard, "RECORDED TIME", 12, MUTED, true);
        clock = label(timerCard, "00:00:00", 38, WHITE, true);
        clock.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        // Preserve one full-height line and allow the full elapsed time to fit
        // a narrow display; resizing back restores the ordinary text size.
        var metrics = clock.getPaint().getFontMetricsInt();
        clock.setMinHeight(metrics.bottom - metrics.top + clock.getPaddingTop() + clock.getPaddingBottom());
        clock.setGravity(android.view.Gravity.START | android.view.Gravity.CENTER_VERTICAL);
        clock.setMaxLines(1);
        clock.setAutoSizeTextTypeUniformWithConfiguration(dp(12), Math.round(clock.getTextSize()), 1,
                android.util.TypedValue.COMPLEX_UNIT_PX);
        detail = label(timerCard, "Opening local job…", 14, MUTED, false);
        timer = button(timerCard, "Start timer", () -> {
            long now = SystemClock.elapsedRealtime();
            save(state.phase == JobTimer.Phase.RUNNING ? state.pause(now, boot) : state.start(now, boot));
        });
        LinearLayout timelineCard = card(body);
        heading(timelineCard, "PC status", 21);
        label(timelineCard, JobTimeline.CONNECTION, 14, ACCENT, true);
        Object receipt = getLastNonConfigurationInstance();
        if (receipt instanceof RetainedReceipts) {
            RetainedReceipts retained = (RetainedReceipts) receipt;
            timelineReceipt = retained.timeline;
            checklistReceipt = retained.checklist;
            handoffReceipt = retained.handoff;
        }
        timelineSummary = label(timelineCard, "Opening local timeline…", 15, WHITE, false);
        timelineSummary.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        timelineTime = label(timelineCard, "", 13, MUTED, false);
        timelineRecord = button(timelineCard, "Record PC status", this::chooseTimelineStatus);
        timelineHistory = button(timelineCard, "View PC status history", this::showTimeline);
        LinearLayout checklist = card(body);
        heading(checklist, "Technician checklist", 21);
        progress = label(checklist, "Opening local checklist…", 14, MUTED, false);
        for (int index = 0; index < STEPS.length; index++) {
            final int step = index;
            CheckBox box = new CheckBox(this);
            box.setText(STEPS[index]);
            box.setTextColor(WHITE);
            box.setButtonTintList(ColorStateList.valueOf(ACCENT));
            box.setTextSize(15);
            box.setMinimumHeight(dp(48));
            box.setOnCheckedChangeListener((view, checked) -> {
                if (!updating && !pending && state != null) save(state.check(step, checked), true);
            });
            checks[index] = box;
            checklist.addView(box, new LinearLayout.LayoutParams(-1, -2));
        }
        checklistFeedback = label(checklist, "", 14, ACCENT, false);
        checklistFeedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        checklistFeedback.setVisibility(View.GONE);
        complete = button(checklist, "Mark job complete", () -> {
            if (state.steps == JobTimer.ALL_STEPS) finishJob();
            else new AlertDialog.Builder(this).setTitle("Finish with unchecked steps?")
                .setMessage("The timer will stop. Unchecked steps remain recorded as incomplete.")
                .setNegativeButton("Keep working", null).setPositiveButton("Finish job", (dialog, which) -> finishJob()).show();
        });
        billing = card(body);
        heading(billing, "Invoice draft", 22);
        label(billing, "Uses recorded time unless you override it. Nothing is sent or charged.", 14, MUTED, false);
        billingTimeWarning = label(billing, "Unverified time was excluded. Review billable minutes.", 14, ACCENT, true);
        billingTimeWarning.setVisibility(View.GONE);
        rate = billingField(billing, "Hourly rate (USD)", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        billableMinutes = billingField(billing, "Billable minutes (optional)", InputType.TYPE_CLASS_NUMBER);
        business = new CheckBox(this);
        business.setText("Business billing (unchecked: residential)");
        business.setTextColor(WHITE);
        business.setMinimumHeight(dp(48));
        billing.addView(business);
        saveInvoice = button(billing, "Save invoice draft", this::saveBilling);
        billingStatus = label(billing, "Enter your rate to calculate the subtotal.", 14, ACCENT, true);
        TextWatcher preview = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence text, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence text, int start, int before, int count) { refreshBilling(); }
            @Override public void afterTextChanged(Editable text) { }
        };
        rate.addTextChangedListener(preview);
        billableMinutes.addTextChangedListener(preview);
        business.setOnCheckedChangeListener((button, enabled) -> refreshBilling());
        LinearLayout handoffCard = card(body);
        heading(handoffCard, "Service handoff", 22);
        handoff = button(handoffCard, "Review handoff export", this::reviewHandoff);
        handoffStatus = label(handoffCard, HANDOFF_INCOMPLETE, 14, MUTED, false);
        handoffStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        button(body, "Draft a repair plan", () -> startActivity(new Intent(this, RepairDraftActivity.class)));
        button(body, "Receive PC diagnostics", () -> startActivity(new Intent(this, DiagnosticHandoffActivity.class)));
        label(body, "Job records stay on this phone. An export goes to the location you choose.", 13, MUTED, false);
        setContentView(optics);
        render();
        DISK.execute(() -> {
            JobBook opened;
            JobStore local;
            JobTimer loaded;
            int phoneBoot;
            try {
                opened = JobBook.read(getNoBackupFilesDir().toPath());
                local = new JobStore(opened.directory().resolve("offline-job.v2"));
                phoneBoot = Settings.Global.getInt(getContentResolver(), Settings.Global.BOOT_COUNT, -1);
                loaded = local.read();
            } catch (IllegalArgumentException | IOException malformed) {
                ui.post(() -> { if (!isDestroyed()) { failed = true; render(); } });
                return;
            }
            JobTimeline recorded = null;
            boolean timelineUnreadable = false;
            try { recorded = JobTimeline.read(opened.directory().resolve(JobTimeline.FILE)); }
            catch (IOException damaged) { timelineUnreadable = true; }
            final JobTimeline loadedTimeline = recorded;
            final boolean damagedTimeline = timelineUnreadable;
            int currentBoot = phoneBoot;
            JobTimer before = loaded;
            JobTimer reconciled = loaded.reconcile(SystemClock.elapsedRealtime(), phoneBoot);
            boolean ok = reconciled == before || write(local, reconciled);
            ui.post(() -> {
                if (isDestroyed()) return;
                book = opened;
                jobTitle.setText(book.jobs.get(book.current));
                store = local;
                boot = currentBoot;
                state = ok ? reconciled : null;
                failed = !ok;
                timeline = loadedTimeline;
                timelineFailed = damagedTimeline;
                render();
            });
        });
    }

    // Retain only an outcome and the identity of the previously displayed
    // history. No observation, retry request or Activity survives recreation.
    private static final class TimelineReceipt {
        final byte[] previous;
        volatile boolean failed;
        TimelineReceipt(String job, JobTimeline history) { previous = revision(job, history); }
        static byte[] revision(String job, JobTimeline history) {
            try {
                MessageDigest hash = MessageDigest.getInstance("SHA-256");
                hash.update(job.getBytes(StandardCharsets.UTF_8));
                hash.update((byte) 0);
                for (JobTimeline.Entry entry : history.newestFirst) {
                    hash.update((byte) entry.status.code);
                    for (int shift = 56; shift >= 0; shift -= 8) hash.update((byte) (entry.recordedAt >>> shift));
                }
                return hash.digest();
            } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
        }
    }

    // Checklist warnings are scoped to the previously confirmed selection of
    // this job. No desired new mask, write request or Activity is retained.
    private static final class ChecklistReceipt {
        final String job;
        final int previousSteps;
        volatile boolean failed;
        ChecklistReceipt(String job, int previousSteps) {
            this.job = job;
            this.previousSteps = previousSteps;
        }
    }

    // An outcome belongs to the reviewed job/invoice fingerprint only. No
    // document URI, report text, output stream or replay action is retained.
    private static final class HandoffReceipt {
        final String review;
        volatile String outcome;
        HandoffReceipt(String review) { this.review = review; }
    }

    private static final class RetainedReceipts {
        final TimelineReceipt timeline;
        final ChecklistReceipt checklist;
        final HandoffReceipt handoff;
        RetainedReceipts(TimelineReceipt timeline, ChecklistReceipt checklist, HandoffReceipt handoff) {
            this.timeline = timeline;
            this.checklist = checklist;
            this.handoff = handoff;
        }
    }

    @Override public Object onRetainNonConfigurationInstance() {
        return new RetainedReceipts(timelineReceipt, checklistReceipt, handoffReceipt);
    }

    private void renderChecklistFeedback() {
        boolean same = checklistReceipt != null && book != null && state != null
                && checklistReceipt.job.equals(book.current) && checklistReceipt.previousSteps == state.steps;
        if (book != null && state != null && !pending && checklistReceipt != null
                && (!same || !checklistReceipt.failed)) {
            checklistReceipt = null;
            same = false;
        }
        boolean warn = same && checklistReceipt.failed;
        if (warn) {
            if (!CHECKLIST_FAILURE.contentEquals(checklistFeedback.getText())) checklistFeedback.setText(CHECKLIST_FAILURE);
            checklistFeedback.setVisibility(View.VISIBLE);
        } else {
            checklistFeedback.setVisibility(View.GONE);
            if (checklistFeedback.length() != 0) checklistFeedback.setText("");
        }
    }

    private void renderTimeline() {
        if (book != null && !timelineSaving && timelineReceipt != null
                && (!timelineReceipt.failed || timeline == null || !MessageDigest.isEqual(timelineReceipt.previous,
                    TimelineReceipt.revision(book.current, timeline)))) {
            timelineReceipt = null;
        }
        String warning = timelineReceipt == null ? "" : "Could not save a new status. ";
        timelineRecord.setEnabled(timeline != null && !timelineSaving && !timelineFailed);
        timelineHistory.setEnabled(timeline != null && !timeline.newestFirst.isEmpty());
        timelineSummary.setText(timelineFailed ? "This job’s saved timeline could not be read. It was not changed."
                : timelineSaving ? "Saving status on this phone…" : timeline != null ? warning + timeline.summary()
                : failed ? "Local timeline unavailable." : "Opening local timeline…");
        timelineTime.setText(timeline == null || timeline.newestFirst.isEmpty() ? ""
                : "Phone time: " + timeline.newestFirst.get(0).time());
        timelineTime.setVisibility(timelineTime.length() == 0 ? View.GONE : View.VISIBLE);
    }

    private void chooseTimelineStatus() {
        if (timeline == null || timelineSaving || timelineFailed) return;
        JobTimeline.Status[] options = JobTimeline.Status.values();
        String[] labels = new String[options.length];
        for (int i = 0; i < options.length; i++) labels[i] = options[i].label;
        new AlertDialog.Builder(this).setTitle("Record a technician observation")
                .setItems(labels, (dialog, selected) -> recordTimelineStatus(options[selected]))
                .setNegativeButton("Cancel", null).show();
    }

    private void recordTimelineStatus(JobTimeline.Status status) {
        if (timeline == null || timelineSaving || timelineFailed) return;
        final var path = book.directory().resolve(JobTimeline.FILE);
        final long recordedAt = System.currentTimeMillis();
        TimelineReceipt receipt = new TimelineReceipt(book.current, timeline);
        timelineReceipt = receipt;
        timelineSaving = true;
        renderTimeline();
        updateHandoff();
        DISK.execute(() -> {
            JobTimeline updated = null;
            try { updated = JobTimeline.append(path, status, recordedAt); }
            catch (IOException ignored) { /* Leave the last confirmed record intact. */ }
            // The replacement screen loads on this same serial queue. Publish
            // the result before any replacement can read the job, not in the old UI callback.
            receipt.failed = updated == null;
            final JobTimeline committed = updated;
            ui.post(() -> {
                if (isDestroyed()) return;
                timelineSaving = false;
                if (committed != null) timeline = committed;
                renderTimeline();
                updateHandoff();
            });
        });
    }

    private void showTimeline() {
        if (timeline == null || timeline.newestFirst.isEmpty()) return;
        StringBuilder rows = new StringBuilder("Technician observations from this phone, newest entry first. No live PC data.");
        for (JobTimeline.Entry row : timeline.newestFirst)
            rows.append("\n\n").append(row.status.label).append("\nPhone time: ").append(row.time());
        new AlertDialog.Builder(this).setTitle("PC status history").setMessage(rows)
                .setPositiveButton("Done", null).show();
    }

    @SuppressWarnings("deprecation")
    private void openJobs() {
        if ((book == null && !failed) || pending || billingPending || writingHandoff || pendingHandoff != null || timelineSaving) return;
        Runnable open = () -> startActivityForResult(new Intent(this, JobsActivity.class), SELECT_JOB);
        if (invoiceEdited) {
            new AlertDialog.Builder(this).setTitle("Switch with unsaved invoice edits?")
                .setMessage("Only the last saved invoice draft will be available when you return.")
                .setNegativeButton("Stay", null).setPositiveButton("Open jobs", (dialog, which) -> open.run()).show();
        } else open.run();
    }

    @Override protected void onStart() { super.onStart(); visible = true; render(); }

    @Override protected void onSaveInstanceState(Bundle saved) {
        super.onSaveInstanceState(saved);
        saved.putString("pending-handoff", pendingHandoff);
        // A process-death restoration cannot recover a nonconfiguration receipt.
        // Remember only the uncertainty, never the URI or the reviewed report.
        saved.putBoolean("handoff-writing", writingHandoff || interruptedHandoff);
        // Keep incomplete input as text, not as an approved or persisted invoice. A second
        // recreation can happen before the asynchronous job and invoice reads finish.
        Bundle edit = restoredBilling;
        if (invoiceEdited) {
            edit = new Bundle();
            edit.putString("job", book.current);
            edit.putLong("recorded", state.recordedMs);
            edit.putString("rate", rate.getText().toString());
            edit.putBoolean("rate-too-long", rateTooLong);
            edit.putBoolean("minutes-too-long", minutesTooLong);
            edit.putString("minutes", billableMinutes.getText().toString());
            edit.putBoolean("business", business.isChecked());
            edit.putBoolean("saving", billingPending);
            edit.putLongArray("baseline", invoiceValues(savedInvoice));
        }
        if (edit != null) saved.putBundle("invoice-edit", edit);
    }

    @SuppressWarnings("deprecation")
    private void reviewHandoff() {
        if (staleHandoff || billingDamaged) { recreate(); return; }
        if (state == null || !billingLoaded || billingPending || writingHandoff || pendingHandoff != null) return;
        String report = JobHandoff.review(book, state, savedInvoice, STEPS);
        String preview = invoiceEdited ? "Unsaved invoice edits are not included in this export.\n\n" + report : report;
        new AlertDialog.Builder(this).setTitle("Review service handoff").setMessage(preview)
                .setNegativeButton("Cancel", null).setPositiveButton("Choose save location", (dialog, which) -> {
                    handoffReceipt = null;
                    interruptedHandoff = false;
                    pendingHandoff = JobHandoff.reviewKey(book.current, report);
                    updateHandoff();
                    Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("text/plain").putExtra(Intent.EXTRA_TITLE, "INTA-service-handoff.txt");
                    try {
                        startActivityForResult(create, CREATE_HANDOFF);
                    } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                        pendingHandoff = null;
                        handoffStatus.setText(unavailable instanceof SecurityException
                                ? "This device blocked the document picker. Try again when access is available."
                                : "This device has no document picker.");
                        updateHandoff();
                    }
                }).show();
    }

    @Override @SuppressWarnings("deprecation")
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == SELECT_JOB) {
            if (result == RESULT_OK) {
                // A confirmed selection discards edits, even if the same job is selected.
                restoredBilling = null;
                invoiceEdited = false;
                handoffReceipt = null;
                interruptedHandoff = false;
                recreate();
            }
            return;
        }
        if (request != CREATE_HANDOFF || writingHandoff) return;
        String key = pendingHandoff;
        pendingHandoff = null;
        Uri destination = data == null ? null : data.getData();
        if (result != RESULT_OK || key == null || destination == null || !"content".equals(destination.getScheme())) {
            handoffStatus.setText(result == RESULT_CANCELED ? "Export canceled." : "No document destination was confirmed.");
            updateHandoff();
            return;
        }
        HandoffReceipt receipt = new HandoffReceipt(key);
        handoffReceipt = receipt;
        interruptedHandoff = false;
        writingHandoff = true;
        updateHandoff();
        handoffStatus.setText("Saving the reviewed handoff…");
        DISK.execute(() -> {
            // Even opening the provider in "wt" can destroy the previous contents.
            // Rebuild from the selected job on disk, never from an old Activity.
            String report;
            try { report = JobHandoff.reviewedExport(getNoBackupFilesDir().toPath(), key, STEPS); }
            catch (IOException | IllegalArgumentException unavailable) { report = null; }
            if (report == null) {
                receipt.outcome = HANDOFF_STALE;
                ui.post(() -> {
                    if (isDestroyed()) return;
                    writingHandoff = false;
                    staleHandoff = true;
                    handoff.setText("Reload current job");
                    handoffStatus.setText(HANDOFF_STALE);
                    updateHandoff();
                });
                return;
            }
            boolean saved = false;
            try (OutputStream stream = getContentResolver().openOutputStream(destination, "wt")) {
                if (stream == null) throw new IOException("Document provider returned no stream");
                stream.write(report.getBytes(StandardCharsets.UTF_8));
                stream.flush();
                saved = true;
            } catch (IOException | RuntimeException failure) {
                saved = false;
            }
            // The replacement Activity loads behind this operation on the same
            // serial disk queue. Publish the result before its read, not in the
            // old Activity callback, which may never execute.
            receipt.outcome = saved ? HANDOFF_SAVED : HANDOFF_FAILED;
            ui.post(() -> {
                if (isDestroyed()) return;
                writingHandoff = false;
                handoffStatus.setText(receipt.outcome);
                updateHandoff();
            });
        });
    }

    private void updateHandoff() {
        selectJob.setEnabled((book != null || failed) && !pending && !billingPending && !writingHandoff && pendingHandoff == null && !timelineSaving);
        handoff.setEnabled((staleHandoff || (state != null && state.phase == JobTimer.Phase.COMPLETE && billingLoaded))
                && !pending && !billingPending && !timelineSaving && !writingHandoff && pendingHandoff == null);
    }
    @Override protected void onStop() {
        visible = false;
        ui.removeCallbacks(tick);
        long now = SystemClock.elapsedRealtime();
        if (state != null && !pending && state.phase == JobTimer.Phase.RUNNING) {
            JobTimer saved = state.checkpoint(now, boot);
            save(saved);
        }
        super.onStop();
    }

    private void finishJob() { if (!pending && state != null) save(state.complete(SystemClock.elapsedRealtime(), boot)); }
    private static boolean write(JobStore local, JobTimer value) {
        try {
            local.write(value);
            return true;
        } catch (IOException failure) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static void applyLegacyInsets(android.view.View view, WindowInsets insets) {
        view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
            insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
    }

    private void save(JobTimer next) { save(next, false); }

    private void save(JobTimer next, boolean checklistChange) {
        if (pending || state == null || next == state) return;
        ChecklistReceipt receipt = checklistChange ? new ChecklistReceipt(book.current, state.steps) : null;
        if (receipt != null) checklistReceipt = receipt;
        pending = true;
        render();
        DISK.execute(() -> {
            boolean ok = write(store, next);
            // The replacement Activity loads behind this same disk operation.
            // Publish the outcome before its reload, not from the old UI callback.
            if (receipt != null) receipt.failed = !ok;
            ui.post(() -> {
                if (isDestroyed()) return;
                if (ok) state = next;
                if (ok || !checklistChange) failed = !ok;
                pending = false;
                render();
            });
        });
    }

    private void render() {
        if (clock == null) return;
        boolean loaded = state != null;
        boolean running = loaded && state.phase == JobTimer.Phase.RUNNING;
        boolean finished = loaded && state.phase == JobTimer.Phase.COMPLETE;
        timer.setEnabled(loaded && !pending && !finished && boot >= 0);
        complete.setEnabled(loaded && !pending && !finished);
        updating = true;
        int steps = loaded ? state.steps : 0;
        for (int index = 0; index < checks.length; index++) {
            checks[index].setEnabled(loaded && !pending && !finished);
            checks[index].setChecked((steps & (1 << index)) != 0);
        }
        updating = false;
        renderChecklistFeedback();
        progress.setText(loaded ? Integer.bitCount(steps) + " of " + STEPS.length + " complete"
                : failed ? "Checklist unavailable. Progress could not be read." : "Opening local checklist…");
        timer.setText(running ? "Pause timer" : finished ? "Job complete" : "Start timer");
        if (state != null) showClock();
        detail.setText(failed ? "Job could not be read or saved. No time update confirmed."
            : pending ? "Saving locally…" : !loaded ? "Opening local job…"
            : finished ? (state.interrupted ? "Completed. Unverified time was not counted."
                : "Completed. Review recorded time before billing.")
            : running ? (state.interrupted ? "Running. Unverified time from a previous clock was not counted."
                : "Running, including while this screen is closed.")
            : state.interrupted ? "The clock changed. Unverified time was not counted."
            : boot < 0 ? "Cannot verify the phone clock. Checklist remains available." : "Paused on this phone.");
        if (billing != null) {
            billing.setVisibility(finished ? View.VISIBLE : View.GONE);
            billingTimeWarning.setVisibility(finished && state.interrupted ? View.VISIBLE : View.GONE);
            if (finished && !billingLoaded && !billingPending) loadBilling(state);
        }
        updateHandoff();
        renderTimeline();
        ui.removeCallbacks(tick);
        if (visible && running) ui.postDelayed(tick, 1000);
    }

    private EditText billingField(LinearLayout card, String field, int inputType) {
        label(card, field, 14, MUTED, true);
        EditText value = new EditText(this);
        value.setContentDescription(field);
        value.setSingleLine();
        value.setTextColor(WHITE);
        // Keep the numeric keyboard, but let InvoiceDraft validate the literal edit.
        // DigitsKeyListener silently turns e.g. a pasted "95,50" into "9550".
        value.setRawInputType(inputType);
        value.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                if (billingError != null && billingInput(billingError.field) == value) {
                    info.setContentInvalid(true);
                    info.setError(billingError.getMessage());
                }
            }
        });
        value.setFilters(new InputFilter[] { (source, start, end, dest, from, to) -> {
            // An empty IME commit or a delete at the field edge does not correct a refused edit.
            if (start == end && from == to) return null;
            boolean tooLong = end - start > BILLING_FIELD_LIMIT - (dest.length() - (to - from));
            if (value == rate) rateTooLong = tooLong;
            else minutesTooLong = tooLong;
            if (!tooLong) return null;
            // Reject the entire edit, never a potentially billable prefix. A refused
            // insertion need not fire the text watcher, so flag it immediately.
            refreshBilling();
            return dest.subSequence(from, to).toString();
        } });
        card.addView(value, new LinearLayout.LayoutParams(-1, -2));
        return value;
    }

    private java.nio.file.Path invoiceFile() {
        return book.directory().resolve("offline-invoice-draft.v1");
    }

    private void billingEnabled(boolean enabled) {
        rate.setEnabled(enabled);
        billableMinutes.setEnabled(enabled);
        business.setEnabled(enabled);
        saveInvoice.setEnabled(enabled);
    }

    private void loadBilling(JobTimer completed) {
        billingPending = true;
        billingEnabled(false);
        DISK.execute(() -> {
            InvoiceDraft found = null;
            boolean malformed = false;
            try { found = InvoiceDraft.read(invoiceFile(), completed); }
            catch (IOException failure) { malformed = true; }
            InvoiceDraft draft = found;
            boolean damaged = malformed;
            ui.post(() -> {
                if (isDestroyed()) return;
                billingLoaded = true;
                savedInvoice = draft;
                billingDamaged = damaged;
                if (damaged) {
                    billingStatus.setText("Previous invoice draft could not be read. It was not replaced.");
                    handoff.setText("Reload current job");
                }
                // A picker result can arrive before this read finishes after recreation.
                if (HANDOFF_INCOMPLETE.contentEquals(handoffStatus.getText())) {
                    handoffStatus.setText(damaged
                            ? "The saved invoice could not be read. Reload the job to retry the handoff."
                            : restoredHandoffStatus());
                }
                if (draft != null) {
                    rate.setText(draft.hourlyDollars());
                    if (draft.minutes >= 0) billableMinutes.setText(Long.toString(draft.minutes));
                    business.setChecked(draft.profile == InvoiceDraft.Profile.BUSINESS);
                    showSavedBilling(draft);
                }
                boolean editing = !damaged && restoreBillingEdit();
                restoredBilling = null;
                billingPending = false;
                billingEnabled(!damaged);
                if (editing) refreshBilling();
                updateHandoff();
            });
        });
    }

    private String restoredHandoffStatus() {
        if (handoffReceipt != null) {
            String current = JobHandoff.reviewKey(book.current, JobHandoff.review(book, state, savedInvoice, STEPS));
            if (current.equals(handoffReceipt.review) && handoffReceipt.outcome != null) {
                interruptedHandoff = false;
                return handoffReceipt.outcome;
            }
            // A changed review or a missing outcome must never be confirmed as
            // saved. An interrupted attempt may still require destination review.
            handoffReceipt = null;
        }
        return interruptedHandoff ? HANDOFF_INTERRUPTED
                : "Review the job and any saved invoice before exporting. Unsaved edits are not included.";
    }

    private static long[] invoiceValues(InvoiceDraft invoice) {
        if (invoice == null) return null;
        return new long[] { invoice.rateCents, invoice.minutes,
                invoice.profile == InvoiceDraft.Profile.BUSINESS ? 1 : 0 };
    }

    private boolean restoreBillingEdit() {
        Bundle edit = restoredBilling;
        if (edit == null || !book.current.equals(edit.getString("job"))
                || state.recordedMs != edit.getLong("recorded", -1)) return false;
        String hourly = edit.getString("rate"), minutes = edit.getString("minutes");
        if (hourly == null || minutes == null || hourly.length() > BILLING_FIELD_LIMIT
                || minutes.length() > BILLING_FIELD_LIMIT) return false;
        boolean commercial = edit.getBoolean("business");
        // A Save explicitly requested before recreation may have committed on the disk queue.
        // Observe it; never replay the write or label a failed save as confirmed.
        if (edit.getBoolean("saving") && savedInvoice != null) {
            try {
                InvoiceDraft submitted = InvoiceDraft.prepare(state, hourly, minutes,
                        commercial ? InvoiceDraft.Profile.BUSINESS : InvoiceDraft.Profile.RESIDENTIAL);
                if (java.util.Arrays.equals(invoiceValues(submitted), invoiceValues(savedInvoice))) return false;
            } catch (IllegalArgumentException invalid) { /* Keep the partial input editable. */ }
        }
        if (!java.util.Arrays.equals(edit.getLongArray("baseline"), invoiceValues(savedInvoice))) {
            billingStatus.append("\nThe saved invoice changed. Earlier edits were not applied.");
            return false;
        }
        rate.setText(hourly);
        billableMinutes.setText(minutes);
        rateTooLong = edit.getBoolean("rate-too-long");
        minutesTooLong = edit.getBoolean("minutes-too-long");
        business.setChecked(commercial);
        return true;
    }

    private EditText billingInput(InvoiceDraft.Field field) {
        return field == InvoiceDraft.Field.RATE ? rate : billableMinutes;
    }

    private boolean billingOverflow(EditText input) {
        return input == rate ? rateTooLong : minutesTooLong;
    }

    private void setBillingError(InvoiceDraft.FieldError error) {
        EditText previous = billingError == null ? null : billingInput(billingError.field);
        EditText next = error == null ? null : billingInput(error.field);
        billingError = error;
        billingErrorInput = next == null ? null : next.getText().toString();
        billingErrorOverflow = next != null && billingOverflow(next);
        if (previous != null && previous != next)
            previous.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED);
        if (next != null) next.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED);
    }

    private InvoiceDraft billingDraftFromFields() {
        if (rateTooLong || minutesTooLong)
            throw new InvoiceDraft.FieldError(rateTooLong ? InvoiceDraft.Field.RATE : InvoiceDraft.Field.MINUTES,
                    (rateTooLong ? "Rate" : "Minutes") + " too long. Re-enter up to " + BILLING_FIELD_LIMIT + " characters.");
        return InvoiceDraft.prepare(state, rate.getText().toString(), billableMinutes.getText().toString(),
                business.isChecked() ? InvoiceDraft.Profile.BUSINESS : InvoiceDraft.Profile.RESIDENTIAL);
    }

    private void refreshBilling() {
        if (billingLoaded && !billingPending && !billingDamaged) invoiceEdited = true;
        if (billingPending || billingDamaged || !billingLoaded || state == null) return;
        // Keep per-keystroke estimates quiet; only explicit save results are live.
        billingStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_NONE);
        if (billingError != null) {
            EditText field = billingInput(billingError.field);
            if (!billingErrorInput.contentEquals(field.getText()) || billingErrorOverflow != billingOverflow(field))
                setBillingError(null);
        }
        try {
            billingStatus.setText("Unsaved preview · Draft subtotal US$" + billingDraftFromFields().subtotalDollars());
        } catch (IllegalArgumentException invalid) {
            billingStatus.setText(invalid.getMessage());
        }
    }

    private void saveBilling() {
        if (billingPending || billingDamaged || !billingLoaded || state == null) return;
        final InvoiceDraft draft;
        try {
            draft = billingDraftFromFields();
        } catch (IllegalArgumentException invalid) {
            billingStatus.setText(invalid.getMessage());
            setBillingError(invalid instanceof InvoiceDraft.FieldError ? (InvoiceDraft.FieldError) invalid : null);
            return;
        }
        setBillingError(null);
        billingPending = true;
        billingEnabled(false);
        updateHandoff();
        billingStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        billingStatus.setText("Saving invoice draft locally…");
        DISK.execute(() -> {
            boolean saved = false;
            try { draft.save(invoiceFile()); saved = true; }
            catch (IOException failure) { /* Preserve UI values for another explicit save. */ }
            boolean ok = saved;
            ui.post(() -> {
                if (isDestroyed()) return;
                billingPending = false;
                billingEnabled(true);
                if (ok) {
                    savedInvoice = draft;
                    showSavedBilling(draft);
                }
                else billingStatus.setText("Could not save. No new draft confirmed.");
                updateHandoff();
            });
        });
    }

    private void showSavedBilling(InvoiceDraft draft) {
        invoiceEdited = false;
        billingStatus.setText("Saved on this phone · Draft subtotal US$" + draft.subtotalDollars()
                + (draft.minutes < 0 ? " · Recorded time" : " · " + draft.minutes + " billable min"));
    }

    private void showClock() {
        long seconds = state.elapsed(SystemClock.elapsedRealtime(), boot) / 1000;
        clock.setText(String.format(Locale.ROOT, "%02d:%02d:%02d", seconds / 3600, (seconds / 60) % 60, seconds % 60));
    }

    private int dp(int pixels) { return Math.round(pixels * getResources().getDisplayMetrics().density); }
    private LinearLayout column() {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        return view;
    }
    private LinearLayout card(LinearLayout parent) {
        LinearLayout view = column();
        GradientDrawable background = new GradientDrawable();
        background.setColor(CARD);
        background.setStroke(dp(1), 0xff344254);
        background.setCornerRadius(dp(18));
        view.setBackground(background);
        view.setPadding(dp(16), dp(12), dp(16), dp(12));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(14);
        parent.addView(view, params);
        return view;
    }
    private TextView heading(LinearLayout parent, String text, int sp) {
        TextView view = label(parent, text, sp, WHITE, true);
        if (Build.VERSION.SDK_INT >= 28) view.setAccessibilityHeading(true);
        return view;
    }
    private TextView label(LinearLayout parent, String text, int sp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(sp);
        view.setTextColor(color);
        view.setPadding(0, dp(4), 0, dp(4));
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        parent.addView(view, new LinearLayout.LayoutParams(-1, -2));
        return view;
    }
    private Button button(LinearLayout parent, String text, Runnable action) {
        Button view = new Button(this);
        view.setAllCaps(false);
        view.setText(text);
        view.setMinimumHeight(dp(48));
        view.setOnClickListener(unused -> action.run());
        parent.addView(view, new LinearLayout.LayoutParams(-1, -2));
        return view;
    }
}
