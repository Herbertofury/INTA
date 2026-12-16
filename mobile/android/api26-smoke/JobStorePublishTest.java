package com.inta.mobile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

/** Host-only test of the production staging writer; all data is fictional. */
public final class JobStorePublishTest {
    private static void require(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    public static void main(String[] args) throws IOException {
        require(args.length == 1, "expected a fresh private scratch path");
        Path root = Files.createDirectory(Path.of(args[0]));
        Path target = root.resolve("synthetic-current");
        Path sibling = root.resolve("synthetic-unrelated");
        byte[] previous = {11, 12, 13, 14};
        byte[] unrelated = {21, 22};
        byte[] replacement = {31, 32, 33, 34, 35};
        Files.write(target, previous);
        Files.write(sibling, unrelated);

        IOException refused = new IOException("fictional writer failure after prefix");
        try {
            JobStore.publish(target, output -> {
                output.write(replacement, 0, 2);
                output.flush();
                throw refused;
            });
            throw new AssertionError("partial writer failure was reported as success");
        } catch (IOException observed) {
            require(observed == refused, "original writer failure was lost");
        }
        require(Arrays.equals(previous, Files.readAllBytes(target)), "partial write changed the previous target");
        require(Arrays.equals(unrelated, Files.readAllBytes(sibling)), "failure changed an unrelated file");
        requireOnlyFixtures(root, target, sibling);

        JobStore.publish(target, output -> output.write(replacement));
        require(Arrays.equals(replacement, Files.readAllBytes(target)), "explicit retry did not publish exact bytes");
        require(Arrays.equals(unrelated, Files.readAllBytes(sibling)), "retry changed an unrelated file");
        requireOnlyFixtures(root, target, sibling);
        System.out.println("INTA_ANDROID_HOST_PARTIAL_WRITER_OK");
        requireClearedChecklistStaysOff(root.resolve("synthetic-checklist"));
    }

    private static void requireClearedChecklistStaysOff(Path file) throws IOException {
        JobStore store = new JobStore(file);
        store.write(JobTimer.empty().check(1, true).check(4, true));
        JobTimer before = new JobStore(file).read();
        require(before.steps == ((1 << 1) | (1 << 4)), "previous checklist selections did not persist");

        store.write(before.check(1, false));
        JobTimer reopened = new JobStore(file).read();
        require(reopened.steps == (1 << 4), "uncheck did not persist without changing the other selection");
        System.out.println("INTA_ANDROID_HOST_CHECKLIST_UNCHECK_OK");
    }

    private static void requireOnlyFixtures(Path root, Path target, Path sibling) throws IOException {
        try (var entries = Files.list(root)) {
            require(entries.noneMatch(path -> !path.equals(target) && !path.equals(sibling)),
                    "unexpected staging entry survived publication attempt");
        }
    }
}
