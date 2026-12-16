package com.authcore.auth.notification;

import java.time.Instant;

import org.jspecify.annotations.Nullable;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * An email waiting in the outbox (the table outbox_messages) to be published to RabbitMQ,
 * for the notification service. Written in the same transaction as the change that caused it (OutboxWriter);
 * published by the OutboxRelay. Its payload's values are encrypted.
 */
@Getter
@Entity
@Table(name = "outbox_messages")
@NoArgsConstructor
public class OutboxMessage {
    /** The column's size; a bigger message is refused when it's written. */
    static final int MAX_PAYLOAD = 8000;

    @Id
    @Column(name = "id", length = 36, nullable = false, updatable = false)
    private String id;

    @Column(name = "type", length = 32, nullable = false, updatable = false)
    private String type;

    @Column(name = "payload", length = MAX_PAYLOAD, nullable = false, updatable = false)
    private String payload;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "published_at")
    private @Nullable Instant publishedAt;

    @Column(name = "attempts", nullable = false)
    private int attempts;

    OutboxMessage(String id, String type, String payload, Instant createdAt) {
        this.id = id;
        this.type = type;
        this.payload = payload;
        this.createdAt = createdAt;
    }

    void published(Instant now) {
        this.publishedAt = now;
    }

    void failedToPublish() {
        this.attempts++;
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof OutboxMessage that && id != null && id.equals(that.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }

    /** Never the payload. */
    @Override
    public String toString() {
        return "OutboxMessage[id=" + id + ", type=" + type + "]";
    }
}
