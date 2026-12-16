package com.authcore.notification.email;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import com.authcore.notification.common.NotificationProperties;

/**
 * The logo in every email, as {@code cid:logo}: the company's (EMAIL_LOGO_PATH) or
 * AuthCore's. Embedded, not linked: many mail apps hide images from other servers until the
 * reader allows them. Read and checked once, at startup.
 */
@Component
public class EmailLogo {
    /** The name templates show it by: {@code <img src="cid:logo">}. */
    public static final String CONTENT_ID = "logo";
    /** Every email carries it, so it must stay small. */
    static final int MAX_BYTES = 1024 * 1024;
    static final String SETTING = "EMAIL_LOGO_PATH";

    private static final byte[] PNG = { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n' };
    private static final byte[] JPEG = { (byte) 0xff, (byte) 0xd8, (byte) 0xff };

    private final Resource image;
    private final String contentType;

    public EmailLogo(NotificationProperties properties) {
        NotificationProperties.Branding branding = properties.branding();
        if (!branding.hasLogo()) {
            this.image = new ClassPathResource("static/logo_300.png");
            this.contentType = "image/png";
            return;
        }
        byte[] bytes = read(Path.of(branding.logoPath().strip()));
        this.contentType = type(bytes);
        this.image = new ByteArrayResource(bytes, "the email logo");
    }

    public Resource image() {
        return image;
    }

    public String contentType() {
        return contentType;
    }

    private static byte[] read(Path path) {
        if (!Files.isRegularFile(path))
            throw new InvalidBrandingException(SETTING, "there is no file " + path,
                    "Mount the logo into the container and set " + SETTING + " to its path there, or leave it empty");
        try {
            if (Files.size(path) > MAX_BYTES)
                throw new InvalidBrandingException(SETTING, path + " is larger than 1 MB",
                        "Use a smaller image: every email carries it. 300 pixels wide is plenty");
            return Files.readAllBytes(path);
        } catch (IOException e) {
            throw new InvalidBrandingException(SETTING, path + " can't be read: " + e.getMessage(),
                    "Make the file readable by the container's user");
        }
    }

    /** By its first bytes, not its name: a renamed file is what it is. */
    private static String type(byte[] bytes) {
        if (startsWith(bytes, PNG))
            return "image/png";
        if (startsWith(bytes, JPEG))
            return "image/jpeg";
        throw new InvalidBrandingException(SETTING, "the file isn't a PNG or JPEG image",
                "Use a PNG or JPEG: mail apps don't all show SVG or WebP");
    }

    private static boolean startsWith(byte[] bytes, byte[] prefix) {
        return bytes.length >= prefix.length && Arrays.equals(bytes, 0, prefix.length, prefix, 0, prefix.length);
    }
}
