package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.empty;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

import com.authcore.auth.support.IntegrationTest;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.cfg.JsonNodeFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** F3: the OpenAPI description and Swagger UI. */
class ApiDocsTests extends IntegrationTest {

    @Test
    void theApiIsDescribedWithItsLoginScheme() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("AuthCore API"))
                .andExpect(jsonPath("$.components.securitySchemes.bearer.scheme").value("bearer"))
                .andExpect(jsonPath("$.paths['/api/v1/auth/login'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/users/me/sessions'].get").exists())
                .andExpect(jsonPath("$.paths['/api/v1/users/me/password'].put").exists())
                .andExpect(jsonPath("$.paths['/api/v1/users/me/email'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/users/me/email/confirm'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/auth/email-change/undo'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/v1/auth/login/2fa'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/v1/auth/oauth2/exchange'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/v1/users/me/2fa/setup'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/users/me/2fa/enable'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/admin/users/{id}/2fa/disable'].post").exists())
                .andExpect(jsonPath("$.paths['/api/v1/admin/users/{id}/role'].put").exists())
                // The login needs no token; the others do (the default).
                .andExpect(jsonPath("$.paths['/api/v1/auth/login'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/v1/users/me/sessions'].get.security").doesNotExist())
                .andExpect(jsonPath("$.security[0].bearer").exists());
    }

    /** Request bodies are described with their rules, e.g. the admin's password. */
    @Test
    void requestBodiesHaveTheirRules() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.components.schemas.ChangeRoleRequest.required").value(
                        org.hamcrest.Matchers.containsInAnyOrder("role", "password")));
    }

    /**
     * docs/openapi.json, attached to every release, is this API's description. After a change
     * to the API, write it again with: ./mvnw test -Dtest=ApiDocsTests -Dopenapi.write=true,
     * and commit it with the change, so the diff shows what changed.
     */
    @Test
    void theOpenApiFileMatchesTheApi() throws Exception {
        String json = mvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        ObjectNode api = (ObjectNode) OPENAPI_FILE_FORMAT.readTree(json);
        api.remove("servers"); // the test's own address; each install has its own
        // springdoc lists the tags in no fixed order
        ArrayNode tags = (ArrayNode) api.get("tags");
        List<JsonNode> sorted = new ArrayList<>();
        tags.forEach(sorted::add);
        sorted.sort(Comparator.comparing(tag -> tag.path("name").asString()));
        tags.removeAll().addAll(sorted);
        // Jackson indents with the system's line breaks: the file always has \n.
        String expected = OPENAPI_FILE_FORMAT.writeValueAsString(api).replace("\r\n", "\n") + "\n";

        if (Boolean.getBoolean("openapi.write")) {
            Files.writeString(OPENAPI_FILE, expected);
        }
        assertThat(Files.exists(OPENAPI_FILE)).as("%s exists", OPENAPI_FILE).isTrue();
        assertThat(Files.readString(OPENAPI_FILE).replace("\r\n", "\n"))
                .as("%s is out of date: write it again (see this test's comment)", OPENAPI_FILE)
                .isEqualTo(expected);
    }

    private static final Path OPENAPI_FILE = Path.of("..", "docs", "openapi.json").toAbsolutePath().normalize();

    /** Sorted keys and two-space indents, so the file only changes where the API does. */
    private static final JsonMapper OPENAPI_FILE_FORMAT = JsonMapper.builder()
            .enable(JsonNodeFeature.WRITE_PROPERTIES_SORTED)
            .enable(SerializationFeature.INDENT_OUTPUT)
            .build();

    @Test
    void swaggerUiIsServedWithoutALogin() throws Exception {
        mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk());
    }

    /** Off in production unless API_DOCS_ENABLED=true: it maps out the whole API. */
    @Test
    void productionHasNoApiDocsByDefault() throws Exception {
        PropertySource<?> prod = new YamlPropertySourceLoader()
                .load("prod", new ClassPathResource("application-prod.yml")).getFirst();

        assertThat(prod.getProperty("springdoc.api-docs.enabled")).isEqualTo("${API_DOCS_ENABLED:false}");
        assertThat(prod.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("${API_DOCS_ENABLED:false}");
    }
}
