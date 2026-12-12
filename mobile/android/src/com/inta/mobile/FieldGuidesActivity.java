package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputFilter;
import android.text.TextWatcher;
import android.view.View;
import android.view.WindowInsets;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Non-exported offline reader. One reviewed reference may open a browser only after confirmation. */
public final class FieldGuidesActivity extends Activity {
    private static final int MAX_BYTES = 256 * 1024;
    private static final Executor LOCAL_ASSET = Executors.newSingleThreadExecutor();
    private FieldGuides library;
    private List<String> topics = Collections.emptyList();
    private List<FieldGuides.Guide> shown = Collections.emptyList();
    private TextView status;
    private EditText query;
    private Spinner categories;
    private ArrayAdapter<String> adapter;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff141a24);
        root.setPadding(dp(18), dp(14), dp(18), dp(10));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var bar = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(dp(18) + bar.left, dp(14) + bar.top, dp(18) + bar.right, dp(10) + bar.bottom);
            } else {
                applyOldInsets(view, insets);
            }
            return insets;
        });
        TextView title = addText(root, "Offline field guides", 27, 0xfff3f6fa);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        addText(root, "Bundled INTA guidance. Searching does not connect to a PC or run a check.", 14, 0xffb6c1d1);
        android.widget.Button playbook = new android.widget.Button(this);
        playbook.setText("Review bundled recovery playbook");
        playbook.setMinHeight(dp(44));
        playbook.setOnClickListener(v -> {
            playbook.setEnabled(false);
            LOCAL_ASSET.execute(() -> ReviewedRecoveryPlaybook.open(this, () -> playbook.setEnabled(true)));
        });
        root.addView(playbook, new LinearLayout.LayoutParams(-1, -2));
        query = new EditText(this);
        query.setHint("Search symptoms or guide titles");
        query.setContentDescription("Search field guides");
        query.setSingleLine(true);
        query.setFilters(new InputFilter[]{new InputFilter.LengthFilter(80)});
        query.setEnabled(false);
        root.addView(query, new LinearLayout.LayoutParams(-1, -2));
        categories = new Spinner(this);
        categories.setContentDescription("Field guide topic");
        categories.setMinimumHeight(dp(44));
        categories.setEnabled(false);
        root.addView(categories, new LinearLayout.LayoutParams(-1, -2));
        status = addText(root, "Reading the bundled guides…", 14, 0xff9af4d8);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        ListView results = new ListView(this);
        results.setContentDescription("Matching local field guides");
        adapter = new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, new ArrayList<>());
        results.setAdapter(adapter);
        results.setOnItemClickListener((parent, view, position, id) -> {
            if (position >= 0 && position < shown.size()) open(shown.get(position));
        });
        root.addView(results, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        root.setFocusableInTouchMode(true);
        root.requestFocus();
        query.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { refresh(); }
            @Override public void afterTextChanged(Editable s) {}
        });
        categories.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int index, long id) { refresh(); }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
        String savedQuery = saved == null ? "" : saved.getString("guide-query", "");
        String savedTopic = saved == null ? FieldGuides.ALL : saved.getString("guide-topic", FieldGuides.ALL);
        LOCAL_ASSET.execute(() -> {
            try {
                FieldGuides loaded = read();
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    library = loaded;
                    topics = loaded.topics();
                    List<String> labels = new ArrayList<>();
                    for (String topic : topics) labels.add(FieldGuides.topicLabel(topic));
                    var select = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
                    select.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
                    categories.setAdapter(select);
                    categories.setSelection(Math.max(0, topics.indexOf(savedTopic)));
                    query.setText(savedQuery);
                    query.setEnabled(true);
                    categories.setEnabled(true);
                    refresh();
                });
            } catch (Exception unavailable) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) status.setText("The bundled field guides could not be opened. No outside lookup was attempted.");
                });
            }
        });
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("guide-query", query.getText().toString());
        int selection = categories.getSelectedItemPosition();
        if (selection >= 0 && selection < topics.size()) out.putString("guide-topic", topics.get(selection));
    }

    private void refresh() {
        if (library == null) return;
        int selected = categories.getSelectedItemPosition();
        String topic = selected < 0 || selected >= topics.size() ? FieldGuides.ALL : topics.get(selected);
        shown = library.find(query.getText().toString(), topic);
        List<String> rows = new ArrayList<>();
        for (FieldGuides.Guide guide : shown)
            rows.add(guide.title + "\n" + FieldGuides.topicLabel(guide.topic) + " • " + guide.reviewed);
        adapter.setNotifyOnChange(false);
        adapter.clear();
        adapter.addAll(rows);
        adapter.notifyDataSetChanged();
        status.setText(shown.isEmpty() ? "No matching guides. Try a shorter symptom or choose All topics." :
            shown.size() + " of " + library.guides.size() + " bundled guides");
    }

    private FieldGuides read() throws Exception {
        var bytes = new ByteArrayOutputStream();
        try (InputStream input = getAssets().open("inta-field-notes.json")) {
            byte[] chunk = new byte[4096];
            int n;
            while ((n = input.read(chunk)) != -1) {
                if (bytes.size() + n > MAX_BYTES) throw new IOException("Field note asset exceeds its bound.");
                bytes.write(chunk, 0, n);
            }
        }
        JSONObject document = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        if (document.getInt("schemaVersion") != 1) throw new IOException("Unsupported field-note schema.");
        JSONArray notes = document.getJSONArray("notes");
        if (notes.length() < 1 || notes.length() > FieldGuides.MAX_GUIDES) throw new IOException("Unsupported note count.");
        List<FieldGuides.Guide> guides = new ArrayList<>();
        for (int i = 0; i < notes.length(); i++) {
            JSONObject n = notes.getJSONObject(i);
            guides.add(new FieldGuides.Guide(n.getString("id"), n.getString("jobId"), n.getString("title"),
                n.getString("reviewedAt"), n.getString("symptom"), n.getString("firstAction"), strings(n.getJSONArray("steps"), 16),
                n.getString("expected"), n.getString("ifUnresolved"), strings(n.getJSONArray("sourceUrls"), 24)));
        }
        return new FieldGuides(guides);
    }

    private static List<String> strings(JSONArray values, int limit) throws Exception {
        if (values.length() > limit) throw new IOException("Field-note list exceeds its bound.");
        List<String> strings = new ArrayList<>();
        for (int i = 0; i < values.length(); i++) strings.add(values.getString(i));
        return strings;
    }

    private void open(FieldGuides.Guide guide) {
        TextView body = new TextView(this);
        body.setPadding(dp(20), dp(12), dp(20), dp(12));
        body.setTextSize(16);
        body.setText(guide.document());
        body.setTextIsSelectable(true);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(body);
        var dialog = new AlertDialog.Builder(this).setTitle(guide.title).setView(scroll).setNegativeButton("Close guide", null);
        String reference = guide.officialQueueReference();
        if (reference != null) dialog.setPositiveButton("Review Microsoft reference", null);
        AlertDialog visible = dialog.show();
        if (reference != null) visible.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> reviewReference(reference));
    }

    private void reviewReference(String address) {
        new AlertDialog.Builder(this).setTitle("Open Microsoft documentation?")
            .setMessage("This opens your browser and needs internet. The bundled steps still work offline. No fix or download starts here.\n\n" + address)
            .setNegativeButton("Stay in the guide", null)
            .setPositiveButton("Open browser", (dialog, button) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(address)).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException | SecurityException blocked) {
                    new AlertDialog.Builder(this).setMessage("A browser could not open the reference. The offline guide remains available.")
                        .setPositiveButton("Back to guide", null).show();
                }
            }).show();
    }

    private TextView addText(LinearLayout host, String text, int size, int colour) {
        TextView item = new TextView(this);
        item.setText(text);
        item.setTextSize(size);
        item.setTextColor(colour);
        item.setPadding(0, 0, 0, dp(7));
        host.addView(item);
        return item;
    }

    @SuppressWarnings("deprecation")
    private void applyOldInsets(View view, WindowInsets insets) {
        view.setPadding(dp(18) + insets.getSystemWindowInsetLeft(), dp(14) + insets.getSystemWindowInsetTop(),
            dp(18) + insets.getSystemWindowInsetRight(), dp(10) + insets.getSystemWindowInsetBottom());
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}
