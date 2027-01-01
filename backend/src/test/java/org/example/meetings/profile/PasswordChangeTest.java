package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.PASSWORD;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.example.meetings.AuthTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Contract for {@code PUT /api/profile/password}, including what it does to the account's other tokens. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PasswordChangeTest {

    private static final String NEW_PASSWORD = "new-horse-new-battery";

    @Autowired
    private MockMvc mvc;

    private String login;
    private String token;
    private String otherSession;

    @BeforeEach
    void signInTwice() throws Exception {
        token = AuthTestSupport.obtainToken(mvc);
        login = JsonPath.read(me(token).andReturn().getResponse().getContentAsString(), "$.login");
        otherSession = AuthTestSupport.logIn(mvc, login);
    }

    @Test
    void returnsATokenLikeLoginDoes() throws Exception {
        var body = change(PASSWORD, NEW_PASSWORD)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(Instant.parse(JsonPath.read(body, "$.expiresAt"))).isAfter(Instant.now());
    }

    @Test
    void onlyTheNewPasswordSignsIn() throws Exception {
        change(PASSWORD, NEW_PASSWORD).andExpect(status().isOk());

        logIn(PASSWORD).andExpect(status().isUnauthorized());
        logIn(NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void invalidatesEveryEarlierTokenAndKeepsTheCallerSignedIn() throws Exception {
        var newToken = changedToken(PASSWORD, NEW_PASSWORD);

        for (var old : List.of(token, otherSession)) {
            me(old).andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value("Invalid or expired bearer token"));
        }
        me(newToken).andExpect(status().isOk()).andExpect(jsonPath("$.login").value(login));
    }

    @Test
    void invalidatesTheTokenOfThePreviousChangeToo() throws Exception {
        var first = changedToken(PASSWORD, NEW_PASSWORD);
        token = first;

        var second = changedToken(NEW_PASSWORD, PASSWORD);

        me(first).andExpect(status().isUnauthorized());
        me(second).andExpect(status().isOk());
    }

    @Test
    void aLoginAfterTheChangeGivesAWorkingToken() throws Exception {
        change(PASSWORD, NEW_PASSWORD).andExpect(status().isOk());

        String fresh =
                JsonPath.read(logIn(NEW_PASSWORD).andReturn().getResponse().getContentAsString(), "$.token");

        me(fresh).andExpect(status().isOk());
    }

    @Test
    void leavesOtherUsersSignedIn() throws Exception {
        var stranger = AuthTestSupport.obtainToken(mvc);

        change(PASSWORD, NEW_PASSWORD).andExpect(status().isOk());

        me(stranger).andExpect(status().isOk());
    }

    /** Not 401: the frontend takes any 401 as a lost session and signs the user out. */
    @Test
    void rejectsAWrongCurrentPasswordWithAFieldError() throws Exception {
        change("not-my-password", NEW_PASSWORD)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Some fields are invalid"))
                .andExpect(jsonPath("$.errors.currentPassword").value("Current password is incorrect"))
                .andExpect(jsonPath("$.errors.newPassword").doesNotExist());

        assertNothingChanged(NEW_PASSWORD);
    }

    @ParameterizedTest
    @ValueSource(ints = {7, 73})
    void rejectsANewPasswordOfTheWrongLength(int length) throws Exception {
        var newPassword = "x".repeat(length);

        change(PASSWORD, newPassword)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.newPassword").value("Password must be 8 to 72 characters"));

        assertNothingChanged(newPassword);
    }

    @ParameterizedTest
    @ValueSource(ints = {8, 72})
    void acceptsANewPasswordAtTheLengthLimits(int length) throws Exception {
        var newPassword = "x".repeat(length);

        change(PASSWORD, newPassword).andExpect(status().isOk());

        logIn(newPassword).andExpect(status().isOk());
    }

    /** BCrypt takes 72 bytes, and these 40 characters are 80. */
    @Test
    void rejectsANewPasswordTooLongForBCryptWithAFieldError() throws Exception {
        var newPassword = "ж".repeat(40);

        change(PASSWORD, newPassword)
                .andExpect(status().isBadRequest())
                .andExpect(
                        jsonPath("$.errors.newPassword")
                                .value(
                                        "Password is too long. Accented and non-Latin letters count as more than one character"));

        assertNothingChanged(newPassword);
    }

    @Test
    void rejectsANewPasswordEqualToTheCurrentOne() throws Exception {
        change(PASSWORD, PASSWORD)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.newPassword").value("New password must differ from the current one"))
                .andExpect(jsonPath("$.errors.currentPassword").doesNotExist());

        me(token).andExpect(status().isOk());
        me(otherSession).andExpect(status().isOk());
        logIn(PASSWORD).andExpect(status().isOk());
    }

    /** BCrypt reads only 72 bytes, so the same password with something after them passes as the current one. */
    @Test
    void comparesTheNewPasswordWithTheStoredOneNotTheTypedOne() throws Exception {
        var longest = "x".repeat(72);
        token = changedToken(PASSWORD, longest);

        change(longest + "y", longest)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.newPassword").value("New password must differ from the current one"));
    }

    @Test
    void namesEachMissingField() throws Exception {
        send("{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.currentPassword").value("Enter your current password"))
                .andExpect(jsonPath("$.errors.newPassword").value("Enter a new password"));
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(put("/api/profile/password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(PASSWORD, NEW_PASSWORD)))
                .andExpect(status().isUnauthorized());
    }

    /** Otherwise both would succeed with the same version, and the loser's token would outlive its password. */
    @Test
    void onlyOneOfTwoSimultaneousChangesSucceeds() throws Exception {
        List<Callable<Integer>> changes = List.of(
                () -> change(PASSWORD, "first-new-password")
                        .andReturn()
                        .getResponse()
                        .getStatus(),
                () -> change(PASSWORD, "second-new-password")
                        .andReturn()
                        .getResponse()
                        .getStatus());

        try (var executor = Executors.newFixedThreadPool(2)) {
            var statuses = executor.invokeAll(changes).stream()
                    .map(result -> result.resultNow())
                    .toList();

            // The loser is a wrong current password (400), or a rejected token if it arrives after the commit (401).
            assertThat(statuses).containsOnlyOnce(200);
        }
    }

    private void assertNothingChanged(String rejectedPassword) throws Exception {
        me(token).andExpect(status().isOk());
        me(otherSession).andExpect(status().isOk());
        logIn(PASSWORD).andExpect(status().isOk());
        logIn(rejectedPassword).andExpect(status().isUnauthorized());
    }

    private String changedToken(String currentPassword, String newPassword) throws Exception {
        var response = change(currentPassword, newPassword)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        return JsonPath.read(response.getContentAsString(), "$.token");
    }

    private ResultActions change(String currentPassword, String newPassword) throws Exception {
        return send(body(currentPassword, newPassword));
    }

    private ResultActions send(String json) throws Exception {
        return mvc.perform(put("/api/profile/password")
                .with(bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private ResultActions me(String token) throws Exception {
        return mvc.perform(get("/api/auth/me").with(bearer(token)));
    }

    private ResultActions logIn(String password) throws Exception {
        return mvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(AuthTestSupport.credentials(login, password)));
    }

    private static String body(String currentPassword, String newPassword) {
        return """
                {"currentPassword":"%s","newPassword":"%s"}
                """.formatted(currentPassword, newPassword);
    }
}
