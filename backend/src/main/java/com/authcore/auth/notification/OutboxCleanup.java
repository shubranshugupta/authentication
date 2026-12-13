package com.authcore.auth.notification;

import java.time.Duration;
import java.time.Instant;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;

/**
 * Keeps the outbox small and watched (queue mode):
 * <ul>
 * <li>deletes published messages after 7 days, with the other cleanups
 * ({@code auth.cleanup.cron});</li>
 * <li>logs an error while any message has waited more than an hour (RabbitMQ down for
 * that long, or the notification service never declared its queue);</li>
 * <li>measures it: {@code authcore_outbox_pending} (unpublished messages) and
 * {@code authcore_outbox_oldest_seconds} (how long the oldest one has waited, 0 if none).
 * Alert on the second.</li>
 * </ul>
 */
@Slf4j
@Component
@ConditionalOnProperty(prefix = "auth.notifications", name = "mode", havingValue = "queue", matchIfMissing = true)
public class OutboxCleanup {
    static final Duration KEEP_PUBLISHED = Duration.ofDays(7);
    static final Duration TOO_OLD = Duration.ofHours(1);

    private final OutboxMessageRepository outbox;

    OutboxCleanup(OutboxMessageRepository outbox, MeterRegistry meters) {
        this.outbox = outbox;
        Gauge.builder("authcore.outbox.pending", outbox, OutboxMessageRepository::countByPublishedAtIsNull)
                .description("Emails in the outbox not published to RabbitMQ yet")
                .register(meters);
        Gauge.builder("authcore.outbox.oldest", outbox,
                o -> o.oldestUnpublished().map(at -> Duration.between(at, Instant.now()).toMillis() / 1000.0).orElse(0.0))
                .baseUnit("seconds")
                .description("How long the oldest unpublished email has waited")
                .register(meters);
    }

    @Transactional
    @Scheduled(cron = "${auth.cleanup.cron}")
    public void run() {
        Instant now = Instant.now();
        int deleted = outbox.deletePublishedBefore(now.minus(KEEP_PUBLISHED));
        if (deleted > 0)
            log.info("Deleted {} published outbox messages", deleted);
        long stuck = outbox.countByPublishedAtIsNullAndCreatedAtBefore(now.minus(TOO_OLD));
        if (stuck > 0)
            log.error("{} emails have waited in the outbox for more than an hour: is RabbitMQ up, and has the "
                    + "notification service declared its queue?", stuck);
    }
}
