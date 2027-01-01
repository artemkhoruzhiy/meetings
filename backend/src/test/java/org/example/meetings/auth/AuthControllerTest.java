package org.example.meetings.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Contract for registration ({@code POST /api/auth/register}) and login ({@code POST /api/auth/login}).
 *
 * <p>The Spring context and H2 database are shared across tests, so every test uses its own unique login.
 */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class AuthControllerTest {

    static final String PASSWORD = "correct-horse-battery";

    @Autowired
    MockMvc mvc;

    @Autowired
    UserRepository users;

    @Nested
    class Register {

        @Test
        void createsUser() throws Exception {
            var login = uniqueLogin();

            register(login, PASSWORD)
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.id").isNotEmpty())
                    .andExpect(jsonPath("$.login").value(login))
                    .andExpect(jsonPath("$.password").doesNotExist())
                    .andExpect(jsonPath("$.passwordHash").doesNotExist());
        }

        @Test
        void storesPasswordHashedNotInPlainText() throws Exception {
            var login = uniqueLogin();

            register(login, PASSWORD).andExpect(status().isCreated());

            var user = users.findByLogin(login).orElseThrow();
            assertThat(user.getPasswordHash()).isNotBlank().isNotEqualTo(PASSWORD);
        }

        @Test
        void rejectsDuplicateLogin() throws Exception {
            var login = uniqueLogin();
            register(login, PASSWORD).andExpect(status().isCreated());

            register(login, "another-password")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.detail").isNotEmpty());
        }

        @Test
        void rejectsBlankLogin() throws Exception {
            register("  ", PASSWORD).andExpect(status().isBadRequest());
        }

        @Test
        void rejectsMissingPassword() throws Exception {
            mvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"login":"%s"}
                                    """.formatted(uniqueLogin())))
                    .andExpect(status().isBadRequest());
        }

        @Test
        void rejectsTooShortPassword() throws Exception {
            register(uniqueLogin(), "short").andExpect(status().isBadRequest());
        }

        /** BCrypt takes 72 bytes, and these 40 characters are 80. */
        @Test
        void rejectsPasswordTooLongForBCryptWithAFieldError() throws Exception {
            register(uniqueLogin(), "ж".repeat(40))
                    .andExpect(status().isBadRequest())
                    .andExpect(
                            jsonPath("$.errors.password")
                                    .value(
                                            "Password is too long. Accented and non-Latin letters count as more than one character"));
        }

        @Test
        void reportsEachInvalidFieldByName() throws Exception {
            register("  ", "short")
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value("Some fields are invalid"))
                    .andExpect(jsonPath("$.errors.login").value("Enter a login"))
                    .andExpect(jsonPath("$.errors.password").value("Password must be 8 to 72 characters"));
        }

        @Test
        void rejectsTooLongLogin() throws Exception {
            register("a".repeat(51), PASSWORD)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errors.login").value("Login must be at most 50 characters"));
        }

        @Test
        void stripsSurroundingWhitespaceFromLogin() throws Exception {
            var login = uniqueLogin();

            register("  " + login + " ", PASSWORD)
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.login").value(login));
            login(login, PASSWORD).andExpect(status().isOk());
        }
    }

    @Nested
    class Login {

        @Test
        void returnsJwtForValidCredentials() throws Exception {
            var login = uniqueLogin();
            register(login, PASSWORD).andExpect(status().isCreated());

            var body = login(login, PASSWORD)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.token").isNotEmpty())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            String token = JsonPath.read(body, "$.token");
            var parts = token.split("\\.");
            assertThat(parts).as("JWT has header, payload and signature").hasSize(3);

            var payload = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
            assertThat((String) JsonPath.read(payload, "$.sub")).isEqualTo(login);
            long expiresAt = ((Number) JsonPath.read(payload, "$.exp")).longValue();
            assertThat(Instant.ofEpochSecond(expiresAt)).isAfter(Instant.now());
        }

        @Test
        void rejectsWrongPassword() throws Exception {
            var login = uniqueLogin();
            register(login, PASSWORD).andExpect(status().isCreated());

            login(login, "wrong-password")
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.token").doesNotExist())
                    .andExpect(jsonPath("$.detail").isNotEmpty());
        }

        @Test
        void rejectsUnknownLoginTheSameWayAsWrongPassword() throws Exception {
            var known = uniqueLogin();
            register(known, PASSWORD).andExpect(status().isCreated());

            String wrongPasswordDetail = JsonPath.read(
                    login(known, "wrong-password").andReturn().getResponse().getContentAsString(), "$.detail");

            login(uniqueLogin(), PASSWORD)
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value(wrongPasswordDetail));
        }

        @Test
        void rejectsBlankCredentials() throws Exception {
            login("", "").andExpect(status().isBadRequest());
        }
    }

    ResultActions register(String login, String password) throws Exception {
        return mvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(credentials(login, password)));
    }

    ResultActions login(String login, String password) throws Exception {
        return mvc.perform(
                post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(credentials(login, password)));
    }

    static String credentials(String login, String password) {
        return """
                {"login":"%s","password":"%s"}
                """.formatted(login, password);
    }

    static String uniqueLogin() {
        return "user-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
