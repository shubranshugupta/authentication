package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.testcontainers.mysql.MySQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * V16 adds users.has_password. Accounts from before count as having one: it needs rows
 * from before V16, so it uses its own MySQL.
 */
class HasPasswordMigrationTests {
    @Test
    void existingAccountsHaveAPassword() throws Exception {
        try (MySQLContainer mysql = new MySQLContainer(DockerImageName.parse("mysql:8.4"))) {
            mysql.start();
            migrate(mysql, "15");
            try (Connection connection = DriverManager.getConnection(mysql.getJdbcUrl(), mysql.getUsername(),
                    mysql.getPassword()); Statement sql = connection.createStatement()) {
                sql.execute("insert into users (first_name, email, password, role, is_enabled, token_version, created_at, updated_at)"
                        + " values ('a', 'a@example.com', 'x', 'USER', 1, 0, '2026-01-01', '2026-01-01')");
                migrate(mysql, "16");
                assertThat(number(sql, "select count(*) from users where has_password = 1")).isEqualTo(1);
                sql.execute("insert into users (first_name, email, password, role, is_enabled, token_version, created_at, updated_at)"
                        + " values ('b', 'b@example.com', 'x', 'USER', 1, 0, '2026-01-01', '2026-01-01')");
                assertThat(number(sql, "select count(*) from users where has_password = 1")).isEqualTo(2);
            }
        }
    }

    private static int number(Statement sql, String query) throws Exception {
        try (ResultSet row = sql.executeQuery(query)) {
            row.next();
            return row.getInt(1);
        }
    }

    private static void migrate(MySQLContainer mysql, String version) {
        Flyway.configure()
                .dataSource(mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion(version))
                .load()
                .migrate();
    }
}
