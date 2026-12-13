package com.authcore.notification.messaging;

import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A message asking for one email, as the auth service publishes it (version 1). The
 * contract is in README.md; {@code data} holds the template's values, encrypted
 * ({@link com.authcore.notification.security.PayloadCipher}).
 *
 * <pre>{"version": 1, "id": "…", "createdAt": "…", "type": "email", "to": "jane@example.com",
 *  "subject": "Verify Email", "template": "verify_registration_email", "data": "…"}</pre>
 */
public record EmailMessage(UUID id, Instant createdAt, String to, String subject, String template, String data) {
    static final int VERSION = 1;

    // Lowercase letters, digits and underscores: never a path ("../") or anything else a
    // template resolver could be led astray with.
    private static final Pattern TEMPLATE = Pattern.compile("[a-z][a-z0-9_]{0,63}");
    // One address, nothing that could add a header: no spaces, line breaks or commas.
    private static final Pattern ADDRESS = Pattern.compile("[^\\s@,;<>\"]+@[^\\s@,;<>\"]+\\.[^\\s@,;<>\"]+");

    /** @throws PermanentFailure if it isn't a valid version 1 email message */
    public static EmailMessage parse(JsonMapper json, byte[] body) {
        JsonNode root;
        try {
            root = json.readTree(body);
        } catch (JacksonException e) {
            throw new PermanentFailure("not JSON");
        }
        if (root == null || !root.isObject())
            throw new PermanentFailure("not a JSON object");
        int version = root.path("version").asInt(-1);
        if (version != VERSION)
            throw new PermanentFailure("unknown version " + root.path("version"));
        if (!"email".equals(text(root, "type")))
            throw new PermanentFailure("not an email message");

        UUID id;
        Instant createdAt;
        try {
            id = UUID.fromString(text(root, "id"));
            createdAt = Instant.parse(text(root, "createdAt"));
        } catch (RuntimeException e) {
            throw new PermanentFailure("missing or broken id or createdAt");
        }
        String to = text(root, "to");
        if (to.length() > 254 || !ADDRESS.matcher(to).matches())
            throw new PermanentFailure("missing or broken address");
        String subject = text(root, "subject");
        if (subject.isBlank() || subject.length() > 200 || subject.chars().anyMatch(Character::isISOControl))
            throw new PermanentFailure("missing or broken subject");
        String template = text(root, "template");
        if (!TEMPLATE.matcher(template).matches())
            throw new PermanentFailure("missing or broken template name");
        String data = text(root, "data");
        if (data.isBlank())
            throw new PermanentFailure("missing data");
        return new EmailMessage(id, createdAt, to, subject, template, data);
    }

    private static String text(JsonNode root, String field) {
        JsonNode value = root.get(field);
        return value != null && value.isString() ? value.asString() : "";
    }

    /** Never the address or the data: logs must not hold them. */
    @Override
    public String toString() {
        return "EmailMessage[id=" + id + ", template=" + template + "]";
    }
}
