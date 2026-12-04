package com.wissen.panelytics.config;

import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Parses PANELYTICS_USERS ({@code alice:$2a$12$...,bob:$2b$12$...}) into sign-in accounts.
 * A malformed entry fails startup rather than silently dropping an account; error messages
 * name the entry's position, never its hash.
 */
public final class ConfiguredUsers {

    // $2a$/$2b$/$2y$, two-digit cost, 53 chars of salt+hash — what BCryptPasswordEncoder accepts.
    private static final Pattern BCRYPT = Pattern.compile("\\$2[aby]\\$\\d{2}\\$[./A-Za-z0-9]{53}");

    private ConfiguredUsers() {
    }

    public static List<UserDetails> parse(String spec) {
        List<UserDetails> users = new ArrayList<>();
        if (spec == null || spec.isBlank()) {
            return users;
        }
        Set<String> seen = new HashSet<>();
        String[] entries = spec.split(",");
        for (int i = 0; i < entries.length; i++) {
            String entry = entries[i].trim();
            if (entry.isEmpty()) {
                continue;
            }
            int colon = entry.indexOf(':');
            if (colon <= 0) {
                throw new IllegalStateException("PANELYTICS_USERS entry " + (i + 1)
                        + " is not in username:bcrypt-hash form");
            }
            String username = entry.substring(0, colon).trim();
            String hash = entry.substring(colon + 1).trim();
            if (hash.startsWith("{bcrypt}")) {
                hash = hash.substring("{bcrypt}".length());
            }
            if (!BCRYPT.matcher(hash).matches()) {
                throw new IllegalStateException("PANELYTICS_USERS entry " + (i + 1)
                        + " does not carry a bcrypt hash (generate one with `hash-password`)");
            }
            if (!seen.add(username.toLowerCase(Locale.ROOT))) {
                throw new IllegalStateException("PANELYTICS_USERS lists user " + (i + 1) + " twice");
            }
            users.add(User.withUsername(username).password(hash).roles("USER").build());
        }
        return users;
    }
}
