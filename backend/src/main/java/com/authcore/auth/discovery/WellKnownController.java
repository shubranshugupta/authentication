package com.authcore.auth.discovery;

import java.time.Duration;
import java.util.List;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.security.JwtService;
import com.authcore.auth.security.SigningKeys;
import com.fasterxml.jackson.annotation.JsonProperty;

import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

/**
 * What other apps need to check AuthCore's access tokens themselves, without a secret and
 * without calling AuthCore for each one: the public keys, and where to find them. Both are
 * public, and the paths are the standard ones, which JWT libraries know.
 */
@RestController
@RequiredArgsConstructor
@Tag(name = "Token checking", description = "The public keys that check access tokens, for other apps")
public class WellKnownController {
    static final String JWKS = "/.well-known/jwks.json";
    static final String DISCOVERY = "/.well-known/openid-configuration";

    /**
     * Apps keep the keys this long. One that sees a token from a key it doesn't know (a new
     * key, during a replacement) fetches them again at once.
     */
    private static final CacheControl CACHED = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();

    private final SigningKeys keys;
    private final AuthConfigProperties properties;

    /** The keys tokens are accepted from (RFC 7517): the signing one first. */
    @GetMapping(path = JWKS, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<KeySet> keySet() {
        return ResponseEntity.ok().cacheControl(CACHED).body(new KeySet(keys.all().stream()
                .map(key -> new Key("RSA", "sig", "RS256", key.id(),
                        SigningKeys.base64Url(key.publicKey().getModulus()),
                        SigningKeys.base64Url(key.publicKey().getPublicExponent())))
                .toList()));
    }

    /**
     * The issuer and where its keys are (OpenID Connect Discovery), so that a library given
     * only the issuer finds the rest, e.g. Spring's spring.security.oauth2.resourceserver.jwt.issuer-uri.
     * AuthCore isn't an OpenID provider: there is no authorization endpoint, and no ID token.
     */
    @GetMapping(path = DISCOVERY, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Discovery> discovery() {
        return ResponseEntity.ok().cacheControl(CACHED)
                .body(new Discovery(properties.issuer(), properties.publicAddress(JWKS), JwtService.CLAIMS));
    }

    public record KeySet(List<Key> keys) {
    }

    /** A public key: its type, use, algorithm, id, and the RSA modulus and exponent. */
    public record Key(String kty, String use, String alg, String kid, String n, String e) {
    }

    public record Discovery(String issuer, @JsonProperty("jwks_uri") String jwksUri,
            @JsonProperty("claims_supported") List<String> claimsSupported) {
    }
}
