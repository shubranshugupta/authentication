package com.authcore.notification.messaging;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarable;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.authcore.notification.common.NotificationProperties;

/**
 * The queues this service uses, declared at startup (RabbitMQ keeps existing ones):
 *
 * <pre>
 * exchange authcore.notifications --"email"--> notifications.email  (where producers publish)
 * notifications.email.retry.&lt;delay&gt;ms  --(after the delay)--> notifications.email
 * notifications.email.dlq                  (messages that can't be sent; look at them by hand)
 * </pre>
 *
 * Retry and dead-letter messages go through RabbitMQ's default exchange, which routes by
 * queue name. A retry queue's name holds its delay, so changing a delay makes a new queue
 * rather than clashing with the arguments of the old one.
 */
@Configuration
public class RabbitConfig {
    public static final String EXCHANGE = "authcore.notifications";
    public static final String ROUTING_KEY = "email";
    public static final String EMAIL_QUEUE = "notifications.email";
    public static final String DEAD_LETTER_QUEUE = "notifications.email.dlq";

    public static String retryQueue(Duration delay) {
        return EMAIL_QUEUE + ".retry." + delay.toMillis() + "ms";
    }

    @Bean
    Declarables notificationQueues(NotificationProperties properties) {
        List<Declarable> all = new ArrayList<>();
        DirectExchange exchange = new DirectExchange(EXCHANGE, true, false);
        Queue email = QueueBuilder.durable(EMAIL_QUEUE)
                // Safety net: a message rejected without being handled here lands in the
                // dead-letter queue instead of disappearing.
                .deadLetterExchange("").deadLetterRoutingKey(DEAD_LETTER_QUEUE)
                .build();
        Binding binding = BindingBuilder.bind(email).to(exchange).with(ROUTING_KEY);
        all.add(exchange);
        all.add(email);
        all.add(binding);
        all.add(QueueBuilder.durable(DEAD_LETTER_QUEUE).build());
        for (Duration delay : properties.retryDelays()) {
            // Nobody reads a retry queue: when its time is up, a message goes back to
            // notifications.email.
            all.add(QueueBuilder.durable(retryQueue(delay))
                    .ttl((int) delay.toMillis())
                    .deadLetterExchange("").deadLetterRoutingKey(EMAIL_QUEUE)
                    .build());
        }
        return new Declarables(all);
    }
}
