package com.inta.mobile.api26smoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.TextView;

public final class StartupSmoke extends Instrumentation {
    private static final String APP = "com.inta.mobile";
    private static final String LAUNCHER = APP + ".JobActivity";

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        int code = Activity.RESULT_CANCELED;
        try {
            require(Build.VERSION.SDK_INT == 26, "instrumentation did not run on API 26");
            require(APP.equals(getTargetContext().getPackageName()), "wrong target package");
            require(getTargetContext().checkSelfPermission(android.Manifest.permission.INTERNET)
                    == PackageManager.PERMISSION_DENIED, "unexpected app network permission");
            Intent launch = getTargetContext().getPackageManager().getLaunchIntentForPackage(APP);
            require(launch != null && launch.getComponent() != null
                    && LAUNCHER.equals(launch.getComponent().getClassName()), "wrong launcher");
            Activity activity = startActivitySync(launch);
            require(LAUNCHER.equals(activity.getClass().getName()), "wrong launched activity");
            awaitStartup(activity);
            verifyAppearance(activity);
            result.putString("stream", "\nINTA_ANDROID_API26_LAUNCH_OK\nINTA_ANDROID_API26_APPEARANCE_OK\n");
            code = Activity.RESULT_OK;
        } catch (RuntimeException | AssertionError error) {
            result.putString("stream", "\nINTA_ANDROID_API26_LAUNCH_FAILED "
                    + (error instanceof AssertionError ? error.getMessage() : error.getClass().getSimpleName()) + "\n");
        }
        finish(code, result);
    }

    private static final String[] PROFILES = {"Full Prism", "Professional", "Deep Focus", "Silent Eco", "Classic"};

    private void verifyAppearance(Activity activity) {
        int window = awaitAppearanceLauncher(activity, "Full Prism", 0);
        openAppearance(activity);
        chooseAppearance("Full Prism", "Classic", window);
        window = awaitAppearanceLauncher(activity, "Classic", 4);
        openAppearance(activity);
        chooseAppearance("Classic", "Full Prism", window);
        awaitAppearanceLauncher(activity, "Full Prism", 0);
    }

    private int awaitAppearanceLauncher(Activity activity, String profile, int stored) {
        long deadline = SystemClock.elapsedRealtime() + 5000;
        do {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (root != null) {
                try {
                    if (APP.contentEquals(root.getPackageName() == null ? "" : root.getPackageName())) {
                        for (AccessibilityNodeInfo item : root.findAccessibilityNodeInfosByText("Appearance")) {
                            try {
                                if (item.isVisibleToUser() && item.isEnabled() && item.isClickable()
                                        && !item.isCheckable() && Button.class.getName().contentEquals(item.getClassName())
                                        && "Appearance".contentEquals(item.getText() == null ? "" : item.getText())
                                        && ("Appearance. Selected profile: " + profile).contentEquals(
                                            item.getContentDescription() == null ? "" : item.getContentDescription())) {
                                    int value = getTargetContext().getSharedPreferences("optics-v1", 0).getInt("profile", 0);
                                    if (value == stored) return root.getWindowId();
                                }
                            } finally { item.recycle(); }
                        }
                    }
                } finally { root.recycle(); }
            }
            SystemClock.sleep(80);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError("API 26 appearance launcher did not expose selected " + profile);
    }

    private void openAppearance(Activity activity) {
        runOnMainSync(() -> {
            Button button = find(activity.getWindow().getDecorView(), "Appearance", Button.class);
            require(isAction(button) && button.performClick(), "appearance button could not open dialog");
        });
    }

    private void chooseAppearance(String selected, String next, int launcherWindow) {
        long deadline = SystemClock.elapsedRealtime() + 5000;
        do {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (root != null) {
                Rect bounds = new Rect();
                boolean complete = false;
                try {
                    if (root.getWindowId() != launcherWindow && APP.contentEquals(
                            root.getPackageName() == null ? "" : root.getPackageName())) {
                        complete = true;
                        for (String profile : PROFILES) {
                            int matches = 0;
                            for (AccessibilityNodeInfo row : root.findAccessibilityNodeInfosByText(profile)) {
                                try {
                                    if (row.isVisibleToUser() && row.isEnabled() && row.isCheckable()
                                            && row.getWindowId() == root.getWindowId()
                                            && profile.contentEquals(row.getText() == null ? "" : row.getText())
                                            && row.isChecked() == profile.equals(selected)) {
                                        matches++;
                                        if (profile.equals(next)) row.getBoundsInScreen(bounds);
                                    }
                                } finally { row.recycle(); }
                            }
                            if (matches != 1) complete = false;
                        }
                    }
                } finally { root.recycle(); }
                if (complete && !bounds.isEmpty()) {
                    long now = SystemClock.uptimeMillis();
                    for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
                        MotionEvent touch = MotionEvent.obtain(now, SystemClock.uptimeMillis(), action,
                                bounds.centerX(), bounds.centerY(), 0);
                        try { sendPointerSync(touch); } finally { touch.recycle(); }
                    }
                    return;
                }
            }
            SystemClock.sleep(80);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError("API 26 fresh appearance picker did not expose all five checked states");
    }

    private void awaitStartup(Activity activity) {
        String[] status = {"launcher not ready"};
        long deadline = SystemClock.elapsedRealtime() + 25_000;
        int consecutive = 0;
        do {
            runOnMainSync(() -> status[0] = startupProblem(activity));
            if (status[0].isEmpty()) {
                if (++consecutive == 2) return;
            } else {
                consecutive = 0;
            }
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError(status[0].isEmpty() ? "startup did not stabilize" : status[0]);
    }

    private static String startupProblem(Activity activity) {
        View root = activity.getWindow().getDecorView();
        if (!root.isAttachedToWindow() || !root.isShown() || !root.hasWindowFocus()) {
            return "launcher did not become active";
        }
        if (find(root, "0 of 6 complete", TextView.class) == null) return "fresh checklist did not load";
        if (!isPlainTitle(find(root, "Repair job", TextView.class))) return "launcher title missing or interactive";
        if (!isAction(find(root, "Appearance", Button.class))
                || !isAction(find(root, "Switch or create job", Button.class))) return "launcher action unavailable";
        Button timer = find(root, "Start timer", Button.class);
        boolean paused = find(root, "Paused on this phone.", TextView.class) != null && isAction(timer);
        boolean clockUnavailable = find(root, "Cannot verify the phone clock. Checklist remains available.",
                TextView.class) != null && timer != null && !timer.isEnabled();
        return paused || clockUnavailable ? "" : "unexpected first-run timer state";
    }

    private static boolean isPlainTitle(TextView title) {
        if (title == null) return false;
        AccessibilityNodeInfo node = title.createAccessibilityNodeInfo();
        try {
            return node != null && node.getText() != null && "Repair job".contentEquals(node.getText())
                    && node.isVisibleToUser() && node.isEnabled()
                    && !node.isClickable() && !node.isFocusable();
        } finally {
            if (node != null) node.recycle();
        }
    }

    private static boolean isAction(Button button) {
        return button != null && button.isEnabled() && button.isClickable();
    }

    private static <T extends TextView> T find(View view, String text, Class<T> type) {
        if (type.isInstance(view) && view.isAttachedToWindow() && view.isShown()) {
            T label = type.cast(view);
            if (text.contentEquals(label.getText())) return label;
        }
        if (view instanceof ViewGroup) {
            ViewGroup children = (ViewGroup) view;
            for (int i = 0; i < children.getChildCount(); i++) {
                T match = find(children.getChildAt(i), text, type);
                if (match != null) return match;
            }
        }
        return null;
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
