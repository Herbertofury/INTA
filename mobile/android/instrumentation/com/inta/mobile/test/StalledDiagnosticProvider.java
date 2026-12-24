package com.inta.mobile.test;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.CancellationSignal;
import java.io.FileNotFoundException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Disposable test APK only. No data or actual document is provided. */
public final class StalledDiagnosticProvider extends ContentProvider {
    private static final class Fixture {
        final CountDownLatch release = new CountDownLatch(1);
        final CountDownLatch cancelEntered = new CountDownLatch(1);
        final AtomicInteger opens = new AtomicInteger();
        final AtomicInteger typed = new AtomicInteger();
    }
    private volatile Fixture fixture = new Fixture();

    @Override public boolean onCreate() { return true; }

    private void requireCaller() {
        String caller = getCallingPackage();
        if (!("com.inta.mobile".equals(caller) || "com.inta.mobile.test".equals(caller))
                || getContext().getPackageManager().checkSignatures(Binder.getCallingUid(),
                    getContext().getApplicationInfo().uid) != PackageManager.SIGNATURE_MATCH)
            throw new SecurityException("Disposable fixture caller required");
    }

    @Override public synchronized Bundle call(String method, String arg, Bundle extras) {
        requireCaller();
        switch (method) {
            case "prepare":
                if (fixture.opens.get() != 0 && fixture.release.getCount() != 0)
                    throw new IllegalStateException("previous fixture not released");
                fixture = new Fixture(); break;
            case "release": fixture.release.countDown(); break;
            case "state": break;
            default: throw new IllegalArgumentException("unknown fixture command");
        }
        Bundle out = new Bundle();
        out.putInt("opens", fixture.opens.get());
        out.putInt("typed", fixture.typed.get());
        out.putBoolean("cancel-entered", fixture.cancelEntered.getCount() == 0);
        out.putBoolean("released", fixture.release.getCount() == 0);
        return out;
    }

    private static void block(Fixture f) {
        try { f.release.await(45, TimeUnit.SECONDS); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    // ContentResolver routes read-only content URIs through the typed overload.
    // The default ContentProvider implementation drops the CancellationSignal.
    @Override public AssetFileDescriptor openTypedAssetFile(Uri uri, String mimeType, Bundle options,
            CancellationSignal signal) throws FileNotFoundException {
        requireCaller();
        if (!"*/*".equals(mimeType) && !"application/octet-stream".equals(mimeType))
            throw new FileNotFoundException("fixture only provides an octet-stream type");
        fixture.typed.incrementAndGet();
        return openAssetFile(uri, "r", signal);
    }

    @Override public AssetFileDescriptor openAssetFile(Uri uri, String mode, CancellationSignal signal)
            throws FileNotFoundException {
        requireCaller();
        // The owned service-handoff fixture blocks before obtaining an output
        // stream, then refuses it. No bytes, actual file or account are used.
        if ("/handoff-write".equals(uri.getPath()) && "wt".equals(mode)) {
            Fixture f = fixture;
            if (f.opens.incrementAndGet() != 1) throw new FileNotFoundException("fixture already opened");
            block(f);
            throw new FileNotFoundException("Synthetic service handoff output refused");
        }
        if (!"/stall".equals(uri.getPath()) || !"r".equals(mode) || signal == null)
            throw new FileNotFoundException("fixture requires cancellable read");
        Fixture f = fixture;
        if (f.opens.incrementAndGet() != 1) throw new FileNotFoundException("fixture already opened");
        signal.setOnCancelListener(() -> { f.cancelEntered.countDown(); block(f); });
        block(f);
        throw new FileNotFoundException("Synthetic stalled provider released; no document supplied");
    }

    @Override public String getType(Uri uri) { return "application/octet-stream"; }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) { return null; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
