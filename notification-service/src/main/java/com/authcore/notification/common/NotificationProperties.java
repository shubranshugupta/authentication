package com.authcore.notification.common;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/**
 * The service's own settings (application.yml, under "notification").
 *
 * @param payloadKey  NOTIFICATION_PAYLOAD_KEY: base64, exactly 32 bytes; the same as the auth
 *                    service's, which encrypts the template's values with it
 * @param mail        the sender
 * @param retryDelays how long a message waits before each new try after a temporary failure
 *                    (SMTP or Redis down); after the last one it goes to the dead-letter queue
 * @param sentIdsKept how long the ids of sent messages are remembered, to skip repeats
 */
@Validated
@ConfigurationProperties("notification")
public record NotificationProperties(
        @NotBlank String payloadKey,
        @Valid @NotNull Mail mail,
        @NotEmpty List<Duration> retryDelays,
        @NotNull Duration sentIdsKept) {

    /**
     * @param from     MAIL_FROM: an address the mail server accepts as the sender
     * @param fromName the name shown next to it
     */
    public record Mail(@NotBlank String from, @NotBlank String fromName) {
    }
}
