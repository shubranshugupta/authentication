package com.authcore.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.testcontainers.containers.JdbcDatabaseContainer;
import org.testcontainers.mysql.MySQLContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * MySQL and PostgreSQL get the same schema: each folder of db/migration is run on its own
 * database, and the two results are compared: tables, columns (in order, with their kind of
 * type, size, nullability, default and identity), primary keys, unique and other indexes,
 * and foreign keys with their delete rule.
 *
 * <p>A migration added to one folder and forgotten in the other, or written differently,
 * fails here. (Hibernate's validation, in every other test, checks each schema against the
 * entities; this checks the two against each other, including what Hibernate doesn't see,
 * such as indexes.)
 */
class SchemaParityTests {
    private static final Pattern VERSION = Pattern.compile("V(\\d+)__.+\\.sql");

    @Test
    void bothFoldersHaveTheSameMigrations() throws Exception {
        assertThat(versions("postgresql")).isNotEmpty().isEqualTo(versions("mysql"));
    }

    @Test
    void bothDatabasesGetTheSameSchema() throws Exception {
        try (MySQLContainer mysql = new MySQLContainer(DockerImageName.parse("mysql:8.4"));
                PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"))) {
            mysql.start();
            postgres.start();

            List<String> mySqlSchema = describe(mysql, "mysql");
            List<String> postgresSchema = describe(postgres, "postgresql");

            assertThat(mySqlSchema).contains("table users", "table outbox_messages");
            assertThat(postgresSchema).containsExactlyElementsOf(mySqlSchema);
        }
    }

    private static TreeSet<Integer> versions(String folder) throws Exception {
        TreeSet<Integer> versions = new TreeSet<>();
        for (Resource file : new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/" + folder + "/*.sql")) {
            Matcher matcher = VERSION.matcher(file.getFilename());
            assertThat(matcher.matches()).as("%s/%s is named V<number>__<name>.sql", folder, file.getFilename()).isTrue();
            versions.add(Integer.valueOf(matcher.group(1)));
        }
        return versions;
    }

    /** The schema Flyway builds from the folder, as one line per fact, the same on both databases. */
    private static List<String> describe(JdbcDatabaseContainer<?> database, String folder) throws SQLException {
        Flyway.configure()
                .dataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword())
                .locations("classpath:db/migration/" + folder)
                .load()
                .migrate();

        List<String> lines = new ArrayList<>();
        try (Connection connection = DriverManager.getConnection(database.getJdbcUrl(), database.getUsername(),
                database.getPassword())) {
            DatabaseMetaData meta = connection.getMetaData();
            String catalog = connection.getCatalog();
            String schema = connection.getSchema();
            Set<String> listed = "postgresql".equals(folder) ? checkedColumns(connection) : Set.of();

            for (String table : tables(meta, catalog, schema)) {
                lines.add("table " + table);
                try (ResultSet columns = meta.getColumns(catalog, schema, table, "%")) {
                    while (columns.next()) {
                        String name = columns.getString("COLUMN_NAME");
                        boolean identity = "YES".equals(columns.getString("IS_AUTOINCREMENT"));
                        String defaultValue = columns.getString("COLUMN_DEF");
                        lines.add(table + " column " + columns.getInt("ORDINAL_POSITION") + " " + name
                                + " " + (listed.contains(table + "." + name) ? "text(list)" : type(columns))
                                + (columns.getInt("NULLABLE") == DatabaseMetaData.columnNoNulls ? " not null" : "")
                                + (defaultValue != null && !identity ? " default " + normalize(defaultValue) : "")
                                + (identity ? " identity" : ""));
                    }
                }

                // Every database names its primary key itself (PRIMARY, users_pkey): only the columns count.
                TreeMap<Integer, String> primaryKey = new TreeMap<>();
                String primaryKeyName = null;
                try (ResultSet keys = meta.getPrimaryKeys(catalog, schema, table)) {
                    while (keys.next()) {
                        primaryKey.put(keys.getInt("KEY_SEQ"), keys.getString("COLUMN_NAME"));
                        primaryKeyName = keys.getString("PK_NAME");
                    }
                }
                lines.add(table + " primary key " + primaryKey.values());

                TreeMap<String, TreeMap<Integer, String>> indexColumns = new TreeMap<>();
                TreeMap<String, Boolean> indexUnique = new TreeMap<>();
                try (ResultSet indexes = meta.getIndexInfo(catalog, schema, table, false, false)) {
                    while (indexes.next()) {
                        String name = indexes.getString("INDEX_NAME");
                        if (name == null || name.equals(primaryKeyName) || name.equals("PRIMARY"))
                            continue;
                        indexColumns.computeIfAbsent(name, n -> new TreeMap<>())
                                .put(indexes.getInt("ORDINAL_POSITION"), indexes.getString("COLUMN_NAME"));
                        indexUnique.put(name, !indexes.getBoolean("NON_UNIQUE"));
                    }
                }
                indexColumns.forEach((name, columns) -> lines.add(table + (indexUnique.get(name) ? " unique " : " index ")
                        + name + " " + columns.values()));

                TreeSet<String> foreignKeys = new TreeSet<>();
                try (ResultSet keys = meta.getImportedKeys(catalog, schema, table)) {
                    while (keys.next())
                        foreignKeys.add(table + " foreign key " + keys.getString("FK_NAME") + " (" + keys.getString("FKCOLUMN_NAME")
                                + ") references " + keys.getString("PKTABLE_NAME") + " (" + keys.getString("PKCOLUMN_NAME") + ")"
                                + (keys.getShort("DELETE_RULE") == DatabaseMetaData.importedKeyCascade ? " on delete cascade" : ""));
                }
                lines.addAll(foreignKeys);
            }
        }
        return lines;
    }

    private static List<String> tables(DatabaseMetaData meta, String catalog, String schema) throws SQLException {
        TreeSet<String> tables = new TreeSet<>();
        try (ResultSet result = meta.getTables(catalog, schema, "%", new String[] { "TABLE" })) {
            while (result.next())
                tables.add(result.getString("TABLE_NAME"));
        }
        tables.remove("flyway_schema_history");
        return new ArrayList<>(tables);
    }

    /**
     * PostgreSQL's columns with a check: users.role, a varchar limited to some values, which
     * MySQL writes as an enum. Both are described as "text(list)".
     */
    private static Set<String> checkedColumns(Connection connection) throws SQLException {
        Set<String> columns = new HashSet<>();
        try (Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery("select c.conrelid::regclass::text, a.attname from pg_constraint c"
                        + " join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)"
                        + " where c.contype = 'c'")) {
            while (result.next())
                columns.add(result.getString(1) + "." + result.getString(2));
        }
        return columns;
    }

    /**
     * The kind of type, in words both databases share. A binary column has no size on
     * PostgreSQL, so sizes of binary columns aren't compared.
     */
    private static String type(ResultSet column) throws SQLException {
        int size = column.getInt("COLUMN_SIZE");
        if ("ENUM".equalsIgnoreCase(column.getString("TYPE_NAME")))
            return "text(list)";
        return switch (column.getInt("DATA_TYPE")) {
            case Types.INTEGER -> "integer";
            case Types.BIGINT -> "bigint";
            case Types.VARCHAR -> "text(" + size + ")";
            case Types.CHAR -> "char(" + size + ")";
            case Types.TIMESTAMP, Types.TIMESTAMP_WITH_TIMEZONE -> "timestamp";
            case Types.BIT, Types.BOOLEAN -> "boolean";
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY -> "binary";
            default -> column.getString("TYPE_NAME") + "?";
        };
    }

    /** 0, '0', b'1' or true: the same default, as each database writes it. */
    private static String normalize(String defaultValue) {
        String plain = defaultValue.replace("'", "").replaceAll("::[\\w ]+$", "").strip().toLowerCase();
        return switch (plain) {
            case "b1", "true" -> "true";
            case "b0", "false" -> "false";
            default -> plain;
        };
    }
}
