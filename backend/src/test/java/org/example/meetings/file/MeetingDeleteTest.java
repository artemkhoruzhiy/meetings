package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Deleting a meeting removes its files too: the rows with the meeting, the content from disk. */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingDeleteTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    StorageProperties storage;

    @Autowired
    MeetingFileRepository files;

    String token;

    @BeforeEach
    void logIn() throws Exception {
        token = obtainToken(mvc);
    }

    @Test
    void deletesTheMeetingItsFilesAndTheirContent() throws Exception {
        var meetingId = createMeeting(token);
        var first = upload(token, meetingId, "a.txt");
        var second = upload(token, meetingId, "b.txt");
        assertThat(storage.directory().resolve(meetingId)).isDirectory();

        mvc.perform(delete("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isNoContent());

        mvc.perform(get("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isNotFound());
        mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                .andExpect(status().isNotFound());
        for (var fileId : new String[] {first, second}) {
            mvc.perform(get("/api/meetings/{m}/files/{f}", meetingId, fileId).with(bearer(token)))
                    .andExpect(status().isNotFound());
            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, fileId)
                            .with(bearer(token)))
                    .andExpect(status().isNotFound());
            mvc.perform(delete("/api/meetings/{m}/files/{f}", meetingId, fileId).with(bearer(token)))
                    .andExpect(status().isNotFound());
            assertThat(files.existsById(UUID.fromString(fileId))).isFalse();
        }
        assertThat(storage.directory().resolve(meetingId)).doesNotExist();
    }

    @Test
    void leavesOtherMeetingsAndTheirFilesAlone() throws Exception {
        var deleted = createMeeting(token);
        var kept = createMeeting(token);
        upload(token, deleted, "a.txt");
        var keptFile = upload(token, kept, "b.txt");

        mvc.perform(delete("/api/meetings/{id}", deleted).with(bearer(token))).andExpect(status().isNoContent());

        mvc.perform(get("/api/meetings/{m}/files/{f}/content", kept, keptFile).with(bearer(token)))
                .andExpect(status().isOk());
        assertThat(storage.directory().resolve(kept).resolve(keptFile)).isRegularFile();
    }

    @Test
    void anotherUsersMeetingAnswers404AndChangesNothing() throws Exception {
        var meetingId = createMeeting(token);
        var fileId = upload(token, meetingId, "a.txt");
        var intruder = obtainToken(mvc);

        mvc.perform(delete("/api/meetings/{id}", meetingId).with(bearer(intruder)))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isOk());
        assertThat(storage.directory().resolve(meetingId).resolve(fileId)).isRegularFile();
        assertThat(files.existsById(UUID.fromString(fileId))).isTrue();
    }

    @Test
    void aMissingMeetingAnswers404() throws Exception {
        mvc.perform(delete("/api/meetings/{id}", UUID.randomUUID()).with(bearer(token)))
                .andExpect(status().isNotFound());
    }

    @Test
    void deletingTwiceAnswers404() throws Exception {
        var meetingId = createMeeting(token);
        mvc.perform(delete("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isNoContent());
        mvc.perform(delete("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isNotFound());
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(delete("/api/meetings/{id}", UUID.randomUUID())).andExpect(status().isUnauthorized());
    }

    @Test
    void aFileStillBeingProcessedDoesNotBringItsRowBack() throws Exception {
        var meetingId = createMeeting(token);
        // Uploaded and deleted at once: the check may be queued, running or finished when the meeting goes.
        var fileId = upload(token, meetingId, "talk.mp4", "video/mp4", SampleFiles.mp4(5400, 2_000_000));
        mvc.perform(delete("/api/meetings/{id}", meetingId).with(bearer(token))).andExpect(status().isNoContent());

        // Give the background check time to finish; whatever it does, it must not recreate the row or the content.
        await().pollDelay(Duration.ofMillis(500)).atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            assertThat(files.existsById(UUID.fromString(fileId))).isFalse();
            assertThat(storage.directory().resolve(meetingId)).doesNotExist();
        });
    }

    private String createMeeting(String token) throws Exception {
        var body = mvc.perform(post("/api/meetings")
                        .with(bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Doomed","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T10:00:00Z"}
                                """))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private String upload(String token, String meetingId, String name) throws Exception {
        return upload(token, meetingId, name, "text/plain", "x".getBytes(StandardCharsets.UTF_8));
    }

    private String upload(String token, String meetingId, String name, String type, byte[] content) throws Exception {
        var file = new MockMultipartFile("file", name, type, content);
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
