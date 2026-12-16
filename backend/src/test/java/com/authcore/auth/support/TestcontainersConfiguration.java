package com.authcore.auth.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.util.Random;

import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.mysql.MySQLContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;

import com.authcore.auth.notification.QueueConfig;

/**
 * A real database, Redis and RabbitMQ for the integration tests, started once and shared by
 * every test class that uses the same Spring context. The images match docker-compose.yml
 * (and docker-compose.postgres.yml).
 *
 * <p>The database is MySQL, or PostgreSQL when DB_TYPE is postgresql, as for the app:
 * {@code ./mvnw verify -DDB_TYPE=postgresql}. CI runs the tests on both.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {
    private static final Random RANDOM = new Random();

    /**
     * Every request comes from a different address, unless the test sets one: otherwise all
     * tests together would share the limits of 127.0.0.1.
     */
    @Bean
    MockMvcBuilderCustomizer randomAddresses() {
        return builder -> builder.defaultRequest(get("/").with(request -> {
            request.setRemoteAddr("10." + RANDOM.nextInt(256) + "." + RANDOM.nextInt(256) + "." + RANDOM.nextInt(256));
            return request;
        }));
    }

    @Bean
    @ServiceConnection
    @ConditionalOnProperty(name = "auth.database.type", havingValue = "mysql")
    MySQLContainer mysqlContainer() {
        return new MySQLContainer(DockerImageName.parse("mysql:8.4"));
    }

    @Bean
    @ServiceConnection
    @ConditionalOnProperty(name = "auth.database.type", havingValue = "postgresql")
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"));
    }

    @Bean
    @ServiceConnection(name = "redis")
    GenericContainer<?> redisContainer() {
        return new GenericContainer<>(DockerImageName.parse("redis:7.4-alpine")).withExposedPorts(6379);
    }

    /** The outbox's relay publishes the emails to it. */
    @Bean
    @ServiceConnection
    RabbitMQContainer rabbitMqContainer() {
        return new RabbitMQContainer(DockerImageName.parse("rabbitmq:4-management-alpine"));
    }

    /**
     * The queue the notification service declares (with its arguments), so the relay's
     * messages are routed somewhere, as in production. Nothing reads it here.
     */
    @Bean
    Declarables notificationServiceQueue() {
        Queue email = QueueBuilder.durable(NOTIFICATION_QUEUE)
                .deadLetterExchange("").deadLetterRoutingKey(NOTIFICATION_QUEUE + ".dlq").build();
        return new Declarables(email, QueueBuilder.durable(NOTIFICATION_QUEUE + ".dlq").build(),
                BindingBuilder.bind(email).to(new DirectExchange(QueueConfig.EXCHANGE, true, false)).with(QueueConfig.ROUTING_KEY));
    }

    public static final String NOTIFICATION_QUEUE = "notifications.email";
}
