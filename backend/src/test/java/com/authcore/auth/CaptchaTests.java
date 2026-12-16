package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import com.authcore.auth.support.IntegrationTest;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * The CAPTCHA on the registration form (Cloudflare Turnstile), against a stand-in for
 * Cloudflare's siteverify endpoint: the token says what it answers. With the CAPTCHA off
 * (every other test class), registering needs no token.
 */
class CaptchaTests extends IntegrationTest {
    private static final String SECRET = "test-secret-key";
    private static final String SITE_KEY = "test-site-key";
    /** The form of the last check Cloudflare was asked for. */
    private static final AtomicReference<Map<String, String>> LAST_CHECK = new AtomicReference<>();
    private static final HttpServer CLOUDFLARE = cloudflare();

    @DynamicPropertySource
    static void captchaProperties(DynamicPropertyRegistry registry) {
        registry.add("auth.captcha.site-key", () -> SITE_KEY);
        registry.add("auth.captcha.secret-key", () -> SECRET);
        registry.add("auth.captcha.verify-url",
                () -> "http://localhost:" + CLOUDFLARE.getAddress().getPort() + "/siteverify");
        registry.add("auth.captcha.timeout", () -> "1s");
    }

    @Test
    void aGenuineTokenRegisters() throws Exception {
        String email = uniqueEmail();

        registerWith(email, "genuine").andExpect(status().isOk());

        assertThat(user(email).isEnabled()).isFalse();
        verificationToken(email);
    }

    @Test
    void cloudflareIsAskedWithTheSecretTheTokenAndTheVisitorsAddress() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(body(uniqueEmail(), "\"genuine\"")).with(from("203.0.113.7")))
                .andExpect(status().isOk());

        assertThat(LAST_CHECK.get()).containsEntry("secret", SECRET).containsEntry("response", "genuine")
                .containsEntry("remoteip", "203.0.113.7");
    }

    @Test
    void noTokenIsRefusedAndMakesNoAccount() throws Exception {
        String email = uniqueEmail();

        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(body(email, "null")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CAPTCHA_FAILED"));
        registerWith(email, "").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAPTCHA_FAILED"));

        assertThat(userRepository.findByEmail(email)).isEmpty();
    }

    @Test
    void aFakeOrUsedTokenIsRefused() throws Exception {
        String email = uniqueEmail();

        registerWith(email, "fake").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAPTCHA_FAILED"));
        registerWith(email, "used").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAPTCHA_FAILED"));

        assertThat(userRepository.findByEmail(email)).isEmpty();
    }

    @Test
    void anOverlongTokenIsInvalidInput() throws Exception {
        registerWith(uniqueEmail(), "x".repeat(2049)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    /** Refused, not let through: otherwise bots get in whenever the check is down. */
    @Test
    void whenCloudflareCantBeAskedRegisteringWaits() throws Exception {
        for (String token : new String[] { "server-error", "slow", "garbage" }) {
            String email = uniqueEmail();

            registerWith(email, token).andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.code").value("CAPTCHA_UNAVAILABLE"))
                    .andExpect(header().string("Retry-After", "30"));

            assertThat(userRepository.findByEmail(email)).as(token).isEmpty();
        }
    }

    /** A wrong CAPTCHA_SECRET_KEY is our mistake, not the visitor's. */
    @Test
    void aWrongSecretKeyIsUnavailableNotFailed() throws Exception {
        registerWith(uniqueEmail(), "secret-refused").andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("CAPTCHA_UNAVAILABLE"));
    }

    @Test
    void theWebAppIsGivenTheSiteKeyButNeverTheSecret() throws Exception {
        String settings = mvc.perform(get("/api/v1/auth/settings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.captcha.provider").value("turnstile"))
                .andExpect(jsonPath("$.captcha.siteKey").value(SITE_KEY))
                .andExpect(header().string("Cache-Control", "max-age=300, public"))
                .andReturn().getResponse().getContentAsString();

        assertThat(settings).doesNotContain(SECRET);
    }

    // ---- helpers ---------------------------------------------------------------------

    private ResultActions registerWith(String email, String token) throws Exception {
        return mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(body(email, "\"" + token + "\"")));
    }

    private static String body(String email, String token) {
        return """
                {"firstName": "jane", "email": "%s", "password": "%s", "captchaToken": %s}
                """.formatted(email, PASSWORD, token);
    }

    /** Answers like Cloudflare's siteverify, by the token. */
    private static HttpServer cloudflare() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            server.createContext("/siteverify", CaptchaTests::answer);
            server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void answer(HttpExchange exchange) throws IOException {
        Map<String, String> form = Arrays.stream(new String(exchange.getRequestBody().readAllBytes(),
                StandardCharsets.UTF_8).split("&"))
                .map(pair -> pair.split("=", 2))
                .collect(Collectors.toMap(pair -> URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
                        pair -> pair.length > 1 ? URLDecoder.decode(pair[1], StandardCharsets.UTF_8) : ""));
        LAST_CHECK.set(form);
        int status = 200;
        String body;
        if (!SECRET.equals(form.get("secret")))
            body = "{\"success\": false, \"error-codes\": [\"invalid-input-secret\"]}";
        else
            switch (form.get("response")) {
                case "genuine" -> body = "{\"success\": true, \"hostname\": \"app.authcore.test\", \"action\": \"\"}";
                case "used" -> body = "{\"success\": false, \"error-codes\": [\"timeout-or-duplicate\"]}";
                case "secret-refused" -> body = "{\"success\": false, \"error-codes\": [\"invalid-input-secret\"]}";
                case "server-error" -> {
                    status = 500;
                    body = "oops";
                }
                case "garbage" -> body = "<html>not json</html>";
                case "slow" -> {
                    try {
                        Thread.sleep(2500);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                    body = "{\"success\": true}";
                }
                default -> body = "{\"success\": false, \"error-codes\": [\"invalid-input-response\"]}";
            }
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", status == 200 && body.startsWith("{")
                ? "application/json" : "text/html");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
