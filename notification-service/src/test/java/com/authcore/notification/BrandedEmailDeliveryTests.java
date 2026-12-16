package com.authcore.notification;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;


import com.authcore.notification.messaging.RabbitConfig;
import com.authcore.notification.security.PayloadCipher;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A company's emails the whole way (APP_NAME, EMAIL_LOGO_PATH, TEMPLATES_PATH): its name, its
 * logo, its own password reset template, and the built-in templates for the rest.
 * EmailDeliveryTests has AuthCore's defaults.
 */
@Testcontainers
@SpringBootTest(properties = {
        "notification.payload-key=dGVzdC1vbmx5LW5vdGlmaWNhdGlvbi1rZXktMzItYnk=",
        "notification.mail.from=noreply@acme.test",
        "spring.mail.username=test", "spring.mail.password=test",
        "APP_NAME=Acme" })
class BrandedEmailDeliveryTests {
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

    /** What a company mounts into the container. */
    private static final Path BRAND = brand();

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        registry.add("spring.mail.host", MAILPIT::getHost);
        registry.add("spring.mail.port", () -> MAILPIT.getMappedPort(1025));
        registry.add("EMAIL_LOGO_PATH", () -> BRAND.resolve("logo.png").toString());
        registry.add("TEMPLATES_PATH", () -> BRAND.resolve("templates").toString());
    }

    @Autowired
    RabbitTemplate rabbit;
    @Autowired
    PayloadCipher cipher;
    @Autowired
    JsonMapper json;

    @Test
    void theCompanysTemplateIsSentWithItsNameAndLogo() throws Exception {
        String to = address();
        publish(to, "Password Reset", "password_reset_email");

        JsonNode email = awaitEmail(to);
        JsonNode full = get("/api/v1/message/" + email.get("ID").asString());

        assertThat(email.get("From").get("Name").asString()).isEqualTo("Acme");
        assertThat(full.get("HTML").asString()).contains("Acme password reset: 12345678");
        JsonNode logo = full.get("Inline").get(0);
        assertThat(logo.get("ContentType").asString()).isEqualTo("image/png");
        assertThat(logo.get("Size").asLong()).isEqualTo(Files.size(BRAND.resolve("logo.png")));
    }

    @Test
    void theOtherEmailsAreBuiltInButSayTheCompanysName() throws Exception {
        String to = address();
        publish(to, "Verify Email", "verify_registration_email");

        JsonNode email = awaitEmail(to);
        String html = get("/api/v1/message/" + email.get("ID").asString()).get("HTML").asString();

        assertThat(html).contains("Thank you for registering with Acme", "Cheers,<br>Acme").doesNotContain("AuthCore");
    }

    // ---- helpers -------------------------------------------------------------------------

    private static Path brand() {
        try {
            Path brand = Files.createTempDirectory("brand");
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), "png", png);
            Files.write(brand.resolve("logo.png"), png.toByteArray());
            Files.createDirectory(brand.resolve("templates"));
            Files.writeString(brand.resolve("templates/password_reset_email.html"),
                    "<p>[[${appName}]] password reset: [[${token}]]</p><img src=\"cid:logo\" alt=\"\">");
            return brand;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String address() {
        return "user-" + UUID.randomUUID() + "@example.com";
    }

    private void publish(String to, String subject, String template) {
        UUID id = UUID.randomUUID();
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("firstName", "Jane");
        values.put("lastName", "Doe");
        values.put("token", "12345678");
        values.put("validFor", "15 minutes");
        values.put("frontendUrl", "https://app.acme.test/");
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("version", 1);
        message.put("id", id.toString());
        message.put("createdAt", Instant.now().toString());
        message.put("type", "email");
        message.put("to", to);
        message.put("subject", subject);
        message.put("template", template);
        message.put("data", cipher.encrypt(id, json.writeValueAsString(values)));
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(id.toString());
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        properties.setContentEncoding(UTF_8.name());
        rabbit.send(RabbitConfig.EXCHANGE, RabbitConfig.ROUTING_KEY,
                new Message(json.writeValueAsBytes(message), properties));
    }

    private JsonNode awaitEmail(String to) throws Exception {
        long deadline = System.currentTimeMillis() + 20_000;
        while (System.currentTimeMillis() < deadline) {
            JsonNode found = get("/api/v1/search?query=" + URLEncoder.encode("to:" + to, UTF_8)).get("messages");
            if (found != null && !found.isEmpty())
                return found.get(0);
            Thread.sleep(100);
        }
        throw new AssertionError("no email to " + to);
    }

    private JsonNode get(String path) throws Exception {
        URI uri = URI.create("http://" + MAILPIT.getHost() + ":" + MAILPIT.getMappedPort(8025) + path);
        return json.readTree(HTTP.send(HttpRequest.newBuilder(uri).build(), HttpResponse.BodyHandlers.ofString()).body());
    }
}
