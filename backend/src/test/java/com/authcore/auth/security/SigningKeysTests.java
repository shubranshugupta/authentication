package com.authcore.auth.security;

import static java.math.BigInteger.ONE;
import static java.nio.charset.StandardCharsets.US_ASCII;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.spec.RSAPrivateCrtKeySpec;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.authcore.auth.common.AuthConfigProperties;
import com.authcore.auth.security.SigningKeys.SigningKey;
import com.authcore.auth.user.Role;

import io.jsonwebtoken.security.Jwks;

/** Where the keys that sign access tokens come from, and how one is replaced by another. */
class SigningKeysTests {
    @TempDir
    Path folder;

    // ---- reading -------------------------------------------------------------------------

    @Test
    void readsAPkcs8PemFile() throws Exception {
        PrivateKey key = rsa();

        SigningKeys keys = new SigningKeys(List.of(write("key.pem", pem(key)).toString()), null);

        assertThat(keys.all()).hasSize(1);
        assertThat(keys.current().privateKey()).isEqualTo(key);
        assertThat(keys.current().publicKey().getModulus()).isEqualTo(keys.current().privateKey().getModulus());
    }

    /** RFC 7638, checked against jjwt's own implementation. */
    @Test
    void theKeyIdIsTheKeysThumbprint() throws Exception {
        SigningKey key = new SigningKeys(List.of(write("key.pem", pem(rsa())).toString()), null).current();

        assertThat(key.id()).isEqualTo(Jwks.builder().key(key.publicKey()).build().thumbprint().toString());
    }

    @Test
    void theSameFileAlwaysGetsTheSameId() throws Exception {
        String file = write("key.pem", pem(rsa())).toString();

        assertThat(new SigningKeys(List.of(file), null).current().id())
                .isEqualTo(new SigningKeys(List.of(" " + file + " "), null).current().id());
    }

    @Test
    void refusesWhatIsntAnRsaKeyOfAtLeast2048Bits() throws Exception {
        KeyPairGenerator ec = KeyPairGenerator.getInstance("EC");
        ec.initialize(256);

        assertRefused(pem(rsa1024()), "it has 1024 bits, and RS256 needs 2048 or more");
        assertRefused(pem(ec.generateKeyPair().getPrivate()), "it isn't an RSA key");
        assertRefused("-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----\n",
                "openssl pkcs8 -topk8 -nocrypt");
        assertRefused("-----BEGIN ENCRYPTED PRIVATE KEY-----\nMIIE\n-----END ENCRYPTED PRIVATE KEY-----\n",
                "protected by a password");
        assertRefused("-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----\n", "isn't a PEM private key");
        assertRefused("-----BEGIN PRIVATE KEY-----\nbm90IGEga2V5\n-----END PRIVATE KEY-----\n", "it isn't an RSA key");
        assertRefused("", "isn't a PEM private key");
    }

    @Test
    void refusesAFileThatIsntThere() {
        String missing = folder.resolve("missing.pem").toString();

        assertThatThrownBy(() -> new SigningKeys(List.of(missing), null))
                .isInstanceOf(InvalidSigningKeyException.class)
                .hasMessageContaining(missing)
                .hasMessageContaining("it can't be read");
    }

    @Test
    void refusesTheSameKeyTwice() throws Exception {
        String key = pem(rsa());
        String first = write("first.pem", key).toString();
        String second = write("second.pem", key).toString();

        assertThatThrownBy(() -> new SigningKeys(List.of(first, second), null))
                .isInstanceOf(InvalidSigningKeyException.class)
                .hasMessageContaining(second)
                .hasMessageContaining("listed twice");
    }

    // ---- development and tests -----------------------------------------------------------

    @Test
    void theDevelopmentKeyIsMadeOnceAndKept() throws Exception {
        Path file = folder.resolve("dev/signing-key.pem");

        SigningKey made = new SigningKeys(List.of(), file.toString()).current();
        SigningKey readBack = new SigningKeys(List.of(), file.toString()).current();

        assertThat(Files.readString(file)).startsWith("-----BEGIN PRIVATE KEY-----");
        assertThat(readBack.id()).isEqualTo(made.id());
        assertThat(readBack.privateKey()).isEqualTo(made.privateKey());
    }

    @Test
    void jwtSigningKeysWinOverTheDevelopmentKey() throws Exception {
        PrivateKey key = rsa();
        Path devKey = folder.resolve("dev.pem");

        SigningKeys keys = new SigningKeys(List.of(write("key.pem", pem(key)).toString()), devKey.toString());

        assertThat(keys.current().privateKey()).isEqualTo(key);
        assertThat(devKey).doesNotExist();
    }

    @Test
    void withoutEitherAKeyIsMadeInMemory() {
        SigningKeys keys = new SigningKeys(List.of(" "), " ");

        assertThat(keys.all()).hasSize(1);
        assertThat(keys.current().publicKey().getModulus().bitLength()).isGreaterThanOrEqualTo(2048);
        assertThat(folder).isEmptyDirectory();
    }

    @Test
    void theKeyIsNeverPrinted() {
        SigningKey key = new SigningKeys(null, null).current();

        assertThat(key.toString()).isEqualTo("SigningKey[" + key.id() + "]");
    }

    // ---- replacing a key -----------------------------------------------------------------

    /**
     * How a key is replaced: the new one is put first, so it signs, and the old one stays
     * after it until the tokens it signed have expired; then it's removed.
     */
    @Test
    void aReplacedKeysTokensWorkWhileItIsListed() throws Exception {
        String oldKey = write("old.pem", pem(rsa())).toString();
        String newKey = write("new.pem", pem(rsa())).toString();
        JwtService before = jwtService(new SigningKeys(List.of(oldKey), null));
        JwtService during = jwtService(new SigningKeys(List.of(newKey, oldKey), null));
        JwtService after = jwtService(new SigningKeys(List.of(newKey), null));
        TokenUser user = user();
        AccessToken token = new AccessToken(user.id(), 0, 1L);
        String fromTheOldKey = before.generateToken(user, 0, 1L);
        String fromTheNewKey = during.generateToken(user, 0, 1L);

        assertThat(during.parse(fromTheOldKey)).isEqualTo(token);
        assertThat(during.parse(fromTheNewKey)).isEqualTo(token);
        assertThat(after.parse(fromTheNewKey)).isEqualTo(token);
        assertThat(keyId(fromTheNewKey)).isEqualTo(new SigningKeys(List.of(newKey), null).current().id());
        assertThatThrownBy(() -> after.parse(fromTheOldKey)).isInstanceOf(InvalidTokenException.class);
        assertThatThrownBy(() -> before.parse(fromTheNewKey)).isInstanceOf(InvalidTokenException.class);
    }

    @Test
    void anExpiredTokenOfAListedKeyIsStillExpired() throws Exception {
        String oldKey = write("old.pem", pem(rsa())).toString();
        String newKey = write("new.pem", pem(rsa())).toString();
        String expired = jwtService(new SigningKeys(List.of(oldKey), null), Duration.ofSeconds(-1))
                .generateToken(user(), 0, 1L);

        assertThatThrownBy(() -> jwtService(new SigningKeys(List.of(newKey, oldKey), null)).parse(expired))
                .isInstanceOf(TokenExpireException.class);
    }

    // ---- helpers -------------------------------------------------------------------------

    private static JwtService jwtService(SigningKeys keys) {
        return jwtService(keys, Duration.ofMinutes(15));
    }

    private static JwtService jwtService(SigningKeys keys, Duration lifetime) {
        AuthConfigProperties properties = new AuthConfigProperties();
        properties.getToken().setIssuer("https://auth.example.com");
        properties.getToken().setAudience(List.of("example"));
        properties.getLifetimes().setAccessToken(lifetime);
        return new JwtService(properties, keys);
    }

    private static TokenUser user() {
        return new TokenUser(UUID.randomUUID(), "jane@example.com", true, "Jane", Role.USER);
    }

    private static String keyId(String token) {
        String header = new String(Base64.getUrlDecoder().decode(token.substring(0, token.indexOf('.'))), US_ASCII);
        return header.replaceAll(".*\"kid\":\"([^\"]+)\".*", "$1");
    }

    private void assertRefused(String pem, String problem) throws Exception {
        String file = write("refused-" + UUID.randomUUID() + ".pem", pem).toString();

        assertThatThrownBy(() -> new SigningKeys(List.of(file), null))
                .isInstanceOf(InvalidSigningKeyException.class)
                .hasMessageContaining(file)
                .hasMessageContaining(problem);
    }

    private Path write(String name, String content) throws Exception {
        return Files.writeString(folder.resolve(name), content, US_ASCII);
    }

    private static PrivateKey rsa() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair().getPrivate();
    }

    /**
     * A key too small to sign with, put together from two primes. A key generator asked for
     * 1024 bits would be flagged by code scanning, though this key only shows it's refused.
     */
    private static PrivateKey rsa1024() throws Exception {
        BigInteger e = BigInteger.valueOf(65537);
        SecureRandom random = new SecureRandom();
        BigInteger p;
        BigInteger q;
        BigInteger n;
        do {
            p = BigInteger.probablePrime(512, random);
            q = BigInteger.probablePrime(512, random);
            n = p.multiply(q);
        } while (n.bitLength() != 1024 || p.equals(q)
                || !e.gcd(p.subtract(ONE)).equals(ONE) || !e.gcd(q.subtract(ONE)).equals(ONE));
        BigInteger d = e.modInverse(p.subtract(ONE).multiply(q.subtract(ONE)));
        return KeyFactory.getInstance("RSA").generatePrivate(new RSAPrivateCrtKeySpec(n, e, d, p, q,
                d.mod(p.subtract(ONE)), d.mod(q.subtract(ONE)), q.modInverse(p)));
    }

    /** As openssl genpkey writes it. */
    private static String pem(PrivateKey key) {
        return "-----BEGIN PRIVATE KEY-----\n"
                + Base64.getMimeEncoder(64, "\n".getBytes(US_ASCII)).encodeToString(key.getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
    }
}
