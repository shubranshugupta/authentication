package com.authcore.auth.common;

import java.util.Locale;
import java.util.Map;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.config.ConfigDataEnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Works out the database connection from DB_TYPE, DB_HOST, DB_PORT, DB_DATABASE and
 * DB_SSL_MODE (the {@code auth.database.*} settings), so MySQL and PostgreSQL take the same
 * settings:
 * <ul>
 * <li>DB_TYPE: {@code mysql} (the default) or {@code postgresql}. Anything else stops the
 * startup.
 * <li>DB_PORT: when empty, the type's port for the profile ({@code auth.database.default-port}:
 * 3307 or 5433 in dev, from docker-compose; 3306 or 5432 in prod).
 * <li>DB_SSL_MODE: {@code disabled}, {@code preferred}, {@code required}, {@code verify-ca}
 * or {@code verify-identity}, written as the driver's own parameter. Empty: the driver's
 * default (both use TLS when the server offers it, without checking its certificate).
 * <li>DB_URL: a whole JDBC URL that replaces all of the above, for anything else (e.g. a
 * private CA's certificate).
 * </ul>
 * Spring Boot picks the driver from the URL, and Flyway the migrations of that database
 * ({@code db/migration/{vendor}}). An explicit {@code spring.datasource.url} (e.g.
 * SPRING_DATASOURCE_URL) is left alone, and so is a profile without a DB_HOST: the tests,
 * whose database comes from Testcontainers.
 *
 * <p>Registered in META-INF/spring.factories, like {@link RequiredSettings}, after which it
 * runs: a missing DB_HOST in prod is reported as missing first.
 */
public class DatabaseSettings implements EnvironmentPostProcessor, Ordered {
    static final String URL = "spring.datasource.url";

    private static final String PREFIX = "auth.database.";

    /** Our SSL modes, as each driver names them. */
    private static final Map<String, Map<String, String>> SSL_MODES = Map.of(
            "mysql", Map.of(
                    "disabled", "DISABLED",
                    "preferred", "PREFERRED",
                    "required", "REQUIRED",
                    "verify-ca", "VERIFY_CA",
                    "verify-identity", "VERIFY_IDENTITY"),
            "postgresql", Map.of(
                    "disabled", "disable",
                    "preferred", "prefer",
                    "required", "require",
                    "verify-ca", "verify-ca",
                    "verify-identity", "verify-full"));

    /** The URL parameter each driver reads the mode from. */
    private static final Map<String, String> SSL_PARAMETER = Map.of("mysql", "sslMode", "postgresql", "sslmode");

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        String type = setting(environment, "type", "mysql");
        if (!SSL_MODES.containsKey(type))
            throw new InvalidSettingException("DB_TYPE", type, "mysql or postgresql");
        String sslMode = setting(environment, "ssl-mode", "");
        if (!sslMode.isEmpty() && !SSL_MODES.get(type).containsKey(sslMode))
            throw new InvalidSettingException("DB_SSL_MODE", sslMode,
                    "disabled, preferred, required, verify-ca or verify-identity");

        if (!blank(environment.getProperty(URL)))
            return;
        String url = environment.getProperty(PREFIX + "url", "").strip();
        if (url.isEmpty()) {
            String host = environment.getProperty(PREFIX + "host", "").strip();
            if (host.isEmpty())
                return;
            String port = environment.getProperty(PREFIX + "port", "").strip();
            if (port.isEmpty())
                port = environment.getProperty(PREFIX + "default-port." + type, "").strip();
            url = "jdbc:" + type + "://" + host + (port.isEmpty() ? "" : ":" + port)
                    + "/" + environment.getProperty(PREFIX + "name", "").strip()
                    + (sslMode.isEmpty() ? "" : "?" + SSL_PARAMETER.get(type) + "=" + SSL_MODES.get(type).get(sslMode));
        }
        environment.getPropertySources().addFirst(new MapPropertySource("authcoreDatabase", Map.of(URL, url)));
    }

    private static String setting(ConfigurableEnvironment environment, String name, String fallback) {
        return environment.getProperty(PREFIX + name, fallback).strip().toLowerCase(Locale.ROOT);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    /** After {@link RequiredSettings}. */
    @Override
    public int getOrder() {
        return ConfigDataEnvironmentPostProcessor.ORDER + 2;
    }
}
