package com.authcore.auth.common;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Stream;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.validation.annotation.Validated;

import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.io.DecodingException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

@Data
@Validated
@Configuration
@ConfigurationProperties("auth")
public class AuthConfigProperties {
    /**
     * The name users see (APP_NAME): in the email subjects, in authenticator apps
     * (TOTP_ISSUER's default) and in the API docs. One line: it goes into email headers.
     */
    @NotBlank
    @Size(max = 64)
    @Pattern(regexp = "[^\\p{Cntrl}]*", message = "must not contain line breaks or other control characters")
    private String appName = "AuthCore";

    /**
     * Where the web app runs. Emails link to its pages, so it's validated at startup: an
     * unset FRONTEND_URL would otherwise only show up as broken links.
     */
    private String frontendUrl;

    @AssertTrue(message = "auth.frontend-url (FRONTEND_URL) must be a URL like https://app.example.com")
    public boolean isFrontendUrlValid() {
        try {
            URI url = new URI(String.valueOf(frontendUrl));
            return ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) && url.getHost() != null
                    && url.getQuery() == null && url.getFragment() == null;
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /**
     * Where the API is reachable from outside, e.g. https://auth.example.com (PUBLIC_URL). The
     * issuer of access tokens, unless JWT_ISSUER says otherwise, and the address other apps
     * find the public keys at. Chosen once: changing it makes every access token invalid, and
     * every app that checks them must be told.
     */
    private String publicUrl;

    @AssertTrue(message = "auth.public-url (PUBLIC_URL) must be a URL like https://auth.example.com")
    public boolean isPublicUrlValid() {
        try {
            URI url = new URI(String.valueOf(publicUrl));
            return ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) && url.getHost() != null
                    && url.getQuery() == null && url.getFragment() == null && url.getUserInfo() == null;
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /** An address of the API, e.g. "/.well-known/jwks.json". */
    public String publicAddress(String path) {
        return StringUtils.trimTrailingCharacter(publicUrl, '/') + path;
    }

    /**
     * The "iss" of every access token: JWT_ISSUER if it's set, otherwise PUBLIC_URL without a
     * trailing slash. Apps compare it exactly, character by character.
     */
    public String issuer() {
        return StringUtils.hasText(token.getIssuer()) ? token.getIssuer().strip() : publicAddress("");
    }

    /** A page of the web app, e.g. "/verify-email". */
    public String frontendPage(String path) {
        return StringUtils.trimTrailingCharacter(frontendUrl, '/') + path;
    }

    /**
     * Emails that get the ADMIN role: at registration, and for existing users at
     * startup. This is how the first admins are created; they can make others admins.
     */
    private List<String> adminEmails = new ArrayList<>();
    @Valid
    private TokenConfigProperties token = new TokenConfigProperties();
    private CorsConfigProperties cors = new CorsConfigProperties();

    /** Whether this email is listed in auth.admin-emails (case-insensitive). */
    public boolean isAdminEmail(String email) {
        return email != null && adminEmails.stream()
                .anyMatch(admin -> admin.trim().toLowerCase(Locale.ROOT).equals(email.trim().toLowerCase(Locale.ROOT)));
    }

    @Valid
    private CookieConfigProperties cookie = new CookieConfigProperties();
    @Valid
    private TotpConfigProperties totp = new TotpConfigProperties();
    @Valid
    private GoogleConfigProperties google = new GoogleConfigProperties();
    @Valid
    private NotificationsConfigProperties notifications = new NotificationsConfigProperties();
    @Valid
    private CaptchaConfigProperties captcha = new CaptchaConfigProperties();
    @Valid
    private LifetimesConfigProperties lifetimes = new LifetimesConfigProperties();

    /**
     * How long everything AuthCore hands out keeps working (auth.lifetimes in
     * application.yml). The defaults here are the same as there.
     */
    @Data
    @NoArgsConstructor
    public static class LifetimesConfigProperties {
        /** The access token sent with every request. */
        private Duration accessToken = Duration.ofMinutes(15);
        /** A session ends after this long unused... */
        private Duration sessionIdle = Duration.ofDays(7);
        /** ...and this long after the login at the latest, however often it's used. */
        private Duration sessionMax = Duration.ofDays(30);
        /** A device not seen for this long counts as new again ("new sign-in" email). */
        private Duration rememberedDevice = Duration.ofDays(90);
        private Duration verificationLink = Duration.ofHours(24);
        private Duration passwordResetCode = Duration.ofMinutes(15);
        private Duration accountDeletionCode = Duration.ofMinutes(10);
        /** The code sent to the new address. */
        private Duration emailChangeCode = Duration.ofMinutes(15);
        /** The link sent to the old address, which changes the email back. */
        private Duration emailChangeUndoLink = Duration.ofDays(7);
        /** Time to type the authenticator code after the password. */
        private Duration twoFactorLogin = Duration.ofMinutes(5);
        /** Time to finish signing in at Google. */
        private Duration googleSignIn = Duration.ofMinutes(5);
        /** The one-time code that brings the browser back from Google to the web app. */
        private Duration googleSignInHandover = Duration.ofMinutes(1);

        @AssertTrue(message = "every auth.lifetimes value must be longer than 0")
        public boolean isEveryLifetimePositive() {
            return Stream.of(accessToken, sessionIdle, sessionMax, rememberedDevice, verificationLink,
                    passwordResetCode, accountDeletionCode, emailChangeCode, emailChangeUndoLink, twoFactorLogin,
                    googleSignIn, googleSignInHandover).allMatch(lifetime -> lifetime != null && lifetime.isPositive());
        }

        @AssertTrue(message = "auth.lifetimes.session-idle must not be longer than auth.lifetimes.session-max")
        public boolean isSessionIdleWithinMax() {
            return sessionIdle == null || sessionMax == null || sessionIdle.compareTo(sessionMax) <= 0;
        }
    }

    /**
     * Cloudflare Turnstile on the registration form, so that bots can't sign up. Off while
     * the secret key is empty. Keys: Cloudflare dashboard, Turnstile, "Add widget".
     */
    @Data
    @NoArgsConstructor
    public static class CaptchaConfigProperties {
        /** Public: the web app needs it to show the widget. */
        private String siteKey;

        @ToString.Exclude
        private String secretKey;

        /** Where tokens are checked. Another address only for tests. */
        @NotBlank
        private String verifyUrl = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

        /** How long a check may take before registration fails with CAPTCHA_UNAVAILABLE. */
        @NotNull
        private Duration timeout = Duration.ofSeconds(5);

        public boolean isEnabled() {
            return secretKey != null && !secretKey.isBlank();
        }

        @AssertTrue(message = "auth.captcha.site-key (CAPTCHA_SITE_KEY) is needed with CAPTCHA_SECRET_KEY")
        public boolean isSiteKeyGivenIfEnabled() {
            return !isEnabled() || (siteKey != null && !siteKey.isBlank());
        }
    }

    /**
     * Signing in with Google (F5). Off unless a client id is set; then the secret is needed
     * too. The redirect URI to register at Google is
     * {@code https://<api host>/api/v1/auth/oauth2/callback/google}.
     */
    @Data
    @NoArgsConstructor
    public static class GoogleConfigProperties {
        private String clientId;

        @ToString.Exclude
        private String clientSecret;

        /**
         * Another OpenID provider in Google's place, found through its discovery document:
         * for tests. Empty for Google itself.
         */
        private String issuerUri;

        public boolean isEnabled() {
            return clientId != null && !clientId.isBlank();
        }

        @AssertTrue(message = "auth.google.client-secret (GOOGLE_CLIENT_SECRET) is needed with GOOGLE_CLIENT_ID")
        public boolean isSecretGivenIfEnabled() {
            return !isEnabled() || (clientSecret != null && !clientSecret.isBlank());
        }
    }

    /** Two-factor authentication with an authenticator app (F5). */
    @Data
    @NoArgsConstructor
    public static class TotpConfigProperties {
        private static final int KEY_BYTES = 32;

        /** Encrypts the users' TOTP secrets. Changing it makes every one of them unusable. */
        @ToString.Exclude
        private String encryptionKey;

        /** The name authenticator apps show next to the codes. */
        @NotBlank
        private String issuer = "AuthCore";

        // On a boolean, like the JWT key: the startup error must not print the key.
        @AssertTrue(message = "auth.totp.encryption-key (TOTP_ENCRYPTION_KEY) must be a base64 key of exactly "
                + KEY_BYTES + " bytes")
        public boolean isEncryptionKeyValid() {
            try {
                return encryptionKey != null && Decoders.BASE64.decode(encryptionKey).length == KEY_BYTES;
            } catch (DecodingException e) {
                return false;
            }
        }
    }

    /**
     * Validated at startup: an unset JWT_SECRET_KEY is bound as the literal text
     * "${JWT_SECRET_KEY}" and would only fail at the first login.
     */
    @Data
    @NoArgsConstructor
    public static class TokenConfigProperties {
        private static final int MIN_SECRET_KEY_BYTES = 32;

        /** Signs the login challenges and the Google sign-in state; never an access token. */
        @ToString.Exclude
        private String secretKey;
        /** JWT_SIGNING_KEYS: PEM files with the RSA keys that sign access tokens (SigningKeys). */
        private List<String> signingKeys = new ArrayList<>();
        /** The dev profile's signing key, used when JWT_SIGNING_KEYS is empty. */
        private @Nullable String devKeyFile;
        /** JWT_ISSUER: the "iss" of every access token, if not PUBLIC_URL (see issuer()). */
        private @Nullable String issuer;
        /**
         * JWT_AUDIENCE: the "aud" of every access token, one or more names separated by
         * commas, e.g. the APIs the tokens are for. AuthCore refuses tokens without all of them.
         */
        private List<String> audience = new ArrayList<>();

        /** The audiences, without blanks around them. */
        public List<String> audiences() {
            return audience.stream().map(String::strip).filter(name -> !name.isEmpty()).toList();
        }

        @AssertTrue(message = "auth.token.audience (JWT_AUDIENCE) must name at least one audience")
        public boolean isAudienceGiven() {
            return audience != null && !audiences().isEmpty();
        }

        // A check on a boolean, not on the field: the startup error prints the rejected
        // value, and that must not be the key.
        @AssertTrue(message = "auth.token.secret-key (JWT_SECRET_KEY) must be a base64 key of at least "
                + MIN_SECRET_KEY_BYTES + " bytes")
        public boolean isSecretKeyValid() {
            try {
                return secretKey != null && Decoders.BASE64.decode(secretKey).length >= MIN_SECRET_KEY_BYTES;
            } catch (DecodingException e) {
                return false;
            }
        }
    }

    @Data
    @NoArgsConstructor
    public static class CorsConfigProperties {
        private List<String> allowedOrigins;
        private List<String> allowedMethods;
        private List<String> allowedHeaders;
    }

    /**
     * Attributes of the refresh-token cookie. Defaults suit a frontend on the same site
     * as the API (localhost:3000 calling localhost:8080 counts as the same site). A
     * frontend on a different domain needs same-site None, which browsers only accept
     * together with secure.
     */
    @Data
    @NoArgsConstructor
    public static class CookieConfigProperties {
        private static final Set<String> SAME_SITE_VALUES = Set.of("Strict", "Lax", "None");

        private boolean secure = true;
        private String sameSite = "Strict";

        @AssertTrue(message = "auth.cookie.same-site must be Strict, Lax or None")
        public boolean isSameSiteValid() {
            return SAME_SITE_VALUES.contains(sameSite);
        }

        @AssertTrue(message = "auth.cookie.same-site=None requires auth.cookie.secure=true (browsers reject it otherwise)")
        public boolean isSameSiteNoneSecure() {
            return !"None".equals(sameSite) || secure;
        }
    }

    /**
     * Emails go out through the notification service: written to the outbox (OutboxWriter)
     * and published to RabbitMQ (OutboxRelay). The rest of the app only publishes
     * EmailRequested.
     */
    @Data
    @NoArgsConstructor
    public static class NotificationsConfigProperties {
        /**
         * NOTIFICATION_PAYLOAD_KEY: base64, exactly 32 bytes, the same as the notification
         * service's. Encrypts the template's values (codes, links) in each message.
         */
        @ToString.Exclude
        private String payloadKey;

        @AssertTrue(message = "auth.notifications.payload-key (NOTIFICATION_PAYLOAD_KEY) must be base64 of exactly "
                + "32 bytes, the same as the notification service's. Generate one with: openssl rand -base64 32")
        public boolean isPayloadKeyValid() {
            try {
                return payloadKey != null && Decoders.BASE64.decode(payloadKey.strip()).length == 32;
            } catch (DecodingException e) {
                return false;
            }
        }
    }
}
