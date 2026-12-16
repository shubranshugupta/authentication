package com.authcore.notification.email;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.FileTemplateResolver;
import org.thymeleaf.templateresolver.ITemplateResolver;

import com.authcore.notification.common.NotificationProperties;

/**
 * A company's own templates (TEMPLATES_PATH): asked first, so a file there replaces the
 * built-in template with the same name. A template it hasn't got goes on to the built-in
 * ones (Spring Boot's resolver, ordered after this one in application.yml).
 */
@Configuration
@ConditionalOnExpression("!'${notification.branding.templates-path:}'.isBlank()")
class TemplateConfig {
    static final int ORDER = 1;

    @Bean
    ITemplateResolver companyTemplates(NotificationProperties properties) {
        FileTemplateResolver resolver = new FileTemplateResolver();
        resolver.setPrefix(Path.of(properties.branding().templatesPath()).toAbsolutePath() + "/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resolver.setOrder(ORDER);
        // Without it, a template it hasn't got would be an error instead of the built-in one.
        resolver.setCheckExistence(true);
        resolver.setCacheable(true);
        return resolver;
    }
}
