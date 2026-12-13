package com.authcore.notification.messaging;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.json.JsonMapper;

class EmailMessageTests {
    private final JsonMapper json = JsonMapper.builder().build();

    private Map<String, Object> valid() {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("version", 1);
        message.put("id", UUID.randomUUID().toString());
        message.put("createdAt", "2026-12-13T10:15:30Z");
        message.put("type", "email");
        message.put("to", "jane@example.com");
        message.put("subject", "Verify Email");
        message.put("template", "verify_registration_email");
        message.put("data", "AQIDBA==");
        return message;
    }

    private EmailMessage parse(Map<String, Object> message) {
        return EmailMessage.parse(json, json.writeValueAsString(message).getBytes(UTF_8));
    }

    @Test
    void readsAValidMessage() {
        Map<String, Object> message = valid();

        EmailMessage email = parse(message);

        assertThat(email.id().toString()).isEqualTo(message.get("id"));
        assertThat(email.to()).isEqualTo("jane@example.com");
        assertThat(email.template()).isEqualTo("verify_registration_email");
        // Logs must never show the address or the data.
        assertThat(email.toString()).doesNotContain("jane@example.com", "AQIDBA==");
    }

    @Test
    void refusesAnotherVersionOrType() {
        Map<String, Object> message = valid();
        message.put("version", 2);
        assertThatThrownBy(() -> parse(message)).isInstanceOf(PermanentFailure.class).hasMessageContaining("version");

        Map<String, Object> sms = valid();
        sms.put("type", "sms");
        assertThatThrownBy(() -> parse(sms)).isInstanceOf(PermanentFailure.class);
    }

    @Test
    void refusesWhatIsntJsonOrAnObject() {
        assertThatThrownBy(() -> EmailMessage.parse(json, "not json".getBytes(UTF_8))).isInstanceOf(PermanentFailure.class);
        assertThatThrownBy(() -> EmailMessage.parse(json, "[1]".getBytes(UTF_8))).isInstanceOf(PermanentFailure.class);
    }

    @Test
    void refusesAnAddressThatCouldAddHeadersOrRecipients() {
        for (String to : new String[] { "jane@example.com\r\nBcc: all@example.com", "a@example.com, b@example.com",
                "Jane <jane@example.com>", "no-at-sign", "" }) {
            Map<String, Object> message = valid();
            message.put("to", to);
            assertThatThrownBy(() -> parse(message)).as(to).isInstanceOf(PermanentFailure.class);
        }
    }

    @Test
    void refusesATemplateNameThatIsntAPlainName() {
        for (String template : new String[] { "../application", "templates/x", "Verify", "x.html", "" }) {
            Map<String, Object> message = valid();
            message.put("template", template);
            assertThatThrownBy(() -> parse(message)).as(template).isInstanceOf(PermanentFailure.class);
        }
    }

    @Test
    void refusesASubjectWithLineBreaksAndMissingFields() {
        Map<String, Object> message = valid();
        message.put("subject", "Hi\r\nBcc: all@example.com");
        assertThatThrownBy(() -> parse(message)).isInstanceOf(PermanentFailure.class);

        for (String field : new String[] { "id", "createdAt", "data", "subject" }) {
            Map<String, Object> missing = valid();
            missing.remove(field);
            assertThatThrownBy(() -> parse(missing)).as(field).isInstanceOf(PermanentFailure.class);
        }
    }
}
