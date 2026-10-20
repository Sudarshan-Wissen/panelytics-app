package com.wissen.panelytics.ingestion.zoho;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.wissen.panelytics.ingestion.IngestionException;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.http.HttpHeaders;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientException;

import java.io.IOException;
import java.util.regex.Pattern;

/**
 * Shared plumbing for {@link ZohoTokenProvider} and {@link ZohoRecruitClient}: one blocking
 * WebClient exchange that buffers the response (so status handling stays in plain code that
 * can throw IngestionException), plus JSON helpers. Messages built here only ever carry
 * Zoho's short error code — never a response body, URL, credential or token.
 */
final class ZohoHttp {

    static final ObjectMapper JSON = new ObjectMapper();

    private static final byte[] EMPTY = new byte[0];
    private static final Pattern SAFE_ERROR_CODE = Pattern.compile("[A-Za-z0-9_ .-]{1,64}");

    private ZohoHttp() {
    }

    record Response(int status, byte[] body, String retryAfter) {

        boolean isSuccess() {
            return status >= 200 && status < 300;
        }

        boolean hasBody() {
            return body != null && body.length > 0;
        }
    }

    /**
     * Sends {@code request} and waits for the whole response. Ingestion runs on a servlet
     * thread, never on a Netty event loop, so blocking here is safe.
     *
     * @param what names the call in error messages, e.g. "Zoho token request"
     */
    static Response exchange(WebClient.RequestHeadersSpec<?> request, String what) throws IngestionException {
        Response response;
        try {
            response = request.exchangeToMono(res -> res.bodyToMono(byte[].class)
                            .defaultIfEmpty(EMPTY)
                            .map(body -> new Response(res.statusCode().value(), body,
                                    res.headers().asHttpHeaders().getFirst(HttpHeaders.RETRY_AFTER))))
                    .block();
        } catch (DataBufferLimitException e) {
            throw new IngestionException(what + " failed: response too large", e);
        } catch (WebClientException e) {
            // Not e.getMessage(): WebClient puts the request URL — candidate emails — in it.
            throw new IngestionException(what + " failed: server unreachable or timed out", e);
        }
        if (response == null) {
            throw new IngestionException(what + " failed: no response");
        }
        return response;
    }

    /** Parses a JSON body, failing as malformed rather than leaking the parser's message. */
    static JsonNode parse(byte[] body, String what) throws IngestionException {
        try {
            JsonNode node = JSON.readTree(body);
            if (node == null || !node.isObject()) {
                throw new IngestionException("Malformed " + what + ": expected a JSON object");
            }
            return node;
        } catch (IOException e) {
            throw new IngestionException("Malformed " + what + ": not valid JSON", e);
        }
    }

    /** A field's text, or null if it is absent, JSON null, blank, or not a scalar. */
    static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        if (v == null || v.isNull() || !v.isValueNode()) return null;
        String s = v.asText();
        return s.isBlank() ? null : s;
    }

    /**
     * Zoho's own error code from an error body (" (INVALID_TOKEN)"), or "" if there is
     * none or it doesn't look like a plain code.
     */
    static String errorCodeSuffix(byte[] body) {
        if (body == null || body.length == 0) return "";
        try {
            JsonNode node = JSON.readTree(body);
            if (node == null || !node.isObject()) return "";
            String code = text(node, "code");
            if (code == null) code = text(node, "error");
            return code != null && SAFE_ERROR_CODE.matcher(code).matches() ? " (" + code + ")" : "";
        } catch (IOException e) {
            return "";
        }
    }
}
