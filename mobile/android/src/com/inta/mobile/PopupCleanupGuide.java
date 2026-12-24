package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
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
    // AlertDialog's default button callback dismisses even on failure. Keep the
    // text available until the requested handoff succeeds or the user closes it.
    private static void link(Activity activity, AlertDialog dialog, String url, Runnable unavailable) {
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException | SecurityException blocked) {
                unavailable.run();
                return;
            }
            dialog.dismiss();
        });
    }

    private static void explain(TextView notice, String message, View next) {
        notice.setText(message);
        notice.setVisibility(View.VISIBLE);
        next.requestFocus();
    }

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
            TextView notice = new TextView(activity);
            notice.setPadding(pad, pad, pad, 0);
            notice.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            notice.setVisibility(View.GONE);
            LinearLayout panel = new LinearLayout(activity);
            panel.setOrientation(LinearLayout.VERTICAL);
            panel.addView(notice);
            panel.addView(scroll);

            AlertDialog dialog = new AlertDialog.Builder(activity).setTitle("Quick pop-up removal").setView(panel)
                .setNegativeButton("Close", null)
                .setNeutralButton("Copy guide", null)
                .setPositiveButton("AdGuard", null).show();
            View copy = dialog.getButton(AlertDialog.BUTTON_NEUTRAL);
            copy.setOnClickListener(button -> {
                try {
                    ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
                    if (clipboard != null) {
                        clipboard.setPrimaryClip(ClipData.newPlainText("INTA pop-up removal", text));
                        dialog.dismiss();
                        return;
                    }
                } catch (SecurityException blocked) { /* Copying may be restricted on managed devices. */ }
                explain(notice, "Copy is unavailable. You can still read and select the guide here.", content);
            });
            link(activity, dialog, ADGUARD, () ->
                explain(notice, "Cannot open this link here. Copy the guide for the official link.", copy));
        } catch (Exception e) {
            String message = "The offline guide could not be loaded. Open the INTA malware removal guide when connected.";
            AlertDialog dialog = new AlertDialog.Builder(activity).setTitle("Quick pop-up removal")
                .setMessage(message).setNegativeButton("Close", null).setPositiveButton("Open guide", null).show();
            link(activity, dialog, "https://herbertofury.github.io/INTA/#job/malware-removal", () -> {
                dialog.setMessage(message + "\n\nCannot open this link here. Try again when a browser is available.");
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).requestFocus();
            });
        }
    }
}
