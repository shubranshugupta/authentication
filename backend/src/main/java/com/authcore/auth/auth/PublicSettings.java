package com.authcore.auth.auth;

import java.time.Duration;

import org.jspecify.annotations.Nullable;

import com.authcore.auth.common.AuthConfigProperties.LifetimesConfigProperties;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * What the web app needs to know before anyone logs in ({@code GET /api/v1/auth/settings}).
 * Nothing secret: anyone can read it.
 *
 * @param google    whether "Sign in with Google" is set up (GOOGLE_CLIENT_ID)
 * @param captcha   the CAPTCHA to show on the registration form; null while it's off
 * @param lifetimes the times the web app's pages tell users (auth.lifetimes)
 */
public record PublicSettings(boolean google, @JsonInclude(JsonInclude.Include.ALWAYS) @Nullable Captcha captcha,
        Lifetimes lifetimes) {

    /** ISO 8601 durations, e.g. "PT15M" or "P7D". */
    public record Lifetimes(String verificationLink, String passwordResetCode, String accountDeletionCode,
            String emailChangeCode, String emailChangeUndoLink, String sessionIdle, String sessionMax) {

        static Lifetimes of(LifetimesConfigProperties lifetimes) {
            return new Lifetimes(iso(lifetimes.getVerificationLink()), iso(lifetimes.getPasswordResetCode()),
                    iso(lifetimes.getAccountDeletionCode()), iso(lifetimes.getEmailChangeCode()),
                    iso(lifetimes.getEmailChangeUndoLink()), iso(lifetimes.getSessionIdle()),
                    iso(lifetimes.getSessionMax()));
        }

        /**
         * Whole days over one as "P7D" rather than Duration's "PT168H"; a day as "PT24H",
         * which the pages say as "24 hours", like the emails (TokenPurpose#inWords).
         */
        private static String iso(Duration lifetime) {
            long seconds = lifetime.toSeconds();
            return seconds % 86400 == 0 && seconds > 86400 ? "P" + seconds / 86400 + "D" : lifetime.toString();
        }
    }

    /**
     * @param provider only "turnstile" (Cloudflare Turnstile) so far
     * @param siteKey  the public key the widget is shown with
     */
    public record Captcha(String provider, String siteKey) {
        public static final String TURNSTILE = "turnstile";
    }
}
