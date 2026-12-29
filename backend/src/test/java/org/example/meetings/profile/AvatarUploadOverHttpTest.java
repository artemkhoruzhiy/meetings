package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.obtainToken;

import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Base64;
import org.example.meetings.file.StorageProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * An avatar sent to a real Tomcat: the part is a temp file there, read through real multipart parsing, which
 * MockMvc's in-memory parts skip.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@AutoConfigureMockMvc
class AvatarUploadOverHttpTest {

    private static final String BOUNDARY = "----meetings-test-boundary";

    @LocalServerPort
    int port;

    @Autowired
    MockMvc mvc;

    @Autowired
    StorageProperties storage;

    @Test
    void storesTheUploadedImageAsAPng() throws Exception {
        var content = Base64.getDecoder().decode("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==");
        var body = new ByteArrayOutputStream();
        body.write(("--" + BOUNDARY + "\r\n"
                        + "Content-Disposition: form-data; name=\"file\"; filename=\"me.webp\"\r\n"
                        + "Content-Type: image/webp\r\n\r\n")
                .getBytes(StandardCharsets.UTF_8));
        body.write(content);
        body.write(("\r\n--" + BOUNDARY + "--\r\n").getBytes(StandardCharsets.UTF_8));
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/profile/avatar"))
                .header("Authorization", "Bearer " + obtainToken(mvc))
                .header("Content-Type", "multipart/form-data; boundary=" + BOUNDARY)
                .PUT(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                .build();

        HttpResponse<String> response;
        try (var client = HttpClient.newHttpClient()) {
            response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        }

        assertThat(response.statusCode()).isEqualTo(200);
        String avatarId = JsonPath.read(response.body(), "$.avatarId");
        assertThat(Files.readAllBytes(storage.directory().resolve("avatars").resolve(avatarId)))
                .startsWith(0x89, 'P', 'N', 'G');
    }
}
