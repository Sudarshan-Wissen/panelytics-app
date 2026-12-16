package com.wissen.panelytics.config;

import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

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

    // The dev profile's fallback admin password (application-dev.yml); public, so never deployable.
    static final String DEV_ADMIN_PASSWORD = "admin@panelytics";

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

    /**
     * Startup check for every profile except dev: there must be at least one account, and none
     * may use the dev-only admin password, which is published in application-dev.yml and the
     * README. Checks the password rather than the exact hash so a re-hashed copy is caught too.
     */
    public static void requireDeployable(List<UserDetails> users) {
        if (users.isEmpty()) {
            throw new IllegalStateException("PANELYTICS_USERS is empty, so nobody could sign in. Set at least one"
                    + " account (see DEPLOYMENT.md), or run locally with the dev profile");
        }
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        for (int i = 0; i < users.size(); i++) {
            if (encoder.matches(DEV_ADMIN_PASSWORD, users.get(i).getPassword())) {
                throw new IllegalStateException("PANELYTICS_USERS account " + (i + 1)
                        + " uses the dev-only admin password; generate a new one with `hash-password`");
            }
        }
    }
}
