package com.authcore.auth.notification;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.json.JsonMapper;

/**
 * In queue mode (NOTIFICATIONS_MODE=queue), turns each {@link EmailRequested} into a row of
 * the outbox, in the format the notification service reads (version 1, see
 * notification-service/README.md), with the template's values encrypted.
 *
 * <p>A plain {@link EventListener}, so it runs in the transaction that published the event:
 * the row commits, or rolls back, with the code or the change that caused the email. (The
 * local EmailListener waits for the commit instead, since it sends at once.) Without a
 * transaction, the row is saved in one of its own.
 */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(prefix = "auth.notifications", name = "mode", havingValue = "queue", matchIfMissing = true)
public class OutboxWriter {
    static final String TYPE = "email";
    static final int VERSION = 1;

    private final OutboxMessageRepository outbox;
    private final PayloadCipher cipher;
    private final JsonMapper json;

    @EventListener
    public void on(EmailRequested email) {
        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("version", VERSION);
        message.put("id", id.toString());
        message.put("createdAt", now.toString());
        message.put("type", TYPE);
        message.put("to", email.to());
        message.put("subject", email.subject());
        message.put("template", email.template());
        message.put("data", cipher.encrypt(id, json.writeValueAsString(email.vars())));
        String payload = json.writeValueAsString(message);
        if (payload.length() > OutboxMessage.MAX_PAYLOAD)
            throw new IllegalStateException("Email " + email.template() + " is too big for the outbox ("
                    + payload.length() + " characters)");
        outbox.save(new OutboxMessage(id.toString(), TYPE, payload, now));
    }
}
