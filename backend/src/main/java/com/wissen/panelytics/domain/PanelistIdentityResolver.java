package com.wissen.panelytics.domain;

import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * Splits the raw panelist value (today always the "Interviewer" column from
 * the Excel upload — see ExcelUploadAdapter — which is always an email, e.g.
 * "rahul.mishra@wissen.com") into a display name and an email, for the API
 * to expose as two fields instead of one.
 *
 * <p>There is no separate panelist-name column in the source data today, so
 * {@code name} is always derived from the email's local part — "rahul.mishra"
 * -> "Rahul Mishra" — splitting on '.', '_', or '-', stripping digits (a
 * disambiguating suffix on a duplicate mailbox, e.g. "abhishek.kumar3" ->
 * "Abhishek Kumar", not "Abhishek Kumar3"), and title-casing each piece. If
 * the raw value doesn't look like an email at all (no '@' — e.g. the
 * "Unassigned TechEd panelist" placeholder), it's treated as an already-plain
 * name with no email, rather than forced through derivation.
 */
public final class PanelistIdentityResolver {

    public record Identity(String name, String email) {
    }

    private static final Identity EMPTY = new Identity(null, null);

    private PanelistIdentityResolver() {
    }

    public static Identity resolve(String rawPanelist) {
        if (rawPanelist == null || rawPanelist.isBlank()) return EMPTY;
        String trimmed = rawPanelist.trim();

        int at = trimmed.indexOf('@');
        if (at <= 0) {
            // Not email-shaped — nothing to derive from, treat as a plain name already.
            return new Identity(trimmed, null);
        }

        String localPart = trimmed.substring(0, at);
        String derivedName = Arrays.stream(localPart.split("[._-]+"))
                .map(part -> part.replaceAll("[0-9]+", ""))
                .filter(part -> !part.isBlank())
                .map(PanelistIdentityResolver::titleCase)
                .collect(Collectors.joining(" "));

        return new Identity(derivedName.isBlank() ? trimmed : derivedName, trimmed);
    }

    private static String titleCase(String part) {
        String lower = part.toLowerCase(Locale.ROOT);
        return Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
    }
}
