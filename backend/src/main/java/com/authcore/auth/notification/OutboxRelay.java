package com.authcore.auth.notification;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;

/**
 * Publishes the outbox's messages to RabbitMQ, every second.
 *
 * <ul>
 * <li>Takes the oldest unpublished rows, locked with "skip locked": several servers can run
 * this at once without publishing the same row twice at the same moment.</li>
 * <li>Publishes each as a persistent message to the exchange authcore.notifications, and
 * waits for RabbitMQ's confirm. A row is marked published only once RabbitMQ has it, and
 * it was routed to a queue (mandatory: a message with no queue to go to comes back).</li>
 * <li>Anything else (RabbitMQ down, no confirm, no queue yet) leaves the row for the next
 * round, with one more attempt counted.</li>
 * </ul>
 *
 * If this server stops after publishing but before marking the row, the message is published
 * again later: the notification service skips repeats by their id.
 *
 * <p>While publishing fails, the rounds come less and less often: 2, 4, 8 and 16 seconds
 * apart, then every {@code auth.notifications.relay-max-backoff-ms} (30 seconds). A warning
 * is logged when it starts failing and a line when it works again, not one every round.
 */
@Slf4j
@Component
public class OutboxRelay {
    static final int BATCH = 100;
    private static final long CONFIRM_WAIT_SECONDS = 10;

    private final OutboxMessageRepository outbox;
    private final RabbitTemplate rabbit;
    private final TransactionTemplate transaction;
    private final MeterRegistry meters;
    private final long intervalMs;
    private final long maxBackoffMs;

    // Only the scheduler's one thread changes these.
    private int failedRounds;
    private long nextRoundAt;
    private long failingSince;

    OutboxRelay(OutboxMessageRepository outbox, RabbitTemplate rabbit, PlatformTransactionManager transactions,
            MeterRegistry meters, @Value("${auth.notifications.relay-interval-ms}") long intervalMs,
            @Value("${auth.notifications.relay-max-backoff-ms}") long maxBackoffMs) {
        this.outbox = outbox;
        this.rabbit = rabbit;
        this.transaction = new TransactionTemplate(transactions);
        this.meters = meters;
        this.intervalMs = intervalMs;
        this.maxBackoffMs = maxBackoffMs;
    }

    @Scheduled(fixedDelayString = "${auth.notifications.relay-interval-ms}")
    public void run() {
        long now = System.nanoTime();
        if (failedRounds > 0 && now - nextRoundAt < 0)
            return;
        String problem;
        try {
            // A full batch means there may be more: go on until one isn't full or fails.
            Batch batch;
            do {
                batch = publish();
            } while (batch.failed() == 0 && batch.published() == BATCH);
            problem = batch.problem();
        } catch (RuntimeException e) {
            problem = e.toString();
        }
        if (problem == null)
            recovered();
        else
            failed(problem, now);
    }

    private void failed(String problem, long roundStart) {
        if (failedRounds == 0) {
            failingSince = roundStart;
            log.warn("The outbox couldn't be published ({}). Its messages wait and are tried again, less often, "
                    + "up to every {} s; nothing more is logged until it works.", problem, maxBackoffMs / 1000);
        } else {
            log.debug("The outbox still can't be published ({})", problem);
        }
        failedRounds++;
        long wait = Math.min(maxBackoffMs, intervalMs << Math.min(failedRounds, 20));
        // From the round's end: one that waited for a connection may have taken seconds.
        nextRoundAt = System.nanoTime() + Duration.ofMillis(wait).toNanos();
    }

    private void recovered() {
        if (failedRounds == 0)
            return;
        log.info("The outbox is published again, after {} failed rounds in {} s", failedRounds,
                Duration.ofNanos(System.nanoTime() - failingSince).toSeconds());
        failedRounds = 0;
    }

    /** What one batch did: problem is why some weren't published, null if all were. */
    private record Batch(int published, int failed, String problem) {
    }

    /**
     * One batch, in one transaction. Safe to run on several servers (or threads) at once.
     *
     * @return how many messages were published
     */
    public int publishBatch() {
        return publish().published();
    }

    private Batch publish() {
        Batch batch = transaction.execute(status -> {
            List<OutboxMessage> rows = outbox.lockUnpublished(BATCH);
            if (rows.isEmpty())
                return new Batch(0, 0, null);
            List<CorrelationData> sent = new ArrayList<>();
            String problem = null;
            for (OutboxMessage row : rows) {
                CorrelationData correlation = new CorrelationData(row.getId());
                try {
                    rabbit.send(QueueConfig.EXCHANGE, QueueConfig.ROUTING_KEY, message(row), correlation);
                } catch (AmqpException e) {
                    problem = "RabbitMQ can't take messages: " + e.getClass().getSimpleName();
                    break;
                }
                sent.add(correlation);
            }
            Instant now = Instant.now();
            int ok = 0;
            for (int i = 0; i < rows.size(); i++) {
                OutboxMessage row = rows.get(i);
                if (i < sent.size() && confirmed(sent.get(i))) {
                    row.published(now);
                    ok++;
                } else {
                    row.failedToPublish();
                }
            }
            int failed = rows.size() - ok;
            if (failed > 0 && problem == null)
                problem = failed + " of " + rows.size() + " messages weren't confirmed by RabbitMQ, or had no queue to go to";
            meters.counter("authcore.outbox.published", "outcome", "published").increment(ok);
            meters.counter("authcore.outbox.published", "outcome", "failed").increment(failed);
            return new Batch(ok, failed, problem);
        });
        return batch == null ? new Batch(0, 0, null) : batch;
    }

    /** RabbitMQ confirmed it, and routed it to a queue (it didn't come back). */
    private static boolean confirmed(CorrelationData correlation) {
        try {
            CorrelationData.Confirm confirm = correlation.getFuture().get(CONFIRM_WAIT_SECONDS, TimeUnit.SECONDS);
            return confirm.ack() && correlation.getReturned() == null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private static Message message(OutboxMessage row) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(row.getId());
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        properties.setContentEncoding(UTF_8.name());
        properties.setDeliveryMode(MessageDeliveryMode.PERSISTENT);
        return new Message(row.getPayload().getBytes(UTF_8), properties);
    }
}
