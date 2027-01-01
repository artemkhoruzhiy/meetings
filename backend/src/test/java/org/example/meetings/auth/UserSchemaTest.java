package org.example.meetings.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.example.meetings.AuthTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class UserSchemaTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void usersHaveANullableDisplayNameOfUpTo50Characters() {
        var columns = jdbc.queryForList("""
                        select is_nullable, character_maximum_length
                        from information_schema.columns
                        where lower(table_name) = 'users' and lower(column_name) = 'display_name'
                        """);

        assertThat(columns).singleElement().satisfies(column -> {
            assertThat(column.get("is_nullable")).isEqualTo("YES");
            assertThat(((Number) column.get("character_maximum_length")).intValue())
                    .isEqualTo(50);
        });
    }

    @Test
    void usersHaveANullableAvatarId() {
        var columns = jdbc.queryForList("""
                        select is_nullable, data_type
                        from information_schema.columns
                        where lower(table_name) = 'users' and lower(column_name) = 'avatar_id'
                        """);

        assertThat(columns).singleElement().satisfies(column -> {
            assertThat(column.get("is_nullable")).isEqualTo("YES");
            assertThat((String) column.get("data_type")).isEqualToIgnoringCase("uuid");
        });
    }

    @Test
    void usersHaveATokenVersionThatStartsAtZero() {
        var id = UUID.randomUUID();
        jdbc.update(
                "insert into users (id, login, password_hash, created_at) values (?, ?, 'hash', current_timestamp)",
                id,
                AuthTestSupport.uniqueLogin());

        var version = jdbc.queryForObject("select token_version from users where id = ?", Integer.class, id);

        assertThat(version).isZero();
    }
}
