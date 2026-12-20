package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Files belong to a meeting, and only the meeting's owner can upload, list or download them. Another user's meeting or
 * file answers 404, like a missing one. Content is stored under a server-generated name, never the client's.
 */
@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingFileControllerTest {

    private static final String MISSING = "00000000-0000-0000-0000-000000000000";

    @Autowired
    MockMvc mvc;

    @Autowired
    StorageProperties storage;

    /** A spy, so a test can look at the transaction state while the content is being stored. */
    @MockitoSpyBean
    FileStorage fileStorage;

    String token;
    String meetingId;

    @BeforeEach
    void logInWithAMeeting() throws Exception {
        token = obtainToken(mvc);
        meetingId = createMeeting(token);
    }

    @Nested
    class Upload {

        @Test
        void storesTheContentWithoutHoldingATransaction() throws Exception {
            var inTransaction = new AtomicReference<Boolean>();
            doAnswer(inv -> {
                        inTransaction.set(TransactionSynchronizationManager.isActualTransactionActive());
                        return inv.callRealMethod();
                    })
                    .when(fileStorage)
                    .store(any(), any(), any());

            upload(token, meetingId, file("a.txt", "text/plain", "x")).andExpect(status().isCreated());

            assertThat(inTransaction.get()).isFalse();
        }

        @Test
        void returns201WithLocationAndTheFile() throws Exception {
            var result = upload(token, meetingId, file("notes.pdf", "application/pdf", "%PDF-1.7 hello"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.id").isNotEmpty())
                    .andExpect(jsonPath("$.name").value("notes.pdf"))
                    .andExpect(jsonPath("$.size").value(14))
                    .andExpect(jsonPath("$.contentType").value("application/pdf"))
                    .andExpect(jsonPath("$.uploadedAt").isNotEmpty())
                    .andExpect(jsonPath("$.status").value("READY"))
                    .andReturn();

            String id = JsonPath.read(result.getResponse().getContentAsString(), "$.id");
            assertThat(result.getResponse().getHeader(HttpHeaders.LOCATION))
                    .endsWith("/api/meetings/" + meetingId + "/files/" + id);
            mvc.perform(get("/api/meetings/{m}/files/{f}", meetingId, id).with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.name").value("notes.pdf"));
        }

        @Test
        void storesTheContentUnderTheFileIdInsideTheMeetingFolder() throws Exception {
            var id = uploadedId(token, meetingId, file("a.txt", "text/plain", "stored bytes"));

            var onDisk = storage.directory().resolve(meetingId).resolve(id);
            assertThat(onDisk).isRegularFile();
            assertThat(Files.readString(onDisk)).isEqualTo("stored bytes");
        }

        @Test
        void keepsATraversalNameOnlyAsMetadata() throws Exception {
            var id = uploadedId(token, meetingId, file("../../etc/passwd", "text/plain", "root:x:0:0"));

            var onDisk = storage.directory().resolve(meetingId).resolve(id);
            assertThat(onDisk.normalize()).startsWith(storage.directory());
            assertThat(Files.readString(onDisk)).isEqualTo("root:x:0:0");

            mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[0].id").value(id))
                    .andExpect(jsonPath("$[0].name").value("../../etc/passwd"));
        }

        @Test
        void acceptsAFileWithoutADeclaredType() throws Exception {
            upload(token, meetingId, new MockMultipartFile("file", "README", null, "x".getBytes()))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.contentType").doesNotExist());
        }

        @Test
        void rejectsARequestWithoutTheFilePart() throws Exception {
            upload(token, meetingId, new MockMultipartFile("other", "a.txt", "text/plain", "x".getBytes()))
                    .andExpect(status().isBadRequest())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                    .andExpect(jsonPath("$.detail").value("Choose a file to upload"));
        }

        @Test
        void rejectsANameLongerThan255Characters() throws Exception {
            upload(token, meetingId, file("x".repeat(252) + ".txt", "text/plain", "x"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value(startsWith("The file name is too long")));
        }

        @Test
        void returns404ForAnotherUsersMeeting() throws Exception {
            var otherToken = obtainToken(mvc);

            upload(otherToken, meetingId, file("a.txt", "text/plain", "x"))
                    .andExpect(status().isNotFound())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
            assertThat(storage.directory().resolve(meetingId)).doesNotExist();
        }

        @Test
        void returns404ForAMissingMeeting() throws Exception {
            upload(token, MISSING, file("a.txt", "text/plain", "x")).andExpect(status().isNotFound());
        }

        @Test
        void returns401WithoutAToken() throws Exception {
            mvc.perform(multipart("/api/meetings/{m}/files", meetingId).file(file("a.txt", "text/plain", "x")))
                    .andExpect(status().isUnauthorized());
        }
    }

    @Nested
    class ListFiles {

        @Test
        void isEmptyForAMeetingWithoutFiles() throws Exception {
            mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(0)));
        }

        @Test
        void listsTheMeetingsFilesNewestFirst() throws Exception {
            uploadedId(token, meetingId, file("first.txt", "text/plain", "1"));
            uploadedId(token, meetingId, file("second.txt", "text/plain", "22"));
            uploadedId(token, createMeeting(token), file("other-meeting.txt", "text/plain", "3"));

            mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$[*].name", contains("second.txt", "first.txt")))
                    .andExpect(jsonPath("$[0].size").value(2))
                    .andExpect(jsonPath("$[0].contentType").value("text/plain"))
                    .andExpect(jsonPath("$[0].status").value("READY"))
                    .andExpect(jsonPath("$[0].uploadedAt").value(endsWith("Z")));
        }

        @Test
        void returns404ForAnotherUsersMeeting() throws Exception {
            uploadedId(token, meetingId, file("a.txt", "text/plain", "x"));

            mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(obtainToken(mvc))))
                    .andExpect(status().isNotFound());
        }

        @Test
        void returns401WithoutAToken() throws Exception {
            mvc.perform(get("/api/meetings/{m}/files", meetingId)).andExpect(status().isUnauthorized());
        }
    }

    @Nested
    class Download {

        @Test
        void returnsTheExactBytesAsAnAttachment() throws Exception {
            var bytes = new byte[256 * 1024];
            new Random(42).nextBytes(bytes);
            var id = uploadedId(token, meetingId, new MockMultipartFile("file", "clip.mp4", "video/mp4", bytes));

            var response = mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                    .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, bytes.length))
                    .andReturn()
                    .getResponse();

            assertThat(response.getContentAsByteArray()).isEqualTo(bytes);
            var disposition = ContentDisposition.parse(response.getHeader(HttpHeaders.CONTENT_DISPOSITION));
            assertThat(disposition.isAttachment()).isTrue();
            assertThat(disposition.getFilename()).isEqualTo("clip.mp4");
        }

        @Test
        void keepsCyrillicNamesAndSpacesInFilenameStar() throws Exception {
            var name = "Отчёт за май (финал).pdf";
            var id = uploadedId(token, meetingId, file(name, "application/pdf", "x"));

            var header = mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(token)))
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getHeader(HttpHeaders.CONTENT_DISPOSITION);

            assertThat(header).contains("filename*=UTF-8''");
            assertThat(ContentDisposition.parse(header).getFilename()).isEqualTo(name);
        }

        @Test
        void keepsQuotesAndQuestionMarksInTheName() throws Exception {
            var name = "what \"is\" this?.txt";
            var id = uploadedId(token, meetingId, file(name, "text/plain", "x"));

            var header = mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(token)))
                    .andReturn()
                    .getResponse()
                    .getHeader(HttpHeaders.CONTENT_DISPOSITION);

            assertThat(ContentDisposition.parse(header).getFilename()).isEqualTo(name);
        }

        @Test
        void neverEchoesTheDeclaredType() throws Exception {
            var id = uploadedId(token, meetingId, file("page.html", "text/html", "<script>alert(1)</script>"));

            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(token)))
                    .andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM));
        }

        @Test
        void returns404ForAnotherUsersFile() throws Exception {
            var id = uploadedId(token, meetingId, file("a.txt", "text/plain", "secret"));
            var otherToken = obtainToken(mvc);
            var otherMeeting = createMeeting(otherToken);

            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(otherToken)))
                    .andExpect(status().isNotFound());
            // Not reachable through the other user's own meeting either.
            mvc.perform(get("/api/meetings/{m}/files/{f}/content", otherMeeting, id)
                            .with(bearer(otherToken)))
                    .andExpect(status().isNotFound());
            mvc.perform(get("/api/meetings/{m}/files/{f}", otherMeeting, id).with(bearer(otherToken)))
                    .andExpect(status().isNotFound());
        }

        @Test
        void returns404ForAFileOfAnotherMeetingOfTheSameUser() throws Exception {
            var id = uploadedId(token, meetingId, file("a.txt", "text/plain", "x"));

            mvc.perform(get("/api/meetings/{m}/files/{f}/content", createMeeting(token), id)
                            .with(bearer(token)))
                    .andExpect(status().isNotFound());
        }

        @Test
        void returns404ForAMissingFile() throws Exception {
            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, UUID.randomUUID())
                            .with(bearer(token)))
                    .andExpect(status().isNotFound())
                    .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        }

        @Test
        void returns404WhenTheContentIsGoneFromDisk() throws Exception {
            var id = uploadedId(token, meetingId, file("a.txt", "text/plain", "x"));
            Files.delete(storage.directory().resolve(meetingId).resolve(id));

            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id)
                            .with(bearer(token)))
                    .andExpect(status().isNotFound());
        }

        @Test
        void returns401WithoutAToken() throws Exception {
            var id = uploadedId(token, meetingId, file("a.txt", "text/plain", "x"));

            mvc.perform(get("/api/meetings/{m}/files/{f}/content", meetingId, id))
                    .andExpect(status().isUnauthorized());
        }
    }

    private ResultActions upload(String token, String meetingId, MockMultipartFile file) throws Exception {
        return mvc.perform(
                multipart("/api/meetings/{m}/files", meetingId).file(file).with(bearer(token)));
    }

    private String uploadedId(String token, String meetingId, MockMultipartFile file) throws Exception {
        var body = upload(token, meetingId, file)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private String createMeeting(String token) throws Exception {
        var body = mvc.perform(post("/api/meetings")
                        .with(bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"With files","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T10:00:00Z"}
                                """))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private static MockMultipartFile file(String name, String contentType, String content) {
        return new MockMultipartFile("file", name, contentType, content.getBytes(StandardCharsets.UTF_8));
    }
}
