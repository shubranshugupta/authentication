package com.authcore.auth.session;

import java.time.Duration;

import org.jspecify.annotations.Nullable;

import com.authcore.auth.security.TokenUser;

/**
 * A session that was just opened or refreshed.
 *
 * @param user         what the access token says about the user
 * @param refreshToken the new refresh token; null if the client already has it
 * @param validFor     how long the refresh token lasts
 */
public record SessionTokens(Integer userId, TokenUser user, int tokenVersion, Long sessionId, @Nullable String refreshToken,
        Duration validFor) {
    /** Leaves the token out: logs must not contain it (H2). */
    @Override
    public String toString() {
        return "SessionTokens[sessionId=" + sessionId + "]";
    }
}
