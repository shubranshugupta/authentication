package com.authcore.notification.email;

import java.util.Map;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

import com.authcore.notification.messaging.PermanentFailure;

/** Renders a Thymeleaf template from src/main/resources/templates with the message's values. */
@Component
public class EmailRenderer {
    private final TemplateEngine templates;

    public EmailRenderer(TemplateEngine templates) {
        this.templates = templates;
    }

    /** @throws PermanentFailure if there is no such template */
    public String render(String template, Map<String, Object> values) {
        // The name was checked against a strict pattern (EmailMessage); here, that it exists.
        if (!new ClassPathResource("templates/" + template + ".html").exists())
            throw new PermanentFailure("unknown template " + template);
        // Thymeleaf escapes every value it prints with th:text, so a name or a device
        // string can't add HTML.
        return templates.process(template, new Context(null, values));
    }
}
