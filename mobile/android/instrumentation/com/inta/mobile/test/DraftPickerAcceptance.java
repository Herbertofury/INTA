package com.inta.mobile.test;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.Application;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/** Only the CI-owned API 36 emulator. No picker/result interception, URI injection or app hooks. */
public final class DraftPickerAcceptance extends Instrumentation implements Application.ActivityLifecycleCallbacks {
    private static final String STAGE = "jobs-real-picker";
    private static final String NAME = "INTA-repair-draft.txt";
    private static final String FIRST = "Review café Ω";
    private static final String SECOND = "Check the queue";
    private static final String REPORT = "INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
            + "1. Apply a repair — " + FIRST + "\n2. Run a malware scan — " + SECOND + "\n";
    private static final String REVIEW = REPORT + "\nSave only to a location appropriate for this job.";
    private static final byte[] ORIGINAL = "Do not replace this fixture.\n".getBytes(StandardCharsets.UTF_8);
    private final String folder = "INTA-Picker-" + SystemClock.elapsedRealtime();
    private volatile Activity job, jobs, draft, stopped, destroyed;
    private volatile byte[] savedReview, restoredReview;
    private volatile int successes;
    private String pickerPackage;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        require(args != null && STAGE.equals(args.getString("stage")), "Wrong test stage");
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            require(Build.VERSION.SDK_INT == 36 && "ranchu".equals(Build.HARDWARE)
                    && "x86_64".equals(Build.SUPPORTED_ABIS[0]) && "1".equals(shell("getprop ro.kernel.qemu")),
                    "Requires the dedicated API 36 x86_64 test emulator");
            Application app = (Application)getTargetContext().getApplicationContext();
            app.registerActivityLifecycleCallbacks(this);
            try { result.putString("stream", "\n" + verify() + "\nINTA_ANDROID_ACCEPTANCE_OK " + STAGE + "\n"); }
            finally { app.unregisterActivityLifecycleCallbacks(this); }
            finish(Activity.RESULT_OK, result);
        } catch (Throwable problem) {
            result.putString("stream", "\nINTA_ANDROID_ACCEPTANCE_FAILED " + STAGE + ": " + problem + "\n");
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private String verify() throws Exception {
        AccessibilityServiceInfo info = getUiAutomation().getServiceInfo();
        info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
        getUiAutomation().setServiceInfo(info);
        Activity initial = startActivitySync(new Intent().setClassName(getTargetContext(), "com.inta.mobile.JobActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        press(initial, "Switch or create job");
        Activity list = await("job picker", () -> jobs);
        text(list, "Create job", true);
        runOnMainSync(() -> field(list, EditText.class).setText(folder));
        press(list, "Create job");
        Activity current = await("fresh work order", () -> job != initial ? job : null);
        text(current, folder, false);
        Activity plan = open(current, null);
        add(plan, 1, FIRST);
        add(plan, 3, SECOND);
        verifyPlan(plan);

        ContentResolver resolver = getTargetContext().getContentResolver();
        var values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, NAME);
        values.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
        values.put(MediaStore.Downloads.RELATIVE_PATH, "Download/" + folder + "/");
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri sentinel = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        require(sentinel != null, "Could not create the isolated Downloads sentinel");
        try (var out = resolver.openOutputStream(sentinel, "wt")) {
            require(out != null, "Missing sentinel output");
            out.write(ORIGINAL);
        }
        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        require(resolver.update(sentinel, values, null, null) == 1, "Could not publish test sentinel");
        verifyFiles(sentinel, null);
        Set<Uri> before = grants();
        choose(plan);
        // Back in the real system picker, never the in-app review. The IME can consume the first Back.
        for (int i = 0; i < 4 && isPicker(); i++) {
            require(getUiAutomation().performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK), "Picker Back failed");
            SystemClock.sleep(650);
        }
        text(plan, "Draft export canceled.", false);
        require(successes == 0 && grants().equals(before), "Cancel produced success or a document grant");
        verifyFiles(sentinel, null);
        plan = reopen(current, plan);

        choose(plan);
        enterFolder();
        final Activity old = plan;
        await("stopped activity with saved review", () -> stopped == old && savedReview != null ? old : null);
        require(isPicker(), "System picker lost focus before recreation");
        runOnMainSync(old::recreate);
        Activity replacement = await("new activity with restored review", () ->
                destroyed == old && draft != old && restoredReview != null ? draft : null);
        require(isPicker() && savedReview.length == 32 && Arrays.equals(savedReview, restoredReview),
                "Activity recreation lost the reviewed bytes or closed the picker");
        require(filename() != null && inFolder(), "Destination changed during recreation");
        click(await("system Save", () -> pickerNode(n -> "android:id/button1".equals(n.getViewIdResourceName())
                && "Save".equalsIgnoreCase(value(n)) && n.isEnabled())));
        text(replacement, "Reviewed draft saved.", false);

        Set<Uri> added = grants();
        added.removeAll(before);
        require(added.size() == 1, "Expected exactly one new document grant");
        Uri document = added.iterator().next();
        String actual;
        try (var row = resolver.query(document, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            require(row != null && row.getCount() == 1 && row.moveToFirst(), "No saved document identity");
            actual = row.getString(0);
        }
        require(actual != null && !NAME.equals(actual), "The preexisting file was selected");
        byte[] expected = REPORT.getBytes(StandardCharsets.UTF_8);
        verifyBytes(document, expected);
        verifyFiles(sentinel, actual);
        reopen(current, replacement);
        require(successes == 1, "Expected exactly one save confirmation");
        return "API 36 " + pickerPackage + ": canceled without a file; recreated the stopped draft with its review; "
                + "one save; both ordered steps reopened.\nprovider=" + document.getAuthority() + " uri=" + document
                + " name=" + actual + "\nreview_utf8_sha256=" + digest(expected)
                + " original_unchanged_sha256=" + digest(ORIGINAL);
    }

    private Activity open(Activity current, Activity old) {
        press(current, "Draft a repair plan");
        Activity editor = await("repair plan", () -> draft != old ? draft : null);
        text(editor, "Add to draft", true);
        return editor;
    }

    private Activity reopen(Activity current, Activity old) {
        runOnMainSync(old::finish);
        await("job foreground", () -> main(() -> current.hasWindowFocus() ? current : null));
        Activity reopened = open(current, old);
        verifyPlan(reopened);
        return reopened;
    }

    private void add(Activity editor, int type, String label) {
        runOnMainSync(() -> {
            field(editor, Spinner.class).setSelection(type);
            field(editor, EditText.class).setText(label);
        });
        press(editor, "Add to draft");
        text(editor, "Add to draft", true);
    }

    private void verifyPlan(Activity editor) {
        text(editor, "1. Apply a repair · " + FIRST, false);
        text(editor, "2. Run a malware scan · " + SECOND, false);
    }

    private void choose(Activity editor) {
        press(editor, "Review draft export");
        await("exact approval text", () -> node(getUiAutomation().getRootInActiveWindow(), n ->
                "com.inta.mobile".contentEquals(n.getPackageName()) && REVIEW.equals(value(n))));
        click(await("review confirmation", () -> node(getUiAutomation().getRootInActiveWindow(), n ->
                "com.inta.mobile".contentEquals(n.getPackageName()) && "android:id/button1".equals(n.getViewIdResourceName())
                        && "Choose save location".equalsIgnoreCase(value(n)))));
        await("real DocumentsUI with requested filename", this::filename);
    }

    private void enterFolder() {
        // The fresh API 36 picker starts in Downloads. Do not tap an existing file: that's overwrite.
        click(await("fixture directory in Downloads", () -> pickerNode(n -> folder.equals(value(n)))));
        await("preexisting file in test directory", () -> inFolder() ? Boolean.TRUE : null);
    }

    private boolean inFolder() {
        return pickerNode(n -> folder.equals(value(n))) != null
                && pickerNode(n -> !n.isEditable() && NAME.equals(value(n))) != null;
    }

    private AccessibilityNodeInfo filename() {
        return pickerNode(n -> n.isEditable() && NAME.equals(value(n)));
    }

    private boolean isPicker() { return pickerNode(n -> true) != null; }

    private AccessibilityNodeInfo pickerNode(Predicate<AccessibilityNodeInfo> predicate) {
        var root = getUiAutomation().getRootInActiveWindow();
        if (root == null) return null;
        String name = String.valueOf(root.getPackageName());
        if (!"com.android.documentsui".equals(name) && !"com.google.android.documentsui".equals(name)) return null;
        if (pickerPackage == null) pickerPackage = name;
        return pickerPackage.equals(name) ? node(root, predicate) : null;
    }

    private static String value(AccessibilityNodeInfo node) { return String.valueOf(node.getText()); }

    private static AccessibilityNodeInfo node(AccessibilityNodeInfo root, Predicate<AccessibilityNodeInfo> predicate) {
        if (root == null) return null;
        if (root.isVisibleToUser() && predicate.test(root)) return root;
        for (int i = 0; i < root.getChildCount(); ++i) {
            var match = node(root.getChild(i), predicate);
            if (match != null) return match;
        }
        return null;
    }

    private static void click(AccessibilityNodeInfo node) {
        for (; node != null; node = node.getParent())
            if (node.isEnabled() && node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return;
        throw new AssertionError("No actionable control in the active window");
    }

    private void verifyBytes(Uri document, byte[] expected) throws IOException {
        try (var in = getTargetContext().getContentResolver().openInputStream(document)) {
            require(in != null && Arrays.equals(in.readNBytes(expected.length + 1), expected), "Document bytes changed");
        }
    }

    private void verifyFiles(Uri sentinel, String extra) throws IOException {
        verifyBytes(sentinel, ORIGINAL);
        String[] found = shell("ls -A1 /sdcard/Download/" + folder).split("\\r?\\n");
        Set<String> names = new HashSet<>(Arrays.asList(found));
        require(names.contains(NAME) && (extra == null ? found.length == 1 : found.length == 2 && names.contains(extra)),
                "Unexpected files in the isolated folder");
    }

    private Set<Uri> grants() throws IOException {
        // Only this synthetic app's active grants. Observe the provider's actual URI, never guess a suffix.
        var match = Pattern.compile("content://com\\.android\\.(?:providers\\.downloads|externalstorage)\\.documents/document/[^\\s]+")
                .matcher(shell("dumpsys activity -p com.inta.mobile permissions"));
        var uris = new HashSet<Uri>();
        while (match.find()) uris.add(Uri.parse(match.group()));
        return uris;
    }

    private String shell(String command) throws IOException {
        try (var in = new ParcelFileDescriptor.AutoCloseInputStream(getUiAutomation().executeShellCommand(command))) {
            return new String(in.readNBytes(65536), StandardCharsets.UTF_8).trim();
        }
    }

    private static String digest(byte[] bytes) throws Exception {
        StringBuilder hash = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes)) hash.append(String.format(Locale.ROOT, "%02x", b));
        return hash.toString();
    }

    private void press(Activity activity, String label) {
        TextView view = text(activity, label, true);
        require(main(view::performClick), "Could not press " + label);
    }

    private TextView text(Activity activity, String value, boolean enabled) {
        return await(value, () -> main(() -> find(activity.getWindow().getDecorView(), TextView.class,
                view -> value.contentEquals(view.getText()) && (!enabled || view.isEnabled()))));
    }

    private static <T extends View> T field(Activity activity, Class<T> type) {
        return find(activity.getWindow().getDecorView(), type, ignored -> true);
    }

    private static <T extends View> T find(View root, Class<T> type, Predicate<T> predicate) {
        if (type.isInstance(root) && predicate.test(type.cast(root))) return type.cast(root);
        if (root instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) root;
            for (int i = 0; i < group.getChildCount(); i++) {
                T match = find(group.getChildAt(i), type, predicate);
                if (match != null) return match;
            }
        }
        return null;
    }

    private <T> T main(Supplier<T> action) {
        AtomicReference<T> result = new AtomicReference<>();
        runOnMainSync(() -> result.set(action.get()));
        return result.get();
    }

    private static <T> T await(String what, Supplier<T> read) {
        long deadline = SystemClock.uptimeMillis() + 15000;
        do {
            T value = read.get();
            if (value != null) return value;
            SystemClock.sleep(100);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("Timed out: " + what);
    }

    private static void require(boolean ok, String why) { if (!ok) throw new AssertionError(why); }

    @Override public void onActivityPostCreated(Activity activity, Bundle state) {
        switch (activity.getClass().getSimpleName()) {
            case "JobActivity": job = activity; break;
            case "JobsActivity": jobs = activity; break;
            case "RepairDraftActivity":
                restoredReview = state == null ? null : state.getByteArray("draft-review");
                TextView status = find(activity.getWindow().getDecorView(), TextView.class,
                        v -> "Opening saved draft…".contentEquals(v.getText()));
                if (status != null) status.addTextChangedListener(new TextWatcher() {
                    @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
                    @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                        if ("Reviewed draft saved.".contentEquals(s)) successes++;
                    }
                    @Override public void afterTextChanged(Editable s) { }
                });
                draft = activity;
                break;
            default: break;
        }
    }

    @Override public void onActivityPostSaveInstanceState(Activity activity, Bundle state) {
        if (activity == draft) savedReview = state.getByteArray("draft-review");
    }
    @Override public void onActivityStopped(Activity activity) { stopped = activity; }
    @Override public void onActivityDestroyed(Activity activity) { destroyed = activity; }
    @Override public void onActivityStarted(Activity activity) { }
    @Override public void onActivityCreated(Activity activity, Bundle state) { }
    @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) { }
    @Override public void onActivityPaused(Activity activity) { }
    @Override public void onActivityResumed(Activity activity) { }
}
