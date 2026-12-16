package com.authcore.notification.email;

import java.util.HashMap;
import java.util.Map;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

import com.authcore.notification.common.NotificationProperties;
import com.authcore.notification.messaging.PermanentFailure;

/**
 * Renders a template with the message's values, and the company's name as {@code appName}.
 * The template is the company's own if TEMPLATES_PATH has one with its name (TemplateConfig),
 * else the built-in one from src/main/resources/templates.
 */
@Component
public class EmailRenderer {
    /** Added to every message's values. TEMPLATES.md lists them. */
    static final String APP_NAME = "appName";

    private final TemplateEngine templates;
    private final String appName;

    public EmailRenderer(TemplateEngine templates, NotificationProperties properties) {
        this.templates = templates;
        this.appName = properties.branding().appName();
    }

    /** The built-in templates' names: a company's own template must have one of them. */
    static boolean isBuiltIn(String template) {
        return new ClassPathResource("templates/" + template + ".html").exists();
    }

    /** @throws PermanentFailure if there is no such template */
    public String render(String template, Map<String, Object> values) {
        // The name was checked against a strict pattern (EmailMessage); here, that it exists.
        if (!isBuiltIn(template))
            throw new PermanentFailure("unknown template " + template);
        Map<String, Object> all = new HashMap<>(values);
        all.put(APP_NAME, appName);
        // Thymeleaf escapes every value it prints with th:text, so a name or a device
        // string can't add HTML.
        return templates.process(template, new Context(null, all));
    }
}
