package com.authcore.auth.security;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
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

    private static final String VERSION = "ver";
    private static final String SESSION = "sid";

    private final AuthConfigProperties.TokenConfigProperties settings;
    private final String issuer;
    private final Duration lifetime;
    private final SigningKeys keys;
    private final JwtParser parser;

    public JwtService(AuthConfigProperties authConfigProperties, SigningKeys keys) {
        this.settings = authConfigProperties.getToken();
        this.issuer = authConfigProperties.issuer();
        this.lifetime = authConfigProperties.getLifetimes().getAccessToken();
        this.keys = keys;
        // The key the token names, if it's one of ours. A token without one (such as those
        // signed with JWT_SECRET_KEY before RS256), or with an unknown one, is refused. An
        // RSA key only checks RSA signatures: a token "signed" with HS256 and the public key
        // as the secret is refused too.
        // Issuer and audience: a token that another environment signed with the same key
        // isn't accepted here.
        this.parser = Jwts.parser()
                .keyLocator(header -> keys.find(header instanceof ProtectedHeader signed ? signed.getKeyId() : null)
                        .map(SigningKeys.SigningKey::publicKey)
                        .orElseThrow(() -> new InvalidTokenException(INVALID_TOKEN)))
                .requireIssuer(issuer)
                .requireAudience(settings.getAudience())
                .build();
    }

    public String generateToken(AccessToken token) {
        Instant now = Instant.now();
        SigningKeys.SigningKey key = keys.current();
        return Jwts.builder()
                .header().keyId(key.id()).and()
                .id(UUID.randomUUID().toString())
                .issuer(issuer)
                .audience().add(settings.getAudience()).and()
                // The public id, not the email: an email can belong to another account later.
                .subject(token.userId().toString())
                .claim(VERSION, token.tokenVersion())
                .claim(SESSION, token.sessionId())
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
            return new AccessToken(UUID.fromString(claims.getSubject()), version, session);
        } catch (ExpiredJwtException e) {
            throw new TokenExpireException("The access token has expired.", e);
        } catch (JwtException | IllegalArgumentException e) { // includes a subject that isn't a UUID
            throw new InvalidTokenException(INVALID_TOKEN, e);
        }
    }
}
