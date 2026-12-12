package com.inta.mobile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

final class FieldGuidesTest {
    private static void expect(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    static List<String> list(String text) { return List.of(text.split("\u001f", -1)); }

    private static FieldGuides.Guide note(String id, String topic, String title, String symptom) {
        return new FieldGuides.Guide(id, topic, title, "2026-12-02", symptom, "Observe the device state.",
            List.of("Check the first indicator.", "Review the next condition."), "Repeat the original task.",
            "Stop if unverified.", List.of("https://example.com/review"));
    }

    public static void main(String[] args) throws Exception {
        FieldGuides.Guide printer=note("printer-router", "printer-repair", "Réglage after router restart", "Printer offline after router replacement.");
        FieldGuides.Guide network=note("network-authored", "network-dns", "Network on a printer VLAN", "Device is reachable.");
        FieldGuides library=new FieldGuides(List.of(network, printer));
        expect(library.find("REGLAGE", "").get(0).id.equals(printer.id), "accent and case lookup");
        expect(library.find("printer OFFLINE", "printer-repair").get(0).id.equals(printer.id), "symptom and category filter");
        expect(library.find("printer OFFLINE", "network-dns").isEmpty(), "honest filtered empty result");
        expect(library.find("different topic", "").isEmpty(), "unexpected outside fallback");
        expect(library.find("", "").size()==2 && library.topics().size()==3, "all local topics");
        String review=printer.document();
        expect(review.indexOf("Start here") < review.indexOf("1. Check") && review.indexOf("1. Check") < review.indexOf("2. Review"), "order changed");
        expect(printer.officialQueueReference()==null, "unreviewed field note must not launch a browser");
        expect(review.contains("Verify separately") && review.contains("When to stop or escalate") && review.contains("https://example.com/review"), "scope lost");
        try { new FieldGuides(List.of(printer, printer)); throw new AssertionError("duplicate field ID accepted"); }
        catch (IllegalArgumentException safe) { }
        if (args.length == 1) {
            List<FieldGuides.Guide> corpus = new ArrayList<>();
            for (String line : Files.readAllLines(Path.of(args[0]), StandardCharsets.UTF_8)) {
                String[] values = line.split("\t", -1);
                expect(values.length == 10, "wrong authoring witness");
                for (int i=0; i<values.length; i++) values[i]=new String(Base64.getDecoder().decode(values[i]), StandardCharsets.UTF_8);
                corpus.add(new FieldGuides.Guide(values[0], values[1], values[2], values[3],
                    values[4], values[5], list(values[6]), values[7], values[8], list(values[9])));
            }
            FieldGuides real = new FieldGuides(corpus);
            expect(real.guides.size()==95 && real.topics().size()==23, "actual corpus count or coverage");
            var found = real.find("printer offline router", "printer-repair");
            expect(!found.isEmpty()&&found.get(0).id.equals("printer-offline-after-router-change"),"wrong canonical route");
            expect(real.find("printer offline router", "network-dns").isEmpty(),"cross-topic disclosure");
            var queue = real.find("My print job is stuck in the print queue on Windows 11", "printer-repair");
            expect(queue.size()==1 && queue.get(0).id.equals("printer-stuck-job-blocks-the-queue"), "natural Windows queue lookup");
            String official = "https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows";
            expect(official.equals(queue.get(0).officialQueueReference()), "wrong reviewed reference");
            expect(real.guides.stream().filter(g -> g.officialQueueReference()!=null).count()==1, "unrelated link became actionable");
            expect(real.guides.stream().allMatch(g -> g.document().contains("Offline reference.") &&
                (g.officialQueueReference()==null ? g.document().contains("Sources (reference text only)") :
                g.document().contains("Microsoft reference (requires internet; read-only documentation)"))),
                "document safety/provenance missing");
            System.out.println("PASS exact bundled source mapped into 95 local references across 22 topics; printer symptom ranked its real published guide first, no wrong-topic fallback; all retained safe sections and provenance.");
        } else System.out.println("PASS field-guide model rank, Unicode normalization, topic isolation, no results and inert ordered reference text.");
    }
}
