package com.wissen.panelytics.domain;

import java.util.regex.Pattern;

/**
 * Implements the skill-extraction rule documented in PANELYTICS_CONTEXT.md
 * §4: strips the round marker from "Interview Set Name" — "R1 Java
 * Revamped" → "Java Revamped" — using the same round vocabulary
 * RoundDetector matches on, from either end of the string.
 */
public final class SkillExtractor {

    private static final Pattern ROUND_MARKER = Pattern.compile(
            "(?i)^\\s*(r-?[12]\\b|round\\s*[12]\\b|[12](?:st|nd)\\s*round|first\\s*round|second\\s*round|teched)\\s*[-:]?\\s*" +
            "|\\s*[-:]?\\s*(r-?[12]\\b|round\\s*[12]\\b|[12](?:st|nd)\\s*round|first\\s*round|second\\s*round|teched)\\s*$"
    );

    private SkillExtractor() {
    }

    public static String extract(String rawInterviewSetName) {
        if (rawInterviewSetName == null) return "";
        String stripped = ROUND_MARKER.matcher(rawInterviewSetName).replaceAll("").trim();
        return stripped.isEmpty() ? rawInterviewSetName.trim() : stripped;
    }
}
