package com.authcore.auth.discovery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItems;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

import com.authcore.auth.security.SigningKeys;
import com.authcore.auth.security.SigningKeys.SigningKey;
import com.authcore.auth.support.IntegrationTest;

/** The public keys, and where to find them: for other apps, without a login. */
class WellKnownTests extends IntegrationTest {
    /** auth.public-url in application-test.yml, without its trailing slash. */
    private static final String ISSUER = "https://auth.authcore.test";

    @Test
    void theKeySetHasThePublicHalfOfTheSigningKey() throws Exception {
        SigningKey key = signingKeys.current();

        mvc.perform(get("/.well-known/jwks.json"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "max-age=300, public"))
                .andExpect(jsonPath("$.keys.length()").value(1))
                .andExpect(jsonPath("$.keys[0].kty").value("RSA"))
                .andExpect(jsonPath("$.keys[0].use").value("sig"))
                .andExpect(jsonPath("$.keys[0].alg").value("RS256"))
                .andExpect(jsonPath("$.keys[0].kid").value(key.id()))
                .andExpect(jsonPath("$.keys[0].n").value(SigningKeys.base64Url(key.publicKey().getModulus())))
                .andExpect(jsonPath("$.keys[0].e").value("AQAB"));
    }

    /** The private exponent and the primes, as a JWK would name them. */
    @Test
    void theKeySetHasNothingPrivate() throws Exception {
        String keySet = mvc.perform(get("/.well-known/jwks.json")).andReturn().getResponse().getContentAsString();

        assertThat(keySet).doesNotContain("\"d\"", "\"p\"", "\"q\"", "\"dp\"", "\"dq\"", "\"qi\"");
    }

    @Test
    void discoveryNamesTheIssuerAndTheKeySet() throws Exception {
        mvc.perform(get("/.well-known/openid-configuration"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "max-age=300, public"))
                .andExpect(jsonPath("$.issuer").value(ISSUER))
                .andExpect(jsonPath("$.jwks_uri").value(ISSUER + "/.well-known/jwks.json"))
                .andExpect(jsonPath("$.claims_supported").value(hasItems("sub", "email", "email_verified", "name", "roles")));
    }

    @Test
    void tokensNameTheSameIssuer() throws Exception {
        assertThat(claims(registerVerifiedUserAndLogin(uniqueEmail())).getIssuer()).isEqualTo(ISSUER);
    }

    /** Like the login endpoints: a stale token sent along doesn't matter. */
    @Test
    void anyTokenSentAlongIsIgnored() throws Exception {
        mvc.perform(as("not-a-token", get("/.well-known/jwks.json"))).andExpect(status().isOk());
        mvc.perform(as("not-a-token", get("/.well-known/openid-configuration"))).andExpect(status().isOk());
    }
}
