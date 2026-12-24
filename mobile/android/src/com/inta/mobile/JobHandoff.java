package com.inta.mobile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Locale;

final class JobHandoff {
    private JobHandoff() {}

    static String review(JobBook book, JobTimer job, InvoiceDraft invoice, String[] steps) {
        String prefix = JobBook.ORIGINAL.equals(book.current) ? "" : "Job: " + book.jobs.get(book.current) + "\n\n";
        return prefix + render(job, invoice, steps);
    }

    // Keep only a job-bound fingerprint in Android saved state, not the private invoice.
    static String reviewKey(String jobId, String report) {
        try {
            byte[] bytes = (jobId + "\0" + report).getBytes(StandardCharsets.UTF_8);
            return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }

    static String reviewedExport(Path root, String key, String[] steps) throws IOException {
        JobBook book = JobBook.read(root);
        Path directory = book.directory();
        JobTimer job = new JobStore(directory.resolve("offline-job.v2")).read();
        if (job.phase != JobTimer.Phase.COMPLETE) return null;
        InvoiceDraft saved = InvoiceDraft.read(directory.resolve("offline-invoice-draft.v1"), job);
        String report = review(book, job, saved, steps);
        return reviewKey(book.current, report).equals(key) ? report : null;
    }

    static String render(JobTimer job, InvoiceDraft invoice, String[] steps) {
        if (job.phase != JobTimer.Phase.COMPLETE || steps.length != Integer.bitCount(JobTimer.ALL_STEPS)) {
            throw new IllegalArgumentException("Complete the job before preparing a handoff");
        }
        if (invoice != null && invoice.recordedMs != job.recordedMs) {
            throw new IllegalArgumentException("Saved billing draft differs from the completed job");
        }
        StringBuilder text = new StringBuilder("INTA service handoff\n\nStatus: Completed locally\n");
        long seconds = job.recordedMs / 1000;
        long millis = job.recordedMs % 1000;
        String fraction = invoice != null && invoice.minutes < 0 && millis != 0
                ? String.format(Locale.ROOT, ".%03d", millis) : "";
        text.append(String.format(Locale.ROOT, "Recorded time: %02d:%02d:%02d%s%n%n",
                seconds / 3600, (seconds / 60) % 60, seconds % 60, fraction));
        if (job.interrupted) text.append("Unverified time from a previous clock was excluded.\n\n");
        text.append("Technician checklist\n");
        for (int i = 0; i < steps.length; i++) {
            text.append((job.steps & (1 << i)) == 0 ? "[ ] " : "[x] ").append(steps[i]).append('\n');
        }
        if (invoice != null) {
            text.append("\nSaved billing draft (USD)\n");
            text.append("Billing profile: ").append(invoice.profile == InvoiceDraft.Profile.BUSINESS
                    ? "Business" : "Residential").append('\n');
            text.append("Hourly rate: ").append(invoice.hourlyDollars()).append('\n');
            text.append(invoice.minutes < 0 ? "Billable time: Recorded time\n"
                    : "Billable minutes: " + invoice.minutes + "\n");
            text.append("Draft subtotal: ").append(invoice.subtotalDollars()).append('\n');
        }
        return text.toString();
    }
}
