package com.inta.mobile;

import java.io.DataInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** One atomically replaced private index. The first job keeps its original file locations. */
final class JobBook {
    static final String ORIGINAL = "original";
    private static final int MAGIC = 0x494a4201;
    final Map<String, String> jobs = new LinkedHashMap<>();
    private final Path root;
    String current;

    private JobBook(Path root) { this.root = root; }

    static JobBook read(Path root) throws IOException {
        JobBook book = new JobBook(root);
        DataInputStream stream;
        try { stream = new DataInputStream(Files.newInputStream(root.resolve("job-book.v1"))); }
        catch (NoSuchFileException firstUse) {
            book.current = ORIGINAL;
            book.jobs.put(ORIGINAL, "Repair job");
            return book;
        }
        try (DataInputStream in = stream) {
            if (in.readInt() != MAGIC) throw new IOException("Unrecognized job index");
            book.current = in.readUTF();
            int count = in.readInt();
            for (int n = 0; n < count; n++) {
                String id = in.readUTF(), name = in.readUTF();
                if ((!ORIGINAL.equals(id) && !id.matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"))
                    || !validName(name) || book.jobs.put(id, name) != null) throw new IOException("Invalid job entry");
            }
            if (!book.jobs.containsKey(ORIGINAL) || !book.jobs.containsKey(book.current) || in.read() != -1)
                throw new IOException("Incomplete job index");
        }
        return book;
    }

    private static boolean validName(String name) {
        return !name.trim().isEmpty() && name.length() <= 80 && name.codePoints().noneMatch(Character::isISOControl);
    }

    // Only compare proposed names. The index, display text and manual selection use
    // the original labels and IDs, even for older jobs whose names compare equal.
    private static String comparisonName(String name) {
        int left = 0, right = name.length();
        while (left < right && edgeSpace(name.charAt(left))) left++;
        while (right > left && edgeSpace(name.charAt(right - 1))) right--;
        return Normalizer.normalize(name.substring(left, right), Normalizer.Form.NFC);
    }

    private static boolean edgeSpace(char ch) {
        return Character.isSpaceChar(ch) || ch == '\u200b' || ch == '\ufeff';
    }

    Path directory() {
        return ORIGINAL.equals(current) ? root : root.resolve("repair-jobs").resolve(current);
    }

    // Only these locally authored validation messages are suitable for display.
    static final class Rejected extends IOException {
        private static final long serialVersionUID = 1L;
        private Rejected(String message) { super(message); }
    }

    static void create(Path root, String name) throws IOException {
        create(root, name, UUID.randomUUID());
    }

    // The picker reserves the identity before queuing the write. Its replacement can
    // then recognize the exact committed job without ever replaying the request.
    static synchronized void create(Path root, String name, UUID requested) throws IOException {
        name = name.trim();
        if (!validName(name)) throw new Rejected("Enter a job name of 1–80 characters.");
        String key = comparisonName(name);
        if (key.codePoints().allMatch(cp -> Character.isSpaceChar(cp) || Character.getType(cp) == Character.FORMAT))
            throw new Rejected("Enter a job name with visible text.");
        JobBook book = read(root);
        for (String existing : book.jobs.values())
            if (comparisonName(existing).equalsIgnoreCase(key))
                throw new Rejected("A job with that name already exists.");
        String id = requested.toString();
        Files.createDirectories(root.resolve("repair-jobs"));
        Files.createDirectory(root.resolve("repair-jobs").resolve(id));
        book.jobs.put(id, name);
        book.current = id;
        book.persist();
    }

    static synchronized void choose(Path root, String id) throws IOException {
        JobBook book = read(root);
        if (!book.jobs.containsKey(id)) throw new Rejected("The selected job is unavailable.");
        book.current = id;
        if (!Files.isDirectory(book.directory())) throw new Rejected("Job storage is unavailable.");
        book.persist();
    }

    private void persist() throws IOException {
        JobStore.publish(root.resolve("job-book.v1"), out -> {
            out.writeInt(MAGIC);
            out.writeUTF(current);
            out.writeInt(jobs.size());
            for (Map.Entry<String, String> job : jobs.entrySet()) {
                out.writeUTF(job.getKey());
                out.writeUTF(job.getValue());
            }
        });
    }
}
