package com.authcore.notification.security;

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

import org.springframework.stereotype.Component;

import com.authcore.notification.common.NotificationProperties;

/**
 * Encrypts and decrypts a message's {@code data}: the template's values, which hold
 * verification links, reset codes and undo links. The broker, its web UI and the auth
 * service's outbox table only ever see them encrypted.
 *
 * <p>The format is the contract with the auth service, which has a copy of this class:
 * <ul>
 * <li>key: HMAC-SHA256(NOTIFICATION_PAYLOAD_KEY, "notification-payload"), for AES-256-GCM;</li>
 * <li>associated data: "notification:" + the message's id, so {@code data} copied onto
 * another message doesn't decrypt;</li>
 * <li>{@code data} = base64(version byte 1, 12-byte nonce, ciphertext with its 16-byte tag).</li>
 * </ul>
 */
@Component
public class PayloadCipher {
    private static final byte VERSION = 1;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKeySpec key;

    public PayloadCipher(NotificationProperties properties) {
        byte[] master;
        try {
            master = Base64.getDecoder().decode(properties.payloadKey().strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("NOTIFICATION_PAYLOAD_KEY must be base64", e);
        }
        if (master.length != 32)
            throw new IllegalStateException("NOTIFICATION_PAYLOAD_KEY must be exactly 32 bytes, base64 encoded "
                    + "(openssl rand -base64 32); it is " + master.length);
        // A key of its own, derived from the shared one, as the auth service does.
        this.key = new SecretKeySpec(hmac(new SecretKeySpec(master, "HmacSHA256"), "notification-payload"), "AES");
    }

    public String encrypt(UUID messageId, String json) {
        byte[] nonce = new byte[NONCE_BYTES];
        RANDOM.nextBytes(nonce);
        byte[] encrypted = run(Cipher.ENCRYPT_MODE, messageId, nonce, json.getBytes(UTF_8));
        return Base64.getEncoder().encodeToString(
                ByteBuffer.allocate(1 + NONCE_BYTES + encrypted.length).put(VERSION).put(nonce).put(encrypted).array());
    }

    /** @throws UndecryptableException for a wrong key, another message's data, or a broken value */
    public String decrypt(UUID messageId, String data) {
        byte[] stored;
        try {
            stored = Base64.getDecoder().decode(data);
        } catch (IllegalArgumentException e) {
            throw new UndecryptableException("data isn't base64");
        }
        if (stored.length <= 1 + NONCE_BYTES || stored[0] != VERSION)
            throw new UndecryptableException("unknown data format");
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
            // Another key, another message's data, or changed bytes.
            throw new UndecryptableException("data doesn't decrypt with this key for this message");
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

    /** The message can never be sent: retrying won't help. */
    public static class UndecryptableException extends RuntimeException {
        UndecryptableException(String reason) {
            super(reason);
        }
    }
}
