package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.example.meetings.AuthTestSupport;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.file.StorageProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AvatarUploadTest {

    private static final int FIVE_MB = 5 * 1024 * 1024;

    /** A 1x1 lossless WebP: ImageIO can't write the format. */
    private static final byte[] WEBP = Base64.getDecoder().decode("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==");

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private StorageProperties storage;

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

    @ParameterizedTest
    @ValueSource(strings = {"jpeg", "png"})
    void storesAnImageAndReturnsTheUserWithItsAvatarId(String format) throws Exception {
        assertStored(upload(image(format)));
    }

    @Test
    void acceptsWebp() throws Exception {
        assertStored(upload(WEBP));
    }

    @Test
    void givesEveryUploadANewAvatarId() throws Exception {
        var content = image("png");
        upload(content).andExpect(status().isOk());
        var first = avatarId();

        upload(content).andExpect(status().isOk());

        assertThat(avatarId()).isNotEqualTo(first);
    }

    @Test
    void acceptsAFileOfExactlyFiveMegabytes() throws Exception {
        upload(Arrays.copyOf(image("png"), FIVE_MB)).andExpect(status().isOk());
    }

    @Test
    void rejectsAFileOverFiveMegabytesAndKeepsThePreviousAvatar() throws Exception {
        assertRejected(Arrays.copyOf(image("png"), FIVE_MB + 1), 413, "The file is too large. The limit is 5 MB");
    }

    @ParameterizedTest
    @ValueSource(strings = {"gif", "bmp"})
    void rejectsOtherImageFormats(String format) throws Exception {
        assertRejected(image(format), 415, "Choose a JPEG, PNG or WebP image");
    }

    @Test
    void rejectsANonImageRenamedToJpg() throws Exception {
        assertRejected("not an image".getBytes(), 415, "Choose a JPEG, PNG or WebP image");
    }

    @Test
    void rejectsAnEmptyFile() throws Exception {
        assertRejected(new byte[0], 415, "Choose a JPEG, PNG or WebP image");
    }

    @Test
    void rejectsAnImageCutOffBeforeItsDimensions() throws Exception {
        assertRejected(Arrays.copyOf(image("png"), 12), 415, "Choose a JPEG, PNG or WebP image");
    }

    /** A reader may fail on a broken header with any exception, not only an IOException. */
    @ParameterizedTest
    @ValueSource(
            strings = {
                // WebP: a chunk of no known kind, a VP8L chunk with a wrong signature, a VP8X chunk that is too short
                "524946461a000000574542505a5a5a5a0d000000ffffffffffffffffffffffffff00",
                "524946461a000000574542505650384c0d00000000000000000000000000000000",
                "524946460e00000057454250565038580200000000ff",
                // JPEG: a frame segment with an impossible length
                "ffd8ffc00002ffd9",
                // PNG: a first chunk that is not IHDR
                "89504e470d0a1a0a0000000d5a5a5a5a0000000100000001080200000000000000"
            })
    void rejectsAMalformedHeader(String hex) throws Exception {
        assertRejected(HexFormat.of().parseHex(hex), 415, "Choose a JPEG, PNG or WebP image");
    }

    @Test
    void rejectsASmallFileWithHugeDimensions() throws Exception {
        assertRejected(pngHeader(100_000, 100_000), 413, "The image is too large. The limit is 64 megapixels");
    }

    @Test
    void asksForAFileWhenThePartIsMissing() throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/profile/avatar").with(bearer(token)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Choose a file to upload"));
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/profile/avatar").file(part(WEBP)))
                .andExpect(status().isUnauthorized());
    }

    private void assertStored(ResultActions result) throws Exception {
        result.andExpect(status().isOk()).andExpect(jsonPath("$.id").value(userId.toString()));
        var avatarId = avatarId();
        assertThat(avatarId).isNotNull();
        result.andExpect(jsonPath("$.avatarId").value(avatarId.toString()));
        assertThat(avatarFile(avatarId)).isNotEmptyFile();
    }

    private void assertRejected(byte[] content, int expectedStatus, String detail) throws Exception {
        upload(WEBP).andExpect(status().isOk());
        var previous = avatarId();
        var image = Files.readAllBytes(avatarFile(previous));
        var stored = countStored();

        upload(content)
                .andExpect(status().is(expectedStatus))
                .andExpect(jsonPath("$.detail").value(detail));

        assertThat(avatarId()).isEqualTo(previous);
        assertThat(avatarFile(previous)).hasBinaryContent(image);
        assertThat(countStored()).isEqualTo(stored);
    }

    private ResultActions upload(byte[] content) throws Exception {
        return mvc.perform(multipart(HttpMethod.PUT, "/api/profile/avatar")
                .file(part(content))
                .with(bearer(token)));
    }

    /** The name and declared type claim a JPEG whatever the content is: neither is trusted. */
    private static MockMultipartFile part(byte[] content) {
        return new MockMultipartFile("file", "photo.jpg", "image/jpeg", content);
    }

    private UUID avatarId() {
        return users.findById(userId).orElseThrow().getAvatarId();
    }

    private Path avatarFile(UUID avatarId) {
        return storage.directory().resolve("avatars").resolve(avatarId.toString());
    }

    private long countStored() throws IOException {
        try (var files = Files.list(storage.directory().resolve("avatars"))) {
            return files.count();
        }
    }

    private static byte[] image(String format) throws IOException {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), format, out);
        return out.toByteArray();
    }

    /** A PNG signature and IHDR chunk, enough to claim any size without holding a single pixel. */
    private static byte[] pngHeader(int width, int height) {
        return ByteBuffer.allocate(33)
                .put(new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A})
                .putInt(13)
                .put("IHDR".getBytes())
                .putInt(width)
                .putInt(height)
                .put(new byte[] {8, 2, 0, 0, 0})
                .putInt(0) // CRC, not checked when only the header is read
                .array();
    }
}
