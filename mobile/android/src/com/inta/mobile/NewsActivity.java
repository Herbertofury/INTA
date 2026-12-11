package com.inta.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/** Shared RSS reader over a known, packaged asset origin. */
public final class NewsActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/news/index.html";
    private WebView reader;
    private boolean active, loaded;
    private ConnectivityManager connectivity;
    private final ConnectivityManager.NetworkCallback observer = new ConnectivityManager.NetworkCallback() {
        private void changed() {
            runOnUiThread(() -> { if (active) updateNetwork(); });
        }
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) { changed(); }
        @Override public void onLost(Network network) { changed(); }
    };

    private void updateNetwork() {
        NetworkCapabilities caps = connectivity.getNetworkCapabilities(connectivity.getActiveNetwork());
        // The WebView can initially report online on a disconnected device.
        reader.setNetworkAvailable(caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED));
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        reader = new WebView(this);
        connectivity = getSystemService(ConnectivityManager.class);
        updateNetwork();
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
        reader.setBackgroundColor(night ? 0xff172824 : 0xfffaf8f2);
        reader.getSettings().setJavaScriptEnabled(true);
        reader.getSettings().setDomStorageEnabled(true);
        reader.getSettings().setAllowFileAccess(false);
        reader.getSettings().setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(reader, false);
        reader.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                var bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            }
            return insets;
        });
        reader.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme())) return denied();
                if (!HOST.equals(uri.getHost())) return null;
                String path = uri.getEncodedPath();
                String type = assetType(path);
                if (type == null || uri.getPort() != -1 || !"GET".equals(request.getMethod())) return denied();
                try { return new WebResourceResponse(type, "utf-8", getAssets().open(path.substring(1))); }
                catch (IOException ignored) { return denied(); }
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame()) return !"https".equals(url.getScheme());
                if (HOME.equals(url.toString())) return false;
                if (request.hasGesture() && "https".equals(url.getScheme()) && !HOST.equals(url.getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException ignored) {
                        Toast.makeText(NewsActivity.this, "No browser is available for this publisher.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (HOME.equals(url)) { loaded = true; updateVisibility(); }
            }
        });
        setContentView(reader);
        reader.loadUrl(HOME);
    }

    private static String assetType(String path) {
        if (path == null) return null;
        switch (path) {
            case "/news/index.html": return "text/html";
            case "/news/news-reader.css": return "text/css";
            case "/news/news-reader.js":
            case "/news/mobile-news.js": return "text/javascript";
            case "/news/sources.json":
            case "/news/digest.json": return "application/json";
            default: return null;
        }
    }

    private static WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Unavailable", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private void updateVisibility() {
        if (loaded) reader.evaluateJavascript("window.intaNewsVisible?.(" + active + ")", null);
    }

    @Override protected void onResume() {
        super.onResume();
        active = true;
        connectivity.registerDefaultNetworkCallback(observer);
        updateNetwork();
        reader.onResume();
        updateVisibility();
    }

    @Override protected void onPause() {
        active = false;
        connectivity.unregisterNetworkCallback(observer);
        updateVisibility();
        reader.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        reader.stopLoading();
        if (reader.getParent() instanceof ViewGroup) ((ViewGroup) reader.getParent()).removeView(reader);
        reader.destroy();
        super.onDestroy();
    }
}
