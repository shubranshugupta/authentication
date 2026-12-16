package com.authcore.notification.common;

import java.time.Duration;
import java.util.List;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The service's own settings (application.yml, under "notification").
 *
 * @param payloadKey  NOTIFICATION_PAYLOAD_KEY: base64, exactly 32 bytes; the same as the auth
 *                    service's, which encrypts the template's values with it
 * @param mail        the sender
 * @param retryDelays how long a message waits before each new try after a temporary failure
 *                    (SMTP or Redis down); after the last one it goes to the dead-letter queue
 * @param sentIdsKept how long the ids of sent messages are remembered, to skip repeats
 * @param branding    the company's name, logo and templates
 */
@Validated
@ConfigurationProperties("notification")
public record NotificationProperties(
        @NotBlank String payloadKey,
        @Valid @NotNull Mail mail,
        @NotEmpty List<Duration> retryDelays,
        @NotNull Duration sentIdsKept,
        @Valid @NotNull Branding branding) {

    /**
     * What makes the emails a company's own. BrandingCheck checks the files at startup.
     *
     * @param appName       APP_NAME: in every email, as {@code ${appName}}; one line
     * @param logoPath      EMAIL_LOGO_PATH: a PNG or JPEG file shown in every email as
     *                      {@code cid:logo}; empty for AuthCore's own
     * @param templatesPath TEMPLATES_PATH: a folder of templates that replace the built-in
     *                      ones with the same file names; empty for the built-in ones only
     */
    public record Branding(
            @NotBlank @Size(max = 64)
            @Pattern(regexp = "[^\\p{Cntrl}]*", message = "must not contain line breaks or other control characters")
            String appName,
            @Nullable String logoPath,
            @Nullable String templatesPath) {

        public boolean hasLogo() {
            return logoPath != null && !logoPath.isBlank();
        }

        public boolean hasTemplates() {
            return templatesPath != null && !templatesPath.isBlank();
        }
    }

    /**
     * @param from     MAIL_FROM: an address the mail server accepts as the sender
     * @param fromName the name shown next to it
     */
    public record Mail(@NotBlank String from, @NotBlank String fromName) {
    }
}
