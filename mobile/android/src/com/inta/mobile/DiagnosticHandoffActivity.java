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

/** The user picks a local ciphertext through SAF. No report, key or URI is persisted. */
public final class DiagnosticHandoffActivity extends Activity {
    private static final int PICK = 831;
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private static final String INSTRUCTIONS = "Create a one-time pairing and enter its code on the Windows PC. Transfer the encrypted .intadiag file separately, then choose it here. The pairing expires in ten minutes.";
    private DiagnosticHandoff pairing;
    private boolean pairingEnded;
    private TextView instructions;
    private TextView code, status, results;
    private Button create, open, revoke;
    private CancellationSignal pending;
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
        instructions = label(panel, pairingEnded
                ? "The previous pairing ended when this screen reopened. Create a new pairing, then export a new report on the PC."
                : INSTRUCTIONS, 16);
        create = button(panel, "Create one-time pairing", this::startPair);
        code = label(panel, "", 18); code.setTypeface(android.graphics.Typeface.MONOSPACE); code.setSaveEnabled(false); code.setTag("pairing-code");
        open = button(panel, "Choose encrypted report", () -> {
            if (!refresh()) return;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            i.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
            try { startActivityForResult(i,PICK); } catch (android.content.ActivityNotFoundException unavailable) { status.setText("This device has no document picker."); }
        });
        revoke = button(panel, "Revoke pairing", () -> {
            clearPair(); status.setText("Pairing revoked. Previously exported files for this pairing cannot be opened here."); refresh();
        });
        status = label(panel, "The report contains capture time, physical memory and power status.", 15);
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
                long elapsed = SystemClock.elapsedRealtime();
                pairing = new DiagnosticHandoff(now(), elapsed);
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
        ui.removeCallbacks(expire);
        if (pending != null) pending.cancel();
        if (pairing != null) pairing.revoke();
        pairing = null;
    }
    private static byte[] readPacket(AssetFileDescriptor fd,CancellationSignal signal) throws Exception {
        long length=fd.getLength();
        if(length>=0 && length!=DiagnosticHandoff.SIZE)throw new EOFException();
        long deadline=SystemClock.elapsedRealtime()+8000;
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
    private boolean refresh() {
        // Handler delays exclude deep sleep. Re-arm for the original remaining
        // lifetime on resume, never a fresh ten minutes from the last interaction.
        ui.removeCallbacks(expire);
        long wallMillis = System.currentTimeMillis(), elapsed = SystemClock.elapsedRealtime();
        long wall = wallMillis / 1000L;
        boolean valid = pairing != null && pairing.active(wall, elapsed);
        if (pairing != null) {
            long remaining = Math.min(expiresElapsed - elapsed, pairing.expires() * 1000L - wallMillis);
            // A successful worker may have consumed the pairing just before its
            // result reaches the UI. Do not treat that as a timeout.
            if (remaining <= 0 || (!valid && pending == null)) {
                clearPair();
                status.setText("Pairing expired. Create another pairing to receive a new report.");
                valid = false;
            } else ui.postDelayed(expire, remaining);
        }
        if (!valid) code.setText("");
        else if (pending == null) code.setText(pairing.code(wall, elapsed));
        boolean ready = valid && pending == null;
        open.setEnabled(ready); revoke.setEnabled(valid); create.setEnabled(pending == null);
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
        open.setEnabled(false); create.setEnabled(false);
        status.setText("Authenticating selected report…");
        Runnable timeout=signal::cancel;
        ui.postDelayed(timeout,10000);
        disk.execute(() -> {
            DiagnosticHandoff.Snapshot snapshot=null;
            if (!signal.isCanceled() && selected.active(now(), SystemClock.elapsedRealtime())) {
                try(AssetFileDescriptor fd=getContentResolver().openAssetFileDescriptor(uri,"r",signal)) {
                    if(fd==null) throw new EOFException();
                    byte[] packet=readPacket(fd,signal);
                    signal.throwIfCanceled();
                    snapshot=selected.read(packet,now(),SystemClock.elapsedRealtime());Arrays.fill(packet,(byte)0);
                } catch(Exception ignored) { /* The UI deliberately reports no provider paths or secret material. */ }
            }
            DiagnosticHandoff.Snapshot observed=snapshot;
            ui.post(() -> {
                ui.removeCallbacks(timeout);
                if(isDestroyed() || pending!=signal) return;
                pending=null;
                if(pairing==selected && observed!=null) {
                    clearPair();status.setText("Report authenticated. The pairing has been consumed.");
                    String ac=observed.ac==1?"AC power":observed.ac==0?"Battery power":"Unknown source";
                    String battery=observed.battery==255?"unavailable":observed.battery+"%";
                    results.setText(String.format(Locale.getDefault(),"Captured %s\nPhysical memory %.2f GiB\nAvailable memory %.2f GiB\nMemory load %d%%\nPower source %s\nBattery %s",
                        time(observed.captured),observed.total/1073741824.0,observed.available/1073741824.0,observed.load,ac,battery));
                }else if(pairing==selected){status.setText("Report refused. Check the pairing, file and expiry.");}
                refresh();
            });
        });
    }
    @Override protected void onResume(){super.onResume();if(code!=null)refresh();}
    @Override protected void onDestroy(){clearPair();disk.shutdownNow();super.onDestroy();}
}
