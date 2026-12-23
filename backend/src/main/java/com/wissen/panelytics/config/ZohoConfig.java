package com.wissen.panelytics.config;

import com.wissen.panelytics.ingestion.zoho.ZohoProperties;
import com.wissen.panelytics.ingestion.zoho.ZohoRecruitClient;
import com.wissen.panelytics.ingestion.zoho.ZohoTokenProvider;
import com.wissen.panelytics.ingestion.zoho.ZohoWebClientFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.Clock;

/**
 * Wires the Zoho Recruit client. Beans are created whether or not credentials are set, so the
 * app always starts; a Zoho TechEd lookup without credentials fails with a clear message.
 * The token provider is a singleton so its cached token is shared across uploads.
 * Also the wiring the API-mode ingestion job will use for TechEd once it exists.
 */
@Configuration
@EnableConfigurationProperties(ZohoProperties.class)
public class ZohoConfig {

    private static final Logger log = LoggerFactory.getLogger(ZohoConfig.class);

    @Bean
    @Qualifier("zoho")
    public WebClient zohoWebClient(WebClient.Builder builder, ZohoProperties properties) {
        // ZohoProperties#toString redacts the credentials.
        log.info("Zoho Recruit client configured: {}", properties);
        return ZohoWebClientFactory.create(builder, properties);
    }

    @Bean
    public ZohoTokenProvider zohoTokenProvider(@Qualifier("zoho") WebClient webClient, ZohoProperties properties) {
        return new ZohoTokenProvider(webClient, properties, Clock.systemUTC());
    }

    @Bean
    public ZohoRecruitClient zohoRecruitClient(@Qualifier("zoho") WebClient webClient, ZohoTokenProvider tokenProvider,
                                               ZohoProperties properties) {
        return new ZohoRecruitClient(webClient, tokenProvider, properties,
                duration -> Thread.sleep(duration.toMillis()));
    }
}
