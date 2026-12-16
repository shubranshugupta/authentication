package com.authcore.auth.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

import com.authcore.auth.AuthApplication;

/** DB_TYPE, DB_HOST, DB_PORT, DB_DATABASE, DB_SSL_MODE and DB_URL become one JDBC URL. */
@ExtendWith(OutputCaptureExtension.class)
class DatabaseSettingsTests {

    @Test
    void mySqlIsTheDefault() {
        assertThat(url(database("db.internal"))).isEqualTo("jdbc:mysql://db.internal:3306/auth");
    }

    @Test
    void postgreSqlTakesTheSameSettings() {
        assertThat(url(database("db.internal").withProperty("auth.database.type", "postgresql")))
                .isEqualTo("jdbc:postgresql://db.internal:5432/auth");
    }

    @Test
    void theTypeIgnoresCaseAndSpaces() {
        assertThat(url(database("db.internal").withProperty("auth.database.type", " PostgreSQL ")))
                .startsWith("jdbc:postgresql://");
    }

    @Test
    void aGivenPortWinsOverTheTypesDefault() {
        assertThat(url(database("db.internal").withProperty("auth.database.port", "13306")))
                .isEqualTo("jdbc:mysql://db.internal:13306/auth");
    }

    @Test
    void theSslModeBecomesEachDriversOwnParameter() {
        assertThat(url(database("db").withProperty("auth.database.ssl-mode", "required")))
                .endsWith("/auth?sslMode=REQUIRED");
        assertThat(url(database("db").withProperty("auth.database.ssl-mode", "verify-identity")))
                .endsWith("/auth?sslMode=VERIFY_IDENTITY");
        assertThat(url(database("db").withProperty("auth.database.type", "postgresql")
                .withProperty("auth.database.ssl-mode", "required")))
                .endsWith("/auth?sslmode=require");
        assertThat(url(database("db").withProperty("auth.database.type", "postgresql")
                .withProperty("auth.database.ssl-mode", "verify-identity")))
                .endsWith("/auth?sslmode=verify-full");
    }

    @Test
    void dbUrlReplacesEverythingElse() {
        assertThat(url(database("db").withProperty("auth.database.url", "jdbc:postgresql://a,b/auth?sslrootcert=/ca.pem")))
                .isEqualTo("jdbc:postgresql://a,b/auth?sslrootcert=/ca.pem");
    }

    @Test
    void anExplicitSpringDatasourceUrlIsLeftAlone() {
        MockEnvironment environment = database("db").withProperty(DatabaseSettings.URL, "jdbc:mysql://elsewhere/x");

        assertThat(url(environment)).isEqualTo("jdbc:mysql://elsewhere/x");
    }

    /** The tests: Testcontainers gives the connection, and nothing else is needed. */
    @Test
    void withoutAHostNothingIsSet() {
        assertThat(url(new MockEnvironment())).isNull();
    }

    @Test
    void anUnknownTypeStopsTheStartup() {
        assertThatThrownBy(() -> url(database("db").withProperty("auth.database.type", "oracle")))
                .isInstanceOf(InvalidSettingException.class)
                .hasMessage("DB_TYPE is \"oracle\": expected mysql or postgresql");
    }

    @Test
    void anUnknownSslModeStopsTheStartup() {
        assertThatThrownBy(() -> url(database("db").withProperty("auth.database.ssl-mode", "always")))
                .isInstanceOf(InvalidSettingException.class)
                .hasMessageStartingWith("DB_SSL_MODE is \"always\"");
    }

    /** The ports of docker-compose.yml in dev, the databases' own in prod. */
    @Test
    void eachProfileHasAPortForEachType() throws Exception {
        assertThat(defaultPorts("application-dev.yml")).containsExactly("3307", "5433");
        assertThat(defaultPorts("application-prod.yml")).containsExactly("3306", "5432");
    }

    /** Registered in spring.factories: a wrong type stops a real startup with a short message. */
    @Test
    void aRealStartupStopsWithAShortMessage(CapturedOutput output) {
        SpringApplication application = new SpringApplication(AuthApplication.class);

        assertThatThrownBy(() -> application.run("--DB_TYPE=oracle"))
                .isInstanceOf(InvalidSettingException.class);
        assertThat(output).contains("APPLICATION FAILED TO START")
                .contains("DB_TYPE is \"oracle\", which isn't a value it can have.")
                .contains("Set DB_TYPE to mysql or postgresql");
    }

    private static MockEnvironment database(String host) {
        return new MockEnvironment()
                .withProperty("auth.database.host", host)
                .withProperty("auth.database.name", "auth")
                .withProperty("auth.database.default-port.mysql", "3306")
                .withProperty("auth.database.default-port.postgresql", "5432");
    }

    private static String url(MockEnvironment environment) {
        new DatabaseSettings().postProcessEnvironment(environment, new SpringApplication());
        return environment.getProperty(DatabaseSettings.URL);
    }

    private static String[] defaultPorts(String file) throws Exception {
        StandardEnvironment environment = new StandardEnvironment();
        new YamlPropertySourceLoader().load(file, new ClassPathResource(file))
                .forEach(environment.getPropertySources()::addLast);
        return new String[] {
                environment.getProperty("auth.database.default-port.mysql"),
                environment.getProperty("auth.database.default-port.postgresql") };
    }
}
