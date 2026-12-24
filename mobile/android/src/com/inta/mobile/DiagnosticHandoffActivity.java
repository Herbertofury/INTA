package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.ContentResolver;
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
import java.lang.ref.WeakReference;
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
    // The process-wide slot covers a provider read and its possible remote cancellation.
    private static final Semaphore PROVIDER = new Semaphore(1);
    private static final ExecutorService DISK = Executors.newSingleThreadExecutor();
    private static final ExecutorService CANCEL = Executors.newSingleThreadExecutor();
    private static final long READ_MS = 10_000L;
    private static final String TIMEOUT = "The report took too long to open. Choose the file again when ready or create a new pairing.";

    private static final class ReadAttempt {
        final CancellationSignal signal = new CancellationSignal();
        final long deadline = SystemClock.elapsedRealtime() + READ_MS;
        volatile boolean abandoned;
        private boolean returned, cancelling, released;

        synchronized void abandon() {
            if (abandoned) return;
            abandoned = true;
            // Remote CancellationSignal.cancel may block. Never invoke it on the UI.
            if (!returned) {
                cancelling = true;
                CANCEL.execute(() -> {
                    try { signal.cancel(); }
                    catch (RuntimeException ignored) { /* Local abandonment remains authoritative. */ }
                    finally {
                        synchronized (ReadAttempt.this) {
                            cancelling = false;
                            releaseIfDone();
                        }
                    }
                });
            }
        }

        synchronized boolean returned() { return returned; }

        synchronized void finishRead() {
            returned = true;
            releaseIfDone();
        }

        private void releaseIfDone() {
            if (returned && !cancelling && !released) {
                released = true;
                PROVIDER.release();
            }
        }

        boolean allowed() { return !abandoned && SystemClock.elapsedRealtime() < deadline; }
    }
    private final Handler ui = new Handler(Looper.getMainLooper());
    private static final String INSTRUCTIONS = "Create a one-time pairing and enter its code on the Windows PC. Transfer the encrypted .intadiag file separately, then choose it here. The pairing expires in ten minutes.";
    private DiagnosticHandoff pairing;
    private boolean pairingEnded;
    private TextView instructions;
    private TextView code, status, waiting, results;
    private Button create, open, revoke;
    private boolean pickerUnavailable, pickerOpen;
    // The picker approves a selection for one exact in-memory pairing, not any
    // replacement pairing. Never save the pairing reference or selected URI.
    private DiagnosticHandoff pickerPairing;
    private ReadAttempt pending;
    private long expiresElapsed;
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
        TextView title = label(panel, "PC diagnostics handoff", 26);
        if (android.os.Build.VERSION.SDK_INT >= 28) title.setAccessibilityHeading(true);
        pairingEnded = state != null && state.getBoolean("pairing-ended");
        pickerOpen = state != null && state.getBoolean("picker-open");
        instructions = label(panel, pairingEnded
                ? "The previous pairing ended when this screen reopened. Create a new pairing, then export a new report on the PC."
                : INSTRUCTIONS, 16);
        create = button(panel, "Create one-time pairing", this::startPair);
        code = label(panel, "", 18); code.setTypeface(android.graphics.Typeface.MONOSPACE); code.setSaveEnabled(false); code.setTag("pairing-code");
        open = button(panel, "Choose encrypted report", () -> {
            if (!refresh()) return;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            i.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
            pickerOpen = true;
            pickerPairing = pairing;
            try {
                startActivityForResult(i, PICK);
                if (pickerUnavailable && pairing != null && pending == null) {
                    status.setText("Enter this code in the Windows handoff tool. Expires " + time(pairing.expires()) + ".");
                }
                pickerUnavailable = false;
                refresh();
            } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                pickerOpen = false;
                pickerPairing = null;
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
        waiting.setVisibility(View.GONE);
        results = label(panel, "", 17); results.setSaveEnabled(false);
        field.addAppearanceButton(panel); setContentView(field); refresh();
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        // Only remember why the controls reset. Never retain the code, report or picker URI.
        if (pairing != null || pairingEnded) out.putBoolean("pairing-ended", true);
        // An outstanding system picker still owes this Activity a result after
        // recreation. Remember only that fact, never the pairing or URI.
        if (pickerOpen) out.putBoolean("picker-open", true);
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
        pickerPairing = null;
        ui.removeCallbacks(expire);
        if (pending != null) pending.abandon();
        if (pairing != null) pairing.revoke();
        pairing = null;
    }
    private static byte[] readPacket(AssetFileDescriptor fd,ReadAttempt attempt) throws Exception {
        long length=fd.getLength();
        if(length>=0 && length!=DiagnosticHandoff.SIZE)throw new EOFException();
        long deadline=Math.min(attempt.deadline,SystemClock.elapsedRealtime()+8000);
        byte[] packet=new byte[DiagnosticHandoff.SIZE+1];
        StructPollfd item=new StructPollfd();item.fd=fd.getFileDescriptor();item.events=(short)OsConstants.POLLIN;
        StructPollfd[] poll={item};int offset=0;
        try(InputStream in=fd.createInputStream()){
            while(offset<packet.length) {
                if (!attempt.allowed()) throw new EOFException();
                attempt.signal.throwIfCanceled();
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
    private static DiagnosticHandoff.Snapshot readSelected(ContentResolver resolver, DiagnosticHandoff selected,
            Uri uri, ReadAttempt attempt) {
        byte[] packet = null;
        try {
            if (!attempt.allowed() || !selected.active(now(), SystemClock.elapsedRealtime())) return null;
            try (AssetFileDescriptor fd = resolver.openAssetFileDescriptor(uri, "r", attempt.signal)) {
                if (fd == null || !attempt.allowed()) return null;
                attempt.signal.throwIfCanceled();
                packet = readPacket(fd, attempt);
            }
            attempt.signal.throwIfCanceled();
            long elapsed = SystemClock.elapsedRealtime();
            return attempt.allowed() ? selected.read(packet, now(), elapsed) : null;
        } catch (Exception ignored) {
            return null; // Never expose provider paths, keys or ciphertext.
        } finally {
            if (packet != null) Arrays.fill(packet, (byte) 0);
        }
    }

    private void checkTimeout(long elapsed) {
        if (pending != null && !pending.abandoned && !pending.returned() && elapsed >= pending.deadline) {
            pending.abandon();
            status.setText(TIMEOUT);
        }
    }

    private boolean refresh() {
        ui.removeCallbacks(expire);
        long wallMillis = System.currentTimeMillis(), elapsed = SystemClock.elapsedRealtime();
        long wall = wallMillis / 1000L;
        checkTimeout(elapsed);
        boolean reading = pending != null && !pending.abandoned;
        boolean valid = pairing != null && pairing.active(wall, elapsed);
        long wake = Long.MAX_VALUE;
        if (pairing != null) {
            long remaining = Math.min(expiresElapsed - elapsed, pairing.expires() * 1000L - wallMillis);
            // A successful worker can consume a pairing before the UI receives the result.
            if (remaining <= 0 || (!valid && !reading)) {
                clearPair();
                status.setText("Pairing expired. Create another pairing to receive a new report.");
                valid = false;
            } else wake = remaining;
        }
        reading = pending != null && !pending.abandoned;
        if (reading && !pending.returned()) wake = Math.min(wake, Math.max(1L, pending.deadline - elapsed));
        boolean occupied = PROVIDER.availablePermits() == 0;
        boolean draining = !reading && (occupied || pending != null);
        if (draining) wake = Math.min(wake, 250L);
        if (wake != Long.MAX_VALUE) ui.postDelayed(expire, wake);
        if (!valid) code.setText("");
        // The current code was set when this pairing was created. Do not regenerate it while a canceled worker may be finishing.
        waiting.setVisibility(draining || pickerOpen ? View.VISIBLE : View.GONE);
        boolean ready = valid && pending == null && !occupied && !pickerOpen;
        open.setEnabled(ready); revoke.setEnabled(valid); create.setEnabled(!reading);
        return ready;
    }

    @Override protected void onActivityResult(int req,int result,Intent data) {
        super.onActivityResult(req,result,data);
        if (req != PICK) return;
        DiagnosticHandoff approved = pickerPairing;
        boolean requested = pickerOpen;
        pickerOpen = false;
        pickerPairing = null;
        if (!refresh() || !requested || approved != pairing || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri=data.getData();
        if (!"content".equals(uri.getScheme())) { status.setText("Choose a document from the local file picker."); return; }
        if (!PROVIDER.tryAcquire()) {
            status.setText("The previous file request is still pending. Wait and choose the report again.");
            refresh();
            return;
        }
        DiagnosticHandoff selected = pairing;
        ReadAttempt attempt = new ReadAttempt();
        pending = attempt;
        status.setText("Authenticating selected report…");
        refresh();
        // A stalled provider must not hold a destroyed Activity or its views.
        ContentResolver resolver = getApplicationContext().getContentResolver();
        Handler handler = ui;
        WeakReference<DiagnosticHandoffActivity> screen = new WeakReference<>(this);
        DISK.execute(() -> {
            DiagnosticHandoff.Snapshot observed;
            try { observed = readSelected(resolver, selected, uri, attempt); }
            finally { attempt.finishRead(); }
            handler.post(() -> {
                DiagnosticHandoffActivity activity = screen.get();
                if (activity != null) activity.readFinished(selected, attempt, observed);
            });
        });
    }

    private void readFinished(DiagnosticHandoff selected, ReadAttempt attempt, DiagnosticHandoff.Snapshot observed) {
        if (isDestroyed() || pending != attempt) return;
        pending = null;
        if (attempt.abandoned || pairing != selected) { refresh(); return; }
        if (observed == null && SystemClock.elapsedRealtime() >= attempt.deadline) {
            status.setText(TIMEOUT);
        } else if (observed != null) {
            clearPair(); status.setText("Report authenticated. The pairing has been consumed.");
            String ac=observed.ac==1?"AC power":observed.ac==0?"Battery power":"Unknown source";
            String battery=observed.battery==255?"unavailable":observed.battery+"%";
            results.setText(String.format(Locale.getDefault(),"Captured %s\nPhysical memory %.2f GiB\nAvailable memory %.2f GiB\nMemory load %d%%\nPower source %s\nBattery %s",
                time(observed.captured),observed.total/1073741824.0,observed.available/1073741824.0,observed.load,ac,battery));
        } else status.setText("Report refused. Check the pairing, file and expiry.");
        refresh();
    }
    @Override protected void onResume(){super.onResume();if(code!=null)refresh();}
    @Override protected void onDestroy(){clearPair();super.onDestroy();}
}
