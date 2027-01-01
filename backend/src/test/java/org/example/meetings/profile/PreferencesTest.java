package org.example.meetings.profile;

import static org.example.meetings.AuthTestSupport.bearer;
import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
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

/** Contract for {@code PUT /api/profile/preferences} and for the two settings in the user response. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PreferencesTest {

    private static final String TOKYO_12_HOUR = """
            {"timeZone":"Asia/Tokyo","timeFormat":"TWELVE_HOUR"}
            """;

    @Autowired
    private MockMvc mvc;

    private String token;

    @BeforeEach
    void signIn() throws Exception {
        token = AuthTestSupport.obtainToken(mvc);
    }

    @Test
    void anAccountStartsWithTheAutomaticZoneAndA24HourClock() throws Exception {
        me().andExpect(jsonPath("$", hasKey("timeZone")))
                .andExpect(jsonPath("$.timeZone").value(nullValue()))
                .andExpect(jsonPath("$.timeFormat").value("TWENTY_FOUR_HOUR"));
    }

    @Test
    void savesBothSettingsAndReturnsTheUser() throws Exception {
        String id = JsonPath.read(me().andReturn().getResponse().getContentAsString(), "$.id");

        save(TOKYO_12_HOUR)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.timeZone").value("Asia/Tokyo"))
                .andExpect(jsonPath("$.timeFormat").value("TWELVE_HOUR"));

        expectTokyo12Hour();
    }

    @Test
    void meReturnsTheSavedSettingsAfterANewLogin() throws Exception {
        save(TOKYO_12_HOUR).andExpect(status().isOk());
        String login = JsonPath.read(me().andReturn().getResponse().getContentAsString(), "$.login");

        token = AuthTestSupport.logIn(mvc, login);

        expectTokyo12Hour();
    }

    /** The request replaces both settings, so a zone that is left out is the same as null. */
    @ParameterizedTest
    @ValueSource(strings = {"""
            {"timeZone":null,"timeFormat":"TWENTY_FOUR_HOUR"}
            """, """
            {"timeFormat":"TWENTY_FOUR_HOUR"}
            """})
    void goesBackToTheDefaults(String body) throws Exception {
        save(TOKYO_12_HOUR).andExpect(status().isOk());

        save(body).andExpect(status().isOk());

        me().andExpect(jsonPath("$.timeZone").value(nullValue()))
                .andExpect(jsonPath("$.timeFormat").value("TWENTY_FOUR_HOUR"));
    }

    /** Current and old names, and the longest id. */
    @ParameterizedTest
    @ValueSource(strings = {"UTC", "Europe/Kiev", "Asia/Calcutta", "America/Argentina/ComodRivadavia"})
    void acceptsCurrentAndOldIanaIds(String zone) throws Exception {
        save("""
                {"timeZone":"%s","timeFormat":"TWELVE_HOUR"}
                """.formatted(zone)).andExpect(status().isOk());

        me().andExpect(jsonPath("$.timeZone").value(zone));
    }

    /** Java knows offsets and the {@code SystemV} ids as zones too, but the IANA database doesn't. */
    @ParameterizedTest
    @ValueSource(strings = {"Mars/Olympus_Mons", "asia/tokyo", "SystemV/AST4", "+09:00", "UTC+3", "Z", "", " "})
    void rejectsAnUnknownZoneWithAFieldError(String zone) throws Exception {
        save(TOKYO_12_HOUR).andExpect(status().isOk());

        save("""
                {"timeZone":"%s","timeFormat":"TWENTY_FOUR_HOUR"}
                """.formatted(zone))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.timeZone").value("Choose a time zone from the list"));

        expectTokyo12Hour();
    }

    /** Numbers must not select a format by its position in the enum. */
    @ParameterizedTest
    @ValueSource(strings = {"\"24h\"", "\"twenty_four_hour\"", "\"\"", "\"0\"", "0", "24", "null"})
    void rejectsAnUnknownFormatWithAFieldError(String format) throws Exception {
        save(TOKYO_12_HOUR).andExpect(status().isOk());

        save("""
                {"timeZone":"Europe/Warsaw","timeFormat":%s}
                """.formatted(format))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors", aMapWithSize(1)))
                .andExpect(jsonPath("$.errors.timeFormat").value("Choose a 24-hour or 12-hour clock"));

        expectTokyo12Hour();
    }

    @Test
    void reportsBothFieldsAtOnce() throws Exception {
        save("""
                {"timeZone":"Mars/Olympus_Mons"}
                """)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.timeZone").isNotEmpty())
                .andExpect(jsonPath("$.errors.timeFormat").isNotEmpty());
    }

    @Test
    void leavesTheRestOfTheProfileAndOtherUsersAlone() throws Exception {
        mvc.perform(put("/api/profile")
                        .with(bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"displayName\":\"Ada\"}"))
                .andExpect(status().isOk());
        var firstToken = token;
        token = AuthTestSupport.obtainToken(mvc);

        save(TOKYO_12_HOUR).andExpect(status().isOk());
        token = firstToken;
        me().andExpect(jsonPath("$.timeZone").value(nullValue()))
                .andExpect(jsonPath("$.timeFormat").value("TWENTY_FOUR_HOUR"));

        save(TOKYO_12_HOUR).andExpect(status().isOk());
        me().andExpect(jsonPath("$.displayName").value("Ada"));
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(put("/api/profile/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(TOKYO_12_HOUR))
                .andExpect(status().isUnauthorized());
    }

    private void expectTokyo12Hour() throws Exception {
        me().andExpect(jsonPath("$.timeZone").value("Asia/Tokyo"))
                .andExpect(jsonPath("$.timeFormat").value("TWELVE_HOUR"));
    }

    private ResultActions save(String body) throws Exception {
        return mvc.perform(put("/api/profile/preferences")
                .with(bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions me() throws Exception {
        return mvc.perform(get("/api/auth/me").with(bearer(token)));
    }
}
