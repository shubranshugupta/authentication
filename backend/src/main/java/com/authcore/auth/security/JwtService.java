package com.authcore.auth.security;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.authcore.auth.common.AuthConfigProperties;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.ProtectedHeader;

/**
 * Creates and checks the access tokens: JWTs signed with RS256 by the current one of the
 * {@link SigningKeys}, whose id each token names in its header ("kid"). Other apps check them
 * with the public keys alone.
 */
@Service
public class JwtService {
    public static final String INVALID_TOKEN = "The access token is invalid.";

    // For other apps: who the user is. Standard names (OpenID Connect), except "roles".
    static final String EMAIL = "email";
    static final String EMAIL_VERIFIED = "email_verified";
    static final String NAME = "name";
    static final String ROLES = "roles";
    // For AuthCore itself: whether the token was revoked since (JwtAuthFilter).
    private static final String VERSION = "ver";
    private static final String SESSION = "sid";

    /** Every claim of an access token. */
    public static final List<String> CLAIMS = List.of("iss", "sub", "aud", "exp", "iat", "jti", EMAIL, EMAIL_VERIFIED,
            NAME, ROLES, SESSION, VERSION);

    private final String issuer;
    private final List<String> audiences;
    private final Duration lifetime;
    private final SigningKeys keys;
    private final JwtParser parser;

    public JwtService(AuthConfigProperties authConfigProperties, SigningKeys keys) {
        this.issuer = authConfigProperties.issuer();
        this.audiences = authConfigProperties.getToken().audiences();
        this.lifetime = authConfigProperties.getLifetimes().getAccessToken();
        this.keys = keys;
        // The key the token names, if it's one of ours. A token without one (such as those
        // signed with JWT_SECRET_KEY before RS256), or with an unknown one, is refused. An
        // RSA key only checks RSA signatures: a token "signed" with HS256 and the public key
        // as the secret is refused too.
        // The issuer: a token that another environment signed with the same key isn't
        // accepted here.
        this.parser = Jwts.parser()
                .keyLocator(header -> keys.find(header instanceof ProtectedHeader signed ? signed.getKeyId() : null)
                        .map(SigningKeys.SigningKey::publicKey)
                        .orElseThrow(() -> new InvalidTokenException(INVALID_TOKEN)))
                .requireIssuer(issuer)
                .build();
    }

    /**
     * @param tokenVersion the user's, so that raising it ends this token (H6)
     * @param sessionId    the session it belongs to, so that ending that ends this token
     */
    public String generateToken(TokenUser user, int tokenVersion, Long sessionId) {
        Instant now = Instant.now();
        SigningKeys.SigningKey key = keys.current();
        return Jwts.builder()
                .header().keyId(key.id()).and()
                .id(UUID.randomUUID().toString())
                .issuer(issuer)
                .audience().add(audiences).and()
                // The public id, not the email: an email can belong to another account later.
                .subject(user.id().toString())
                .claim(EMAIL, user.email())
                .claim(EMAIL_VERIFIED, user.emailVerified())
                .claim(NAME, user.name())
                .claim(ROLES, List.of(user.role().name()))
                .claim(VERSION, tokenVersion)
                .claim(SESSION, sessionId)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(lifetime)))
                .signWith(key.privateKey(), Jwts.SIG.RS256)
                .compact();
    }

    /**
     * Checks the signature, the expiry and that nothing is missing. Whether the token was
     * revoked since is checked by JwtAuthFilter.
     *
     * @throws TokenExpireException  if the token was valid once
     * @throws InvalidTokenException if it was never valid: wrong signature, or not a JWT
     */
    public AccessToken parse(String token) {
        try {
            Claims claims = parser.parseSignedClaims(token).getPayload();
            Integer version = claims.get(VERSION, Integer.class);
            Long session = claims.get(SESSION, Long.class);
            // The parser accepts a token without an expiry; this server never issues one.
            if (claims.getSubject() == null || claims.getExpiration() == null || version == null || session == null)
                throw new InvalidTokenException(INVALID_TOKEN);
            // For all of JWT_AUDIENCE, as the tokens issued now are: a token that another
            // environment signed with the same key isn't accepted here.
            if (claims.getAudience() == null || !claims.getAudience().containsAll(audiences))
                throw new InvalidTokenException(INVALID_TOKEN);
            return new AccessToken(UUID.fromString(claims.getSubject()), version, session);
        } catch (ExpiredJwtException e) {
            throw new TokenExpireException("The access token has expired.", e);
        } catch (JwtException | IllegalArgumentException e) { // includes a subject that isn't a UUID
            throw new InvalidTokenException(INVALID_TOKEN, e);
        }
    }
}
