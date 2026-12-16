package com.authcore.notification.email;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;
import org.springframework.web.util.HtmlUtils;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The samples in contracts/email/*.json are the contract with the auth service: one per
 * template, with every value the auth service fills in. Its tests check that it sends
 * messages of that shape; these check that every one renders here.
 */
class TemplateContractTests {
    private static final Pattern VARIABLE = Pattern.compile("\\$\\{(\\w+)}");

    private final JsonMapper json = JsonMapper.builder().build();
    private final PathMatchingResourcePatternResolver resources = new PathMatchingResourcePatternResolver();
    private final EmailRenderer renderer = new EmailRenderer(engine(), BrandingTests.properties("Acme", null, null));

    private static SpringTemplateEngine engine() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding("UTF-8");
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        return engine;
    }

    private Set<String> names(String pattern) throws IOException {
        Set<String> names = new TreeSet<>();
        for (Resource resource : resources.getResources(pattern))
            names.add(resource.getFilename().replaceAll("\\.(html|json)$", ""));
        return names;
    }

    @Test
    void everyTemplateHasASampleAndEverySampleATemplate() throws IOException {
        Set<String> templates = names("classpath:templates/*.html");
        assertThat(templates).isNotEmpty();
        assertThat(names("classpath:contracts/email/*.json")).isEqualTo(templates);
    }

    @Test
    void everySampleRendersWithEveryValueItsTemplateUses() throws IOException {
        for (Resource sample : resources.getResources("classpath:contracts/email/*.json")) {
            JsonNode root = json.readTree(sample.getContentAsString(StandardCharsets.UTF_8));
            String template = root.get("template").asString();
            assertThat(root.get("subject").asString()).as(template).isNotBlank();
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : root.get("values").properties())
                values.put(value.getKey(), value.getValue().asString());

            // The sample has a value for every variable the template prints, but appName:
            // this service adds it.
            String source = resources.getResource("classpath:templates/" + template + ".html")
                    .getContentAsString(StandardCharsets.UTF_8);
            Matcher used = VARIABLE.matcher(source);
            while (used.find())
                if (!used.group(1).equals(EmailRenderer.APP_NAME))
                    assertThat(values).as(template + " uses ${" + used.group(1) + "}").containsKey(used.group(1));

            String html = renderer.render(template, values);
            assertThat(html).as(template).contains(HtmlUtils.htmlEscape((String) values.get("firstName")));
            if (values.containsKey("token"))
                assertThat(html).as(template).contains(HtmlUtils.htmlEscape((String) values.get("token")));
        }
    }

    /** APP_NAME, never a name written into a template; and the logo by the name EmailSender gives it. */
    @Test
    void everyTemplateSaysTheAppsNameAndShowsTheLogo() throws IOException {
        for (Resource sample : resources.getResources("classpath:contracts/email/*.json")) {
            JsonNode root = json.readTree(sample.getContentAsString(StandardCharsets.UTF_8));
            String template = root.get("template").asString();
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : root.get("values").properties())
                values.put(value.getKey(), value.getValue().asString());

            String html = renderer.render(template, values);

            assertThat(html).as(template).contains("Acme", "cid:" + EmailLogo.CONTENT_ID, "alt=\"Acme\"")
                    .doesNotContain("AuthCore");
        }
    }

    @Test
    void valuesAreEscaped() {
        Map<String, Object> values = new HashMap<>();
        values.put("firstName", "<script>alert(1)</script>");
        values.put("lastName", null);
        values.put("token", "12345678");
        values.put("validFor", "15 minutes");
        values.put("frontendUrl", "https://app.example.com/");

        String html = renderer.render("password_reset_email", values);

        assertThat(html).doesNotContain("<script>alert(1)</script>").contains("&lt;script&gt;");
    }
}
