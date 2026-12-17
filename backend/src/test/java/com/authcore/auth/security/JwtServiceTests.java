package com.authcore.auth.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.user.Role;
import com.authcore.auth.user.User;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;

/** What access tokens say, for the settings AuthCore's own tests don't use. */
class JwtServiceTests {
    private static final SigningKeys KEYS = new SigningKeys(null, null);
    private static final TokenUser JANE = new TokenUser(UUID.randomUUID(), "jane@example.com", false, "Jane", Role.ADMIN);

    @Test
    void tokensAreForEveryAudienceInJwtAudience() {
        String token = jwtService(List.of("orders-api", "billing-api")).generateToken(JANE, 0, 1L);

        assertThat(claims(token).getAudience()).containsExactlyInAnyOrder("orders-api", "billing-api");
        assertThat(jwtService(List.of("orders-api", "billing-api")).parse(token).userId()).isEqualTo(JANE.id());
    }

    /** Another environment, sharing the key by mistake, for another audience. */
    @Test
    void tokensWithoutEveryAudienceAreRefused() {
        String forOrdersOnly = jwtService(List.of("orders-api")).generateToken(JANE, 0, 1L);

        assertThatThrownBy(() -> jwtService(List.of("orders-api", "billing-api")).parse(forOrdersOnly))
                .isInstanceOf(InvalidTokenException.class);
    }

    @Test
    void theClaimsComeFromTheUser() {
        Claims claims = claims(jwtService(List.of("authcore")).generateToken(JANE, 3, 42L));

        assertThat(claims.getSubject()).isEqualTo(JANE.id().toString());
        assertThat(claims.get("email", String.class)).isEqualTo("jane@example.com");
        assertThat(claims.get("email_verified", Boolean.class)).isFalse();
        assertThat(claims.get("name", String.class)).isEqualTo("Jane");
        assertThat(claims.get("roles", List.class)).containsExactly("ADMIN");
        assertThat(claims.get("ver", Integer.class)).isEqualTo(3);
        assertThat(claims.get("sid", Long.class)).isEqualTo(42L);
    }

    @Test
    void theNameIsTheFirstAndTheLastName() {
        assertThat(TokenUser.of(user(" Jane ", " Doe ")).name()).isEqualTo("Jane Doe");
        assertThat(TokenUser.of(user("Jane", null)).name()).isEqualTo("Jane");
        assertThat(TokenUser.of(user("Jane", " ")).name()).isEqualTo("Jane");
    }

    @Test
    void neitherTheEmailNorTheNameIsLogged() {
        assertThat(JANE.toString()).doesNotContain("jane@example.com", "Jane");
    }

    private static User user(String firstName, String lastName) {
        return User.builder().publicId(UUID.randomUUID()).firstName(firstName).lastName(lastName)
                .email("jane@example.com").role(Role.USER).enabled(true).build();
    }

    private static JwtService jwtService(List<String> audiences) {
        AuthConfigProperties properties = new AuthConfigProperties();
        properties.setPublicUrl("https://auth.example.com");
        properties.getToken().setAudience(audiences);
        properties.getLifetimes().setAccessToken(Duration.ofMinutes(15));
        return new JwtService(properties, KEYS);
    }

    private static Claims claims(String token) {
        return Jwts.parser().verifyWith(KEYS.current().publicKey()).build().parseSignedClaims(token).getPayload();
    }
}
