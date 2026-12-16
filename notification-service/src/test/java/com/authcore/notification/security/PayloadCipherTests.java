package com.authcore.notification.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.authcore.notification.common.NotificationProperties;

class PayloadCipherTests {
    static final String KEY = Base64.getEncoder().encodeToString("test-only-notification-key-32-by".getBytes());
    private static final String OTHER_KEY = Base64.getEncoder().encodeToString("another-notification-key-32-byte".getBytes());

    static PayloadCipher cipher(String key) {
        return new PayloadCipher(new NotificationProperties(key, new NotificationProperties.Mail("a@b.c", "AuthCore"),
                List.of(Duration.ofSeconds(1)), Duration.ofDays(1),
                new NotificationProperties.Branding("AuthCore", null, null)));
    }

    private final PayloadCipher cipher = cipher(KEY);
    private final UUID id = UUID.randomUUID();

    @Test
    void decryptsWhatItEncrypted() {
        String data = cipher.encrypt(id, "{\"token\": \"12345678\"}");

        assertThat(data).doesNotContain("12345678");
        assertThat(cipher.decrypt(id, data)).isEqualTo("{\"token\": \"12345678\"}");
        // A new nonce every time.
        assertThat(cipher.encrypt(id, "same")).isNotEqualTo(cipher.encrypt(id, "same"));
    }

    @Test
    void anotherMessagesDataDoesntDecrypt() {
        String data = cipher.encrypt(id, "{}");

        assertThatThrownBy(() -> cipher.decrypt(UUID.randomUUID(), data))
                .isInstanceOf(PayloadCipher.UndecryptableException.class);
    }

    @Test
    void anotherKeyOrAChangedByteDoesntDecrypt() {
        String data = cipher.encrypt(id, "{}");
        byte[] changed = Base64.getDecoder().decode(data);
        changed[changed.length - 1] ^= 1;

        assertThatThrownBy(() -> cipher(OTHER_KEY).decrypt(id, data))
                .isInstanceOf(PayloadCipher.UndecryptableException.class);
        assertThatThrownBy(() -> cipher.decrypt(id, Base64.getEncoder().encodeToString(changed)))
                .isInstanceOf(PayloadCipher.UndecryptableException.class);
        assertThatThrownBy(() -> cipher.decrypt(id, "not base64!"))
                .isInstanceOf(PayloadCipher.UndecryptableException.class);
        assertThatThrownBy(() -> cipher.decrypt(id, Base64.getEncoder().encodeToString(new byte[] { 2, 0, 0 })))
                .isInstanceOf(PayloadCipher.UndecryptableException.class);
    }

    @Test
    void aKeyThatIsntExactly32BytesStopsTheStartup() {
        assertThatThrownBy(() -> cipher(Base64.getEncoder().encodeToString(new byte[16])))
                .hasMessageContaining("exactly 32 bytes");
        assertThatThrownBy(() -> cipher("not base64!")).hasMessageContaining("base64");
    }
}
