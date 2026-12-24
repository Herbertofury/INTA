package com.inta.mobile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

public final class JobBookTest {
    public static void main(String[] args) throws Exception {
        Path root = Files.createDirectory(Path.of(args[0]));
        verifyDraftUnicode(Files.createDirectory(root.resolve("draft-unicode")));
        var legacy = new JobStore(root.resolve("offline-job.v2"));
        legacy.write(JobTimer.empty().check(0, true));
        byte[] previous = Files.readAllBytes(root.resolve("offline-job.v2"));
        check(JobBook.read(root).directory().equals(root));
        JobBook.create(root, "Work order 812");
        JobBook first = JobBook.read(root);
        check(first.jobs.size() == 2 && !first.directory().equals(root));
        var plan = new RepairDraft()
            .append(new RepairDraft.Step(RepairDraft.Kind.FIX, "Check printer settings"))
            .append(new RepairDraft.Step(RepairDraft.Kind.SCAN, "Review results"));
        Path draft = first.directory().resolve(RepairDraft.FILE);
        plan.save(draft);
        byte[] reviewed = RepairDraft.reviewKey(first.current, plan.exportText());
        check(reviewed.length == 32 && plan.exportText().equals(RepairDraft.reviewedExport(root, reviewed)));
        plan.move(0, 1).save(draft);
        check(RepairDraft.reviewedExport(root, reviewed) == null);
        plan.save(draft);
        var temporary = new JobStore(first.directory().resolve("offline-job.v2"));
        check(temporary.read().steps == 0);
        temporary.write(JobTimer.empty().check(1, true));
        JobBook.create(root, "Work order 813");
        JobBook second = JobBook.read(root);
        check(second.jobs.size() == 3);
        check(RepairDraft.reviewedExport(root, reviewed) == null);
        // Identical steps in another job never authorize the pending document write.
        plan.save(second.directory().resolve(RepairDraft.FILE));
        check(RepairDraft.reviewedExport(root, reviewed) == null);
        try { JobBook.create(root, "work order 812"); throw new AssertionError(); } catch (IOException expected) { }
        try { JobBook.choose(root, "../other"); throw new AssertionError(); } catch (IOException expected) { }
        JobBook.choose(root, first.current);
        check(plan.exportText().equals(RepairDraft.reviewedExport(root, reviewed)));
        check(RepairDraft.reviewedExport(root, new byte[0]) == null);
        byte[] damaged = {1, 2};
        Files.write(draft, damaged);
        try { RepairDraft.reviewedExport(root, reviewed); throw new AssertionError(); } catch (IOException expected) { }
        check(Arrays.equals(damaged, Files.readAllBytes(draft)));
        check(new JobStore(JobBook.read(root).directory().resolve("offline-job.v2")).read().steps == 2);
        JobBook.choose(root, JobBook.ORIGINAL);
        check(Arrays.equals(previous, Files.readAllBytes(root.resolve("offline-job.v2"))) && legacy.read().steps == 1);
        byte[] broken = {0, 0};
        Files.write(root.resolve("job-book.v1"), broken);
        try { JobBook.create(root, "new"); throw new AssertionError(); } catch (IOException expected) { }
        check(Arrays.equals(broken, Files.readAllBytes(root.resolve("job-book.v1"))));
    }

    private static void verifyDraftUnicode(Path root) throws IOException {
        Path file = root.resolve(RepairDraft.FILE);
        String label = "Cafe\u0301 · 東京 · مكتب · \ud83c\udfa7 · אב · ? · \ufffd";
        String pairs = "\ud83c\udfa7".repeat(60);
        String expected = "INTA repair plan draft\nNot approved. Nothing in this document runs or grants access.\n\n"
                + "1. Use a reviewed PowerShell recipe — " + label + "\n2. Apply a repair — " + pairs + "\n";
        RepairDraft plan = new RepairDraft().append(new RepairDraft.Step(RepairDraft.Kind.SCRIPT, label))
                .append(new RepairDraft.Step(RepairDraft.Kind.FIX, pairs));
        plan.save(file);
        byte[] key = RepairDraft.reviewKey(JobBook.ORIGINAL, expected);
        check(plan.canExport() && expected.equals(plan.exportText()));
        check(Arrays.equals(expected.getBytes(StandardCharsets.UTF_8),
                RepairDraft.reviewedExport(root, key).getBytes(StandardCharsets.UTF_8)));

        for (String invalid : new String[]{"a\u2028b", "a\u2029b", "a\ud834b", "a\udd1eb"}) {
            try { new RepairDraft.Step(RepairDraft.Kind.FIX, invalid); throw new AssertionError("invalid label accepted"); }
            catch (IllegalArgumentException expectedFailure) { }
            // Old v1 labels can contain lone surrogates. Never rewrite them on read
            // or let a stale review of the replacement bytes authorize export.
            try (var out = new java.io.DataOutputStream(Files.newOutputStream(file))) {
                out.writeInt(0x44520100);
                out.writeByte(2);
                out.writeUTF("SCRIPT"); out.writeUTF(label);
                out.writeUTF("FIX"); out.writeUTF(invalid);
            }
            byte[] before = Files.readAllBytes(file);
            RepairDraft old = RepairDraft.read(file);
            check(!old.canExport() && invalid.equals(old.steps.get(1).label));
            try { old.exportText(); throw new AssertionError("legacy label exported"); }
            catch (IllegalStateException expectedFailure) { }
            byte[] previous = RepairDraft.reviewKey(JobBook.ORIGINAL, expected.replace(pairs, invalid));
            check(RepairDraft.reviewedExport(root, previous) == null);
            check(Arrays.equals(before, Files.readAllBytes(file)));
            check(!Arrays.equals(old.editorKey(JobBook.ORIGINAL), old.correctLabel(1, "a?b").editorKey(JobBook.ORIGINAL)));
            old.correctLabel(1, pairs).save(file);
            check(expected.equals(RepairDraft.reviewedExport(root, key)));
        }
    }

    private static void check(boolean result) { if (!result) throw new AssertionError(); }
}
