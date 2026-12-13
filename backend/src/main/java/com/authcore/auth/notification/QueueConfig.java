package com.authcore.auth.notification;

import org.springframework.amqp.core.DirectExchange;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Where queue mode publishes the emails: the exchange authcore.notifications, routing key
 * "email" (the notification service's contract).
 *
 * <p>The exchange is declared here too, with the notification service's arguments, so the
 * relay can publish whichever service starts first. The queue isn't: it belongs to the
 * notification service. Until it exists, a message has nowhere to go, RabbitMQ returns
 * it, and its row waits in the outbox; nothing is lost.
 */
@Configuration
@ConditionalOnProperty(prefix = "auth.notifications", name = "mode", havingValue = "queue", matchIfMissing = true)
public class QueueConfig {
    public static final String EXCHANGE = "authcore.notifications";
    public static final String ROUTING_KEY = "email";

    @Bean
    DirectExchange notificationsExchange() {
        return new DirectExchange(EXCHANGE, true, false);
    }
}
