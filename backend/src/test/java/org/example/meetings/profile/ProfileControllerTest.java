package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.example.meetings.AuthTestSupport;
import org.example.meetings.auth.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ProfileControllerTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserRepository users;

    private String token;
    private UUID userId;

    @BeforeEach
    void signIn() throws Exception {
        token = AuthTestSupport.obtainToken(mvc);
        var me = mvc.perform(get("/api/auth/me").with(bearer(token)))
                .andReturn()
                .getResponse()
                .getContentAsString();
        userId = UUID.fromString(JsonPath.read(me, "$.id"));
    }

    @Test
    void savesTheDisplayNameAndReturnsTheUser() throws Exception {
        save("Ada Lovelace")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(userId.toString()));

        assertThat(storedName()).isEqualTo("Ada Lovelace");
    }

    @Test
    void stripsSurroundingWhitespace() throws Exception {
        save("  Ada  ").andExpect(status().isOk());

        assertThat(storedName()).isEqualTo("Ada");
    }

    @Test
    void clearsTheNameWhenItIsOnlyWhitespace() throws Exception {
        save("Ada").andExpect(status().isOk());

        save("   ").andExpect(status().isOk());

        assertThat(storedName()).isNull();
    }

    @Test
    void acceptsFiftyCharactersAfterStripping() throws Exception {
        save(" " + "a".repeat(50) + " ").andExpect(status().isOk());

        assertThat(storedName()).isEqualTo("a".repeat(50));
    }

    @Test
    void rejectsFiftyOneCharactersWithAFieldError() throws Exception {
        save("a".repeat(51))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.displayName").value("Display name must be at most 50 characters"));

        assertThat(storedName()).isNull();
    }

    @Test
    void meReturnsTheSavedNameAndNullOnceCleared() throws Exception {
        me().andExpect(jsonPath("$.displayName").value(nullValue()));

        save("Ada").andExpect(jsonPath("$.displayName").value("Ada"));
        me().andExpect(jsonPath("$.displayName").value("Ada"));

        save("   ").andExpect(jsonPath("$.displayName").value(nullValue()));
        me().andExpect(jsonPath("$.displayName").value(nullValue()));
    }

    @Test
    void meReturnsTheSavedNameAfterANewLogin() throws Exception {
        save("Ada").andExpect(status().isOk());
        String login = JsonPath.read(me().andReturn().getResponse().getContentAsString(), "$.login");

        token = AuthTestSupport.logIn(mvc, login);

        me().andExpect(jsonPath("$.displayName").value("Ada"));
    }

    @Test
    void leavesAnotherUsersNameUnaffected() throws Exception {
        save("Ada").andExpect(status().isOk());
        var firstToken = token;
        token = AuthTestSupport.obtainToken(mvc);

        save("Grace").andExpect(status().isOk());
        save("   ").andExpect(status().isOk());

        token = firstToken;
        me().andExpect(jsonPath("$.displayName").value("Ada"));
    }

    @Test
    void meReturnsANullAvatarIdWithoutAnAvatar() throws Exception {
        me().andExpect(jsonPath("$", hasKey("avatarId")))
                .andExpect(jsonPath("$.avatarId").value(nullValue()));
    }

    @Test
    void meReturnsAnAvatarIdThatChangesWithTheAvatar() throws Exception {
        var first = UUID.randomUUID();
        var second = UUID.randomUUID();

        storeAvatar(first);
        me().andExpect(jsonPath("$.avatarId").value(first.toString()));

        storeAvatar(second);
        me().andExpect(jsonPath("$.avatarId").value(second.toString()));

        storeAvatar(null);
        me().andExpect(jsonPath("$.avatarId").value(nullValue()));
    }

    private void storeAvatar(UUID avatarId) {
        var user = users.findById(userId).orElseThrow();
        user.changeAvatar(avatarId);
        users.save(user);
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(put("/api/profile").contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Ada\"}"))
                .andExpect(status().isUnauthorized());
    }

    private ResultActions save(String displayName) throws Exception {
        return mvc.perform(put("/api/profile")
                .with(bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\":\"%s\"}".formatted(displayName)));
    }

    private ResultActions me() throws Exception {
        return mvc.perform(get("/api/auth/me").with(bearer(token)));
    }

    private String storedName() {
        return users.findById(userId).orElseThrow().getDisplayName();
    }
}
