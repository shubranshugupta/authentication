package com.authcore.notification.email;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.exceptions.TemplateEngineException;

import com.authcore.notification.common.NotificationProperties;

/**
 * Checks a company's own templates (TEMPLATES_PATH) at startup, so that a mistake shows
 * then, not as emails that fail later: each file must have a built-in template's name (a
 * misspelt one would never be used), and must render.
 */
@Component
class TemplateCheck {
    static final String SETTING = "TEMPLATES_PATH";
    /** Every value the built-in templates use, with an example, to render each file once. */
    private static final Map<String, Object> EXAMPLE = Map.ofEntries(
            Map.entry(EmailRenderer.APP_NAME, "AuthCore"),
            Map.entry("firstName", "Jane"), Map.entry("lastName", "Doe"),
            Map.entry("token", "12345678"), Map.entry("validFor", "15 minutes"),
            Map.entry("frontendUrl", "https://app.example.com/"), Map.entry("newEmail", "jane@example.com"),
            Map.entry("when", "16 December 2026, 10:00 UTC"), Map.entry("ip", "203.0.113.7"),
            Map.entry("device", "Firefox on Linux"), Map.entry("heading", "Your password was changed"),
            Map.entry("message", "The password of your account was changed."),
            Map.entry("advice", "If this was you, there's nothing to do."));

    TemplateCheck(NotificationProperties properties, TemplateEngine templates) {
        if (properties.branding().hasTemplates())
            check(Path.of(properties.branding().templatesPath().strip()), templates);
    }

    static void check(Path folder, TemplateEngine templates) {
        if (!Files.isDirectory(folder))
            throw new InvalidBrandingException(SETTING, "there is no folder " + folder,
                    "Mount the folder into the container and set " + SETTING + " to its path there, or leave it empty");
        List<Path> files;
        try (Stream<Path> listed = Files.list(folder)) {
            files = listed.filter(file -> file.getFileName().toString().endsWith(".html")).sorted().toList();
        } catch (IOException e) {
            throw new InvalidBrandingException(SETTING, folder + " can't be read: " + e.getMessage(),
                    "Make the folder readable by the container's user");
        }
        for (Path file : files) {
            String name = file.getFileName().toString().replaceFirst("\\.html$", "");
            if (!EmailRenderer.isBuiltIn(name))
                throw new InvalidBrandingException(SETTING, file.getFileName() + " isn't the name of a template",
                        "Name it like the template it replaces: " + builtInNames());
            try {
                templates.process(name, new Context(null, EXAMPLE));
            } catch (TemplateEngineException e) {
                throw new InvalidBrandingException(SETTING, file.getFileName() + " can't be rendered: " + e.getMessage(),
                        "Fix the template, or remove it to send the built-in one");
            }
        }
    }

    private static String builtInNames() {
        try {
            Resource[] builtIn = new PathMatchingResourcePatternResolver().getResources("classpath:templates/*.html");
            return Stream.of(builtIn).map(Resource::getFilename).collect(Collectors.toCollection(TreeSet::new)).toString();
        } catch (IOException e) {
            return "the names in TEMPLATES.md";
        }
    }
}
