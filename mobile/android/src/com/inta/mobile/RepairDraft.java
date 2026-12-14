package com.inta.mobile;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** An intentionally non-executable list edited before device selection and approval. */
final class RepairDraft {
    enum Kind {
        UNINSTALL("Remove an app"), FIX("Apply a repair"), SCRIPT("Use a reviewed PowerShell recipe"),
        SCAN("Run a malware scan"), OPTIMIZE("Apply an optimization");
        final String label;
        Kind(String label) { this.label = label; }
        @Override public String toString() { return label; }
    }

    static final int LIMIT = 24;
    static final int LABEL_LIMIT = 120;
    static final String FILE = "repair-plan-draft.v1";
    static final class Step {
        final Kind kind;
        final String label;
        final boolean needsCorrection;

        Step(Kind kind, String label) { this(kind, label, false); }

        private Step(Kind kind, String label, boolean fromDisk) {
            String value = label.trim();
            if (kind == null || value.isEmpty() || value.length() > LABEL_LIMIT
                || value.codePoints().anyMatch(cp -> Character.isISOControl(cp) || Character.getType(cp) == Character.FORMAT))
                throw new IllegalArgumentException("Use a clear one-line step label.");
            // Desktop rejects Unicode line/paragraph separators. UTF-8 would silently
            // replace an isolated UTF-16 surrogate, but a valid pair is one code point.
            needsCorrection = value.codePoints().anyMatch(cp -> cp == 0x2028 || cp == 0x2029
                    || Character.getType(cp) == Character.SURROGATE);
            if (needsCorrection && !fromDisk)
                throw new IllegalArgumentException("Replace the line break or incomplete character in this label.");
            this.kind = kind;
            this.label = value;
        }
    }

    final List<Step> steps;
    RepairDraft() { this(Collections.emptyList()); }
    private RepairDraft(List<Step> steps) { this.steps = Collections.unmodifiableList(new ArrayList<>(steps)); }

    RepairDraft append(Step value) {
        if (steps.size() >= LIMIT) throw new IllegalArgumentException("A draft can contain up to 24 steps.");
        List<Step> copy = new ArrayList<>(steps);
        copy.add(value);
        return new RepairDraft(copy);
    }

    RepairDraft correctLabel(int index, String label) {
        Step step = steps.get(index);
        if (!step.needsCorrection) throw new IllegalArgumentException("This label is already valid.");
        List<Step> copy = new ArrayList<>(steps);
        copy.set(index, new Step(step.kind, label));
        return new RepairDraft(copy);
    }

    boolean canExport() {
        return !steps.isEmpty() && steps.stream().noneMatch(step -> step.needsCorrection);
    }

    RepairDraft remove(int index) {
        List<Step> copy = new ArrayList<>(steps);
        copy.remove(index);
        return new RepairDraft(copy);
    }

    RepairDraft move(int index, int direction) {
        if (direction != -1 && direction != 1) throw new IllegalArgumentException("Move one place at a time.");
        List<Step> copy = new ArrayList<>(steps);
        Collections.swap(copy, index, index + direction);
        return new RepairDraft(copy);
    }

    String exportText() {
        if (steps.isEmpty()) throw new IllegalStateException("The draft has no steps.");
        if (!canExport()) throw new IllegalStateException("Correct the marked labels before exporting.");
        StringBuilder report = new StringBuilder(
            "INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n");
        for (int i = 0; i < steps.size(); ++i) {
            Step step = steps.get(i);
            report.append(i + 1).append(". ").append(step.kind.label).append(" — ").append(step.label).append('\n');
        }
        return report.toString();
    }

    // Bind the exact reviewed bytes to one local job without putting the report in saved UI state.
    static byte[] reviewKey(String job, String report) {
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            hash.update(job.getBytes(StandardCharsets.UTF_8));
            hash.update((byte) 0);
            return hash.digest(report.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    static String reviewedExport(Path root, byte[] key) throws IOException {
        JobBook book = JobBook.read(root);
        RepairDraft current = read(book.directory().resolve(FILE));
        if (!current.canExport()) return null;
        String report = current.exportText();
        return MessageDigest.isEqual(key, reviewKey(book.current, report)) ? report : null;
    }

    static RepairDraft read(Path path) throws IOException {
        try (DataInputStream input = new DataInputStream(Files.newInputStream(path))) {
            if (input.readInt() != 0x44520100) throw new IOException("Unsupported draft data");
            int length = input.readUnsignedByte();
            if (length > LIMIT) throw new IOException("Invalid draft count");
            List<Step> values = new ArrayList<>();
            // Existing v1 files use modified UTF-8 and can preserve these labels losslessly.
            for (int i = 0; i < length; ++i)
                values.add(new Step(Kind.valueOf(input.readUTF()), input.readUTF(), true));
            if (input.read() != -1) throw new IOException("Invalid trailing draft data");
            return new RepairDraft(values);
        } catch (NoSuchFileException absent) {
            return new RepairDraft();
        }
    }

    // A pre-existing label may need correction. Keep local additions possible
    // without constructing a lossy export or confusing it with a different label.
    byte[] editorKey(String job) {
        if (canExport()) return reviewKey(job, exportText());
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (DataOutputStream output = new DataOutputStream(bytes)) {
            output.writeUTF(job);
            write(output);
            return MessageDigest.getInstance("SHA-256").digest(bytes.toByteArray());
        } catch (IOException | NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    void save(Path path) throws IOException { JobStore.publish(path, this::write); }

    private void write(DataOutputStream output) throws IOException {
        output.writeInt(0x44520100);
        output.writeByte(steps.size());
        for (Step step : steps) {
            output.writeUTF(step.kind.name());
            output.writeUTF(step.label);
        }
    }
}
