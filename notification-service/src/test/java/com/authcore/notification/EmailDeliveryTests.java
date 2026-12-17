package com.authcore.notification;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doThrow;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.eclipse.angus.mail.smtp.SMTPAddressFailedException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;

import com.authcore.notification.messaging.RabbitConfig;
import com.authcore.notification.security.PayloadCipher;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.mail.SendFailedException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The whole way, as the auth service will use it: a message published to the exchange
 * authcore.notifications ends up in Mailpit's inbox, or in the dead-letter queue with the
 * reason. Real RabbitMQ, Redis and Mailpit; the retries wait half a second here.
 */
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest(properties = {
        "notification.payload-key=dGVzdC1vbmx5LW5vdGlmaWNhdGlvbi1rZXktMzItYnk=",
        "notification.retry-delays=500ms,500ms,500ms",
        "notification.mail.from=noreply@authcore.test",
        "spring.mail.username=test", "spring.mail.password=test" })
class EmailDeliveryTests {
    @Container
    @ServiceConnection
    static final RabbitMQContainer RABBITMQ = new RabbitMQContainer(DockerImageName.parse("rabbitmq:4-management-alpine"));

    @Container
    @ServiceConnection(name = "redis")
    static final GenericContainer<?> REDIS = new GenericContainer<>(DockerImageName.parse("redis:7.4-alpine"))
            .withExposedPorts(6379);

    @Container
    static final GenericContainer<?> MAILPIT = new GenericContainer<>(DockerImageName.parse("axllent/mailpit:v1.27"))
            .withExposedPorts(1025, 8025)
            .withEnv("MP_SMTP_AUTH_ACCEPT_ANY", "1")
            .withEnv("MP_SMTP_AUTH_ALLOW_INSECURE", "1");

    @DynamicPropertySource
    static void mailpit(DynamicPropertyRegistry registry) {
        registry.add("spring.mail.host", MAILPIT::getHost);
        registry.add("spring.mail.port", () -> MAILPIT.getMappedPort(1025));
    }

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @Autowired
    RabbitTemplate rabbit;
    @Autowired
    PayloadCipher cipher;
    @Autowired
    JsonMapper json;
    @Autowired
    StringRedisTemplate redis;
    @Autowired
    MeterRegistry meters;
    @MockitoSpyBean
    JavaMailSender mailSender;

    @BeforeEach
    void emptyTheInboxAndTheDeadLetters() throws Exception {
        HTTP.send(HttpRequest.newBuilder(mailpit("/api/v1/messages")).DELETE().build(), HttpResponse.BodyHandlers.discarding());
        while (rabbit.receive(RabbitConfig.DEAD_LETTER_QUEUE) != null) {
            // emptied
        }
    }

    // ---- sent ----------------------------------------------------------------------------

    @Test
    void aMessageEndsUpInTheInbox(CapturedOutput output) throws Exception {
        String to = address();
        UUID id = publish(to, "Password Reset", "password_reset_email", values("12345678"));

        JsonNode email = awaitEmail(to);

        assertThat(email.get("Subject").asString()).isEqualTo("Password Reset");
        assertThat(email.get("From").get("Address").asString()).isEqualTo("noreply@authcore.test");
        assertThat(email.get("From").get("Name").asString()).isEqualTo("AuthCore");
        JsonNode full = get("/api/v1/message/" + email.get("ID").asString());
        assertThat(full.get("HTML").asString()).contains("12345678", "Jane");
        // The plain-text part, for spam filters and text-only mail apps.
        assertThat(full.get("Text").asString()).contains("Hi Jane", "12345678").doesNotContain("<p", "font-family");
        assertThat(full.get("Inline")).isNotEmpty(); // the logo
        assertThat(redis.hasKey("notification:sent:" + id)).isTrue();
        assertThat(count("password_reset_email", "sent")).isEqualTo(1);
        // The log names the message, never its address or values.
        assertThat(output.getOut()).contains(id.toString()).doesNotContain(to, "12345678");
    }

    @Test
    void theSameMessageTwiceIsSentOnce() throws Exception {
        String to = address();
        UUID id = UUID.randomUUID();
        byte[] body = message(id, to, "Verify Email", "verify_registration_email", values("https://app/x?token=t"));

        send(id, body);
        awaitEmail(to);
        // Recorded as sent before the repeat arrives (two consumers could take both at once).
        awaitCount("verify_registration_email", "sent", 1);
        send(id, body);

        awaitCount("verify_registration_email", "duplicate", 1);
        assertThat(emailsTo(to)).hasSize(1);
    }

    // ---- tried again ---------------------------------------------------------------------

    @Test
    void aMailServerDownForAMomentIsTriedAgain() throws Exception {
        doThrow(new MailSendException("Mail server connection failed")).doCallRealMethod()
                .when(mailSender).send(any(MimeMessage.class));
        String to = address();

        publish(to, "Delete Account", "delete_account_email", values("87654321"));

        awaitEmail(to);
        assertThat(count("delete_account_email", "retried")).isEqualTo(1);
        assertThat(count("delete_account_email", "sent")).isEqualTo(1);
    }

    @Test
    void aMailServerThatStaysDownEndsInTheDeadLetterQueue() throws Exception {
        doThrow(new MailSendException("Mail server connection failed")).when(mailSender).send(any(MimeMessage.class));
        String to = address();

        UUID id = publish(to, "Confirm your new AuthCore email", "change_email_email", values("87654321"));

        Message dead = awaitDeadLetter();
        assertThat(dead.getMessageProperties().<String>getHeader("x-error")).isEqualTo(
                "still failing after 4 tries: MailSendException");
        assertThat(dead.getMessageProperties().<Integer>getHeader("x-attempt")).isEqualTo(4);
        assertThat(json.readTree(dead.getBody()).get("id").asString()).isEqualTo(id.toString());
        assertThat(count("change_email_email", "retried")).isEqualTo(3);
        doCallRealMethod().when(mailSender).send(any(MimeMessage.class));
        assertThat(emailsTo(to)).isEmpty();
    }

    /** RUNBOOK.md: a dead letter moved back to the queue, as RabbitMQ's shovel does, headers and all. */
    @Test
    void aDeadLetterMovedBackGetsAllItsTriesAgain() throws Exception {
        doThrow(new MailSendException("Mail server connection failed")).when(mailSender).send(any(MimeMessage.class));
        String to = address();
        // A template of its own: the counters are shared by the tests in this class.
        publish(to, "Your AuthCore password was changed", "security_alert_email", values("13572468"));
        Message dead = awaitDeadLetter();
        assertThat(dead.getMessageProperties().<Integer>getHeader("x-attempt")).isEqualTo(4);

        // The mail server is back, but fails once more right away.
        doThrow(new MailSendException("Mail server connection failed")).doCallRealMethod()
                .when(mailSender).send(any(MimeMessage.class));
        rabbit.send("", RabbitConfig.EMAIL_QUEUE, dead);

        // Retried, not straight back to the dead-letter queue: it arrives.
        awaitEmail(to);
        assertThat(rabbit.receive(RabbitConfig.DEAD_LETTER_QUEUE, 1_000)).isNull();
    }

    // ---- never sent: straight to the dead-letter queue -----------------------------------

    @Test
    void anAddressRefusedForGoodIsntTriedAgain() throws Exception {
        String to = address();
        doThrow(new MailSendException("Failed messages", null, Map.of(new Object(), new SendFailedException(
                "Invalid Addresses", new SMTPAddressFailedException(new InternetAddress(to), "RCPT TO", 550, "550 no such user")))))
                .when(mailSender).send(any(MimeMessage.class));

        publish(to, "Verify Email", "verify_registration_email", values("https://app/x?token=t"));

        Message dead = awaitDeadLetter();
        assertThat(dead.getMessageProperties().<String>getHeader("x-error")).isEqualTo("the mail server refused it for good");
        assertThat(dead.getMessageProperties().<Integer>getHeader("x-attempt")).isEqualTo(1);
    }

    @Test
    void anUnknownVersionOrTemplateGoesToTheDeadLetterQueue() throws Exception {
        UUID id = UUID.randomUUID();
        Map<String, Object> future = fields(id, address(), "Hi", "verify_registration_email", "x");
        future.put("version", 2);
        send(id, json.writeValueAsBytes(future));
        assertThat(awaitDeadLetter().getMessageProperties().<String>getHeader("x-error")).isEqualTo("unknown version 2");

        publish(address(), "Hi", "no_such_template", values("x"));
        assertThat(awaitDeadLetter().getMessageProperties().<String>getHeader("x-error"))
                .isEqualTo("unknown template no_such_template");
    }

    @Test
    void dataThatDoesntDecryptGoesToTheDeadLetterQueue() throws Exception {
        UUID id = UUID.randomUUID();
        // Encrypted for another message: copied data must not be sent.
        String data = cipher.encrypt(UUID.randomUUID(), json.writeValueAsString(values("12345678")));
        send(id, json.writeValueAsBytes(fields(id, address(), "Password Reset", "password_reset_email", data)));

        assertThat(awaitDeadLetter().getMessageProperties().<String>getHeader("x-error"))
                .isEqualTo("data doesn't decrypt with this key for this message");
    }

    // ---- helpers -------------------------------------------------------------------------

    private static String address() {
        return "user-" + UUID.randomUUID() + "@example.com";
    }

    private static Map<String, Object> values(String token) {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("firstName", "Jane");
        values.put("lastName", null);
        values.put("token", token);
        values.put("validFor", "15 minutes");
        values.put("frontendUrl", "https://app.example.com/");
        return values;
    }

    private Map<String, Object> fields(UUID id, String to, String subject, String template, String data) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("version", 1);
        message.put("id", id.toString());
        message.put("createdAt", Instant.now().toString());
        message.put("type", "email");
        message.put("to", to);
        message.put("subject", subject);
        message.put("template", template);
        message.put("data", data);
        return message;
    }

    /** A message the way the auth service makes it. */
    private byte[] message(UUID id, String to, String subject, String template, Map<String, Object> values) {
        String data = cipher.encrypt(id, json.writeValueAsString(values));
        return json.writeValueAsBytes(fields(id, to, subject, template, data));
    }

    private UUID publish(String to, String subject, String template, Map<String, Object> values) {
        UUID id = UUID.randomUUID();
        send(id, message(id, to, subject, template, values));
        return id;
    }

    /** To the exchange the auth service publishes to. */
    private void send(UUID id, byte[] body) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(id.toString());
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        properties.setContentEncoding(UTF_8.name());
        rabbit.send(RabbitConfig.EXCHANGE, RabbitConfig.ROUTING_KEY, new Message(body, properties));
    }

    private Message awaitDeadLetter() {
        Message dead = rabbit.receive(RabbitConfig.DEAD_LETTER_QUEUE, 20_000);
        assertThat(dead).as("a message in the dead-letter queue").isNotNull();
        return dead;
    }

    private JsonNode awaitEmail(String to) throws Exception {
        long deadline = System.currentTimeMillis() + 20_000;
        while (System.currentTimeMillis() < deadline) {
            List<JsonNode> found = emailsTo(to);
            if (!found.isEmpty())
                return found.getFirst();
            Thread.sleep(100);
        }
        throw new AssertionError("no email to " + to);
    }

    private List<JsonNode> emailsTo(String to) throws Exception {
        JsonNode found = get("/api/v1/search?query=" + java.net.URLEncoder.encode("to:" + to, UTF_8));
        List<JsonNode> messages = new java.util.ArrayList<>();
        for (JsonNode message : found.get("messages"))
            messages.add(message);
        return messages;
    }

    private JsonNode get(String path) throws Exception {
        return json.readTree(HTTP.send(HttpRequest.newBuilder(mailpit(path)).build(), HttpResponse.BodyHandlers.ofString()).body());
    }

    private static URI mailpit(String path) {
        return URI.create("http://" + MAILPIT.getHost() + ":" + MAILPIT.getMappedPort(8025) + path);
    }

    private double count(String template, String outcome) {
        var counter = meters.find("notification.emails").tags("template", template, "outcome", outcome).counter();
        return counter == null ? 0 : counter.count();
    }

    private void awaitCount(String template, String outcome, double expected) throws InterruptedException {
        long deadline = System.currentTimeMillis() + Duration.ofSeconds(20).toMillis();
        while (count(template, outcome) < expected && System.currentTimeMillis() < deadline)
            Thread.sleep(100);
        assertThat(count(template, outcome)).isEqualTo(expected);
    }
}
