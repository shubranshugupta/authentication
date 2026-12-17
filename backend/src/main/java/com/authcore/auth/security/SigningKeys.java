package com.authcore.auth.security;

import static java.nio.charset.StandardCharsets.US_ASCII;
import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.IOException;
import java.math.BigInteger;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.authcore.auth.common.AuthConfigProperties;

import lombok.extern.slf4j.Slf4j;

/**
 * The RSA keys that sign access tokens (RS256). Other apps check the tokens with their public
 * halves, which AuthCore publishes, so they never need a secret of AuthCore's.
 *
 * <p>Where the keys come from:
 * <ul>
 * <li>JWT_SIGNING_KEYS: PEM files, separated by commas. Production requires it. The first
 * key signs; the others are only accepted, which is how a key is replaced (README.md).
 * <li>Otherwise auth.token.dev-key-file (JWT_DEV_KEY_FILE): the dev profile's key, made there
 * at the first start and read at the next, so that tokens survive a restart.
 * <li>Otherwise (the tests) a key made at startup, and kept in memory only.
 * </ul>
 *
 * <p>Each key is known by its "kid", the JWK thumbprint of its public half (RFC 7638): every
 * token names the key that signed it, and the same file always gets the same id.
 */
@Slf4j
@Component
public class SigningKeys {
    /** RS256 with less is refused: by the JWT standard (RFC 7518), and by jjwt. */
    static final int MIN_BITS = 2048;
    private static final int GENERATED_BITS = 2048;

    private static final Pattern PEM = Pattern.compile(
            "-----BEGIN PRIVATE KEY-----([A-Za-z0-9+/=\\s]+)-----END PRIVATE KEY-----");

    /**
     * A key pair, and its id.
     *
     * @param id the "kid" of the tokens it signs, and of its entry in the key set
     */
    public record SigningKey(String id, RSAPrivateCrtKey privateKey, RSAPublicKey publicKey) {
        /** Without the private key. */
        @Override
        public String toString() {
            return "SigningKey[" + id + "]";
        }
    }

    private final List<SigningKey> keys;
    private final Map<String, SigningKey> byId = new LinkedHashMap<>();

    @Autowired
    SigningKeys(AuthConfigProperties properties) {
        this(properties.getToken().getSigningKeys(), properties.getToken().getDevKeyFile());
    }

    SigningKeys(@Nullable List<String> files, @Nullable String devKeyFile) {
        List<String> named = files == null ? List.of()
                : files.stream().map(String::strip).filter(file -> !file.isEmpty()).toList();
        if (!named.isEmpty())
            keys = named.stream().map(file -> read(Path.of(file))).toList();
        else if (devKeyFile != null && !devKeyFile.isBlank())
            keys = List.of(devKey(Path.of(devKeyFile.strip())));
        else
            keys = List.of(pair(generate()));

        for (int i = 0; i < keys.size(); i++)
            if (byId.putIfAbsent(keys.get(i).id(), keys.get(i)) != null)
                throw new InvalidSigningKeyException(named.get(i), "the same key is listed twice in JWT_SIGNING_KEYS");
        log.info("Access tokens are signed with key {}{}", current().id(),
                keys.size() > 1 ? ", and also accepted from " + keys.subList(1, keys.size()).stream().map(SigningKey::id).toList() : "");
    }

    /** The key that signs new tokens: the first one. */
    public SigningKey current() {
        return keys.getFirst();
    }

    /** A key that tokens are accepted from. */
    public Optional<SigningKey> find(@Nullable String id) {
        return Optional.ofNullable(id == null ? null : byId.get(id));
    }

    /** Every key tokens are accepted from, the signing one first. */
    public List<SigningKey> all() {
        return keys;
    }

    // ---- reading -------------------------------------------------------------------------

    private static SigningKey read(Path file) {
        String pem;
        try {
            pem = Files.readString(file, US_ASCII);
        } catch (IOException e) {
            throw new InvalidSigningKeyException(file.toString(), "it can't be read (" + e + ")");
        }
        return pair(parse(pem, file.toString()));
    }

    /** A PKCS#8 PEM file ("BEGIN PRIVATE KEY"), as openssl genpkey writes them. */
    static RSAPrivateCrtKey parse(String pem, String file) {
        if (pem.contains("-----BEGIN RSA PRIVATE KEY-----"))
            throw new InvalidSigningKeyException(file, "it's in the older PKCS#1 format (BEGIN RSA PRIVATE KEY). "
                    + "Convert it: openssl pkcs8 -topk8 -nocrypt -in old.pem -out new.pem");
        if (pem.contains("-----BEGIN ENCRYPTED PRIVATE KEY-----"))
            throw new InvalidSigningKeyException(file, "it's protected by a password, which AuthCore can't give. "
                    + "Write it without one, and protect the file instead");
        Matcher matcher = PEM.matcher(pem);
        if (!matcher.find())
            throw new InvalidSigningKeyException(file, "it isn't a PEM private key (-----BEGIN PRIVATE KEY-----)");

        PrivateKey key;
        try {
            byte[] der = Base64.getMimeDecoder().decode(matcher.group(1));
            key = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
        } catch (InvalidKeySpecException | IllegalArgumentException e) {
            throw new InvalidSigningKeyException(file, "it isn't an RSA key (RS256 needs one)");
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Every Java has RSA", e);
        }
        if (!(key instanceof RSAPrivateCrtKey rsa))
            throw new InvalidSigningKeyException(file, "it holds only the private exponent, not the whole key");
        int bits = rsa.getModulus().bitLength();
        if (bits < MIN_BITS)
            throw new InvalidSigningKeyException(file, "it has " + bits + " bits, and RS256 needs " + MIN_BITS + " or more");
        return rsa;
    }

    private static SigningKey pair(RSAPrivateCrtKey privateKey) {
        try {
            RSAPublicKey publicKey = (RSAPublicKey) KeyFactory.getInstance("RSA")
                    .generatePublic(new RSAPublicKeySpec(privateKey.getModulus(), privateKey.getPublicExponent()));
            return new SigningKey(thumbprint(publicKey), privateKey, publicKey);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Every Java has RSA", e);
        }
    }

    /** RFC 7638: SHA-256 of the key's required members, in this order, without spaces. */
    static String thumbprint(RSAPublicKey key) {
        String members = "{\"e\":\"" + base64Url(key.getPublicExponent()) + "\",\"kty\":\"RSA\",\"n\":\""
                + base64Url(key.getModulus()) + "\"}";
        try {
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(MessageDigest.getInstance("SHA-256").digest(members.getBytes(UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Every Java has SHA-256", e);
        }
    }

    /** A number as a JWK writes it: its bytes, big-endian, without a leading zero (RFC 7518). */
    public static String base64Url(BigInteger number) {
        byte[] bytes = number.toByteArray();
        if (bytes.length > 1 && bytes[0] == 0)
            bytes = Arrays.copyOfRange(bytes, 1, bytes.length);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    // ---- development ---------------------------------------------------------------------

    /** The key in the file, or a new one, written there. */
    private static SigningKey devKey(Path file) {
        if (Files.exists(file))
            return read(file);
        RSAPrivateCrtKey key = generate();
        try {
            write(file, key);
            log.info("Made a signing key for development in {}. Production needs keys of its own: JWT_SIGNING_KEYS",
                    file.toAbsolutePath().normalize());
        } catch (FileAlreadyExistsException e) {
            return read(file); // another instance, starting at the same time, made it first
        } catch (IOException e) {
            log.warn("Couldn't write the development signing key to {} ({}): using one that lasts until the next "
                    + "restart. Access tokens issued before it stop working then, and refresh tokens get new ones.",
                    file.toAbsolutePath().normalize(), e.toString());
        }
        return pair(key);
    }

    private static RSAPrivateCrtKey generate() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(GENERATED_BITS);
            return (RSAPrivateCrtKey) generator.generateKeyPair().getPrivate();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Every Java has RSA", e);
        }
    }

    /** Readable by its owner only, where the file system knows owners (not on Windows). */
    private static void write(Path file, RSAPrivateCrtKey key) throws IOException {
        Path parent = file.toAbsolutePath().getParent();
        if (parent != null)
            Files.createDirectories(parent);
        if (file.getFileSystem().supportedFileAttributeViews().contains("posix"))
            Files.createFile(file, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
        else
            Files.createFile(file);
        String body = Base64.getMimeEncoder(64, "\n".getBytes(US_ASCII)).encodeToString(key.getEncoded());
        Files.writeString(file, "-----BEGIN PRIVATE KEY-----\n" + body + "\n-----END PRIVATE KEY-----\n", US_ASCII);
    }
}
