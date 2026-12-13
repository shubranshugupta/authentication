package com.authcore.notification;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Sends the emails that the auth service asks for. They arrive as messages on RabbitMQ
 * (queue notifications.email), with the template's values encrypted; this service renders
 * the template and sends it over SMTP. See README.md.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class NotificationApplication {
    public static void main(String[] args) {
        SpringApplication.run(NotificationApplication.class, args);
    }
}
