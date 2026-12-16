package com.wissen.panelytics.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;
import java.util.List;

/**
 * Sign-in settings, bound from {@code panelytics.security.*}.
 *
 * <p>{@code users} is the PANELYTICS_USERS environment variable: comma-separated
 * {@code username:bcrypt-hash} pairs. Only hashes are ever configured, never passwords;
 * an empty value means nobody can sign in (there is deliberately no built-in default
 * account). This is the interim login until Azure AD / Entra ID SSO (Phase 5) replaces it.
 *
 * <p>{@link #toString()} is overridden so the hashes never reach a log line.
 */
@ConfigurationProperties(prefix = "panelytics.security")
public record PanelyticsSecurityProperties(
        String users,
        /* Consecutive failed sign-ins before an account is locked out. */
        @DefaultValue("5") int maxFailedLogins,
        @DefaultValue("15m") Duration lockoutDuration,
        /* Cross-origin frontends allowed to call /api with credentials; empty = same origin only. */
        List<String> corsAllowedOrigins
) {

    public List<String> corsAllowedOrigins() {
        return corsAllowedOrigins == null ? List.of()
                : corsAllowedOrigins.stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    @Override
    public String toString() {
        return "PanelyticsSecurityProperties[maxFailedLogins=" + maxFailedLogins + ", lockoutDuration="
                + lockoutDuration + ", corsAllowedOrigins=" + corsAllowedOrigins() + "]";
    }
}
