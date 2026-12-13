package com.authcore.notification.common;

import java.util.List;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.config.ConfigDataEnvironmentPostProcessor;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;

/**
 * Stops the startup when a setting listed in {@code notification.required-settings} is
 * missing or empty, and names all of them at once (application-prod.yml lists them), like
 * the auth service does. Without it, a missing RABBITMQ_HOST would be passed on as the text
 * "${RABBITMQ_HOST}" and only fail later.
 *
 * <p>Runs before any bean is created, so it's registered in META-INF/spring.factories.
 */
public class RequiredSettings implements EnvironmentPostProcessor, Ordered {
    static final String LIST = "notification.required-settings";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        List<String> missing = Binder.get(environment).bind(LIST, Bindable.listOf(String.class))
                .orElse(List.of()).stream()
                .map(String::strip)
                .filter(name -> !name.isEmpty())
                .filter(name -> {
                    String value = environment.getProperty(name);
                    return value == null || value.isBlank();
                })
                .toList();
        if (!missing.isEmpty())
            throw new IllegalStateException("Missing settings (set them in the environment): " + String.join(", ", missing));
    }

    /** After the application*.yml files and the active profiles are known. */
    @Override
    public int getOrder() {
        return ConfigDataEnvironmentPostProcessor.ORDER + 1;
    }
}
