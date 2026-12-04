package com.wissen.panelytics.config;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Locks an account out after {@code maxFailures} consecutive failed sign-ins, for
 * {@code lockout}. Keyed by username (case-insensitive), in memory — matching the
 * single-instance deployment (see DEPLOYMENT.md). A successful sign-in clears the count.
 */
public class LoginAttemptLimiter {

    /** Unknown usernames are tracked too, so cap the map against username spraying. */
    private static final int MAX_TRACKED = 10_000;

    private record Attempts(int failures, Instant lockedUntil) {
    }

    private final int maxFailures;
    private final Duration lockout;
    private final Clock clock;
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    public LoginAttemptLimiter(int maxFailures, Duration lockout, Clock clock) {
        if (maxFailures < 1) {
            throw new IllegalArgumentException("maxFailedLogins must be at least 1");
        }
        this.maxFailures = maxFailures;
        this.lockout = lockout;
        this.clock = clock;
    }

    public boolean isLocked(String username) {
        Attempts a = attempts.get(key(username));
        return a != null && a.lockedUntil() != null && clock.instant().isBefore(a.lockedUntil());
    }

    /** Returns true when this failure locked the account. */
    public boolean recordFailure(String username) {
        if (attempts.size() >= MAX_TRACKED) {
            Instant now = clock.instant();
            attempts.values().removeIf(a -> a.lockedUntil() == null || !now.isBefore(a.lockedUntil()));
        }
        Attempts updated = attempts.compute(key(username), (k, a) -> {
            int failures = (a == null || isExpired(a)) ? 1 : a.failures() + 1;
            Instant lockedUntil = failures >= maxFailures ? clock.instant().plus(lockout) : null;
            return new Attempts(failures, lockedUntil);
        });
        return updated.failures() == maxFailures;
    }

    public void recordSuccess(String username) {
        attempts.remove(key(username));
    }

    public Duration lockoutDuration() {
        return lockout;
    }

    private boolean isExpired(Attempts a) {
        return a.lockedUntil() != null && !clock.instant().isBefore(a.lockedUntil());
    }

    private static String key(String username) {
        return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
    }
}
