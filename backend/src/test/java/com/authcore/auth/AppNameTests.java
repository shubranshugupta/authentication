package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import com.jayway.jsonpath.JsonPath;
import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.support.IntegrationTest;

/**
 * APP_NAME: a company's name in place of "AuthCore", in the email subjects, in authenticator
 * apps and in the API docs. The defaults are checked where each thing is tested
 * (SecurityEmailTests, TwoFactorTests, ApiDocsTests). Not in the access tokens: their issuer
 * is PUBLIC_URL, which other apps fetch the keys from.
 */
@TestPropertySource(properties = "APP_NAME=Acme")
class AppNameTests extends IntegrationTest {

    @Test
    void securityEmailsNameTheApp() throws Exception {
        String email = uniqueEmail();
        String accessToken = registerVerifiedUserAndLogin(email);

        mvc.perform(as(accessToken, put("/api/v1/users/me/password")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"%s\", \"newPassword\": \"N3w-Str0ng-Passw0rd!\"}"
                        .formatted(PASSWORD)))
                .andExpect(status().isOk());

        awaitEmail(email, "Your Acme password was changed");
    }

    @Test
    void emailChangeEmailsNameTheApp() throws Exception {
        String email = uniqueEmail();
        String newEmail = uniqueEmail();
        String accessToken = registerVerifiedUserAndLogin(email);

        mvc.perform(as(accessToken, post("/api/v1/users/me/email")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"%s\", \"newEmail\": \"%s\"}".formatted(PASSWORD, newEmail)))
                .andExpect(status().is2xxSuccessful());

        awaitEmail(newEmail, "Confirm your new Acme email");
    }

    @Test
    void authenticatorAppsShowTheName() throws Exception {
        String email = uniqueEmail();
        String accessToken = registerVerifiedUserAndLogin(email);

        String setup = mvc.perform(as(accessToken, post("/api/v1/users/me/2fa/setup"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"currentPassword\": \"%s\"}".formatted(PASSWORD)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        assertThat(JsonPath.<String>read(setup, "$.otpauthUri"))
                .startsWith("otpauth://totp/Acme%3A").contains("&issuer=Acme&");
    }

    @Test
    void accessTokensStillNamePublicUrlAsTheirIssuer() throws Exception {
        String email = uniqueEmail();

        assertThat(claims(registerVerifiedUserAndLogin(email)).getIssuer()).isEqualTo("https://auth.authcore.test");
    }

    @Test
    void theApiDocsHaveTheName() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(jsonPath("$.info.title").value("Acme API"));
    }

    /** It goes into the email headers (the subject, the sender's name), so it's one line. */
    @Test
    void aNameWithALineBreakIsRefused() {
        AuthConfigProperties properties = new AuthConfigProperties();
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            properties.setAppName("Acme\r\nBcc: someone@example.com");
            assertThat(factory.getValidator().validateProperty(properties, "appName")).isNotEmpty();
            properties.setAppName("");
            assertThat(factory.getValidator().validateProperty(properties, "appName")).isNotEmpty();
            properties.setAppName("Acme Labs – Sign-in");
            assertThat(factory.getValidator().validateProperty(properties, "appName")).isEmpty();
        }
    }
}
