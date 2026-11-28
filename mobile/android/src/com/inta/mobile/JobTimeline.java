package com.inta.mobile;

import java.io.DataInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Technician-entered notes only. No connection or measured progress is implied. */
final class JobTimeline {
    static final String CONNECTION = "Offline · No live connection to the PC";
    static final String EMPTY = "No PC status recorded for this job.";
    static final String FILE = "offline-timeline.v1";
    static final int LIMIT = 16;
    private static final int MAGIC = 0x49544c01;
    private static final long LAST_TIMESTAMP = 253402300799999L;
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss 'UTC'", Locale.ROOT)
            .withZone(ZoneOffset.UTC);

    enum Status {
        WAITING(1, "Waiting for the PC"),
        REBOOT_EXPECTED(2, "Reboot expected · not confirmed"),
        PROGRESS_UNKNOWN(3, "Progress unknown · no percentage available"),
        AVAILABLE_IN_PERSON(4, "PC available in person");

        final int code;
        final String label;
        Status(int code, String label) { this.code = code; this.label = label; }
        static Status fromCode(int code) throws IOException {
            for (Status value : values()) if (value.code == code) return value;
            throw new IOException("Unknown local status");
        }
    }

    static final class Entry {
        final Status status;
        final long recordedAt;
        Entry(Status status, long recordedAt) {
            this.status = status;
            this.recordedAt = recordedAt;
        }
        String time() { return TIME.format(Instant.ofEpochMilli(recordedAt)); }
    }

    final List<Entry> newestFirst;
    private JobTimeline(List<Entry> entries) { newestFirst = Collections.unmodifiableList(entries); }

    String summary() {
        return newestFirst.isEmpty() ? EMPTY : "Last recorded on this phone: " + newestFirst.get(0).status.label;
    }

    static JobTimeline read(Path file) throws IOException {
        DataInputStream stream;
        try { stream = new DataInputStream(Files.newInputStream(file)); }
        catch (NoSuchFileException missing) { return new JobTimeline(new ArrayList<>()); }
        try (DataInputStream in = stream) {
            if (in.readInt() != MAGIC) throw new IOException("Unsupported local timeline");
            int count = in.readUnsignedByte();
            if (count < 1 || count > LIMIT) throw new IOException("Invalid timeline size");
            List<Entry> entries = new ArrayList<>(count);
            for (int index = 0; index < count; index++) {
                Status status = Status.fromCode(in.readUnsignedByte());
                long recordedAt = in.readLong();
                if (recordedAt < 1 || recordedAt > LAST_TIMESTAMP) throw new IOException("Invalid phone time");
                entries.add(new Entry(status, recordedAt));
            }
            if (in.read() != -1) throw new IOException("Unexpected timeline data");
            return new JobTimeline(entries);
        }
    }

    static JobTimeline append(Path file, Status status, long recordedAt) throws IOException {
        if (status == null || recordedAt < 1 || recordedAt > LAST_TIMESTAMP) throw new IOException("Invalid status or phone time");
        // Retain recorded order even if the phone's wall clock has moved.
        List<Entry> entries = new ArrayList<>(LIMIT);
        entries.add(new Entry(status, recordedAt));
        List<Entry> previous = read(file).newestFirst;
        entries.addAll(previous.subList(0, Math.min(previous.size(), LIMIT - 1)));
        JobStore.publish(file, out -> {
            out.writeInt(MAGIC);
            out.writeByte(entries.size());
            for (Entry entry : entries) {
                out.writeByte(entry.status.code);
                out.writeLong(entry.recordedAt);
            }
        });
        return new JobTimeline(entries);
    }
}
