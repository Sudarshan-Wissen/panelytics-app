package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.Round;

import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Implements the round-detection rule documented in PANELYTICS_CONTEXT.md
 * §5: matches R1/R2/R-1/R-2/Round 1/Round 2/1st|2nd Round/First|Second
 * Round/TechEd from the raw "Interview Set Name". TechEd is checked first,
 * then R2, then R1 — so an R2-titled TechEd round is never misread as R2.
 */
public final class RoundDetector {

    private static final Pattern TECHED = Pattern.compile("teched", Pattern.CASE_INSENSITIVE);
    private static final Pattern R2 = Pattern.compile(
            "r-?2\\b|round\\s*2\\b|2nd\\s*round|second\\s*round", Pattern.CASE_INSENSITIVE);
    private static final Pattern R1 = Pattern.compile(
            "r-?1\\b|round\\s*1\\b|1st\\s*round|first\\s*round", Pattern.CASE_INSENSITIVE);

    private RoundDetector() {
    }

    public static Optional<Round> detect(String rawInterviewSetName) {
        if (rawInterviewSetName == null || rawInterviewSetName.isBlank()) return Optional.empty();
        if (TECHED.matcher(rawInterviewSetName).find()) return Optional.of(Round.TECHED);
        if (R2.matcher(rawInterviewSetName).find()) return Optional.of(Round.R2);
        if (R1.matcher(rawInterviewSetName).find()) return Optional.of(Round.R1);
        return Optional.empty();
    }
}
