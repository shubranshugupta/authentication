package com.authcore.auth.notification;

import static java.nio.charset.StandardCharsets.UTF_8;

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
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;

/**
 * Publishes the outbox's messages to RabbitMQ (queue mode), every second.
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
 */
@Slf4j
@Component
@ConditionalOnProperty(prefix = "auth.notifications", name = "mode", havingValue = "queue", matchIfMissing = true)
public class OutboxRelay {
    static final int BATCH = 100;
    private static final long CONFIRM_WAIT_SECONDS = 10;

    private final OutboxMessageRepository outbox;
    private final RabbitTemplate rabbit;
    private final TransactionTemplate transaction;
    private final MeterRegistry meters;

    OutboxRelay(OutboxMessageRepository outbox, RabbitTemplate rabbit, PlatformTransactionManager transactions,
            MeterRegistry meters) {
        this.outbox = outbox;
        this.rabbit = rabbit;
        this.transaction = new TransactionTemplate(transactions);
        this.meters = meters;
    }

    @Scheduled(fixedDelayString = "${auth.notifications.relay-interval-ms}")
    public void run() {
        try {
            // A full batch means there may be more: go on until one isn't full or fails.
            while (publishBatch() == BATCH) {
                // next batch
            }
        } catch (RuntimeException e) {
            log.warn("The outbox couldn't be published: {}", e.toString());
        }
    }

    /**
     * One batch, in one transaction. Safe to run on several servers (or threads) at once.
     *
     * @return how many messages were published
     */
    public int publishBatch() {
        Integer published = transaction.execute(status -> {
            List<OutboxMessage> rows = outbox.lockUnpublished(BATCH);
            if (rows.isEmpty())
                return 0;
            List<CorrelationData> sent = new ArrayList<>();
            for (OutboxMessage row : rows) {
                CorrelationData correlation = new CorrelationData(row.getId());
                try {
                    rabbit.send(QueueConfig.EXCHANGE, QueueConfig.ROUTING_KEY, message(row), correlation);
                } catch (AmqpException e) {
                    log.warn("RabbitMQ can't take messages ({}); {} wait in the outbox", e.getClass().getSimpleName(),
                            rows.size() - sent.size());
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
            if (ok < rows.size())
                log.warn("{} of {} outbox messages weren't published; they're tried again", rows.size() - ok, rows.size());
            meters.counter("authcore.outbox.published", "outcome", "published").increment(ok);
            meters.counter("authcore.outbox.published", "outcome", "failed").increment(rows.size() - ok);
            return ok;
        });
        return published == null ? 0 : published;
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
