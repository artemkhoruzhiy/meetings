package org.example.meetings.meeting;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingControllerTest {

    @Autowired
    MockMvc mvc;

    @Test
    void createsAndFetchesMeeting() throws Exception {
        var body = """
                {"title":"Standup","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T09:15:00Z"}
                """;
        mvc.perform(post("/api/meetings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Standup"));

        mvc.perform(get("/api/meetings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("Standup"));
    }

    @Test
    void rejectsMeetingThatEndsBeforeItStarts() throws Exception {
        var body = """
                {"title":"Bad","startsAt":"2030-01-01T10:00:00Z","endsAt":"2030-01-01T09:00:00Z"}
                """;
        mvc.perform(post("/api/meetings")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void returns404ForUnknownMeeting() throws Exception {
        mvc.perform(get("/api/meetings/00000000-0000-0000-0000-000000000000")).andExpect(status().isNotFound());
    }
}
