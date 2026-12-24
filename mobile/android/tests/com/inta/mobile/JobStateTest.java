package com.inta.mobile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

public final class JobStateTest {
    private static void must(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    public static void main(String[] args) throws Exception {
        Path dir = Path.of(args[0]);
        Files.createDirectories(dir);
        Path file = dir.resolve("job.v1");
        JobStore store = new JobStore(file);
        JobTimer active = store.read().start(4200, 11).check(2, true);
        must(active.elapsed(7200, 11) == 3000, "same boot counts device sleep");
        store.write(active.checkpoint(8200, 11));
        JobTimer reopened = new JobStore(file).read();
        must(reopened.elapsed(12300, 11) == 8100 && reopened.steps == 4, "same-boot process recreation");
        Path otherPhone = Files.createDirectory(dir.resolveSibling(dir.getFileName() + "-other"));
        Path transferred = otherPhone.resolve("job.v1");
        Files.copy(file, transferred);
        JobTimer copied = new JobStore(transferred).read();
        must(copied.phase == JobTimer.Phase.PAUSED && copied.interrupted
            && copied.elapsed(63000, 11) == 4000, "another phone with the same boot count must not add time");
        Path missingMarker = otherPhone.resolve("offline-clock-owner.v1");
        must(!Files.exists(missingMarker), "opening a copied job must not mint a clock owner");
        byte[] corruptMarker = { 4, 2 };
        Files.write(missingMarker, corruptMarker);
        JobStore damagedOwnerStore = new JobStore(transferred);
        must(!damagedOwnerStore.canStartClock(), "a broken clock owner cannot start a new interval");
        JobTimer withoutOwnedClock = damagedOwnerStore.read();
        must(withoutOwnedClock.phase == JobTimer.Phase.PAUSED && withoutOwnedClock.interrupted
             && withoutOwnedClock.recordedMs == 4000 && withoutOwnedClock.steps == 4,
             "a damaged clock owner preserves recorded time and checklist without counting the active interval");
        try { damagedOwnerStore.write(withoutOwnedClock.start(9000, 11)); throw new AssertionError("invalid clock resumed"); }
        catch (IOException expected) { }
        damagedOwnerStore.write(withoutOwnedClock.complete(9000, 11));
        must(damagedOwnerStore.read().phase == JobTimer.Phase.COMPLETE
             && damagedOwnerStore.read().recordedMs == 4000
             && java.util.Arrays.equals(corruptMarker, Files.readAllBytes(missingMarker)),
             "completion keeps settled time and does not overwrite the damaged ownership marker");
        JobTimer interrupted = reopened.reconcile(1, 12);
        must(interrupted.phase == JobTimer.Phase.PAUSED && interrupted.interrupted
            && interrupted.elapsed(99999, 12) == 4000, "next boot retains only last durable interval");
        must(reopened.reconcile(1, 11).interrupted, "impossible backwards elapsed time");
        must(interrupted.start(2, -1) == interrupted, "unverified boot cannot run timer");
        JobTimer paused = interrupted.start(100, 12).pause(600, 12);
        must(paused.elapsed(9000, 12) == 4500, "paused time must not accrue");
        JobTimer done = paused.start(1000, 12).complete(2500, 12);
        must(done.elapsed(9000, 12) == 6000 && done.steps == 4, "finish freezes time without inventing checklist entries");
        must(done.check(3, true) == done && done.start(10, 12) == done, "completed job cannot mutate");
        store.write(done);
        must(store.read().recordedMs == 6000 && store.read().phase == JobTimer.Phase.COMPLETE, "completed job survives atomic write and read");
        long count;
        try (var entries = Files.list(dir)) { count = entries.count(); }
        must(count == 2, "successful writes leave only job and local clock owner");
        byte[] exact = Files.readAllBytes(file);
        byte[] damaged = java.util.Arrays.copyOf(exact, exact.length + 1);
        Files.write(file, damaged);
        try { store.read(); throw new AssertionError("invalid record accepted"); }
        catch (IOException expected) { must(java.util.Arrays.equals(damaged, Files.readAllBytes(file)), "invalid record preserved"); }
        Path blocked = dir.resolve("blocked");
        Files.createDirectory(blocked);
        Path original = blocked.resolve("keep");
        Files.write(original, new byte[] { 42 });
        try { new JobStore(blocked).write(done); throw new AssertionError("invalid destination replaced"); }
        catch (IOException expected) { must(Files.readAllBytes(original)[0] == 42, "write failure preserves target"); }
        try (var entries = Files.list(dir)) {
            must(entries.noneMatch(path -> path.getFileName().toString().startsWith("job-stage-")), "failed write cleans only staging");
        }
        must(new JobTimer(Long.MAX_VALUE, 0, 12, 0, JobTimer.Phase.RUNNING, false)
            .elapsed(Long.MAX_VALUE, 12) == Long.MAX_VALUE, "long job duration must not overflow");
        Path planFile = dir.resolve("repair-draft");
        RepairDraft plan = RepairDraft.read(planFile)
            .append(new RepairDraft.Step(RepairDraft.Kind.SCAN, "Scan after reconnect"))
            .append(new RepairDraft.Step(RepairDraft.Kind.FIX, "Review the printer queue"));
        plan.move(1, -1).save(planFile);
        RepairDraft reopenedPlan = RepairDraft.read(planFile);
        must(reopenedPlan.steps.get(0).kind == RepairDraft.Kind.FIX && plan.steps.get(0).kind == RepairDraft.Kind.SCAN,
            "durable reordering must not mutate the original draft");
        reopenedPlan.remove(0).save(planFile);
        String handoffDraft = reopenedPlan.exportText();
        must(handoffDraft.contains("Not approved.") && handoffDraft.indexOf("1. Apply a repair") < handoffDraft.indexOf("2. Run a malware scan"),
            "reviewed export must be explicitly inactive and ordered");
        try { new RepairDraft().exportText(); throw new AssertionError("empty draft export accepted"); }
        catch (IllegalStateException expected) { /* No document is created. */ }
        must(RepairDraft.read(planFile).steps.size() == 1, "step removal survives reopening");
        try { new RepairDraft.Step(RepairDraft.Kind.FIX, "hidden\nextra"); throw new AssertionError("multiline draft label accepted"); }
        catch (IllegalArgumentException expected) { }
        Path draftFile = dir.resolve("invoice-draft");
        JobTimer billable = new JobTimer(5400000L, 0, -1, 7, JobTimer.Phase.COMPLETE, false);
        verifyInvoiceInputGuidance(billable);
        must(InvoiceDraft.read(draftFile, billable) == null, "no guessed rate or automatic charge");
        InvoiceDraft invoice = InvoiceDraft.prepare(billable, "95.00", "", InvoiceDraft.Profile.BUSINESS);
        must(invoice.subtotalDollars().equals("142.50"), "recorded 90 minutes at $95");
        invoice.save(draftFile);
        must(InvoiceDraft.read(draftFile, billable).profile == InvoiceDraft.Profile.BUSINESS, "reopen service profile");
        InvoiceDraft adjusted = InvoiceDraft.prepare(billable, "95", "5", InvoiceDraft.Profile.RESIDENTIAL);
        must(adjusted.subtotalDollars().equals("7.92") && adjusted.recordedMs == billable.recordedMs,
            "manual override rounds only the subtotal and preserves original time");
        adjusted.save(draftFile);
        InvoiceDraft saved = InvoiceDraft.read(draftFile, billable);
        must(saved.minutes == 5 && saved.hourlyDollars().equals("95.00") && saved.subtotalDollars().equals("7.92"), "durable override");
        must(InvoiceDraft.prepare(billable, "95", "0", InvoiceDraft.Profile.RESIDENTIAL).subtotalDollars().equals("0.00"), "explicit zero is not blank");
        try { InvoiceDraft.read(draftFile, done); throw new AssertionError("another job accepted"); }
        catch (IOException expected) { must(InvoiceDraft.read(draftFile, billable).minutes == 5, "mismatched draft remains preserved"); }
        try { InvoiceDraft.prepare(active, "95", "", InvoiceDraft.Profile.BUSINESS); throw new AssertionError("unfinished job billed"); }
        catch (IllegalArgumentException expected) { }
        try { InvoiceDraft.prepare(billable, "1e3", "", InvoiceDraft.Profile.BUSINESS); throw new AssertionError("exponent accepted"); }
        catch (IllegalArgumentException expected) { }
        String[] labels = {"Scope", "Scan", "Diagnose", "Update", "Retest", "Review"};
        String report = JobHandoff.render(billable, saved, labels);
        must(report.contains("Recorded time: 01:30:00") && report.contains("[x] Diagnose")
            && report.contains("[ ] Update") && report.contains("Billable minutes: 5")
            && report.contains("Draft subtotal: 7.92"), "exact completed record and stored draft in handoff");
        must(!JobHandoff.render(billable, null, labels).contains("subtotal"), "no inferred billing");
        try { JobHandoff.render(active, null, labels); throw new AssertionError("unfinished job exported"); }
        catch (IllegalArgumentException expected) { }
        try { JobHandoff.render(done, saved, labels); throw new AssertionError("mismatched invoice exported"); }
        catch (IllegalArgumentException expected) { }
        Path root = Files.createDirectory(dir.resolve("service-review"));
        Path billing = root.resolve("offline-invoice-draft.v1");
        new JobStore(root.resolve("offline-job.v2")).write(billable);
        saved.save(billing);
        String approval = JobHandoff.reviewKey(JobBook.ORIGINAL, report);
        must(approval.length() == 44 && report.equals(JobHandoff.reviewedExport(root, approval, labels)),
            "exact review reopens without retaining the invoice in Activity state");
        invoice.save(billing);
        must(JobHandoff.reviewedExport(root, approval, labels) == null, "a changed invoice needs a new review");
        saved.save(billing);
        JobBook.create(root, "Another repair");
        JobBook selected = JobBook.read(root);
        new JobStore(selected.directory().resolve("offline-job.v2")).write(billable);
        saved.save(selected.directory().resolve("offline-invoice-draft.v1"));
        must(JobHandoff.reviewedExport(root, approval, labels) == null, "same work in another job cannot reuse approval");
        String other = JobHandoff.review(selected, billable, saved, labels);
        must(!JobHandoff.reviewKey(selected.current, other).equals(JobHandoff.reviewKey(JobBook.ORIGINAL, other)),
            "review is bound to identity even for byte-identical reports");
        JobBook.choose(root, JobBook.ORIGINAL);
        must(report.equals(JobHandoff.reviewedExport(root, approval, labels)), "reading a review changed the source job");
        verifyHandoffPrecision(dir, labels);
        System.out.println("Offline job, repair draft, invoice calculation, handoff and atomic storage acceptance passed.");
    }

    private static void verifyInvoiceInputGuidance(JobTimer job) {
        String[] badRates = {"", "000000", "100000", "99999.999", ".50", "95.", "1e3", "-1"};
        for (String rate : badRates) {
            try {
                InvoiceDraft.prepare(job, rate, "", InvoiceDraft.Profile.RESIDENTIAL);
                throw new AssertionError("Invalid rate accepted");
            } catch (InvoiceDraft.FieldError error) {
                must(error.field == InvoiceDraft.Field.RATE && error.getMessage().contains("1–5 whole digits")
                        && error.getMessage().contains("up to 2 decimal digits"), "Rate error must explain the actual entry limits");
            }
        }
        String[] badMinutes = {"000000", "100000", "1.5", "-1", "44,640"};
        for (String minutes : badMinutes) {
            try {
                InvoiceDraft.prepare(job, "95", minutes, InvoiceDraft.Profile.RESIDENTIAL);
                throw new AssertionError("Invalid minutes accepted");
            } catch (InvoiceDraft.FieldError error) {
                must(error.field == InvoiceDraft.Field.MINUTES && error.getMessage().contains("44,640")
                        && error.getMessage().contains("up to 5 digits"), "Minutes error must explain both the maximum and digit limit");
            }
        }
        try {
            InvoiceDraft.prepare(job, "95", "44641", InvoiceDraft.Profile.RESIDENTIAL);
            throw new AssertionError("Over-limit minutes accepted");
        } catch (InvoiceDraft.FieldError error) {
            must(error.field == InvoiceDraft.Field.MINUTES && error.getMessage().contains("44,640"),
                    "Out-of-range minutes still report the maximum");
        }
        must(InvoiceDraft.prepare(job, "99999.99", "44640", InvoiceDraft.Profile.BUSINESS).minutes == 44640,
                "Maximum rate and minute boundaries remain accepted");
        must(InvoiceDraft.prepare(job, "00000.00", "00000", InvoiceDraft.Profile.RESIDENTIAL).rateCents == 0,
                "Five-digit zero rate and minutes remain accepted");
        must(InvoiceDraft.prepare(job, " 95 ", " ", InvoiceDraft.Profile.RESIDENTIAL).minutes == -1,
                "Trimmed blank minutes still use recorded time");
    }

    private static void verifyHandoffPrecision(Path dir, String[] labels) throws IOException {
        Path root = Files.createDirectory(dir.resolve("service-review-precision"));
        JobTimer fractional = new JobTimer(720, 0, -1, 7, JobTimer.Phase.COMPLETE, false);
        InvoiceDraft exact = InvoiceDraft.prepare(fractional, "95.00", "", InvoiceDraft.Profile.RESIDENTIAL);
        InvoiceDraft zero = InvoiceDraft.prepare(fractional, "95.00", "0", InvoiceDraft.Profile.RESIDENTIAL);
        Path timer = root.resolve("offline-job.v2"), billing = root.resolve("offline-invoice-draft.v1");
        new JobStore(timer).write(fractional);
        exact.save(billing);
        byte[] timerBytes = Files.readAllBytes(timer), invoiceBytes = Files.readAllBytes(billing);
        JobBook book = JobBook.read(root);
        String shown = JobHandoff.review(book, fractional, exact, labels);
        must(shown.contains("Recorded time: 00:00:00.720") && shown.contains("Billable time: Recorded time")
                && shown.contains("Draft subtotal: 0.02"), "auto-billed handoff must show its fractional time");
        var savedKey = JobHandoff.reviewKey(book.current, shown);
        must(shown.equals(JobHandoff.reviewedExport(root, savedKey, labels)), "fractional export differed from the review");
        var olderKey = JobHandoff.reviewKey(book.current, shown.replace("00:00:00.720", "00:00:00"));
        must(JobHandoff.reviewedExport(root, olderKey, labels) == null, "old review fingerprint approved changed bytes");
        must(java.util.Arrays.equals(timerBytes, Files.readAllBytes(timer))
                && java.util.Arrays.equals(invoiceBytes, Files.readAllBytes(billing)), "review changed saved precision inputs");

        zero.save(billing);
        String override = JobHandoff.review(book, fractional, zero, labels);
        must(!override.contains("00:00:00.") && override.contains("Recorded time: 00:00:00")
                && override.contains("Billable minutes: 0") && override.contains("Draft subtotal: 0.00"),
                "manual override has independent billing precision");
        must(override.equals(JobHandoff.reviewedExport(root, JobHandoff.reviewKey(book.current, override), labels)),
                "manual override review ceased to export exactly");
        JobTimer whole = new JobTimer(1000, 0, -1, 7, JobTimer.Phase.COMPLETE, false);
        InvoiceDraft wholeInvoice = InvoiceDraft.prepare(whole, "95.00", "", InvoiceDraft.Profile.RESIDENTIAL);
        must(!JobHandoff.review(book, whole, wholeInvoice, labels).contains("00:00:01.")
                && JobHandoff.review(book, whole, wholeInvoice, labels).contains("Recorded time: 00:00:01"),
                "whole seconds need no added precision");
        String unbilled = JobHandoff.review(book, fractional, null, labels);
        must(!unbilled.contains("00:00:00.") && unbilled.contains("Recorded time: 00:00:00")
                && !unbilled.contains("Draft subtotal:"), "unbilled report changed time display or inferred charges");
        System.out.println("Handoff precision: fractional review matched export; prior-format approval refused; unchanged saved bytes.");
    }
}
