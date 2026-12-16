package com.wissen.panelytics.config;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoginAttemptLimiterTest {

    private static final Instant T0 = Instant.parse("2026-11-15T09:00:00Z");

    private static final class MutableClock extends Clock {
        Instant now = T0;

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @Test
    void locksAfterMaxFailuresAndUnlocksAfterTheLockout() {
        MutableClock clock = new MutableClock();
        LoginAttemptLimiter limiter = new LoginAttemptLimiter(3, Duration.ofMinutes(15), clock);

        assertFalse(limiter.recordFailure("alice"));
        assertFalse(limiter.recordFailure("alice"));
        assertFalse(limiter.isLocked("alice"));
        assertTrue(limiter.recordFailure("alice"));
        assertTrue(limiter.isLocked("ALICE"), "usernames are case-insensitive");

        clock.now = T0.plus(Duration.ofMinutes(15));
        assertFalse(limiter.isLocked("alice"));
        // The count starts over after a lockout ends.
        assertFalse(limiter.recordFailure("alice"));
    }

    @Test
    void successClearsTheCount() {
        LoginAttemptLimiter limiter = new LoginAttemptLimiter(2, Duration.ofMinutes(15), new MutableClock());
        limiter.recordFailure("bob");
        limiter.recordSuccess("bob");
        assertFalse(limiter.recordFailure("bob"));
        assertFalse(limiter.isLocked("bob"));
    }

    @Test
    void accountsAreTrackedSeparately() {
        LoginAttemptLimiter limiter = new LoginAttemptLimiter(1, Duration.ofMinutes(15), new MutableClock());
        limiter.recordFailure("carol");
        assertTrue(limiter.isLocked("carol"));
        assertFalse(limiter.isLocked("dave"));
    }
}
