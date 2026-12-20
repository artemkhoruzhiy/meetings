package org.example.meetings.meeting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Meetings belong to the user who created them. A user can list and fetch only their own meetings; someone
 * else's meeting answers 404, the same as one that doesn't exist, so ids of other users' meetings can't be probed.
 */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingControllerTest {

    @Autowired
    MockMvc mvc;

    /** A fresh user for every test, so their meeting list starts empty even though the database is shared. */
    String token;

    @BeforeEach
    void logIn() throws Exception {
        token = obtainToken(mvc);
    }

    @Nested
    class Create {

        @Test
        void returns201WithLocationAndTheMeeting() throws Exception {
            var result = create(token, meeting("Standup", "Daily sync", "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.id").isNotEmpty())
                    .andExpect(jsonPath("$.title").value("Standup"))
                    .andExpect(jsonPath("$.description").value("Daily sync"))
                    .andExpect(jsonPath("$.startsAt").value("2030-01-01T09:00:00Z"))
                    .andExpect(jsonPath("$.endsAt").value("2030-01-01T09:15:00Z"))
                    .andExpect(jsonPath("$.createdAt").isNotEmpty())
                    .andExpect(jsonPath("$.fileCount").value(0))
                    .andReturn();

            String id = JsonPath.read(result.getResponse().getContentAsString(), "$.id");
            assertThat(result.getResponse().getHeader(HttpHeaders.LOCATION)).endsWith("/api/meetings/" + id);
        }

        @Test
        void descriptionIsOptional() throws Exception {
            create(token, meeting("No description", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.description").doesNotExist());
        }

        @Test
        void normalisesOffsetTimesToUtc() throws Exception {
            create(token, meeting("Offset", null, "2030-01-01T12:00:00+03:00", "2030-01-01T12:30:00+03:00"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.startsAt").value("2030-01-01T09:00:00Z"))
                    .andExpect(jsonPath("$.endsAt").value("2030-01-01T09:30:00Z"));
        }

        @Test
        void rejectsMeetingThatEndsBeforeItStarts() throws Exception {
            create(token, meeting("Bad", null, "2030-01-01T10:00:00Z", "2030-01-01T09:00:00Z"))
                    .andExpect(status().isBadRequest())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andExpect(jsonPath("$.detail").value("Meeting must end after it starts"));
        }

        @Test
        void rejectsMeetingThatEndsWhenItStarts() throws Exception {
            create(token, meeting("Zero length", null, "2030-01-01T09:00:00Z", "2030-01-01T09:00:00Z"))
                    .andExpect(status().isBadRequest());
        }

        @Test
        void rejectsBlankTitle() throws Exception {
            create(token, meeting("   ", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isBadRequest());
        }

        @Test
        void rejectsMissingTitle() throws Exception {
            create(token, """
                            {"startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T09:15:00Z"}
                            """).andExpect(status().isBadRequest());
        }

        @Test
        void rejectsTitleLongerThan200Characters() throws Exception {
            create(token, meeting("x".repeat(201), null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isBadRequest());
        }

        @Test
        void acceptsTitleOfExactly200Characters() throws Exception {
            create(token, meeting("x".repeat(200), null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isCreated());
        }

        @Test
        void rejectsDescriptionLongerThan2000Characters() throws Exception {
            create(token, meeting("Long", "x".repeat(2001), "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isBadRequest());
        }

        @Test
        void rejectsMissingStartTime() throws Exception {
            create(token, """
                            {"title":"No start","endsAt":"2030-01-01T09:15:00Z"}
                            """).andExpect(status().isBadRequest());
        }

        @Test
        void rejectsMissingEndTime() throws Exception {
            create(token, """
                            {"title":"No end","startsAt":"2030-01-01T09:00:00Z"}
                            """).andExpect(status().isBadRequest());
        }

        @Test
        void rejectsUnparseableTime() throws Exception {
            create(token, meeting("Bad time", null, "tomorrow at nine", "2030-01-01T09:15:00Z"))
                    .andExpect(status().isBadRequest());
        }
    }

    @Nested
    class ListMine {

        @Test
        void isEmptyForUserWithoutMeetings() throws Exception {
            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        void returnsMeetingsTheUserCreated() throws Exception {
            var id = createdId(token, meeting("Mine", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"));

            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(1)))
                    .andExpect(jsonPath("$[0].id").value(id))
                    .andExpect(jsonPath("$[0].title").value("Mine"));
        }

        @Test
        void excludesOtherUsersMeetings() throws Exception {
            var mine = createdId(token, meeting("Mine", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"));
            var otherToken = obtainToken(mvc);
            var theirs = createdId(otherToken, meeting("Theirs", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"));

            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].id", hasItem(mine)))
                    .andExpect(jsonPath("$[*].id", not(hasItem(theirs))));

            mvc.perform(get("/api/meetings").with(bearer(otherToken)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].id", hasItem(theirs)))
                    .andExpect(jsonPath("$[*].id", not(hasItem(mine))));
        }

        @Test
        void isOrderedByStartTime() throws Exception {
            createdId(token, meeting("Third", null, "2030-01-03T09:00:00Z", "2030-01-03T10:00:00Z"));
            createdId(token, meeting("First", null, "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"));
            createdId(token, meeting("Second", null, "2030-01-02T09:00:00Z", "2030-01-02T10:00:00Z"));

            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].title", contains("First", "Second", "Third")));
        }
    }

    @Nested
    class FileCount {

        @Test
        void countsEachMeetingsOwnFilesInTheList() throws Exception {
            var withTwo = createdId(token, meeting("Two", null, "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"));
            var withOne = createdId(token, meeting("One", null, "2030-01-02T09:00:00Z", "2030-01-02T10:00:00Z"));
            createdId(token, meeting("None", null, "2030-01-03T09:00:00Z", "2030-01-03T10:00:00Z"));
            uploadedId(withTwo, "a.txt");
            uploadedId(withTwo, "b.txt");
            uploadedId(withOne, "c.txt");

            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].title", contains("Two", "One", "None")))
                    .andExpect(jsonPath("$[*].fileCount", contains(2, 1, 0)));
        }

        @Test
        void countsTheFilesOfASingleMeeting() throws Exception {
            var id = createdId(token, meeting("Two", null, "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"));
            uploadedId(id, "a.txt");
            uploadedId(id, "b.txt");

            mvc.perform(get("/api/meetings/{id}", id).with(bearer(token)))
                    .andExpect(jsonPath("$.fileCount").value(2));
        }

        @Test
        void dropsADeletedFileFromTheCount() throws Exception {
            var id = createdId(token, meeting("Two", null, "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"));
            var fileId = uploadedId(id, "a.txt");
            uploadedId(id, "b.txt");

            mvc.perform(delete("/api/meetings/{m}/files/{f}", id, fileId).with(bearer(token)))
                    .andExpect(status().isNoContent());

            mvc.perform(get("/api/meetings").with(bearer(token)))
                    .andExpect(jsonPath("$[0].fileCount").value(1));
            mvc.perform(get("/api/meetings/{id}", id).with(bearer(token)))
                    .andExpect(jsonPath("$.fileCount").value(1));
        }

        private String uploadedId(String meetingId, String name) throws Exception {
            var file = new MockMultipartFile("file", name, "text/plain", "x".getBytes(StandardCharsets.UTF_8));
            var body = mvc.perform(multipart("/api/meetings/{m}/files", meetingId)
                            .file(file)
                            .with(bearer(token)))
                    .andExpect(status().isCreated())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();
            return JsonPath.read(body, "$.id");
        }
    }

    @Nested
    class GetById {

        @Test
        void returnsOwnMeeting() throws Exception {
            var id = createdId(
                    token, meeting("Review", "Sprint review", "2030-01-01T14:00:00Z", "2030-01-01T15:00:00Z"));

            mvc.perform(get("/api/meetings/{id}", id).with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.id").value(id))
                    .andExpect(jsonPath("$.title").value("Review"))
                    .andExpect(jsonPath("$.description").value("Sprint review"))
                    .andExpect(jsonPath("$.startsAt").value("2030-01-01T14:00:00Z"))
                    .andExpect(jsonPath("$.endsAt").value("2030-01-01T15:00:00Z"))
                    .andExpect(jsonPath("$.createdAt").isNotEmpty());
        }

        @Test
        void returns404ForUnknownMeeting() throws Exception {
            mvc.perform(get("/api/meetings/00000000-0000-0000-0000-000000000000")
                            .with(bearer(token)))
                    .andExpect(status().isNotFound())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andExpect(jsonPath("$.status").value(404));
        }

        @Test
        void returns404ForAnotherUsersMeeting() throws Exception {
            var otherToken = obtainToken(mvc);
            var theirs = createdId(otherToken, meeting("Theirs", null, "2030-01-01T09:00:00Z", "2030-01-01T09:15:00Z"));

            var unknown = mvc.perform(get("/api/meetings/00000000-0000-0000-0000-000000000000")
                            .with(bearer(token)))
                    .andReturn()
                    .getResponse()
                    .getContentAsString();
            var foreign = mvc.perform(get("/api/meetings/{id}", theirs).with(bearer(token)))
                    .andExpect(status().isNotFound())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            // Indistinguishable from a missing meeting, apart from the id echoed in the message.
            assertThat(foreign.replace(theirs, "<id>"))
                    .isEqualTo(unknown.replace("00000000-0000-0000-0000-000000000000", "<id>"));
        }

        @Test
        void returns400ForMalformedId() throws Exception {
            mvc.perform(get("/api/meetings/not-a-uuid").with(bearer(token))).andExpect(status().isBadRequest());
        }
    }

    private ResultActions create(String token, String body) throws Exception {
        return mvc.perform(post("/api/meetings")
                .with(bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private String createdId(String token, String body) throws Exception {
        var response = create(token, body)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(response, "$.id");
    }

    /** Builds a create-meeting body; a null description is left out of the JSON. */
    private static String meeting(String title, String description, String startsAt, String endsAt) {
        var descriptionField = description == null ? "" : "\"description\":\"%s\",".formatted(description);
        return """
                {"title":"%s",%s"startsAt":"%s","endsAt":"%s"}
                """.formatted(title, descriptionField, startsAt, endsAt);
    }
}
