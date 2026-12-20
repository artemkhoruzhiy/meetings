package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.AuthTestSupport.obtainToken;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** A 90 MB MP4 through a real Tomcat with the real limits: PROCESSING in the answer, then READY with its duration. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeetingFileLargeUploadTest {

    @LocalServerPort
    int port;

    @Autowired
    MockMvc mvc;

    @TempDir
    Path dir;

    @Test
    void aNinetyMegabyteMp4BecomesReadyWithItsDuration() throws Exception {
        var token = obtainToken(mvc);
        var meeting = JsonPath.<String>read(
                mvc.perform(post("/api/meetings")
                                .with(bearer(token))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"title":"Big","startsAt":"2030-01-01T09:00:00Z","endsAt":"2030-01-01T10:00:00Z"}
                                        """))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$.id");
        var mp4 = dir.resolve("big.mp4");
        Files.write(mp4, SampleFiles.mp4(3600, 90 * 1024 * 1024));

        var boundary = "----big-boundary";
        var head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"big.mp4\"\r\n"
                + "Content-Type: video/mp4\r\n\r\n";
        var publisher = HttpRequest.BodyPublishers.concat(
                HttpRequest.BodyPublishers.ofString(head),
                HttpRequest.BodyPublishers.ofFile(mp4),
                HttpRequest.BodyPublishers.ofString("\r\n--" + boundary + "--\r\n"));
        var base = "http://localhost:" + port + "/api/meetings/" + meeting + "/files";
        try (var client = HttpClient.newHttpClient()) {
            var response = client.send(
                    HttpRequest.newBuilder(URI.create(base))
                            .header("Authorization", "Bearer " + token)
                            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                            .POST(publisher)
                            .build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertThat(response.statusCode()).isEqualTo(201);
            assertThat(JsonPath.<String>read(response.body(), "$.status")).isEqualTo("PROCESSING");
            var id = JsonPath.<String>read(response.body(), "$.id");

            var last = new String[1];
            await().atMost(Duration.ofSeconds(30))
                    .pollInterval(Duration.ofMillis(100))
                    .untilAsserted(() -> {
                        last[0] = client.send(
                                        HttpRequest.newBuilder(URI.create(base + "/" + id))
                                                .header("Authorization", "Bearer " + token)
                                                .build(),
                                        HttpResponse.BodyHandlers.ofString())
                                .body();
                        assertThat(JsonPath.<String>read(last[0], "$.status")).isNotEqualTo("PROCESSING");
                    });
            assertThat(JsonPath.<String>read(last[0], "$.status")).isEqualTo("READY");
            assertThat(JsonPath.<Integer>read(last[0], "$.durationMs")).isEqualTo(3_600_000);
        }
    }
}
