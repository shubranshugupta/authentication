package com.authcore.auth.discovery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.ServerSocket;
import java.security.KeyPair;
import java.time.Instant;
import java.util.Date;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.authcore.auth.support.IntegrationTest;

import io.jsonwebtoken.Jwts;

/**
 * Another app checks AuthCore's access tokens the standard way: with Spring Security's own
 * JWT decoder, given the issuer or the key set's address, and nothing of AuthCore's.
 *
 * <p>A real server on a port of its own, so that the decoder can fetch the keys over HTTP,
 * and the issuer is that server's address.
 */
@SpringBootTest(webEnvironment = WebEnvironment.DEFINED_PORT)
class OtherAppsTests extends IntegrationTest {
    private static final int PORT = freePort();
    private static final String ISSUER = "http://localhost:" + PORT;

    @DynamicPropertySource
    static void realServer(DynamicPropertyRegistry registry) {
        registry.add("server.port", () -> PORT);
        registry.add("management.server.port", () -> 0);
        registry.add("auth.public-url", () -> ISSUER);
    }

    /** As spring.security.oauth2.resourceserver.jwt.issuer-uri sets it up. */
    @Test
    void springsDecoderChecksTokensGivenOnlyTheIssuer() throws Exception {
        JwtDecoder decoder = JwtDecoders.fromIssuerLocation(ISSUER);
        String email = uniqueEmail();

        Jwt token = decoder.decode(registerVerifiedUserAndLogin(email));

        assertThat(token.getSubject()).isEqualTo(user(email).getPublicId().toString());
        assertThat(token.getIssuer()).hasToString(ISSUER);
    }

    /** As spring.security.oauth2.resourceserver.jwt.jwk-set-uri sets it up, plus the audience. */
    @Test
    void springsDecoderRefusesTamperedExpiredAndForeignTokens() throws Exception {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(ISSUER + "/.well-known/jwks.json").build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(ISSUER),
                new JwtClaimValidator<List<String>>("aud", audience -> audience != null && audience.contains("authcore"))));
        String accessToken = registerVerifiedUserAndLogin(uniqueEmail());
        String[] parts = accessToken.split("\\.");
        KeyPair other = Jwts.SIG.RS256.keyPair().build();

        assertThat(decoder.decode(accessToken).getAudience()).containsExactly("authcore");
        // Another user's id in the same token, with the same signature.
        String tampered = parts[0] + "." + Jwts.builder().claims(claims(accessToken)).subject("someone-else")
                .compact().split("\\.")[1] + "." + parts[2];
        assertThatThrownBy(() -> decoder.decode(tampered)).isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> decoder.decode(signedByServer(Jwts.builder().claims(claims(accessToken))
                .issuedAt(Date.from(Instant.now().minusSeconds(1200)))
                .expiration(Date.from(Instant.now().minusSeconds(300)))).compact()))
                .isInstanceOf(JwtException.class).hasMessageContaining("expired");
        assertThatThrownBy(() -> decoder.decode(signedByServer(Jwts.builder().claims(claims(accessToken))
                .audience().single("another-app")).compact()))
                .isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> decoder.decode(Jwts.builder().claims(claims(accessToken))
                .header().keyId(signingKeys.current().id()).and()
                .signWith(other.getPrivate(), Jwts.SIG.RS256).compact()))
                .isInstanceOf(JwtException.class);
    }

    private static int freePort() {
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
