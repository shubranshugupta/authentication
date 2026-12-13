package com.authcore.auth.notification;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import com.authcore.auth.common.AuthConfigProperties;

/**
 * Encrypts an email message's {@code data}, the template's values (verification links,
 * reset codes, undo links), for the notification service. The outbox table, RabbitMQ and its
 * web UI only ever see them encrypted.
 *
 * <p>The format is the contract with the notification service, which has the same class
 * (notification-service/README.md):
 * <ul>
 * <li>key: HMAC-SHA256(NOTIFICATION_PAYLOAD_KEY, "notification-payload"), for AES-256-GCM;</li>
 * <li>associated data: "notification:" + the message's id, so data copied onto another
 * message doesn't decrypt;</li>
 * <li>{@code data} = base64(version byte 1, 12-byte nonce, ciphertext with its 16-byte tag).</li>
 * </ul>
 */
@Component
@ConditionalOnProperty(prefix = "auth.notifications", name = "mode", havingValue = "queue", matchIfMissing = true)
public class PayloadCipher {
    private static final byte VERSION = 1;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKeySpec key;

    PayloadCipher(AuthConfigProperties properties) {
        // Checked at startup (NotificationsConfigProperties): base64 of exactly 32 bytes.
        byte[] master = Base64.getDecoder().decode(properties.getNotifications().getPayloadKey().strip());
        this.key = new SecretKeySpec(hmac(new SecretKeySpec(master, "HmacSHA256"), "notification-payload"), "AES");
    }

    String encrypt(UUID messageId, String json) {
        byte[] nonce = new byte[NONCE_BYTES];
        RANDOM.nextBytes(nonce);
        byte[] encrypted = run(Cipher.ENCRYPT_MODE, messageId, nonce, json.getBytes(UTF_8));
        return Base64.getEncoder().encodeToString(
                ByteBuffer.allocate(1 + NONCE_BYTES + encrypted.length).put(VERSION).put(nonce).put(encrypted).array());
    }

    /** For the tests, which read the emails back out of the outbox. */
    public String decrypt(UUID messageId, String data) {
        byte[] stored = Base64.getDecoder().decode(data);
        if (stored.length <= 1 + NONCE_BYTES || stored[0] != VERSION)
            throw new IllegalArgumentException("unknown data format");
        ByteBuffer buffer = ByteBuffer.wrap(stored, 1, stored.length - 1);
        byte[] nonce = new byte[NONCE_BYTES];
        buffer.get(nonce);
        byte[] encrypted = new byte[buffer.remaining()];
        buffer.get(encrypted);
        return new String(run(Cipher.DECRYPT_MODE, messageId, nonce, encrypted), UTF_8);
    }

    private byte[] run(int mode, UUID messageId, byte[] nonce, byte[] input) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(TAG_BITS, nonce));
            cipher.updateAAD(("notification:" + messageId).getBytes(UTF_8));
            return cipher.doFinal(input);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("The message's data can't be encrypted or decrypted", e);
        }
    }

    private static byte[] hmac(SecretKeySpec key, String text) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(text.getBytes(UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e); // every Java has HmacSHA256
        }
    }
}
