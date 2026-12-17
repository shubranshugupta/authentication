package com.authcore.auth;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.DockerClientFactory;
import org.testcontainers.rabbitmq.RabbitMQContainer;

import com.authcore.auth.notification.EmailRequested;
import com.authcore.auth.notification.OutboxCleanup;
import com.authcore.auth.notification.PayloadCipher;
import com.authcore.auth.notification.QueueConfig;
import com.authcore.auth.support.IntegrationTest;
import com.authcore.auth.support.TestcontainersConfiguration;

import io.micrometer.core.instrument.MeterRegistry;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Emails go into the outbox, in the same transaction as their cause, and the relay publishes
 * them to RabbitMQ, for the notification service.
 */
@ExtendWith(OutputCaptureExtension.class)
class OutboxTests extends IntegrationTest {
    private static final String QUEUE = TestcontainersConfiguration.NOTIFICATION_QUEUE;

    @Autowired
    JsonMapper json;
    @Autowired
    PayloadCipher cipher;
    @Autowired
    ApplicationEventPublisher events;
    @Autowired
    PlatformTransactionManager transactions;
    @Autowired
    RabbitTemplate rabbit;
    @Autowired
    AmqpAdmin admin;
    @Autowired
    RabbitMQContainer rabbitMq;
    @Autowired
    OutboxCleanup cleanup;
    @Autowired
    MeterRegistry meters;
    @Autowired
    com.authcore.auth.notification.OutboxRelay relay;

    // ---- written in the same transaction ----------------------------------------------------

    @Test
    void registeringWritesTheVerificationEmailToTheOutboxEncrypted() throws Exception {
        String email = uniqueEmail();

        register(email, PASSWORD);

        JsonNode message = message(email);
        assertThat(message.get("version").asInt()).isEqualTo(1);
        assertThat(message.get("type").asString()).isEqualTo("email");
        assertThat(message.get("subject").asString()).isEqualTo("Verify Email");
        assertThat(message.get("template").asString()).isEqualTo("verify_registration_email");
        assertThat(Instant.parse(message.get("createdAt").asString())).isCloseTo(Instant.now(), within(60));
        // The link is only in the encrypted data.
        String link = verificationToken(email);
        assertThat(rowPayload(email)).doesNotContain(link);
        assertThat(decrypt(message).get("token")).asString().contains(link);
        // And it works.
        verifyEmail(link).andExpectAll(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
    }

    @Test
    void aRolledBackTransactionLeavesNoEmail() {
        String to = uniqueEmail();

        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            events.publishEvent(new EmailRequested(to, "Password Reset", "password_reset_email", values()));
            status.setRollbackOnly();
        });

        assertThat(rows(to)).isZero();
    }

    /** contracts/email: what the notification service is tested to render. */
    @Test
    void messagesMatchTheContractSamples() throws Exception {
        Resource[] samples = new PathMatchingResourcePatternResolver().getResources("classpath:contracts/email/*.json");
        assertThat(samples).hasSize(6);
        for (Resource sample : samples) {
            JsonNode expected = json.readTree(sample.getContentAsString(UTF_8));
            String to = uniqueEmail();
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : expected.get("values").properties())
                values.put(value.getKey(), value.getValue().asString());

            events.publishEvent(new EmailRequested(to, expected.get("subject").asString(),
                    expected.get("template").asString(), values));

            JsonNode message = message(to);
            assertThat(message.get("subject").asString()).isEqualTo(expected.get("subject").asString());
            assertThat(message.get("template").asString()).isEqualTo(expected.get("template").asString());
            assertThat(decrypt(message)).as(sample.getFilename()).isEqualTo(values);
            assertThat(message.properties()).extracting(Map.Entry::getKey)
                    .containsExactly("version", "id", "createdAt", "type", "to", "subject", "template", "data");
        }
    }

    // ---- published ------------------------------------------------------------------------

    @Test
    void theRelayPublishesItAndMarksItPublished() throws Exception {
        String to = uniqueEmail();
        events.publishEvent(new EmailRequested(to, "Password Reset", "password_reset_email", values()));
        String id = message(to).get("id").asString();

        await(() -> published(id));

        Message delivered = receive(id);
        assertThat(delivered.getMessageProperties().getContentType()).isEqualTo("application/json");
        assertThat(new String(delivered.getBody(), UTF_8)).isEqualTo(rowPayload(to));
    }

    @Test
    void withoutTheNotificationServicesQueueItWaitsAndIsntLost(CapturedOutput output) throws Exception {
        Binding binding = new Binding(QUEUE, Binding.DestinationType.QUEUE, QueueConfig.EXCHANGE, QueueConfig.ROUTING_KEY, null);
        admin.removeBinding(binding);
        String to = uniqueEmail();
        String id;
        try {
            events.publishEvent(new EmailRequested(to, "Password Reset", "password_reset_email", values()));
            id = message(to).get("id").asString();
            // Nowhere to go: RabbitMQ returns it, and the row stays.
            await(() -> attempts(id) >= 2);
            assertThat(published(id)).isFalse();
            assertThat(meters.get("authcore.outbox.pending").gauge().value()).isGreaterThanOrEqualTo(1);
            assertThat(meters.get("authcore.outbox.oldest").gauge().value()).isGreaterThan(0);

            // Waiting for over an hour gets an error in the log.
            // In SQL: the app stores times in UTC, and a JDBC Timestamp would be local time.
            jdbc.update("update outbox_messages set created_at = " + now() + " - " + interval(2, "hour") + " where id = ?", id);
            cleanup.run();
            assertThat(output.getOut()).contains("have waited in the outbox for more than an hour");
        } finally {
            admin.declareBinding(binding);
        }
        await(() -> published(id));
        receive(id);
    }

    /** One warning per outage, not one every round, and fewer rounds the longer it lasts. */
    @Test
    void anOutageIsLoggedOnceAndTriedLessOften(CapturedOutput output) throws Exception {
        Binding binding = new Binding(QUEUE, Binding.DestinationType.QUEUE, QueueConfig.EXCHANGE, QueueConfig.ROUTING_KEY, null);
        admin.removeBinding(binding);
        int logged = output.getOut().length();
        String to = uniqueEmail();
        String id;
        try {
            events.publishEvent(new EmailRequested(to, "Password Reset", "password_reset_email", values()));
            id = message(to).get("id").asString();
            await(() -> attempts(id) >= 4);
            // Every 200 ms, 4 attempts would take under a second: 400, 800 and 1,600 ms apart, it's
            // nearly 3 seconds.
            long start = System.nanoTime();
            int before = attempts(id);
            await(() -> attempts(id) > before);
            assertThat(Duration.ofNanos(System.nanoTime() - start)).isGreaterThan(Duration.ofMillis(800));
        } finally {
            admin.declareBinding(binding);
        }
        await(() -> published(id));
        receive(id);
        await(() -> output.getOut().substring(logged).contains("The outbox is published again"));

        String during = output.getOut().substring(logged);
        assertThat(during.split("The outbox couldn't be published", -1)).hasSize(2);
        assertThat(during).doesNotContain("weren't published; they're tried again");
    }

    @Test
    void withRabbitMqDownItWaitsAndGoesOutWhenItsBack() throws Exception {
        var docker = DockerClientFactory.instance().client();
        docker.pauseContainerCmd(rabbitMq.getContainerId()).exec();
        String to = uniqueEmail();
        String id;
        try {
            events.publishEvent(new EmailRequested(to, "Password Reset", "password_reset_email", values()));
            id = message(to).get("id").asString();
            Thread.sleep(3_000);
            assertThat(published(id)).isFalse();
        } finally {
            docker.unpauseContainerCmd(rabbitMq.getContainerId()).exec();
        }
        await(() -> published(id));
        receive(id);
    }

    @Test
    void relaysRunningAtOnceNeverPublishARowTwice() throws Exception {
        List<String> ids = new ArrayList<>();
        // Written in one transaction, so no relay sees part of them.
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            for (int i = 0; i < 60; i++)
                events.publishEvent(new EmailRequested(uniqueEmail(), "Password Reset", "password_reset_email", values()));
        });
        ids.addAll(jdbc.queryForList("select id from outbox_messages where published_at is null", String.class));

        // Two more relays besides the scheduled one, at the same moment.
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<Integer> batch = relay::publishBatch;
        pool.invokeAll(List.of(batch, batch));
        pool.shutdown();
        await(() -> ids.stream().allMatch(this::published));

        Map<String, Integer> times = new HashMap<>();
        for (Message message = rabbit.receive(QUEUE, 2_000); message != null; message = rabbit.receive(QUEUE, 1_000))
            times.merge(message.getMessageProperties().getMessageId(), 1, Integer::sum);
        for (String id : ids)
            assertThat(times.get(id)).as(id).isEqualTo(1);
    }

    // ---- cleaned up -----------------------------------------------------------------------

    @Test
    void publishedMessagesAreDeletedAfterSevenDays() {
        String old = UUID.randomUUID().toString();
        String recent = UUID.randomUUID().toString();
        insertPublished(old, 8);
        insertPublished(recent, 1);

        cleanup.run();

        assertThat(jdbc.queryForObject("select count(*) from outbox_messages where id in (?, ?)", Integer.class, old, recent))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from outbox_messages where id = ?", Integer.class, recent)).isEqualTo(1);
    }

    // ---- helpers --------------------------------------------------------------------------

    private static Map<String, Object> values() {
        Map<String, Object> values = new HashMap<>();
        values.put("firstName", "Jane");
        values.put("lastName", null);
        values.put("token", "12345678");
        values.put("validFor", "15 minutes");
        values.put("frontendUrl", "https://app.example.com/");
        return values;
    }

    private static org.assertj.core.data.TemporalUnitOffset within(long seconds) {
        return org.assertj.core.api.Assertions.within(seconds, ChronoUnit.SECONDS);
    }

    /** Published that many days ago (in SQL: the app stores times in UTC). */
    private void insertPublished(String id, int daysAgo) {
        jdbc.update("insert into outbox_messages (id, type, payload, created_at, published_at, attempts) values "
                + "(?, 'email', '{}', " + now() + " - " + interval(daysAgo, "day") + ", " + now() + " - " + interval(daysAgo, "day") + ", 0)",
                id);
    }

    private int rows(String to) {
        return jdbc.queryForObject("select count(*) from outbox_messages where payload like ?", Integer.class,
                "%\"to\":\"" + to + "\"%");
    }

    private String rowPayload(String to) {
        return jdbc.queryForObject("select payload from outbox_messages where payload like ?", String.class,
                "%\"to\":\"" + to + "\"%");
    }

    private JsonNode message(String to) {
        return json.readTree(rowPayload(to));
    }

    private Map<String, Object> decrypt(JsonNode message) {
        JsonNode values = json.readTree(cipher.decrypt(UUID.fromString(message.get("id").asString()),
                message.get("data").asString()));
        Map<String, Object> map = new HashMap<>();
        for (Map.Entry<String, JsonNode> value : values.properties())
            map.put(value.getKey(), value.getValue().isNull() ? null : value.getValue().asString());
        return map;
    }

    private boolean published(String id) {
        return jdbc.queryForObject("select published_at is not null from outbox_messages where id = ?", Boolean.class, id);
    }

    private int attempts(String id) {
        return jdbc.queryForObject("select attempts from outbox_messages where id = ?", Integer.class, id);
    }

    /** That message, from the notification service's queue (others may come first). */
    private Message receive(String id) {
        Set<String> seen = new HashSet<>();
        for (Message message = rabbit.receive(QUEUE, 10_000); message != null; message = rabbit.receive(QUEUE, 2_000)) {
            if (id.equals(message.getMessageProperties().getMessageId()))
                return message;
            seen.add(message.getMessageProperties().getMessageId());
        }
        throw new AssertionError("message " + id + " never reached the queue; saw " + seen.size() + " others");
    }

    private static void await(BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 30_000;
        while (!condition.getAsBoolean()) {
            if (System.currentTimeMillis() > deadline)
                throw new AssertionError("timed out");
            Thread.sleep(100);
        }
    }
}
