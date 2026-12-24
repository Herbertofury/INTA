package com.inta.mobile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

public final class JobBookTest {
    public static void main(String[] args) throws Exception {
        Path root = Files.createDirectory(Path.of(args[0]));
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
    private static void check(boolean result) { if (!result) throw new AssertionError(); }
}
