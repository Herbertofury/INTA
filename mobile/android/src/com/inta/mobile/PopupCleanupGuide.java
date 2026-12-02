package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** Offline, copyable read-only guide sourced from the same field note as the hub and wiki. */
final class PopupCleanupGuide {
    private static final String NOTE_ID = "malware-browser-notification-popups";
    private static final String ADGUARD = "https://microsoftedge.microsoft.com/addons/detail/pdffkfellgipmhklpdmokmckkkfcopbh";
    private PopupCleanupGuide() {}
    static void show(Activity activity) {
        try {
            StringBuilder json = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                    activity.getAssets().open("inta-field-notes.json"), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) json.append(line);
            }
            JSONArray notes = new JSONObject(json.toString()).getJSONArray("notes");
            JSONObject note = null;
            for (int i = 0; i < notes.length(); i++) {
                JSONObject candidate = notes.getJSONObject(i);
                if (NOTE_ID.equals(candidate.getString("id"))) { note = candidate; break; }
            }
            if (note == null) throw new IllegalStateException("Missing canonical guide");
            StringBuilder guide = new StringBuilder(note.getString("firstAction")).append("\n\n");
            JSONArray steps = note.getJSONArray("steps");
            for (int i = 0; i < steps.length(); i++) guide.append(steps.getString(i)).append("\n\n");
            guide.append("Copy-ready Windows commands (run only on the affected PC)\n\n");
            JSONArray commands = note.getJSONArray("commands");
            for (int i = 0; i < commands.length(); i++) {
                JSONObject cmd = commands.getJSONObject(i);
                guide.append(cmd.getString("label")).append(" · ").append(cmd.getString("shell"))
                    .append("\n").append(cmd.getString("safety")).append("\n")
                    .append(cmd.getString("code")).append("\n\n");
            }
            guide.append("Expected: ").append(note.getString("expected")).append("\n\n")
                .append("If unresolved: ").append(note.getString("ifUnresolved")).append("\n\n")
                .append("Official tools and references\n");
            JSONArray links = note.getJSONArray("sourceUrls");
            for (int i = 0; i < links.length(); i++) guide.append(links.getString(i)).append("\n");
            String text = guide.toString();
            TextView content = new TextView(activity);
            int pad = Math.round(20 * activity.getResources().getDisplayMetrics().density);
            content.setPadding(pad, pad, pad, pad);
            content.setTextSize(16);
            content.setTextIsSelectable(true);
            content.setText(text);
            ScrollView scroll = new ScrollView(activity);
            scroll.addView(content);
            new AlertDialog.Builder(activity).setTitle("Quick pop-up removal").setView(scroll)
                .setNegativeButton("Close", null)
                .setNeutralButton("Copy guide", (dialog, which) -> {
                    ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("INTA pop-up removal", text));
                })
                .setPositiveButton("AdGuard", (dialog, which) -> {
                    try { activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ADGUARD))); }
                    catch (android.content.ActivityNotFoundException e) {
                        Toast.makeText(activity, "No browser available. Copy the guide for the official link.", Toast.LENGTH_LONG).show();
                    }
                }).show();
        } catch (Exception e) {
            new AlertDialog.Builder(activity).setTitle("Quick pop-up removal")
                .setMessage("The offline guide could not be loaded. Open the INTA malware removal guide when connected.")
                .setNegativeButton("Close", null)
                .setPositiveButton("Open guide", (dialog, which) -> {
                    try { activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://herbertofury.github.io/INTA/#job/malware-removal"))); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }).show();
        }
    }
}
