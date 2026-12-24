package com.inta.mobile;

import android.app.Activity;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputFilter;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

public final class JobsActivity extends Activity {
    private static final Executor DISK = Executors.newSingleThreadExecutor();
    private static final int NAME_LIMIT = 80, EDIT_LIMIT = 4 * NAME_LIMIT;
    private Path root;
    private LinearLayout jobs;
    private EditText name;
    private TextView status, nameWarning;
    private boolean rejectedEdit;
    private Button create;
    private boolean busy;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = getNoBackupFilesDir().toPath();
        OpticalField field = new OpticalField(this);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        field.addView(scroll);
        LinearLayout body = new LinearLayout(this);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        body.setPadding(pad, pad, pad, pad);
        body.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(body);
        TextView title = new TextView(this);
        title.setText("Repair jobs");
        title.setTextSize(30);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        if (android.os.Build.VERSION.SDK_INT >= 28) title.setAccessibilityHeading(true);
        LinearLayout banner = new LinearLayout(this);
        banner.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.mipmap.inta_application);
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        LinearLayout.LayoutParams markSize = new LinearLayout.LayoutParams(pad * 2, pad * 2);
        markSize.setMarginEnd(pad / 2);
        banner.addView(mark, markSize);
        banner.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        body.addView(banner);
        button(body, "Remove Edge / Windows pop-ups · quick guide", unused -> PopupCleanupGuide.show(this));
        name = new EditText(this) {
            @Override protected void onTextChanged(CharSequence text, int start, int before, int count) {
                super.onTextChanged(text, start, before, count);
                if (nameWarning != null) checkNameEdit();
            }
        };
        name.setSingleLine();
        name.setHint("New job name");
        name.setContentDescription("New job name");
        body.addView(name);
        nameWarning = new TextView(this);
        nameWarning.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        nameWarning.setVisibility(View.GONE);
        body.addView(nameWarning);
        // A length filter can turn a pasted work order into a different, valid name.
        // Allow a bounded correction, or reject the whole edit, including replacements.
        name.setFilters(new InputFilter[] { (source, start, end, dest, from, to) -> {
            if (end - start > EDIT_LIMIT - (dest.length() - (to - from))) {
                rejectedEdit = true;
                checkNameEdit(); // An unchanged insertion may not call onTextChanged.
                return dest.subSequence(from, to).toString();
            }
            if (start != end || from != to) rejectedEdit = false;
            return null;
        } });
        if (saved != null) {
            name.setText(saved.getString("new-job-name", ""));
            rejectedEdit |= saved.getBoolean("name-edit-rejected");
            name.setSelection(name.length());
            checkNameEdit();
        }
        create = button(body, "Create job", unused -> change(null));
        status = new TextView(this);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        body.addView(status);
        jobs = new LinearLayout(this);
        jobs.setOrientation(LinearLayout.VERTICAL);
        body.addView(jobs);
        setContentView(field);
        create.setEnabled(false);
        DISK.execute(() -> {
            try {
                JobBook book = JobBook.read(root);
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    for (Map.Entry<String, String> entry : book.jobs.entrySet())
                        button(jobs, entry.getValue(), unused -> change(entry.getKey()));
                    status.setText("Current job · " + book.jobs.get(book.current));
                    create.setEnabled(true);
                });
            } catch (IOException | SecurityException e) { showError("Could not open the saved job index."); }
        });
    }

    private Button button(LinearLayout parent, String text, View.OnClickListener action) {
        Button result = new Button(this);
        result.setText(text);
        result.setAllCaps(false);
        result.setOnClickListener(action);
        parent.addView(result);
        return result;
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        // Preserve only an unsubmitted correction, never replay a pending operation.
        if (!busy) {
            out.putString("new-job-name", name.getText().toString());
            out.putBoolean("name-edit-rejected", rejectedEdit);
        }
    }

    private boolean checkNameEdit() {
        String warning = "";
        if (rejectedEdit)
            warning = "Edit not applied. Re-enter a job name of up to " + NAME_LIMIT + " characters.";
        else if (name.length() > NAME_LIMIT)
            warning = "Shorten the job name to " + NAME_LIMIT + " characters or fewer. Some symbols count as two.";
        else if (name.getText().codePoints().anyMatch(cp -> Character.getType(cp) == Character.SURROGATE))
            warning = "Replace the incomplete character in the job name.";
        if (!warning.contentEquals(nameWarning.getText())) {
            nameWarning.setText(warning);
            nameWarning.setVisibility(warning.isEmpty() ? View.GONE : View.VISIBLE);
        }
        return warning.isEmpty();
    }

    private void change(String id) {
        if (busy) return;
        if (id == null && !checkNameEdit()) { name.requestFocus(); return; }
        busy = true;
        String entered = name.getText().toString();
        DISK.execute(() -> {
            try {
                if (id == null) JobBook.create(root, entered); else JobBook.choose(root, id);
                runOnUiThread(() -> { if (!isDestroyed()) { setResult(RESULT_OK); finish(); } });
            } catch (JobBook.Rejected invalid) {
                showError(invalid.getMessage());
            } catch (IOException | SecurityException storage) {
                String action = id == null ? "create the job" : "switch jobs";
                showError("Could not " + action + ". Check storage and try again.");
            }
        });
    }
    private void showError(String message) {
        runOnUiThread(() -> { if (!isDestroyed()) { busy = false; status.setText(message); } });
    }
}
