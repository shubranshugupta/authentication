package com.authcore.auth.support;

import static org.junit.jupiter.api.Assertions.fail;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.authcore.auth.notification.PayloadCipher;
import com.authcore.auth.security.SigningKeys;
import com.authcore.auth.security.SigningKeys.SigningKey;
import com.authcore.auth.token.TokenPurpose;
import com.authcore.auth.user.User;
import com.authcore.auth.user.UserRepository;
import com.jayway.jsonpath.JsonPath;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtBuilder;
import io.jsonwebtoken.Jwts;
import jakarta.servlet.http.Cookie;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Base class for the integration tests: the whole application against a real database
 * (MySQL, or PostgreSQL with -DDB_TYPE=postgresql), Redis and RabbitMQ (Testcontainers),
 * called over HTTP through MockMvc.
 *
 * <p>Every subclass shares one Spring context, so the containers start once per run. Emails
 * go to the outbox, as in production, and are never sent: tests read links and codes from
 * them ({@link #sentEmails}), like a user would; the database only has hashes of them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
public abstract class IntegrationTest {
    protected static final String PASSWORD = "Str0ng-Passw0rd!";

    private static final long EMAIL_WAIT_MILLIS = 10_000;

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected JdbcTemplate jdbc;

    /** Decrypts the outbox's emails. */
    @Autowired
    private PayloadCipher payloadCipher;

    @Autowired
    private TemplateEngine templateEngine;

    @Autowired
    private JsonMapper json;

    @Autowired
    protected SigningKeys signingKeys;
    /** The notification service adds it to every email (APP_NAME); so do the emails here. */
    @Value("${auth.app-name}")
    private String appName;

    // ---- users ---------------------------------------------------------------------

    protected static String uniqueEmail() {
        return "user-" + UUID.randomUUID() + "@example.com";
    }

    protected User user(String email) {
        return userRepository.findByEmail(email).orElseThrow();
    }

    /** Registers a user, confirms the email, and returns an access token. */
    protected String registerVerifiedUserAndLogin(String email) throws Exception {
        register(email, PASSWORD).andExpect(status().isOk());
        verifyEmail(verificationToken(email)).andExpect(status().isOk());
        return accessToken(email, PASSWORD);
    }

    // ---- endpoints -----------------------------------------------------------------

    protected ResultActions postJson(String path, String body) throws Exception {
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    protected ResultActions register(String email, String password) throws Exception {
        return postJson("/api/v1/auth/register", """
                {"firstName": "jane", "lastName": "doe", "email": "%s", "password": "%s"}
                """.formatted(email, password));
    }

    protected ResultActions resendVerification(String email) throws Exception {
        return postJson("/api/v1/auth/email-verification", """
                {"email": "%s"}
                """.formatted(email));
    }

    protected ResultActions verifyEmail(String token) throws Exception {
        return postJson("/api/v1/auth/email-verification/confirm", """
                {"token": "%s"}
                """.formatted(token));
    }

    protected ResultActions requestPasswordReset(String email) throws Exception {
        return postJson("/api/v1/auth/password-reset", """
                {"email": "%s"}
                """.formatted(email));
    }

    protected ResultActions confirmPasswordReset(String email, String otp, String newPassword) throws Exception {
        return postJson("/api/v1/auth/password-reset/confirm", """
                {"email": "%s", "otp": "%s", "password": "%s"}
                """.formatted(email, otp, newPassword));
    }

    protected ResultActions login(String email, String password) throws Exception {
        return postJson("/api/v1/auth/login", """
                {"email": "%s", "password": "%s"}
                """.formatted(email, password));
    }

    protected ResultActions refresh(Cookie refreshCookie) throws Exception {
        return mvc.perform(post("/api/v1/auth/refresh").cookie(refreshCookie));
    }

    /** Refreshes and returns the new cookie. */
    protected Cookie nextCookie(Cookie refreshCookie) throws Exception {
        Cookie next = refresh(refreshCookie).andExpect(status().isOk()).andReturn().getResponse().getCookie("refreshToken");
        if (next == null)
            fail("refresh did not set a refreshToken cookie");
        return next;
    }

    protected ResultActions logout(Cookie refreshCookie) throws Exception {
        return mvc.perform(post("/api/v1/auth/logout").cookie(refreshCookie));
    }

    protected String accessToken(String email, String password) throws Exception {
        return accessToken(login(email, password));
    }

    /** The access token in the answer to a login or refresh. */
    protected static String accessToken(ResultActions answer) throws Exception {
        return JsonPath.read(answer.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.accessToken");
    }

    protected Cookie refreshCookie(String email, String password) throws Exception {
        return refreshCookie(login(email, password));
    }

    protected static Cookie refreshCookie(ResultActions login) throws Exception {
        Cookie cookie = login.andExpect(status().isOk()).andReturn().getResponse().getCookie("refreshToken");
        if (cookie == null)
            fail("login did not set a refreshToken cookie");
        return cookie;
    }

    protected ResultActions getProfile(String accessToken) throws Exception {
        return mvc.perform(as(accessToken, get("/api/v1/users/me")));
    }

    protected ResultActions updateProfile(String accessToken, String body) throws Exception {
        return mvc.perform(as(accessToken, patch("/api/v1/users/me")).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    protected ResultActions listSessions(String accessToken) throws Exception {
        return mvc.perform(as(accessToken, get("/api/v1/users/me/sessions")));
    }

    protected ResultActions requestAccountDeletion(String accessToken) throws Exception {
        return mvc.perform(as(accessToken, post("/api/v1/users/me/deletion")));
    }

    protected ResultActions confirmAccountDeletion(String accessToken, String otp, String password) throws Exception {
        return mvc.perform(as(accessToken, post("/api/v1/users/me/deletion/confirm"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"otp": "%s", "password": "%s"}
                        """.formatted(otp, password)));
    }

    /** The request comes from this address (by default every request has its own). */
    protected static RequestPostProcessor from(String ip) {
        return request -> {
            request.setRemoteAddr(ip);
            return request;
        };
    }

    protected static MockHttpServletRequestBuilder as(String accessToken, MockHttpServletRequestBuilder request) {
        return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken);
    }

    // ---- tokens --------------------------------------------------------------------

    /** Signs the token like this server: with its current key, named in the header. */
    protected JwtBuilder signedByServer(JwtBuilder token) {
        SigningKey key = signingKeys.current();
        return token.header().keyId(key.id()).and().signWith(key.privateKey(), Jwts.SIG.RS256);
    }

    /** What an access token says. */
    protected Claims claims(String accessToken) {
        return Jwts.parser().verifyWith(signingKeys.current().publicKey()).build().parseSignedClaims(accessToken)
                .getPayload();
    }

    private static final Pattern LINK_TOKEN = Pattern.compile("token=([A-Za-z0-9_-]{43})");
    private static final Pattern CODE = Pattern.compile(">(\\d{8})<");

    /** The token in the latest verification link that was sent. */
    protected String verificationToken(String email) throws Exception {
        return find(LINK_TOKEN, htmlBody(awaitEmail(email, "Verify Email")));
    }

    protected String passwordResetOtp(String email) throws Exception {
        return find(CODE, htmlBody(awaitEmail(email, "Password Reset")));
    }

    protected String deleteAccountOtp(String email) throws Exception {
        return find(CODE, htmlBody(awaitEmail(email, "Delete Account")));
    }

    /** The code sent to the new address. */
    protected String emailChangeOtp(String newEmail) throws Exception {
        return find(CODE, htmlBody(awaitEmail(newEmail, "Confirm your new AuthCore email")));
    }

    /** The token in the latest undo link sent to the old address. */
    protected String undoEmailChangeToken(String oldEmail) throws Exception {
        return find(LINK_TOKEN, htmlBody(awaitEmail(oldEmail, "Your AuthCore email was changed")));
    }

    private static String find(Pattern pattern, String html) {
        Matcher matcher = pattern.matcher(html);
        if (!matcher.find())
            fail("The email has no " + pattern);
        return matcher.group(1);
    }

    // ---- SQL that MySQL and PostgreSQL write differently ------------------------------

    /** The database's name, as its driver reports it: "MySQL" or "PostgreSQL". */
    private static String databaseProduct;

    /** True when the tests run on PostgreSQL, false on MySQL. */
    protected boolean postgres() {
        if (databaseProduct == null)
            databaseProduct = jdbc.execute((ConnectionCallback<String>) c -> c.getMetaData().getDatabaseProductName());
        return "PostgreSQL".equals(databaseProduct);
    }

    /** The current time as SQL. The app stores every time in UTC. */
    protected String now() {
        return postgres() ? "current_timestamp" : "utc_timestamp(6)";
    }

    /**
     * A length of time as SQL, to add to a time or take from it:
     * {@code "set expires_at = " + now() + " - " + interval(1, "day")}. The unit is second,
     * minute, hour or day.
     */
    protected String interval(long amount, String unit) {
        return postgres() ? "interval '" + amount + " " + unit + "'" : "interval " + amount + " " + unit;
    }

    /** As if the last code had been sent a while ago, so that another one can be sent. */
    protected void waitOutTheCooldown(String email, TokenPurpose purpose) {
        jdbc.update("update one_time_tokens set issued_at = issued_at - " + interval(61, "second")
                + " where user_id = ? and purpose = ?", user(email).getId(), purpose.name());
    }

    /** A code that is guaranteed not to be {@code realOtp}. */
    protected static String wrongOtp(String realOtp) {
        return "12345678".equals(realOtp) ? "87654321" : "12345678";
    }

    // ---- emails --------------------------------------------------------------------

    /**
     * Waits for an email with this subject to be sent to this address, and returns the
     * latest one. Emails are sent on a background thread ({@code @Async}), so they can
     * arrive after the response.
     */
    protected SentEmail awaitEmail(String to, String subject) throws Exception {
        return awaitEmails(to, subject, 1).getLast();
    }

    /** Waits until this many emails were sent, oldest first. */
    protected List<SentEmail> awaitEmails(String to, String subject, int count) throws Exception {
        long deadline = System.currentTimeMillis() + EMAIL_WAIT_MILLIS;
        while (System.currentTimeMillis() < deadline) {
            List<SentEmail> messages = sentEmails(to, subject);
            if (messages.size() >= count)
                return messages;
            Thread.sleep(50);
        }
        return fail("Fewer than " + count + " emails with subject '" + subject + "' were sent to " + to);
    }

    /**
     * The emails with this subject asked for this address so far, oldest first: the ones in
     * the outbox, decrypted and rendered with the notification service's own templates (a
     * test resource), as the notification service would send them.
     */
    protected List<SentEmail> sentEmails(String to, String subject) throws Exception {
        List<SentEmail> emails = new ArrayList<>();
        for (String payload : jdbc.queryForList("select payload from outbox_messages order by created_at", String.class)) {
            JsonNode message = json.readTree(payload);
            // Skips rows that aren't emails (OutboxTests writes some of its own) and others' emails.
            if (!to.equals(message.path("to").asString("")) || !subject.equals(message.path("subject").asString("")))
                continue;
            UUID id = UUID.fromString(message.get("id").asString());
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : json.readTree(payloadCipher.decrypt(id, message.get("data").asString())).properties())
                values.put(value.getKey(), value.getValue().isNull() ? null : value.getValue().asString());
            values.put("appName", appName);
            emails.add(new SentEmail(to, subject,
                    templateEngine.process(message.get("template").asString(), new Context(null, values))));
        }
        return emails;
    }

    protected static String htmlBody(SentEmail email) {
        return email.html();
    }

    /** An email as the notification service would send it. */
    protected record SentEmail(String to, String subject, String html) {
    }
}
