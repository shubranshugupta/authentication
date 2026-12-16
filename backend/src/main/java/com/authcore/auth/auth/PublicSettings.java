package com.authcore.auth.auth;

import org.jspecify.annotations.Nullable;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * What the web app needs to know before anyone logs in ({@code GET /api/v1/auth/settings}).
 * Nothing secret: anyone can read it.
 *
 * @param google  whether "Sign in with Google" is set up (GOOGLE_CLIENT_ID)
 * @param captcha the CAPTCHA to show on the registration form; null while it's off
 */
public record PublicSettings(boolean google, @JsonInclude(JsonInclude.Include.ALWAYS) @Nullable Captcha captcha) {

    /**
     * @param provider only "turnstile" (Cloudflare Turnstile) so far
     * @param siteKey  the public key the widget is shown with
     */
    public record Captcha(String provider, String siteKey) {
        public static final String TURNSTILE = "turnstile";
    }
}
