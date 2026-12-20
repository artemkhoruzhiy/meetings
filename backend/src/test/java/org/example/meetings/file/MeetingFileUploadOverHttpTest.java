package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Uploads sent as raw multipart bytes to a real Tomcat. MockMvc skips Tomcat's multipart parsing, so it can't show how
 * the size limit is reported or how the part's {@code filename} is decoded. The limit is lowered to 1 KB here.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"spring.servlet.multipart.max-file-size=1KB", "spring.servlet.multipart.max-request-size=2KB"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingFileUploadOverHttpTest {

    private static final String BOUNDARY = "----meetings-test-boundary";

    @LocalServerPort
    int port;

    @Autowired
    MockMvc mvc;

    String token;
    String meetingId;

    @BeforeEach
    void logInWithAMeeting() throws Exception {
        token = obtainToken(mvc);
        var body = mvc.perform(post("/api/meetings")
                        .with(bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Over HTTP","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T10:00:00Z"}
                                """))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        meetingId = JsonPath.read(body, "$.id");
    }

    @Test
    void decodesAUtf8FileNameWithSpacesAndCyrillic() throws Exception {
        var response = upload("протокол встречи.txt", "hello".getBytes(StandardCharsets.UTF_8));

        assertThat(response.statusCode()).isEqualTo(201);
        assertThat(JsonPath.<String>read(response.body(), "$.name")).isEqualTo("протокол встречи.txt");
        mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("протокол встречи.txt"));
    }

    @Test
    void answers413WithProblemDetailsOverTheLimit() throws Exception {
        var response = upload("big.mp4", new byte[1500]);

        assertThat(response.statusCode()).isEqualTo(413);
        assertThat(response.headers().firstValue("Content-Type"))
                .hasValueSatisfying(type -> assertThat(type).startsWith(MediaType.APPLICATION_PROBLEM_JSON_VALUE));
        assertThat(JsonPath.<String>read(response.body(), "$.detail"))
                .isEqualTo("The file is too large. The limit is 1 KB");
        mvc.perform(get("/api/meetings/{m}/files", meetingId).with(bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());
    }

    /**
     * Tomcat stops reading a rejected body after {@code server.tomcat.max-swallow-size} and closes the connection.
     * With its 2 MB default, a client sending more than that would see a reset connection instead of the 413.
     */
    @Test
    void answers413RatherThanResettingTheConnectionForAFileOverTwoMegabytes() throws Exception {
        var response = upload("big.mp4", new byte[5 * 1024 * 1024]);

        assertThat(response.statusCode()).isEqualTo(413);
        assertThat(JsonPath.<String>read(response.body(), "$.detail")).startsWith("The file is too large");
    }

    /** Sends one {@code file} part, with the file name written as raw UTF-8 bytes like browsers and curl do. */
    private HttpResponse<String> upload(String fileName, byte[] content) throws Exception {
        var body = new ByteArrayOutputStream();
        body.write(("--" + BOUNDARY + "\r\n"
                        + "Content-Disposition: form-data; name=\"file\"; filename=\"" + fileName + "\"\r\n"
                        + "Content-Type: application/octet-stream\r\n\r\n")
                .getBytes(StandardCharsets.UTF_8));
        body.write(content);
        body.write(("\r\n--" + BOUNDARY + "--\r\n").getBytes(StandardCharsets.UTF_8));

        var request = HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/meetings/" + meetingId + "/files"))
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "multipart/form-data; boundary=" + BOUNDARY)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                .build();
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        }
    }
}
