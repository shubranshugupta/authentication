package com.authcore.notification.email;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The plain-text part, written from the HTML: readable, with every link, and nothing hidden. */
class PlainTextTests {

    @Test
    void paragraphsLinesAndLinks() {
        String html = """
                <html><head><title>Reset</title><style>p { color: red; }</style></head>
                <body>
                  <div style="display: none; max-height: 0">Preview text for the inbox</div>
                  <a href="https://app.example.com"><img src="cid:logo" alt="Acme"></a>
                  <h1>Reset your   password</h1>
                  <p>Hi Jane,</p>
                  <p>Use this code: <b>12345678</b>.<br>It works for 15 minutes.</p>
                  <table><tr><td>When</td><td>16 December 2026</td></tr><tr><td>Device</td><td>Firefox</td></tr></table>
                  <a href="https://app.example.com/reset?token=abc">Choose a new password</a>
                  <p><a href="https://app.example.com/x">https://app.example.com/x</a></p>
                  <ul><li>one</li><li>two</li></ul>
                  <!-- a comment -->
                  <p>Cheers,<br>Acme</p>
                </body></html>
                """;

        assertThat(PlainText.of(html)).isEqualTo("""
                Reset your password

                Hi Jane,

                Use this code: 12345678.
                It works for 15 minutes.

                When 16 December 2026
                Device Firefox

                Choose a new password <https://app.example.com/reset?token=abc>

                https://app.example.com/x

                - one
                - two

                Cheers,
                Acme
                """);
    }

    @Test
    void textThatLooksLikeHtmlStaysText() {
        assertThat(PlainText.of("<p>Hi &lt;b&gt;Jane&lt;/b&gt; &amp; co</p>")).isEqualTo("Hi <b>Jane</b> & co\n");
    }

    @Test
    void linksToOtherSchemesKeepTheirTextOnly() {
        assertThat(PlainText.of("<p><a href=\"javascript:alert(1)\">Click</a> <a href=\"#top\">top</a></p>"))
                .isEqualTo("Click top\n");
    }

    /** Every built-in template, with its sample from contracts/email: its values, no markup or styles. */
    @Test
    void everyBuiltInTemplateReads() throws IOException {
        JsonMapper json = JsonMapper.builder().build();
        EmailRenderer renderer = new EmailRenderer(TemplateContractTests.engine(), BrandingTests.properties("Acme", null, null));
        Resource[] samples = new PathMatchingResourcePatternResolver().getResources("classpath:contracts/email/*.json");
        assertThat(samples).isNotEmpty();
        for (Resource sample : samples) {
            JsonNode root = json.readTree(sample.getContentAsString(StandardCharsets.UTF_8));
            String template = root.get("template").asString();
            Map<String, Object> values = new HashMap<>();
            for (Map.Entry<String, JsonNode> value : root.get("values").properties())
                values.put(value.getKey(), value.getValue().asString());

            String text = PlainText.of(renderer.render(template, values));

            assertThat(text).as(template)
                    .contains("Hi " + values.get("firstName"), "Acme")
                    .doesNotContain("<p", "<td", "<a ", "font-family", "@media", "cid:logo", "{")
                    .doesNotContainPattern("\\n{3}");
            if (values.containsKey("token"))
                assertThat(text).as(template).contains((String) values.get("token"));
            // Every address stands alone or in brackets, never followed by ")".
            assertThat(text).as(template).doesNotContainPattern("https?://\\S*\\)");
        }
    }
}
