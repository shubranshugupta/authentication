package com.authcore.auth.security;

import java.util.UUID;

/**
 * What a valid access token says.
 *
 * @param userId the user's public id (the "sub"), not the integer one
 */
public record AccessToken(UUID userId, int tokenVersion, Long sessionId) {
}
