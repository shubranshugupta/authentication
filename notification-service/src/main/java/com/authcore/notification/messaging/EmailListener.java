package com.authcore.notification.messaging;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.stereotype.Component;

import com.authcore.notification.common.NotificationProperties;
import com.authcore.notification.dedupe.SentMessages;
import com.authcore.notification.email.EmailRenderer;
import com.authcore.notification.email.EmailSender;
import com.authcore.notification.security.PayloadCipher;
import com.rabbitmq.client.Channel;

import io.micrometer.core.instrument.MeterRegistry;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Takes the messages from notifications.email and sends their emails.
 *
 * <ol>
 * <li>Checks the message (version, fields); a broken one goes to the dead-letter queue.</li>
 * <li>Skips it if its id was sent already: it can arrive twice.</li>
 * <li>Decrypts the values, renders the template, sends over SMTP.</li>
 * <li>Remembers the id, then acknowledges. A message is acknowledged only once it has been
 * sent, moved to a retry queue or to the dead-letter queue, so none is lost if the
 * service stops in between; at worst one is sent twice.</li>
 * </ol>
 *
 * A temporary failure (SMTP or Redis down, a timeout) moves the message to the next retry
 * queue; after the last one, to the dead-letter queue. The thread never waits, so other
 * messages go on being sent meanwhile.
 *
 * <p>Logs and dead letters name the message's id and template, never its address or values.
 */
@Component
public class EmailListener {
    static final String ATTEMPT = "x-attempt";
    static final String ERROR = "x-error";
    static final String FAILED_AT = "x-failed-at";

    private static final Logger log = LoggerFactory.getLogger(EmailListener.class);

    private final JsonMapper json;
    private final PayloadCipher cipher;
    private final SentMessages sentMessages;
    private final EmailRenderer renderer;
    private final EmailSender sender;
    private final RabbitTemplate rabbit;
    private final MeterRegistry meters;
    private final List<Duration> retryDelays;

    public EmailListener(JsonMapper json, PayloadCipher cipher, SentMessages sentMessages, EmailRenderer renderer,
            EmailSender sender, RabbitTemplate rabbit, MeterRegistry meters, NotificationProperties properties) {
        this.json = json;
        this.cipher = cipher;
        this.sentMessages = sentMessages;
        this.renderer = renderer;
        this.sender = sender;
        this.rabbit = rabbit;
        this.meters = meters;
        this.retryDelays = properties.retryDelays();
    }

    @RabbitListener(queues = RabbitConfig.EMAIL_QUEUE)
    public void on(Message message, Channel channel) throws IOException {
        long tag = message.getMessageProperties().getDeliveryTag();
        int attempt = attempt(message);
        String template = "unknown";
        String id = id(message);
        try {
            EmailMessage email = EmailMessage.parse(json, message.getBody());
            template = email.template();
            id = email.id().toString();
            if (sentMessages.wasSent(email.id())) {
                log.info("Email {} ({}) skipped: it was sent already", template, email.id());
                count(template, "duplicate");
            } else {
                sender.send(email.to(), email.subject(), renderer.render(template, values(email)));
                remember(email);
                log.info("Email {} ({}) sent", template, email.id());
                count(template, "sent");
            }
        } catch (PermanentFailure | PayloadCipher.UndecryptableException e) {
            if (!deadLetter(message, channel, attempt, e.getMessage(), template, id))
                return;
        } catch (RuntimeException e) {
            // Its message may hold the address (an SMTP reply): only its type is logged.
            if (attempt <= retryDelays.size()) {
                Duration delay = retryDelays.get(attempt - 1);
                log.warn("Email {} ({}) failed ({}); try {} in {}", template, id, e.getClass().getSimpleName(),
                        attempt + 1, delay);
                if (!move(message, channel, RabbitConfig.retryQueue(delay), attempt + 1, null))
                    return;
                count(template, "retried");
            } else if (!deadLetter(message, channel, attempt,
                    "still failing after " + attempt + " tries: " + e.getClass().getSimpleName(), template, id)) {
                return;
            }
        }
        channel.basicAck(tag, false);
    }

    private Map<String, Object> values(EmailMessage email) {
        JsonNode root;
        try {
            root = json.readTree(cipher.decrypt(email.id(), email.data()));
        } catch (JacksonException e) {
            throw new PermanentFailure("data isn't JSON");
        }
        if (root == null || !root.isObject())
            throw new PermanentFailure("data isn't a JSON object");
        Map<String, Object> values = new HashMap<>();
        for (Map.Entry<String, JsonNode> value : root.properties())
            values.put(value.getKey(), value.getValue().isNull() ? null
                    : value.getValue().isString() ? value.getValue().asString() : value.getValue().toString());
        return values;
    }

    /** The email went out: a failure to remember it must not send it again. */
    private void remember(EmailMessage email) {
        try {
            sentMessages.sent(email.id());
        } catch (RuntimeException e) {
            log.warn("Email {} ({}) sent, but its id couldn't be stored: a repeat would be sent again",
                    email.template(), email.id(), e);
        }
    }

    private boolean deadLetter(Message message, Channel channel, int attempt, String reason, String template,
            String id) throws IOException {
        log.error("Email {} ({}) moved to the dead-letter queue: {}", template, id, reason);
        if (!move(message, channel, RabbitConfig.DEAD_LETTER_QUEUE, attempt, reason))
            return false;
        count(template, "dead");
        return true;
    }

    /**
     * Publishes a copy to that queue and waits for RabbitMQ to confirm it. If it can't, the
     * original goes back to notifications.email, unacknowledged, rather than being lost.
     *
     * @return whether the copy is safe, so the original can be acknowledged
     */
    private boolean move(Message message, Channel channel, String queue, int attempt, String reason)
            throws IOException {
        Message copy = MessageBuilder.fromMessage(message).build();
        copy.getMessageProperties().setHeader(ATTEMPT, attempt);
        if (reason != null) {
            copy.getMessageProperties().setHeader(ERROR, reason);
            copy.getMessageProperties().setHeader(FAILED_AT, Instant.now().toString());
        } else {
            // A retry: a dead letter that was moved back starts afresh (attempt()).
            copy.getMessageProperties().getHeaders().remove(ERROR);
            copy.getMessageProperties().getHeaders().remove(FAILED_AT);
        }
        try {
            rabbit.invoke(operations -> {
                operations.send("", queue, copy);
                operations.waitForConfirmsOrDie(10_000);
                return null;
            });
            return true;
        } catch (RuntimeException e) {
            log.error("Message {} couldn't be moved to {}; it goes back to the queue", id(message), queue, e);
            channel.basicNack(message.getMessageProperties().getDeliveryTag(), false, true);
            return false;
        }
    }

    /**
     * Which try this is. A message with {@code x-error} is a dead letter an operator moved back
     * to notifications.email once its cause was fixed (RUNBOOK.md): it gets all its tries
     * again, instead of going straight back after one more temporary failure.
     */
    private static int attempt(Message message) {
        if (message.getMessageProperties().getHeader(ERROR) != null)
            return 1;
        return message.getMessageProperties().getHeader(ATTEMPT) instanceof Number number
                ? Math.max(1, number.intValue()) : 1;
    }

    private static String id(Message message) {
        String id = message.getMessageProperties().getMessageId();
        return id != null ? id : "no id";
    }

    private void count(String template, String outcome) {
        meters.counter("notification.emails", "template", template, "outcome", outcome).increment();
    }
}
