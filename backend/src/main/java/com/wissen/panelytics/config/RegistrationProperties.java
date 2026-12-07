package com.wissen.panelytics.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.util.Locale;

/**
 * Self-service registration, bound from {@code panelytics.registration.*}. Off by default;
 * the login page shows "Create an account" only when {@code enabled} is true
 * (GET /api/auth/config). Only emails on {@code allowedEmailDomain} may register.
 */
@ConfigurationProperties(prefix = "panelytics.registration")
public record RegistrationProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("wissen.com") String allowedEmailDomain,
        @DefaultValue("12") int minPasswordLength
) {

    public String allowedEmailDomain() {
        return allowedEmailDomain == null ? "" : allowedEmailDomain.trim().toLowerCase(Locale.ROOT);
    }
}
