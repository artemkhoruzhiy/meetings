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
import java.time.Duration;
import java.util.Arrays;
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

/**
 * After an upload answers {@code PROCESSING}, the content is checked in the background and the file becomes {@code
 * READY} with its metadata, or {@code FAILED} with a reason. The tests wait for that, as a client would by polling.
 */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingFileProcessingTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    MeetingFileRepository repository;

    @Autowired
    FileStorage storage;

    @Autowired
    FileProcessor processor;

    String token;
    String meetingId;

    @BeforeEach
    void logInWithAMeeting() throws Exception {
        token = obtainToken(mvc);
        var body = mvc.perform(post("/api/meetings")
                        .with(bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Processing","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T10:00:00Z"}
                                """))
                .andReturn()
                .getResponse()
                .getContentAsString();
        meetingId = JsonPath.read(body, "$.id");
    }

    @Test
    void anMp4GoesFromProcessingToReadyWithItsDuration() throws Exception {
        var body = upload("standup.mp4", "video/mp4", SampleFiles.mp4(5400, 2_000_000));
        assertThat(JsonPath.<String>read(body, "$.status")).isEqualTo("PROCESSING");

        var done = awaitFinished(JsonPath.read(body, "$.id"));

        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("READY");
        assertThat(JsonPath.<Integer>read(done, "$.durationMs")).isEqualTo(5_400_000);
        assertThat(JsonPath.<String>read(done, "$.detectedContentType")).isEqualTo("video/mp4");
        assertThat(JsonPath.<String>read(done, "$.kind")).isEqualTo("RECORDING");
        assertThat(JsonPath.<Integer>read(done, "$.size")).isGreaterThan(2_000_000);
        assertThat(JsonPath.<Object>read(done, "$.pageCount")).isNull();
        assertThat(JsonPath.<Object>read(done, "$.failureReason")).isNull();
    }

    @Test
    void aPdfBecomesReadyWithItsPageCount() throws Exception {
        var id = uploadedId("agenda.pdf", "application/pdf", SampleFiles.pdf(4));

        var done = awaitFinished(id);

        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("READY");
        assertThat(JsonPath.<Integer>read(done, "$.pageCount")).isEqualTo(4);
        assertThat(JsonPath.<Object>read(done, "$.durationMs")).isNull();
    }

    @Test
    void aZipRenamedToMp4FailsAndCanStillBeDeleted() throws Exception {
        var id = uploadedId("fake.mp4", "video/mp4", SampleFiles.zip("a.txt"));

        var done = awaitFinished(id);

        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("FAILED");
        assertThat(JsonPath.<String>read(done, "$.failureReason"))
                .isEqualTo("The file's content does not match a supported format");
        assertThat(JsonPath.<Object>read(done, "$.detectedContentType")).isNull();
        mvc.perform(delete("/api/meetings/{m}/files/{f}", meetingId, id).with(bearer(token)))
                .andExpect(status().isNoContent());
    }

    @Test
    void aTruncatedRecordingFailsWithAReadableReason() throws Exception {
        var whole = SampleFiles.mp4(60, 10_000);
        var id = uploadedId("cut.mp4", "video/mp4", Arrays.copyOf(whole, whole.length - 500));

        var done = awaitFinished(id);

        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("FAILED");
        assertThat(JsonPath.<String>read(done, "$.failureReason")).isEqualTo(InvalidFileException.DAMAGED);
    }

    @Test
    void aFileDeletedWhileBeingProcessedStaysDeleted() throws Exception {
        var meeting = UUID.fromString(meetingId);
        var id = UUID.fromString(uploadedId("late.pdf", "application/pdf", SampleFiles.pdf(1)));
        awaitFinished(id.toString());
        var file = repository.findByIdAndMeetingId(id, meeting).orElseThrow();

        mvc.perform(delete("/api/meetings/{m}/files/{f}", meetingId, id).with(bearer(token)))
                .andExpect(status().isNoContent());
        // The same work as the background job, run again for a file whose row is gone.
        processor.process(meeting, id, file.getOriginalName(), file.getContentType());

        assertThat(repository.findById(id)).isEmpty();
    }

    @Test
    void unfinishedFilesAreProcessedAgainAtStartup() throws Exception {
        var meeting = UUID.fromString(meetingId);
        var id = UUID.randomUUID();
        // As left by a backend that stopped mid-processing: content on disk, row still PROCESSING.
        var content = SampleFiles.wav(2);
        var upload = new MockMultipartFile("file", "note.wav", "audio/wav", content);
        storage.store(meeting, id, upload);
        repository.save(
                new MeetingFile(id, meeting, "note.wav", content.length, "audio/wav", MeetingFileKind.RECORDING));

        processor.resumeUnfinished();

        var done = awaitFinished(id.toString());
        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("READY");
        assertThat(JsonPath.<Integer>read(done, "$.durationMs")).isEqualTo(2000);
    }

    @Test
    void aCheckInterruptedByShutdownLeavesTheFileProcessing() throws Exception {
        var meeting = UUID.fromString(meetingId);
        var id = UUID.randomUUID();
        // Content that would fail the check, so only the interrupt can explain the file not being FAILED.
        var content = SampleFiles.zip("a.txt");
        storage.store(meeting, id, new MockMultipartFile("file", "fake.mp4", "video/mp4", content));
        repository.save(
                new MeetingFile(id, meeting, "fake.mp4", content.length, "video/mp4", MeetingFileKind.RECORDING));

        Thread.currentThread().interrupt();
        try {
            processor.process(meeting, id, "fake.mp4", "video/mp4");
        } finally {
            Thread.interrupted(); // clears the flag for the other tests
        }

        assertThat(repository.findById(id).orElseThrow().getStatus()).isEqualTo(MeetingFileStatus.PROCESSING);
    }

    @Test
    void aFileWhoseContentWentMissingFails() throws Exception {
        var meeting = UUID.fromString(meetingId);
        var id = UUID.randomUUID();
        repository.save(new MeetingFile(id, meeting, "gone.pdf", 10, "application/pdf", MeetingFileKind.MATERIAL));

        processor.process(meeting, id, "gone.pdf", "application/pdf");

        var done = awaitFinished(id.toString());
        assertThat(JsonPath.<String>read(done, "$.status")).isEqualTo("FAILED");
        assertThat(JsonPath.<String>read(done, "$.failureReason")).isEqualTo(InvalidFileException.MISSING);
    }

    private String upload(String name, String type, byte[] content) throws Exception {
        return mvc.perform(multipart("/api/meetings/{m}/files", meetingId)
                        .file(new MockMultipartFile("file", name, type, content))
                        .with(bearer(token)))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private String uploadedId(String name, String type, byte[] content) throws Exception {
        return JsonPath.read(upload(name, type, content), "$.id");
    }

    /** Polls the file like a client would, until it is no longer {@code PROCESSING}. */
    private String awaitFinished(String fileId) {
        var last = new String[1];
        await().atMost(Duration.ofSeconds(20))
                .pollInterval(Duration.ofMillis(50))
                .untilAsserted(() -> {
                    last[0] = mvc.perform(get("/api/meetings/{m}/files/{f}", meetingId, fileId)
                                    .with(bearer(token)))
                            .andExpect(status().isOk())
                            .andReturn()
                            .getResponse()
                            .getContentAsString();
                    assertThat(JsonPath.<String>read(last[0], "$.status")).isNotEqualTo("PROCESSING");
                });
        return last[0];
    }
}
