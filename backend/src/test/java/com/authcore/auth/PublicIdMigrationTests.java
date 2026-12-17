package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.JdbcDatabaseContainer;
import org.testcontainers.mysql.MySQLContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * V2 gives every user who was already there a public id: a random (version 4) UUID, a
 * different one each, on both databases.
 */
class PublicIdMigrationTests {
    private static final int USERS = 50;

    @Test
    void existingMySqlUsersGetRandomPublicIds() throws Exception {
        try (MySQLContainer mysql = new MySQLContainer(DockerImageName.parse("mysql:8.4"))) {
            mysql.start();
            assertRandomPublicIds(mysql, "mysql", "b'1'");
        }
    }

    @Test
    void existingPostgreSqlUsersGetRandomPublicIds() throws Exception {
        try (PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"))) {
            postgres.start();
            assertRandomPublicIds(postgres, "postgresql", "true");
        }
    }

    private static void assertRandomPublicIds(JdbcDatabaseContainer<?> database, String folder, String yes)
            throws SQLException {
        migrate(database, folder, "1");
        try (Connection connection = connect(database); Statement statement = connection.createStatement()) {
            for (int i = 0; i < USERS; i++)
                statement.executeUpdate("insert into users (first_name, email, password, role, is_enabled, created_at, updated_at)"
                        + " values ('Jane', 'user" + i + "@example.com', 'hash', 'USER', " + yes
                        + ", current_timestamp, current_timestamp)");
        }

        migrate(database, folder, "2");

        List<UUID> ids = new ArrayList<>();
        try (Connection connection = connect(database); Statement statement = connection.createStatement();
                ResultSet rows = statement.executeQuery("select public_id from users")) {
            while (rows.next()) {
                String text = rows.getString(1);
                UUID id = UUID.fromString(text);
                assertThat(text).as("written the way Java writes it").isEqualTo(id.toString());
                assertThat(id.version()).isEqualTo(4);
                assertThat(id.variant()).isEqualTo(2); // RFC 4122
                ids.add(id);
            }
        }
        assertThat(ids).hasSize(USERS).doesNotHaveDuplicates();
    }

    private static void migrate(JdbcDatabaseContainer<?> database, String folder, String version) {
        Flyway.configure()
                .dataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword())
                .locations("classpath:db/migration/" + folder)
                .target(version)
                .load()
                .migrate();
    }

    private static Connection connect(JdbcDatabaseContainer<?> database) throws SQLException {
        return DriverManager.getConnection(database.getJdbcUrl(), database.getUsername(), database.getPassword());
    }
}
