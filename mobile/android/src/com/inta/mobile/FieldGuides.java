package com.inta.mobile;

import java.net.URI;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Offline search and inert display for the bundled, reviewed field-note corpus. */
final class FieldGuides {
    static final String ALL = "";
    static final int MAX_GUIDES = 128;
    private static final String QUEUE_GUIDE_ID = "printer-stuck-job-blocks-the-queue";
    private static final String QUEUE_REFERENCE = "https://support.microsoft.com/en-us/windows/hardware/printer/fix-print-job-stuck-in-queue-errors-in-windows";
    private static final Set<String> SEARCH_FILLER = Collections.unmodifiableSet(new HashSet<>(Arrays.asList("a", "an", "my", "is", "are", "in", "on", "the", "to", "for", "of")));
    private static final Pattern ID = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern MARKS = Pattern.compile("\\p{M}+");

    static final class Guide {
        final String id, topic, title, reviewed;
        private final String symptom, start, verify, stop;
        private final List<String> steps, sources;
        final String titleSearch, scopeSearch, fullSearch;

        Guide(String id, String topic, String title, String reviewed, String symptom, String start,
              List<String> steps, String verify, String stop, List<String> sources) {
            this.id = identifier(id);
            this.topic = identifier(topic);
            this.title = text(title, 240);
            this.reviewed = LocalDate.parse(reviewed).toString();
            this.symptom = text(symptom, 1600);
            this.start = text(start, 1600);
            this.steps = boundedList(steps, 16);
            this.verify = text(verify, 1600);
            this.stop = text(stop, 1600);
            this.sources = boundedList(sources, 24);
            for (String source : this.sources) {
                URI uri = URI.create(source);
                if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null)
                    throw new IllegalArgumentException("Field-note source is not a publisher HTTPS address.");
            }
            titleSearch = normalize(this.title);
            scopeSearch = normalize(this.symptom + " " + this.topic);
            fullSearch = titleSearch + " " + scopeSearch + " " + normalize(this.id + " " + this.start);
        }

        String officialQueueReference() {
            return QUEUE_GUIDE_ID.equals(id) && sources.contains(QUEUE_REFERENCE) ? QUEUE_REFERENCE : null;
        }

        String document() {
            StringBuilder text = new StringBuilder("INTA field note • Reviewed ").append(reviewed)
                    .append("\n\nWhen it applies\n").append(symptom).append("\n\nStart here\n").append(start)
                    .append("\n\nSteps to review\n");
            for (int i = 0; i < steps.size(); i++) text.append(i + 1).append(". ").append(steps.get(i)).append('\n');
            text.append("\nVerify separately\n").append(verify).append("\n\nWhen to stop or escalate\n").append(stop)
                    .append(officialQueueReference() == null ? "\n\nSources (reference text only)\n" :
                            "\n\nMicrosoft reference (requires internet; read-only documentation)\n");
            for (String source : sources) text.append(source).append('\n');
            text.append("\nOffline reference. No checks or commands run from this guide.");
            return text.toString();
        }
    }

    final List<Guide> guides;
    private final Map<String, String> topics;

    FieldGuides(List<Guide> input) {
        if (input.isEmpty() || input.size() > MAX_GUIDES) throw new IllegalArgumentException("Unsupported field guide count.");
        Set<String> ids = new HashSet<>();
        Map<String, String> labels = new LinkedHashMap<>();
        for (Guide guide : input) {
            if (!ids.add(guide.id)) throw new IllegalArgumentException("Duplicate field guide ID.");
            labels.put(guide.topic, topicLabel(guide.topic));
        }
        guides = Collections.unmodifiableList(new ArrayList<>(input));
        topics = Collections.unmodifiableMap(labels);
    }

    List<String> topics() {
        List<String> ordered = new ArrayList<>(topics.keySet());
        ordered.sort((a,b) -> topics.get(a).compareToIgnoreCase(topics.get(b)));
        ordered.add(0, ALL);
        return ordered;
    }

    List<Guide> find(String query, String topic) {
        if (!ALL.equals(topic) && !topics.containsKey(topic)) return Collections.emptyList();
        String term = normalize(query.length() > 80 ? query.substring(0, 80) : query);
        List<Guide> results = new ArrayList<>();
        if (term.isEmpty()) {
            for (Guide guide : guides) if (ALL.equals(topic) || guide.topic.equals(topic)) results.add(guide);
            return results;
        }
        // Keep meaningful terms such as the platform and queue. Ignore only
        // small grammatical words when a phrase also contains a real search term.
        String[] words = term.split(" ");
        String[] useful = java.util.Arrays.stream(words).filter(s -> !SEARCH_FILLER.contains(s)).toArray(String[]::new);
        String[] matchWords = useful.length == 0 ? words : useful;
        for (Guide guide : guides) {
            if (!ALL.equals(topic) && !guide.topic.equals(topic)) continue;
            boolean matches = true;
            for (String word : matchWords) if (!guide.fullSearch.contains(word)) { matches = false; break; }
            if (matches) results.add(guide);
        }
        results.sort((a,b) -> Integer.compare(score(b, term, matchWords), score(a, term, matchWords)));
        return results;
    }

    private static int score(Guide guide, String term, String[] words) {
        int score = guide.titleSearch.contains(term) ? 200 : guide.scopeSearch.contains(term) ? 80 : 0;
        for (String word : words) score += guide.titleSearch.contains(word) ? 8 : guide.scopeSearch.contains(word) ? 3 : 1;
        return score;
    }

    static String topicLabel(String id) {
        if (ALL.equals(id)) return "All topics";
        switch (id) {
            case "ad-trust": return "Active Directory trust";
            case "ai-triage": return "AI-assisted triage";
            case "boot-usb": return "Bootable USB";
            case "hardware-bsod": return "Hardware and blue screens";
            case "network-dns": return "Network and DNS";
            case "outlook-email": return "Outlook and email";
            case "slow-pc": return "Slow PC";
            default:
                String words = id.replace('-', ' ');
                return Character.toUpperCase(words.charAt(0)) + words.substring(1);
        }
    }

    private static String normalize(String value) {
        String decomposed = Normalizer.normalize(value, Normalizer.Form.NFD);
        String ascii = MARKS.matcher(decomposed).replaceAll("").toLowerCase(Locale.ROOT);
        return NON_WORD.matcher(ascii).replaceAll(" ").trim();
    }

    private static String identifier(String value) {
        if (value.length() > 72 || !ID.matcher(value).matches()) throw new IllegalArgumentException("Invalid field guide identifier.");
        return value;
    }

    private static String text(String value, int limit) {
        if (value.trim().isEmpty() || value.length() > limit) throw new IllegalArgumentException("Invalid field guide content.");
        return value;
    }

    private static List<String> boundedList(List<String> values, int limit) {
        if (values.isEmpty() || values.size() > limit) throw new IllegalArgumentException("Invalid field guide list.");
        List<String> result = new ArrayList<>();
        for (String item : values) result.add(text(item, 1600));
        return Collections.unmodifiableList(result);
    }
}
