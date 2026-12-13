package com.authcore.notification.common;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;

class RequiredSettingsTests {
    private static StandardEnvironment environment(Map<String, Object> values) {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("test", values));
        return environment;
    }

    @Test
    void namesEveryMissingOrEmptySetting() {
        StandardEnvironment environment = environment(Map.of(RequiredSettings.LIST, "RABBITMQ_HOST, MAIL_HOST, MAIL_FROM",
                "MAIL_HOST", "smtp.example.com", "MAIL_FROM", " "));

        assertThatThrownBy(() -> new RequiredSettings().postProcessEnvironment(environment, new SpringApplication()))
                .hasMessageContaining("RABBITMQ_HOST").hasMessageContaining("MAIL_FROM")
                .hasMessageNotContaining("MAIL_HOST,");
    }

    @Test
    void passesWhenEverythingIsSetOrNothingIsRequired() {
        assertThatCode(() -> new RequiredSettings().postProcessEnvironment(
                environment(Map.of(RequiredSettings.LIST, "A", "A", "x")), new SpringApplication()))
                .doesNotThrowAnyException();
        assertThatCode(() -> new RequiredSettings().postProcessEnvironment(environment(Map.of()), new SpringApplication()))
                .doesNotThrowAnyException();
    }
}
