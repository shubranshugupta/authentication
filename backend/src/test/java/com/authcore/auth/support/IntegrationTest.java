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

import javax.crypto.SecretKey;

import org.mockito.Mockito;
import org.mockito.invocation.Invocation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.authcore.auth.notification.PayloadCipher;
import com.authcore.auth.token.TokenPurpose;
import com.authcore.auth.user.User;
import com.authcore.auth.user.UserRepository;
import com.jayway.jsonpath.JsonPath;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import jakarta.mail.Message;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import jakarta.servlet.http.Cookie;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Base class for the integration tests: the whole application against real MySQL and
 * Redis (Testcontainers), called over HTTP through MockMvc.
 *
 * <p>Every subclass shares one Spring context, so the containers start once per run.
 * {@link JavaMailSender} is a mock (CapturedMailConfiguration): emails are captured, never sent. Tests read links and
 * codes from those emails, like a user would; the database only has hashes of them.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, CapturedMailConfiguration.class })
public abstract class IntegrationTest {
    protected static final String PASSWORD = "Str0ng-Passw0rd!";

    private static final long EMAIL_WAIT_MILLIS = 10_000;

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected JdbcTemplate jdbc;

    /** A mock that captures the emails (CapturedMailConfiguration). */
    @Autowired
    protected JavaMailSender mailSender;

    /** How emails go out in this run: local (the mail mock) or queue (the outbox). */
    @Value("${auth.notifications.mode}")
    private String notificationsMode;

    /** Queue mode only: decrypts the outbox's emails. */
    @Autowired(required = false)
    private PayloadCipher payloadCipher;

    @Autowired
    private TemplateEngine templateEngine;

    @Autowired
    private JsonMapper json;

    @Value("${auth.token.secret-key}")
    private String jwtSecret;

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

    /** The key this server signs its access tokens with. */
    protected SecretKey serverKey() {
        return Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
    }

    /** What an access token says. */
    protected Claims claims(String accessToken) {
        return Jwts.parser().verifyWith(serverKey()).build().parseSignedClaims(accessToken).getPayload();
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

    /** As if the last code had been sent a while ago, so that another one can be sent. */
    protected void waitOutTheCooldown(String email, TokenPurpose purpose) {
        jdbc.update("update one_time_tokens set issued_at = issued_at - interval 61 second"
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
    protected MimeMessage awaitEmail(String to, String subject) throws Exception {
        return awaitEmails(to, subject, 1).getLast();
    }

    /** Waits until this many emails were sent, oldest first. */
    protected List<MimeMessage> awaitEmails(String to, String subject, int count) throws Exception {
        long deadline = System.currentTimeMillis() + EMAIL_WAIT_MILLIS;
        while (System.currentTimeMillis() < deadline) {
            List<MimeMessage> messages = sentEmails(to, subject);
            if (messages.size() >= count)
                return messages;
            Thread.sleep(50);
        }
        return fail("Fewer than " + count + " emails with subject '" + subject + "' were sent to " + to);
    }

    protected boolean queueMode() {
        return "queue".equalsIgnoreCase(notificationsMode);
    }

    /**
     * The emails with this subject sent to this address so far, oldest first. In queue mode,
     * the ones written to the outbox: decrypted and rendered like the notification service
     * would, so a test reads the same email either way.
     */
    protected List<MimeMessage> sentEmails(String to, String subject) throws Exception {
        if (queueMode())
            return outboxEmails(to, subject);
        List<MimeMessage> messages = new ArrayList<>();
        for (Invocation invocation : Mockito.mockingDetails(mailSender).getInvocations()) {
            if (invocation.getMethod().getName().equals("send")
                    && invocation.getArguments().length == 1
                    && invocation.getArguments()[0] instanceof MimeMessage message
                    && to.equals(recipient(message))
                    && subject.equals(message.getSubject())) {
                messages.add(message);
            }
        }
        return messages;
    }

    private List<MimeMessage> outboxEmails(String to, String subject) throws Exception {
        List<MimeMessage> messages = new ArrayList<>();
        for (String payload : jdbc.queryForList("select payload from outbox_messages order by created_at", String.class)) {
            JsonNode message = json.readTree(payload);
            if (!to.equals(message.get("to").asString()) || !subject.equals(message.get("subject").asString()))
                continue;
            UUID id = UUID.fromString(message.get("id").asString());
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : json.readTree(payloadCipher.decrypt(id, message.get("data").asString())).properties())
                values.put(value.getKey(), value.getValue().isNull() ? null : value.getValue().asString());
            MimeMessage email = new MimeMessage((Session) null);
            MimeMessageHelper helper = new MimeMessageHelper(email, true, "UTF-8");
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(templateEngine.process(message.get("template").asString(), new Context(null, values)), true);
            email.saveChanges();
            messages.add(email);
        }
        return messages;
    }

    protected static String htmlBody(MimeMessage message) throws Exception {
        String html = findHtml(message);
        if (html == null)
            fail("The email has no HTML part");
        return html;
    }

    private static String findHtml(Part part) throws Exception {
        Object content = part.getContent();
        if (content instanceof String text && part.getDataHandler().getContentType().startsWith("text/html"))
            return text;
        if (content instanceof Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                String html = findHtml(multipart.getBodyPart(i));
                if (html != null)
                    return html;
            }
        }
        return null;
    }

    private static String recipient(MimeMessage message) throws Exception {
        var recipients = message.getRecipients(Message.RecipientType.TO);
        return recipients == null || recipients.length == 0 ? null : ((InternetAddress) recipients[0]).getAddress();
    }
}
