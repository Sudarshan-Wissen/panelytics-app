package com.wissen.panelytics.ingestion.zoho;

import io.netty.channel.ChannelOption;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;

/**
 * The one place the Zoho {@link WebClient} is configured — used by ZohoConfig and by the
 * tests, so tests exercise the real timeout settings.
 */
public final class ZohoWebClientFactory {

    /** A search page is ~200 small records; this is far above that, but bounds a runaway body. */
    private static final int MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

    private ZohoWebClientFactory() {
    }

    public static WebClient create(WebClient.Builder builder, ZohoProperties properties) {
        HttpClient httpClient = HttpClient.create()
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, Math.toIntExact(properties.connectTimeout().toMillis()))
                .responseTimeout(properties.readTimeout());
        return builder
                .clientConnector(new ReactorClientHttpConnector(httpClient))
                .codecs(codecs -> codecs.defaultCodecs().maxInMemorySize(MAX_RESPONSE_BYTES))
                .build();
    }
}
