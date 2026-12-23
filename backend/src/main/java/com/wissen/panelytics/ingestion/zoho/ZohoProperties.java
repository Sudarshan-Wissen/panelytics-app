package com.wissen.panelytics.ingestion.zoho;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.time.Duration;

/**
 * Zoho Recruit connection settings, bound from {@code panelytics.zoho.*}. The three
 * credentials come from the ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET / ZOHO_REFRESH_TOKEN
 * environment variables (see application.yml) — never commit them, per the architecture
 * plan §8. When any is blank the app still starts; only a Zoho TechEd lookup fails. Setting
 * them is all API mode needs from configuration for TechEd.
 *
 * <p>{@link #toString()} is overridden so the credentials can never end up in a log line
 * or error message through an accidental string conversion.
 */
@ConfigurationProperties(prefix = "panelytics.zoho")
public record ZohoProperties(
        String clientId,
        String clientSecret,
        String refreshToken,
        @DefaultValue("https://accounts.zoho.in") String accountsBaseUrl,
        @DefaultValue("https://recruit.zoho.in") String recruitBaseUrl,
        @DefaultValue("10s") Duration connectTimeout,
        @DefaultValue("30s") Duration readTimeout,
        /* Zoho's per_page maximum is 200. */
        @DefaultValue("200") int pageSize,
        /* How many emails go into one "Email:in:a,b,c" criteria. */
        @DefaultValue("50") int emailBatchSize,
        /* HTTP 429 retries per request before the run fails. */
        @DefaultValue("2") int maxRateLimitRetries,
        /* A cached access token is refreshed this long before its expires_in runs out. */
        @DefaultValue("60s") Duration tokenRefreshSkew
) {

    public boolean hasCredentials() {
        return notBlank(clientId) && notBlank(clientSecret) && notBlank(refreshToken);
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    @Override
    public String toString() {
        return "ZohoProperties[accountsBaseUrl=" + accountsBaseUrl + ", recruitBaseUrl=" + recruitBaseUrl
                + ", credentialsConfigured=" + hasCredentials() + "]";
    }
}
