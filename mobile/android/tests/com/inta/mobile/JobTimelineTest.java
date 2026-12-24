package com.inta.mobile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

public final class JobTimelineTest {
    public static void main(String[] args) throws IOException {
        Path root = Files.createDirectories(Path.of(args[0]));
        Path original = JobBook.read(root).directory().resolve(JobTimeline.FILE);
        require(JobTimeline.read(original).summary().equals(JobTimeline.EMPTY) && !Files.exists(original),
                "Opening a job without notes neither creates a record nor guesses status");
        Path timer = root.resolve("offline-job.v2");
        JobStore store = new JobStore(timer);
        store.write(JobTimer.empty().check(0, true));
        byte[] timerBefore = Files.readAllBytes(timer);
        JobTimeline.append(original, JobTimeline.Status.WAITING, 172800000L);
        JobTimeline.append(original, JobTimeline.Status.REBOOT_EXPECTED, 86400000L);
        JobTimeline.append(original, JobTimeline.Status.PROGRESS_UNKNOWN, 43200000L);
        JobTimeline read = JobTimeline.read(original);
        require(read.newestFirst.size() == 3 && read.summary().contains("Last recorded on this phone")
                && read.summary().contains("no percentage") && !read.summary().contains("%"), "Unknown progress is never numeric");
        require(read.newestFirst.get(1).status == JobTimeline.Status.REBOOT_EXPECTED
                && read.newestFirst.get(1).status.label.contains("not confirmed")
                && read.newestFirst.get(2).status == JobTimeline.Status.WAITING,
                "Newest insertion wins even after a backward phone clock jump");
        require(read.newestFirst.get(0).time().equals("1970-01-01 12:00:00 UTC"), "Absolute phone recording time, not a PC contact time");
        require(JobTimeline.CONNECTION.contains("No live connection"), "Notes are never live data");
        require(Arrays.equals(timerBefore, Files.readAllBytes(timer)), "Status cannot rewrite time/checklist");

        JobBook.create(root, "Another job");
        Path second = JobBook.read(root).directory().resolve(JobTimeline.FILE);
        require(!second.equals(original) && JobTimeline.read(second).newestFirst.isEmpty(), "Job switch does not copy PC status");
        for (int number = 1; number <= JobTimeline.LIMIT + 2; number++)
            JobTimeline.append(second, JobTimeline.Status.AVAILABLE_IN_PERSON, number);
        read = JobTimeline.read(second);
        require(read.newestFirst.size() == JobTimeline.LIMIT
                && read.newestFirst.get(0).recordedAt == JobTimeline.LIMIT + 2
                && read.newestFirst.get(JobTimeline.LIMIT - 1).recordedAt == 3, "Bounded newest-first history");
        require(JobTimeline.read(original).newestFirst.size() == 3, "Independent jobs");

        byte[] valid = Files.readAllBytes(original);
        byte[] invalidStatus = valid.clone();
        invalidStatus[5] = 99;
        byte[] invalidTime = valid.clone();
        Arrays.fill(invalidTime, 6, 14, (byte)0);
        for (byte[] bad : new byte[][] {Arrays.copyOf(valid, valid.length - 1), invalidStatus,
                invalidTime, Arrays.copyOf(valid, valid.length + 1)}) {
            Files.write(original, bad);
            expectRefused(() -> JobTimeline.read(original));
            expectRefused(() -> JobTimeline.append(original, JobTimeline.Status.WAITING, 1));
            require(Arrays.equals(Files.readAllBytes(original), bad), "Malformed history is not replaced");
        }
        System.out.println("PASS: offline timeline timestamp and progress boundaries, bounded restoration, job isolation, corrupt record refusal.");
        verifyAbandonedStaging(root.resolve("abandoned-status-fixture"));
    }

    private static void verifyAbandonedStaging(Path work) throws IOException {
        Files.createDirectory(work);
        Path saved = work.resolve(JobTimeline.FILE);
        Path abandoned = work.resolve("job-stage-abandoned-fixture.tmp");
        Path unrelated = work.resolve("synthetic-unrelated");
        JobTimeline.append(saved, JobTimeline.Status.WAITING, 1000);
        byte[] committed = Files.readAllBytes(saved);
        byte[] partial = Arrays.copyOf(committed, committed.length - 1);
        byte[] sentinel = {4, 42, 7};
        Files.write(abandoned, partial);
        Files.write(unrelated, sentinel);

        var reopened = JobTimeline.read(saved).newestFirst;
        require(reopened.size() == 1 && reopened.get(0).status == JobTimeline.Status.WAITING
                && reopened.get(0).recordedAt == 1000 && Arrays.equals(committed, Files.readAllBytes(saved)),
                "reopening treated abandoned staging as committed or changed the saved history");
        require(Arrays.equals(partial, Files.readAllBytes(abandoned))
                && Arrays.equals(sentinel, Files.readAllBytes(unrelated)), "reopening changed a sibling");

        JobTimeline.append(saved, JobTimeline.Status.PROGRESS_UNKNOWN, 2000);
        var retried = JobTimeline.read(saved).newestFirst;
        require(retried.size() == 2 && retried.get(0).status == JobTimeline.Status.PROGRESS_UNKNOWN
                && retried.get(0).recordedAt == 2000 && retried.get(1).status == JobTimeline.Status.WAITING
                && retried.get(1).recordedAt == 1000, "explicit save did not append one ordered status");
        require(Arrays.equals(partial, Files.readAllBytes(abandoned))
                && Arrays.equals(sentinel, Files.readAllBytes(unrelated)), "explicit save changed a sibling");
        System.out.println("INTA_ANDROID_HOST_STATUS_ORPHAN_OK");
    }

    private interface IoAction { void run() throws IOException; }
    private static void expectRefused(IoAction operation) throws IOException {
        try { operation.run(); }
        catch (IOException expected) { return; }
        throw new AssertionError("Invalid local timeline was accepted");
    }
    private static void require(boolean check, String message) {
        if (!check) throw new AssertionError(message);
    }
}
