package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.InputFilter;
import android.view.View;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.WindowInsets;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

public final class RepairDraftActivity extends Activity {
    private static final Executor DISK = Executors.newSingleThreadExecutor();
    private static final int WHITE = 0xfff5f7fa, DIM = 0xffa8b1c1, ACCENT = 0xff9af4d8;
    private LinearLayout rows;
    private final List<Button> stepActions = new ArrayList<>();
    private final List<Button> moveUpActions = new ArrayList<>(), moveDownActions = new ArrayList<>();
    private TextView status;
    private LabelField label;
    private static final int EDIT_LIMIT = 4 * RepairDraft.LABEL_LIMIT;
    private static final String TOO_LONG = "Shorten the label to " + RepairDraft.LABEL_LIMIT
        + " characters or fewer. Some symbols count as two.";
    private static final String REJECTED = "Edit not applied. Re-enter a label of up to "
        + RepairDraft.LABEL_LIMIT + " characters.";
    private static final String SAVE_FAILED = "Draft could not be saved. Previous steps are unchanged.";
    private static final String RETRY_LABEL = "Label not saved. Tap Save label to try again.";
    private Button add, export;
    private static final int CREATE_DRAFT = 8;
    private byte[] pendingExport, adding;
    private boolean writingExport, receivedExport, staleDraft;
    private Bundle restoredEditor;
    private String jobId;
    private Spinner kind;
    private Path destination;
    private RepairDraft draft;
    private boolean pending, retryAdd, retryCorrection;
    private AlertDialog correction;
    private LabelField correctionField;
    private int correctionSlot;
    private long focusInputGeneration;

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) focusInputGeneration++;
        return super.dispatchKeyEvent(event);
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) focusInputGeneration++;
        return super.dispatchTouchEvent(event);
    }

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean interruptedExport = savedInstanceState != null && savedInstanceState.getBoolean("draft-writing");
        if (savedInstanceState != null) {
            restoredEditor = savedInstanceState.getBundle("draft-editor");
            byte[] review = savedInstanceState.getByteArray("draft-review");
            if (review != null && review.length == 32) pendingExport = review;
        }
        ScrollView scroll = new ScrollView(this);
        OpticalField optics = new OpticalField(this);
        optics.addView(scroll);
        scroll.setFillViewport(true);
        scroll.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var area = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(area.left, area.top, area.right, area.bottom);
            }
            return insets;
        });
        LinearLayout body = column();
        int margin = dp(20);
        body.setPadding(margin, margin, margin, margin);
        scroll.addView(body);
        text(body, "INTA MOBILE  /  LOCAL DRAFT", 12, ACCENT, true);
        text(body, "Repair plan", 32, WHITE, true);
        text(body, "Put steps in order before picking and approving a PC. Nothing runs from this draft.", 15, DIM, false);
        optics.addAppearanceButton(body);
        kind = new Spinner(this);
        ArrayAdapter<RepairDraft.Kind> picker = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, RepairDraft.Kind.values());
        picker.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        kind.setAdapter(picker);
        kind.setContentDescription("Repair step name");
        kind.setMinimumHeight(dp(48));
        body.addView(kind, new LinearLayout.LayoutParams(-1,-2));
        label = new LabelField();
        body.addView(label, new LinearLayout.LayoutParams(-1,-2));
        add = button(body, "Add to draft", () -> {
            try { save(draft.append(new RepairDraft.Step((RepairDraft.Kind)kind.getSelectedItem(), label.checkedText())), true); }
            catch (IllegalArgumentException invalid) { statusText(invalid.getMessage(), true); }
        });
        status = text(body, "Opening saved draft…", 14, DIM, false);
        rows = column();
        body.addView(rows);
        export = button(body, "Review draft export", this::reviewExport);
        export.setEnabled(false);
        setContentView(optics);
        add.setEnabled(false);
        label.setEnabled(false);
        kind.setEnabled(false);
        DISK.execute(() -> {
            try {
                JobBook book = JobBook.read(getNoBackupFilesDir().toPath());
                Path local = book.directory().resolve(RepairDraft.FILE);
                RepairDraft loaded = RepairDraft.read(local);
                runOnUiThread(() -> {
                    if (!isDestroyed()) {
                        jobId = book.current;
                        destination = local;
                        draft = loaded;
                        String notice = restoreEditor();
                        // A picker result can arrive before this asynchronous load finishes.
                        renderSteps();
                        // Keep a result delivered before loading without announcing it a second time.
                        boolean announce = receivedExport
                            ? status.getAccessibilityLiveRegion() == View.ACCESSIBILITY_LIVE_REGION_POLITE
                            : interruptedExport || notice != null;
                        updateControls(receivedExport ? status.getText().toString()
                            : interruptedExport ? "An export was in progress. Check the chosen location before saving again."
                            : notice != null ? notice : "Saved on this phone.", announce);
                    }
                });
            } catch (IOException | IllegalArgumentException failure) {
                runOnUiThread(() -> { if (!isDestroyed()) statusText("Could not open the draft. Its saved data was left unchanged.", true); });
            }
        });
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putByteArray("draft-review", pendingExport);
        out.putBoolean("draft-writing", writingExport);
        Bundle editor = restoredEditor;
        if (draft != null) {
            editor = new Bundle();
            editor.putString("job", jobId);
            editor.putString("kind", ((RepairDraft.Kind)kind.getSelectedItem()).name());
            label.remember(editor, "label");
            editor.putByteArray("adding", adding);
            if (adding != null || retryAdd) editor.putByteArray("add-base", draft.editorKey(jobId));
            if (correction != null && correction.isShowing()) {
                editor.putInt("correction-slot", correctionSlot);
                editor.putBoolean("correction-submitted", pending || retryCorrection);
                correctionField.remember(editor, "correction-label");
                editor.putByteArray("correction-key", draft.editorKey(jobId));
            }
        }
        if (editor != null) out.putBundle("draft-editor", editor);
    }

    private String restoreEditor() {
        Bundle editor = restoredEditor;
        restoredEditor = null;
        if (editor == null || !jobId.equals(editor.getString("job"))) return null;
        for (RepairDraft.Kind step : RepairDraft.Kind.values())
            if (step.name().equals(editor.getString("kind"))) kind.setSelection(step.ordinal());
        // If the queued add committed during recreation, don't offer the same step a second time.
        byte[] submitted = editor.getByteArray("adding");
        byte[] before = editor.getByteArray("add-base");
        if (before != null || submitted != null) {
            byte[] revision = draft.editorKey(jobId);
            if (Arrays.equals(submitted, revision)) return null;
            if (!Arrays.equals(before, revision))
                return "The saved plan changed. Review it before adding another step.";
        }
        int slot = editor.getInt("correction-slot", -1);
        if (slot >= 0 && slot < draft.steps.size() && draft.steps.get(slot).needsCorrection
                && Arrays.equals(editor.getByteArray("correction-key"), draft.editorKey(jobId)))
            correctLabel(slot, editor);
        label.restore(editor, "label", "");
        retryAdd = before != null;
        return retryAdd || retryCorrection ? SAVE_FAILED : null;
    }

    private void save(RepairDraft next, boolean clearInput) {
        save(next, clearInput, null);
    }

    private void save(RepairDraft next, boolean clearInput, ReorderFocus focus) {
        if (busy()) return;
        pending = true;
        // Keep the editor available to saved state until the write actually commits.
        boolean correcting = correction != null && correction.isShowing();
        if (correcting) enableCorrection(false);
        if (clearInput) adding = next.editorKey(jobId);
        updateControls("Saving draft…");
        if (focus != null) focus.afterDisable();
        DISK.execute(() -> {
            boolean saved;
            try { next.save(destination); saved = true; }
            catch (IOException problem) { saved = false; }
            final boolean ok = saved;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                retryAdd = clearInput && !ok;
                if (correcting) {
                    if (ok) correction.dismiss();
                    else {
                        retryCorrection = true;
                        enableCorrection(true);
                        correctionField.setError(RETRY_LABEL);
                    }
                }
                // Decide ownership before renderSteps removes the old hierarchy and
                // Android automatically clears or redistributes its focus.
                boolean followFocus = focus != null && focus.stillOwnsFocus();
                if (ok) {
                    draft = next;
                    if (clearInput) label.setText("");
                    renderSteps();
                }
                adding = null;
                pending = false;
                updateControls(ok ? "Saved on this phone." : SAVE_FAILED, true);
                if (followFocus) focus.restore(ok);
            });
        });
    }

    private void reviewExport() {
        if (staleDraft) { recreate(); return; }
        if (draft == null || !draft.canExport() || busy() || label.problem() != null) return;
        String report = draft.exportText();
        new AlertDialog.Builder(this)
            .setTitle("Review this draft before saving")
            .setMessage(report + "\nSave only to a location appropriate for this job.")
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Choose save location", (dialog, which) -> chooseDestination(report))
            .show();
    }

    @SuppressWarnings("deprecation")
    private void chooseDestination(String report) {
        pendingExport = RepairDraft.reviewKey(jobId, report);
        updateControls("Choose a location for this reviewed draft.");
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/plain").putExtra(Intent.EXTRA_TITLE, "INTA-repair-draft.txt");
        try { startActivityForResult(create, CREATE_DRAFT); }
        catch (ActivityNotFoundException | SecurityException unavailable) {
            pendingExport = null;
            updateControls(unavailable instanceof SecurityException
                    ? "This device blocked the document picker. Try again when access is available."
                    : "This device has no document picker.", true);
        }
    }

    @Override @SuppressWarnings("deprecation")
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != CREATE_DRAFT || writingExport) return;
        receivedExport = true;
        byte[] review = pendingExport;
        pendingExport = null;
        Uri chosen = data == null ? null : data.getData();
        if (result != RESULT_OK || chosen == null || !"content".equals(chosen.getScheme()) || review == null) {
            updateControls(result == RESULT_CANCELED ? "Draft export canceled." : "No reviewed export was confirmed.", true);
            return;
        }
        writingExport = true;
        statusText("Saving the reviewed draft…", false);
        DISK.execute(() -> {
            // Opening a document in "wt" mode can truncate it. Recheck first, even after recreation.
            String report;
            try { report = RepairDraft.reviewedExport(getNoBackupFilesDir().toPath(), review); }
            catch (IOException | IllegalArgumentException unreadable) { report = null; }
            if (report == null) {
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    writingExport = false;
                    staleDraft = true;
                    updateControls("Could not verify this job and draft. Reload the plan and review it again.", true);
                });
                return;
            }
            boolean saved;
            try (OutputStream out = getContentResolver().openOutputStream(chosen, "wt")) {
                if (out == null) throw new IOException("No output stream");
                out.write(report.getBytes(StandardCharsets.UTF_8));
                saved = true;
            } catch (IOException | RuntimeException failure) { saved = false; }
            boolean confirmed = saved;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                writingExport = false;
                updateControls(confirmed ? "Reviewed draft saved." : "Draft export failed. Check the chosen destination.", true);
            });
        });
    }

    private boolean busy() { return pending || pendingExport != null || writingExport || staleDraft; }

    // Progress and typing stay quiet; only an explicit operation's outcome
    // is polite. Avoid replacing the same message after asynchronous reload.
    private void statusText(String message, boolean polite) {
        if (message == null) message = "";
        int region = polite ? View.ACCESSIBILITY_LIVE_REGION_POLITE : View.ACCESSIBILITY_LIVE_REGION_NONE;
        if (status.getAccessibilityLiveRegion() != region) status.setAccessibilityLiveRegion(region);
        if (!message.contentEquals(status.getText())) status.setText(message);
    }

    private void updateControls(String message) { updateControls(message, false); }

    private void updateControls(String message, boolean polite) {
        String issue = draft == null || busy() ? null : label.problem();
        statusText(issue == null ? message : issue, polite);
        if (staleDraft) {
            export.setText("Reload repair plan");
            export.setEnabled(true);
        }
        if (draft == null) return;
        boolean editable = !busy();
        label.setEnabled(editable);
        kind.setEnabled(editable);
        if (!staleDraft) export.setEnabled(editable && issue == null && draft.canExport());
        add.setEnabled(editable && draft.steps.size() < RepairDraft.LIMIT);
        for (Button action : stepActions) action.setEnabled(editable);
    }

    private final class StepControls extends LinearLayout {
        private int rowWidth;

        StepControls() { super(RepairDraftActivity.this); }

        @Override protected void onMeasure(int widthSpec, int heightSpec) {
            // The three labels are fixed for this row. Measure them once with
            // the actual font and padding, before the last button can be squeezed.
            if (rowWidth == 0) {
                super.onMeasure(MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED), heightSpec);
                rowWidth = getMeasuredWidth();
            }
            boolean stack = MeasureSpec.getMode(widthSpec) != MeasureSpec.UNSPECIFIED
                    && MeasureSpec.getSize(widthSpec) < rowWidth;
            int direction = stack ? VERTICAL : HORIZONTAL;
            if (direction != getOrientation()) {
                setOrientation(direction);
                int width = stack ? LayoutParams.MATCH_PARENT : LayoutParams.WRAP_CONTENT;
                for (int i = 0; i < getChildCount(); i++) getChildAt(i).getLayoutParams().width = width;
            }
            super.onMeasure(widthSpec, heightSpec);
        }
    }

    // Disabling a focused row button may automatically transfer native focus
    // before a save commits. Remember that automatic fallback, but yield to
    // further keyboard/touch input or a different independently focused view.
    private String reorderFocusDiagnostic = "not entered";
    private final class ReorderFocus {
        final Button source;
        final int slot, direction;
        final long input = focusInputGeneration;
        View disabledFallback;

        ReorderFocus(Button source, int slot, int direction) {
            this.source = source;
            this.slot = slot;
            this.direction = direction;
        }

        void afterDisable() {
            disabledFallback = getCurrentFocus();
            reorderFocusDiagnostic = "fallbackNull=" + (disabledFallback == null)
                + " fallbackSource=" + (disabledFallback == source)
                + " fallbackEnabled=" + (disabledFallback != null && disabledFallback.isEnabled());
        }

        boolean stillOwnsFocus() {
            View current = getCurrentFocus();
            boolean owns = input == focusInputGeneration && hasWindowFocus() && !rows.isInTouchMode()
                && (current == null || current == source || current == disabledFallback);
            reorderFocusDiagnostic += "; currentNull=" + (current == null) + " currentSource=" + (current == source)
                + " currentFallback=" + (current == disabledFallback) + " sameInput=" + (input == focusInputGeneration)
                + " owns=" + owns;
            return owns;
        }

        void restore(boolean ok) {
            int newSlot = ok ? slot + direction : slot;
            Button preferred = (direction < 0 ? moveUpActions : moveDownActions).get(newSlot);
            Button alternate = (direction < 0 ? moveDownActions : moveUpActions).get(newSlot);
            Button target = preferred.isEnabled() ? preferred : alternate;
            if (target.isEnabled()) target.requestFocus();
        }
    }

    private void moveStep(int slot, int direction) {
        Button source = (direction < 0 ? moveUpActions : moveDownActions).get(slot);
        var focus = source.isFocused() && !rows.isInTouchMode()
                ? new ReorderFocus(source, slot, direction) : null;
        save(draft.move(slot, direction), false, focus);
    }

    // Keep the same row views (and accessibility focus) while a save or picker is in flight.
    private void renderSteps() {
        rows.removeAllViews();
        stepActions.clear();
        moveUpActions.clear(); moveDownActions.clear();
        for (int i = 0; i < draft.steps.size(); ++i) {
            int slot = i;
            RepairDraft.Step step = draft.steps.get(i);
            text(rows, (i + 1) + ". " + step.kind.label + " · " + step.label, 17, WHITE, true);
            if (step.needsCorrection) {
                text(rows, "This label has a line break or incomplete character. Correct it before exporting.", 15, DIM, false);
                stepActions.add(button(rows, "Correct label on step " + (slot + 1), () -> correctLabel(slot, null)));
            }
            var controls = new StepControls();
            controls.setOrientation(LinearLayout.HORIZONTAL);
            rows.addView(controls);
            Button up = button(controls, "Up", () -> moveStep(slot, -1));
            moveUpActions.add(up);
            up.setContentDescription("Move step " + (i + 1) + " up");
            if (i > 0) stepActions.add(up); else up.setEnabled(false);
            Button down = button(controls, "Down", () -> moveStep(slot, 1));
            moveDownActions.add(down);
            down.setContentDescription("Move step " + (i + 1) + " down");
            if (i + 1 < draft.steps.size()) stepActions.add(down); else down.setEnabled(false);
            Button remove = button(controls, "Remove", () -> new AlertDialog.Builder(this)
                .setTitle("Remove this step?")
                .setNegativeButton("Keep", null)
                .setPositiveButton("Remove", (dialog, which) -> save(draft.remove(slot), false)).show());
            remove.setContentDescription("Remove step " + (i + 1));
            stepActions.add(remove);
        }
    }

    // LengthFilter would turn an over-limit paste into a different, valid plan.
    // Keep room for correction, but bound each field (including its saved state).
    private final class LabelField extends EditText {
        private boolean rejected;
        private String shownIssue;

        LabelField() {
            super(RepairDraftActivity.this);
            setHint("Step label, not a command");
            setSingleLine(true);
            setFilters(new InputFilter[]{(source, start, end, dest, from, to) -> {
                if (end - start > EDIT_LIMIT - (dest.length() - (to - from))) {
                    rejected = true;
                    // A rejected insertion may not trigger onTextChanged.
                    refresh();
                    return dest.subSequence(from, to).toString();
                }
                if (end != start || from != to) rejected = false;
                return null;
            }});
        }

        String problem() {
            return rejected ? REJECTED : length() > RepairDraft.LABEL_LIMIT ? TOO_LONG : null;
        }

        String checkedText() {
            String issue = problem();
            if (issue != null) throw new IllegalArgumentException(issue);
            return getText().toString();
        }

        @Override protected void onTextChanged(CharSequence text, int start, int before, int count) {
            super.onTextChanged(text, start, before, count);
            if (this == label) retryAdd = false;
            if (this == correctionField) retryCorrection = false;
            refresh();
        }

        private void refresh() {
            String issue = problem();
            if (issue != null || getError() != null) setError(issue);
            // A valid edit may not change the status string; it must still
            // turn off the previous Save result's live-region setting.
            if (this == label && status != null && draft != null && !busy()
                    && status.getAccessibilityLiveRegion() != View.ACCESSIBILITY_LIVE_REGION_NONE)
                status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_NONE);
            if (java.util.Objects.equals(issue, shownIssue)) return;
            shownIssue = issue;
            if (this != label || draft == null || busy()) return;
            export.setEnabled(issue == null && draft.canExport());
            statusText(issue == null ? "Add the step when ready." : issue, false);
        }

        void remember(Bundle editor, String key) {
            editor.putString(key, getText().toString());
            editor.putBoolean(key + "-rejected", rejected);
        }

        void restore(Bundle editor, String key, String fallback) {
            setText(editor == null ? fallback : editor.getString(key, fallback));
            setSelection(length());
            if (editor != null && editor.getBoolean(key + "-rejected")) {
                rejected = true;
                refresh();
            }
        }
    }

    private void enableCorrection(boolean enabled) {
        correction.setCancelable(enabled);
        correctionField.setEnabled(enabled);
        correction.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(enabled);
        correction.getButton(AlertDialog.BUTTON_NEGATIVE).setEnabled(enabled);
    }

    private void correctLabel(int slot, Bundle editor) {
        correctionSlot = slot;
        correctionField = new LabelField();
        correctionField.restore(editor, "correction-label", draft.steps.get(slot).label);
        correction = new AlertDialog.Builder(this)
            .setTitle("Correct label on step " + (slot + 1))
            .setView(correctionField)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save label", null)
            .show();
        retryCorrection = editor != null && editor.getBoolean("correction-submitted")
                && correctionField.problem() == null;
        if (retryCorrection) correctionField.setError(RETRY_LABEL);
        correction.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(unused -> {
            try {
                save(draft.correctLabel(slot, correctionField.checkedText()), false);
            } catch (IllegalArgumentException invalid) { correctionField.setError(invalid.getMessage()); }
        });
    }

    @Override protected void onDestroy() {
        if (correction != null) correction.dismiss();
        super.onDestroy();
    }

    private int dp(int value) { return Math.round(getResources().getDisplayMetrics().density * value); }
    private LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(1); return l; }
    private TextView text(LinearLayout parent, String value, int size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(value); t.setTextSize(size); t.setTextColor(color);
        t.setPadding(0, dp(5), 0, dp(5));
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        parent.addView(t);
        return t;
    }
    private Button button(LinearLayout parent, String value, Runnable click) {
        Button b = new Button(this);
        b.setText(value); b.setAllCaps(false); b.setMinimumHeight(dp(48));
        b.setOnClickListener(view -> click.run()); parent.addView(b);
        return b;
    }
}
