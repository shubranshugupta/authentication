package com.authcore.auth.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;

import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

import com.authcore.auth.common.AuthConfigProperties.CookieConfigProperties;
import com.authcore.auth.common.AuthConfigProperties.LifetimesConfigProperties;
import com.authcore.auth.common.AuthConfigProperties.TokenConfigProperties;
import com.authcore.auth.token.TokenPurpose;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;

/** Startup checks on auth.* settings (they run when Spring binds AuthConfigProperties). */
class AuthConfigPropertiesTests {
    private static final ValidatorFactory FACTORY = Validation.buildDefaultValidatorFactory();
    private static final Validator VALIDATOR = FACTORY.getValidator();

    @AfterAll
    static void close() {
        FACTORY.close();
    }

    @Test
    void cookieDefaultsAreSecureAndStrict() {
        CookieConfigProperties cookie = new CookieConfigProperties();

        assertThat(cookie.isSecure()).isTrue();
        assertThat(cookie.getSameSite()).isEqualTo("Strict");
        assertThat(VALIDATOR.validate(cookie)).isEmpty();
    }

    @Test
    void sameSiteNoneIsAllowedOnlyWithSecure() {
        CookieConfigProperties cookie = new CookieConfigProperties();
        cookie.setSameSite("None");
        assertThat(VALIDATOR.validate(cookie)).isEmpty();

        cookie.setSecure(false);
        assertThat(messages(VALIDATOR.validate(cookie)))
                .containsExactly("auth.cookie.same-site=None requires auth.cookie.secure=true (browsers reject it otherwise)");
    }

    @Test
    void unknownSameSiteValueIsRejected() {
        CookieConfigProperties cookie = new CookieConfigProperties();
        cookie.setSameSite("strict-ish");

        assertThat(messages(VALIDATOR.validate(cookie)))
                .containsExactly("auth.cookie.same-site must be Strict, Lax or None");
    }

    @Test
    void secretKeyMustBeAtLeast32BytesOfBase64() {
        String problem = "auth.token.secret-key (JWT_SECRET_KEY) must be a base64 key of at least 32 bytes";

        assertThat(VALIDATOR.validate(token(base64(32)))).isEmpty();
        assertThat(messages(VALIDATOR.validate(token(base64(31))))).containsExactly(problem);
        assertThat(messages(VALIDATOR.validate(token("")))).containsExactly(problem);
        assertThat(messages(VALIDATOR.validate(token(null)))).containsExactly(problem);
        // What an unset variable is bound as.
        assertThat(messages(VALIDATOR.validate(token("${JWT_SECRET_KEY}")))).containsExactly(problem);
    }

    /** Spring prints the rejected value when startup fails. */
    @Test
    void aRejectedSecretKeyIsNeverPrinted() {
        TokenConfigProperties weak = token("c2VjcmV0");

        assertThat(VALIDATOR.validate(weak)).extracting(violation -> String.valueOf(violation.getInvalidValue()))
                .containsExactly("false");
        assertThat(weak.toString()).doesNotContain("c2VjcmV0");
    }

    @Test
    void lifetimesMustBeLongerThanZero() {
        LifetimesConfigProperties lifetimes = new LifetimesConfigProperties();
        assertThat(VALIDATOR.validate(lifetimes)).isEmpty();

        lifetimes.setPasswordResetCode(Duration.ZERO);
        assertThat(messages(VALIDATOR.validate(lifetimes)))
                .containsExactly("every auth.lifetimes value must be longer than 0");
        lifetimes.setPasswordResetCode(Duration.ofMinutes(-5));
        assertThat(VALIDATOR.validate(lifetimes)).hasSize(1);
    }

    @Test
    void aSessionCantStayUnusedLongerThanItLastsAtMost() {
        LifetimesConfigProperties lifetimes = new LifetimesConfigProperties();
        lifetimes.setSessionIdle(Duration.ofDays(60));

        assertThat(messages(VALIDATOR.validate(lifetimes)))
                .containsExactly("auth.lifetimes.session-idle must not be longer than auth.lifetimes.session-max");
    }

    /** The defaults in the code are application.yml's, so nothing changes if one is left out. */
    @Test
    void applicationYmlHasTheSameLifetimesAsTheCode() throws Exception {
        List<PropertySource<?>> yml = new YamlPropertySourceLoader().load("application",
                new ClassPathResource("application.yml"));
        Binder binder = new Binder(ConfigurationPropertySources.from(yml));

        LifetimesConfigProperties fromYml = binder.bind("auth.lifetimes", LifetimesConfigProperties.class).get();

        assertThat(fromYml).isEqualTo(new LifetimesConfigProperties());
        assertThat(fromYml.getVerificationLink()).isEqualTo(Duration.ofHours(24));
    }

    @Test
    void lifetimesAreSaidAsPeopleSayThem() {
        assertThat(TokenPurpose.inWords(Duration.ofDays(7))).isEqualTo("7 days");
        assertThat(TokenPurpose.inWords(Duration.ofHours(48))).isEqualTo("2 days");
        assertThat(TokenPurpose.inWords(Duration.ofHours(24))).isEqualTo("24 hours");
        assertThat(TokenPurpose.inWords(Duration.ofHours(1))).isEqualTo("1 hour");
        assertThat(TokenPurpose.inWords(Duration.ofMinutes(90))).isEqualTo("90 minutes");
        assertThat(TokenPurpose.inWords(Duration.ofMinutes(1))).isEqualTo("1 minute");
        assertThat(TokenPurpose.inWords(Duration.ofSeconds(45))).isEqualTo("45 seconds");
    }

    @Test
    void accessTokensNeedAnAudience() {
        TokenConfigProperties token = token(base64(32));
        for (List<String> none : List.of(List.<String>of(), List.of(" "), List.of("", " "))) {
            token.setAudience(none);
            assertThat(messages(VALIDATOR.validate(token))).as(none.toString())
                    .containsExactly("auth.token.audience (JWT_AUDIENCE) must name at least one audience");
        }
    }

    @Test
    void accessTokensCanHaveSeveralAudiences() {
        TokenConfigProperties token = token(base64(32));
        token.setAudience(List.of("orders-api", " billing-api ", ""));

        assertThat(token.audiences()).containsExactly("orders-api", "billing-api");
        assertThat(VALIDATOR.validate(token)).isEmpty();
    }

    /** Other apps fetch the keys from it, so a wrong one must not go unnoticed. */
    @Test
    void thePublicUrlMustBeAUrl() {
        for (String valid : List.of("http://localhost:8080", "https://auth.example.com", "https://example.com/auth/"))
            assertThat(publicUrlProblems(valid)).as(valid).isEmpty();
        for (String invalid : List.of("${PUBLIC_URL}", "", "auth.example.com", "https://", "https://a.b?x=1", "https://a.b/#x",
                "https://user:secret@a.b"))
            assertThat(publicUrlProblems(invalid)).as(invalid)
                    .containsExactly("auth.public-url (PUBLIC_URL) must be a URL like https://auth.example.com");
    }

    /** Apps compare it exactly: "https://auth.example.com/" would not be the same issuer. */
    @Test
    void theIssuerIsThePublicUrlWithoutATrailingSlashUnlessJwtIssuerIsSet() {
        AuthConfigProperties properties = new AuthConfigProperties();
        properties.setPublicUrl("https://auth.example.com/");
        assertThat(properties.issuer()).isEqualTo("https://auth.example.com");
        assertThat(properties.publicAddress("/.well-known/jwks.json")).isEqualTo("https://auth.example.com/.well-known/jwks.json");

        properties.getToken().setIssuer(" ");
        assertThat(properties.issuer()).isEqualTo("https://auth.example.com");

        properties.getToken().setIssuer("https://login.example.com/");
        assertThat(properties.issuer()).isEqualTo("https://login.example.com/");
    }

    /** H4: emails link to it, so a missing or wrong one must not go unnoticed. */
    @Test
    void theFrontendUrlMustBeAUrl() {
        for (String valid : List.of("http://localhost:3000", "https://app.example.com", "https://example.com/app/"))
            assertThat(frontendUrlProblems(valid)).as(valid).isEmpty();
        // The first one is what an unset variable is bound as.
        for (String invalid : List.of("${FRONTEND_URL}", "", "app.example.com", "javascript:alert(1)", "https://", "https://a.b?x=1", "https://a.b/#x"))
            assertThat(frontendUrlProblems(invalid)).as(invalid)
                    .containsExactly("auth.frontend-url (FRONTEND_URL) must be a URL like https://app.example.com");
    }

    @Test
    void frontendPagesHaveOneSlash() {
        for (String url : List.of("https://example.com/app", "https://example.com/app/")) {
            AuthConfigProperties properties = new AuthConfigProperties();
            properties.setFrontendUrl(url);
            assertThat(properties.frontendPage("/verify-email")).isEqualTo("https://example.com/app/verify-email");
        }
    }

    private static Set<String> publicUrlProblems(String url) {
        AuthConfigProperties properties = new AuthConfigProperties();
        properties.setPublicUrl(url);
        return messages(VALIDATOR.validateProperty(properties, "publicUrlValid"));
    }

    private static Set<String> frontendUrlProblems(String url) {
        AuthConfigProperties properties = new AuthConfigProperties();
        properties.setFrontendUrl(url);
        return messages(VALIDATOR.validateProperty(properties, "frontendUrlValid"));
    }

    private static TokenConfigProperties token(String secretKey) {
        TokenConfigProperties token = new TokenConfigProperties();
        token.setSecretKey(secretKey);
        token.setIssuer("authcore");
        token.setAudience(List.of("authcore"));
        return token;
    }

    private static String base64(int bytes) {
        return Base64.getEncoder().encodeToString(new byte[bytes]);
    }

    private static Set<String> messages(Set<? extends ConstraintViolation<?>> violations) {
        return violations.stream().map(ConstraintViolation::getMessage).collect(Collectors.toSet());
    }
}
