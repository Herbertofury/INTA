package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructPollfd;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.EOFException;
import java.io.InputStream;
import java.text.DateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

/** The user picks a local ciphertext through SAF. No report, key or URI is persisted. */
public final class DiagnosticHandoffActivity extends Activity {
    private static final int PICK = 831;
    // An external provider can outlive the Activity even after cancellation.
    // Never queue another document behind it or retain an Activity in shared state.
    private static final Semaphore PROVIDER = new Semaphore(1);
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private static final String INSTRUCTIONS = "Create a one-time pairing and enter its code on the Windows PC. Transfer the encrypted .intadiag file separately, then choose it here. The pairing expires in ten minutes.";
    private DiagnosticHandoff pairing;
    private boolean pairingEnded;
    private TextView instructions;
    private TextView code, status, waiting, results;
    private Button create, open, revoke;
    private boolean pickerUnavailable;
    private CancellationSignal pending;
    private long expiresElapsed, readDeadline;
    private final Runnable expire = this::refresh;
    private static long now() { return System.currentTimeMillis() / 1000L; }
    private int dp(int n) { return Math.round(getResources().getDisplayMetrics().density * n); }
    private TextView label(LinearLayout panel, String text, int size) {
        TextView v = new TextView(this); v.setTextSize(size); v.setTextColor(0xfff5f7fa); v.setText(text); v.setPadding(0,dp(4),0,dp(6)); panel.addView(v); return v;
    }
    private Button button(LinearLayout panel, String title, Runnable action) {
        Button v = new Button(this); v.setText(title); v.setAllCaps(false); v.setOnClickListener(view -> action.run()); panel.addView(v); return v;
    }
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll = new ScrollView(this); scroll.setFitsSystemWindows(true);
        OpticalField field = new OpticalField(this); field.addView(scroll);
        LinearLayout panel = new LinearLayout(this); panel.setOrientation(LinearLayout.VERTICAL); panel.setPadding(dp(18),dp(26),dp(18),dp(22)); scroll.addView(panel);
        label(panel, "PC diagnostics handoff", 26);
        pairingEnded = state != null && state.getBoolean("pairing-ended");
        instructions = label(panel, pairingEnded
                ? "The previous pairing ended when this screen reopened. Create a new pairing, then export a new report on the PC."
                : INSTRUCTIONS, 16);
        create = button(panel, "Create one-time pairing", this::startPair);
        code = label(panel, "", 18); code.setTypeface(android.graphics.Typeface.MONOSPACE); code.setSaveEnabled(false); code.setTag("pairing-code");
        open = button(panel, "Choose encrypted report", () -> {
            if (!refresh()) return;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            i.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
            try {
                startActivityForResult(i, PICK);
                if (pickerUnavailable && pairing != null && pending == null) {
                    status.setText("Enter this code in the Windows handoff tool. Expires " + time(pairing.expires()) + ".");
                }
                pickerUnavailable = false;
            } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                // A delayed refusal must not overwrite the expired-pairing notice.
                refresh();
                if (open.isEnabled()) {
                    pickerUnavailable = true;
                    status.setText(unavailable instanceof SecurityException
                            ? "This device blocked the document picker. Try again when access is available."
                            : "This device has no document picker.");
                }
            }
        });
        revoke = button(panel, "Revoke pairing", () -> {
            clearPair(); status.setText("Pairing revoked. Previously exported files for this pairing cannot be opened here."); refresh();
        });
        status = label(panel, "The report contains capture time, physical memory and power status.", 15);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        waiting = label(panel, "The previous file request is still pending. You can create a pairing now and choose a report when it finishes.", 15);
        waiting.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        results = label(panel, "", 17); results.setSaveEnabled(false);
        field.addAppearanceButton(panel); setContentView(field); refresh();
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        // Only remember why the controls reset. Never retain the code, report or picker URI.
        if (pairing != null || pairingEnded) out.putBoolean("pairing-ended", true);
    }
    private void startPair() {
        new AlertDialog.Builder(this).setTitle("Pair with the attended Windows PC?")
            .setMessage("Anyone who receives this code can make a report for this pairing. Read it directly to the technician. Keep the code separate from the report.")
            .setNegativeButton("Cancel", null).setPositiveButton("Create pairing", (d,w) -> {
                clearPair();
                long issued = now(), elapsed = SystemClock.elapsedRealtime();
                pairing = new DiagnosticHandoff(issued, elapsed);
                code.setText(pairing.code(issued, elapsed));
                expiresElapsed = elapsed + DiagnosticHandoff.SECONDS * 1000L;
                results.setText("");
                pairingEnded = false;
                instructions.setText(INSTRUCTIONS);
                status.setText("Enter this code in the Windows handoff tool. Expires " + time(pairing.expires()) + ".");
                refresh();
            }).show();
    }
    private static String time(long seconds) { return DateFormat.getDateTimeInstance().format(new Date(seconds * 1000L)); }
    private void clearPair() {
        pickerUnavailable = false;
        ui.removeCallbacks(expire);
        if (pending != null) pending.cancel();
        if (pairing != null) pairing.revoke();
        pairing = null;
    }
    private static byte[] readPacket(AssetFileDescriptor fd, CancellationSignal signal, long readUntil) throws Exception {
        long length=fd.getLength();
        if(length>=0 && length!=DiagnosticHandoff.SIZE)throw new EOFException();
        long deadline = Math.min(readUntil, SystemClock.elapsedRealtime() + 8_000L);
        byte[] packet=new byte[DiagnosticHandoff.SIZE+1];
        StructPollfd item=new StructPollfd();item.fd=fd.getFileDescriptor();item.events=(short)OsConstants.POLLIN;
        StructPollfd[] poll={item};int offset=0;
        try(InputStream in=fd.createInputStream()){
            while(offset<packet.length) {
                signal.throwIfCanceled();
                long time=deadline-SystemClock.elapsedRealtime();
                if(time<=0)throw new EOFException();
                if(Os.poll(poll,(int)Math.min(time,500))<=0)continue;
                int read=in.read(packet,offset,packet.length-offset);
                if(read<0)break;
                if(read==0)throw new EOFException();
                offset+=read;
            }
        }
        if(offset!=DiagnosticHandoff.SIZE)throw new EOFException();
        return Arrays.copyOf(packet,offset);
    }
    private DiagnosticHandoff.Snapshot readSelected(DiagnosticHandoff selected, Uri uri,
            CancellationSignal signal, long deadline) {
        byte[] packet = null;
        try {
            long elapsed = SystemClock.elapsedRealtime();
            if (signal.isCanceled() || elapsed >= deadline || !selected.active(now(), elapsed)) return null;
            try (AssetFileDescriptor fd = getContentResolver().openAssetFileDescriptor(uri, "r", signal)) {
                if (fd == null || SystemClock.elapsedRealtime() >= deadline) return null;
                signal.throwIfCanceled();
                packet = readPacket(fd, signal, deadline);
            }
            signal.throwIfCanceled();
            elapsed = SystemClock.elapsedRealtime();
            return elapsed < deadline ? selected.read(packet, now(), elapsed) : null;
        } catch (Exception ignored) {
            return null; // Never report provider paths or secret material.
        } finally {
            if (packet != null) Arrays.fill(packet, (byte) 0);
        }
    }
    private void checkTimeout(long elapsed) {
        if (pending != null && !pending.isCanceled() && elapsed >= readDeadline) {
            pending.cancel();
            status.setText("The report took too long to open. Choose the file again when ready or create a new pairing.");
        }
    }
    private boolean refresh() {
        // Handler delays exclude deep sleep. Re-arm for the original remaining
        // lifetime on resume, never a fresh ten minutes from the last interaction.
        ui.removeCallbacks(expire);
        long wallMillis = System.currentTimeMillis(), elapsed = SystemClock.elapsedRealtime();
        long wall = wallMillis / 1000L;
        boolean valid = pairing != null && pairing.active(wall, elapsed);
        checkTimeout(elapsed);
        boolean reading = pending != null && !pending.isCanceled();
        if (pairing != null) {
            long remaining = Math.min(expiresElapsed - elapsed, pairing.expires() * 1000L - wallMillis);
            // A successful worker may have consumed the pairing just before its
            // result reaches the UI. Do not treat that as a timeout.
            if (remaining <= 0 || (!valid && !reading)) {
                clearPair();
                status.setText("Pairing expired. Create another pairing to receive a new report.");
                valid = false;
            } else {
                if (reading) remaining = Math.min(remaining, readDeadline - elapsed);
                ui.postDelayed(expire, remaining);
            }
        }
        if (!valid) code.setText("");
        // Cancel releases the controls for pairing immediately. Only the worker
        // can release its file slot, so never re-enable Choose before it returns.
        boolean draining = pending != null && pending.isCanceled();
        waiting.setVisibility(draining ? View.VISIBLE : View.GONE);
        boolean ready = valid && pending == null;
        open.setEnabled(ready); revoke.setEnabled(valid); create.setEnabled(pending == null || draining);
        return ready;
    }
    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        // The picker result can arrive before onResume, after the pairing expired.
        if (req != PICK || !refresh() || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri=data.getData();
        if (!"content".equals(uri.getScheme())) {status.setText("Choose a document from the local file picker."); return;}
        DiagnosticHandoff selected = pairing;
        CancellationSignal signal = new CancellationSignal();
        pending = signal;
        long deadline = SystemClock.elapsedRealtime() + 10_000L;
        readDeadline = deadline;
        status.setText("Authenticating selected report…");
        refresh();
        disk.execute(() -> {
            boolean reserved = PROVIDER.tryAcquire();
            DiagnosticHandoff.Snapshot observed;
            try {
                observed = reserved ? readSelected(selected, uri, signal, deadline) : null;
            } finally {
                if (reserved) PROVIDER.release();
            }
            ui.post(() -> {
                if (isDestroyed() || pending != signal) return;
                if (observed == null) checkTimeout(SystemClock.elapsedRealtime());
                pending = null;
                if (signal.isCanceled() || pairing != selected) { refresh(); return; }
                if (!reserved) {
                    status.setText("The previous file request is still pending. Wait and choose the report again.");
                } else if (observed != null) {
                    clearPair();status.setText("Report authenticated. The pairing has been consumed.");
                    String ac=observed.ac==1?"AC power":observed.ac==0?"Battery power":"Unknown source";
                    String battery=observed.battery==255?"unavailable":observed.battery+"%";
                    results.setText(String.format(Locale.getDefault(),"Captured %s\nPhysical memory %.2f GiB\nAvailable memory %.2f GiB\nMemory load %d%%\nPower source %s\nBattery %s",
                        time(observed.captured),observed.total/1073741824.0,observed.available/1073741824.0,observed.load,ac,battery));
                } else status.setText("Report refused. Check the pairing, file and expiry.");
                refresh();
            });
        });
    }
    @Override protected void onResume(){super.onResume();if(code!=null)refresh();}
    @Override protected void onDestroy(){clearPair();disk.shutdownNow();super.onDestroy();}
}
