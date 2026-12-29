package org.example.meetings.profile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.example.meetings.AuthTestSupport.bearer;
import static org.example.meetings.profile.AvatarImagesTest.assertCorners;
import static org.example.meetings.profile.AvatarImagesTest.assertSize;
import static org.example.meetings.profile.AvatarSamples.encode;
import static org.example.meetings.profile.AvatarSamples.quadrants;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.drew.imaging.ImageMetadataReader;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifDirectoryBase;
import com.drew.metadata.exif.GpsDirectory;
import com.jayway.jsonpath.JsonPath;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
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
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AvatarReadAndDeleteTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private StorageProperties storage;

    @Autowired
    private TransactionTemplate transaction;

    private String token;
    private UUID userId;

    @BeforeEach
    void signIn() throws Exception {
        token = AuthTestSupport.obtainToken(mvc);
        userId = idOf(token);
    }

    @Test
    void returnsTheStoredImageAsPng() throws Exception {
        upload(token);

        mvc.perform(get("/api/profile/avatar").with(bearer(token)))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(content().bytes(Files.readAllBytes(avatarFile(avatarId()))));
    }

    /** A phone photo lies on its side and says so in its EXIF data, next to where it was taken. */
    @ParameterizedTest
    @ValueSource(strings = {"jpeg", "png", "webp"})
    void returnsARotatedPhotoUprightScaledAndWithoutItsMetadata(String format) throws Exception {
        var photo = switch (format) {
            case "jpeg" -> AvatarSamples.jpegWithExif(quadrants(1200, 800), 6);
            case "png" -> AvatarSamples.pngWithExif(quadrants(1200, 800), 6);
            default -> AvatarSamples.extendedWebp(1200, 800, AvatarSamples.vp8l(1200, 800), AvatarSamples.tiff(6));
        };
        assertThat(metadata(photo).getFirstDirectoryOfType(GpsDirectory.class).getGeoLocation())
                .isNotNull();

        assertThat(metadata(photo).getDirectoriesOfType(ExifDirectoryBase.class))
                .isNotEmpty();

        upload(token, photo);
        var avatar = mvc.perform(get("/api/profile/avatar").with(bearer(token)))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andReturn()
                .getResponse()
                .getContentAsByteArray();

        var image = ImageIO.read(new ByteArrayInputStream(avatar));
        assertSize(image, 341, 512);
        assertCorners(image, "BRWG");
        assertThat(metadata(avatar).getDirectoriesOfType(GpsDirectory.class)).isEmpty();
        assertThat(metadata(avatar).getDirectoriesOfType(ExifDirectoryBase.class))
                .isEmpty();
        assertThat(new String(avatar, StandardCharsets.ISO_8859_1)).doesNotContain(AvatarSamples.SECRET);
    }

    private static Metadata metadata(byte[] content) throws Exception {
        return ImageMetadataReader.readMetadata(new ByteArrayInputStream(content));
    }

    @Test
    void answers404WithoutAnAvatar() throws Exception {
        mvc.perform(get("/api/profile/avatar").with(bearer(token)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("You have no avatar"));
    }

    @Test
    void answers404WhenTheStoredImageIsGone() throws Exception {
        upload(token);
        Files.delete(avatarFile(avatarId()));

        mvc.perform(get("/api/profile/avatar").with(bearer(token))).andExpect(status().isNotFound());
    }

    @Test
    void deletesTheAvatarAndItsImage() throws Exception {
        upload(token);
        var image = avatarFile(avatarId());

        mvc.perform(delete("/api/profile/avatar").with(bearer(token))).andExpect(status().isNoContent());

        assertThat(avatarId()).isNull();
        assertThat(image).doesNotExist();
        mvc.perform(get("/api/profile/avatar").with(bearer(token))).andExpect(status().isNotFound());
        mvc.perform(get("/api/auth/me").with(bearer(token)))
                .andExpect(jsonPath("$.avatarId").doesNotExist());
    }

    @Test
    void deletingWithoutAnAvatarSucceeds() throws Exception {
        mvc.perform(delete("/api/profile/avatar").with(bearer(token))).andExpect(status().isNoContent());
    }

    @Test
    void deletesTheOldImageOnReplace() throws Exception {
        upload(token);
        var old = avatarFile(avatarId());

        upload(token);

        assertThat(old).doesNotExist();
        assertThat(avatarFile(avatarId())).isNotEmptyFile();
    }

    @Test
    void leavesNoOldImageWhenUploadsRunAtTheSameTime() throws Exception {
        upload(token);
        var before = countStored();

        try (var executor = Executors.newFixedThreadPool(8)) {
            List<CompletableFuture<Void>> uploads = IntStream.range(0, 24)
                    .mapToObj(i -> CompletableFuture.runAsync(
                            () -> {
                                try {
                                    upload(token);
                                } catch (Exception e) {
                                    throw new IllegalStateException(e);
                                }
                            },
                            executor))
                    .toList();
            uploads.forEach(CompletableFuture::join);
        }

        assertThat(countStored()).isEqualTo(before);
        assertThat(avatarFile(avatarId())).isNotEmptyFile();
    }

    @Test
    void keepsTheNewAvatarWhenAnOtherChangeToTheUserCommitsAfterIt() throws Exception {
        upload(token);

        transaction.executeWithoutResult(status -> {
            var user = users.findById(userId).orElseThrow();
            user.changeDisplayName("Ann");
            CompletableFuture.runAsync(() -> {
                        try {
                            upload(token);
                        } catch (Exception e) {
                            throw new IllegalStateException(e);
                        }
                    })
                    .join();
        });

        assertThat(avatarFile(avatarId())).isNotEmptyFile();
    }

    @Test
    void leavesOtherUsersAvatarsAlone() throws Exception {
        var other = AuthTestSupport.obtainToken(mvc);
        upload(other);
        var otherId = users.findById(idOf(other)).orElseThrow().getAvatarId();

        mvc.perform(get("/api/profile/avatar").with(bearer(token))).andExpect(status().isNotFound());
        upload(token);
        mvc.perform(delete("/api/profile/avatar").with(bearer(token))).andExpect(status().isNoContent());

        assertThat(users.findById(idOf(other)).orElseThrow().getAvatarId()).isEqualTo(otherId);
        assertThat(avatarFile(otherId)).isNotEmptyFile();
    }

    @Test
    void requiresAToken() throws Exception {
        mvc.perform(get("/api/profile/avatar")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/profile/avatar")).andExpect(status().isUnauthorized());
    }

    private void upload(String as) throws Exception {
        upload(as, encode(quadrants(8, 8), "png"));
    }

    private void upload(String as, byte[] content) throws Exception {
        mvc.perform(multipart(HttpMethod.PUT, "/api/profile/avatar")
                        .file(new MockMultipartFile("file", "photo.jpg", "image/jpeg", content))
                        .with(bearer(as)))
                .andExpect(status().isOk());
    }

    private UUID idOf(String as) throws Exception {
        var me = mvc.perform(get("/api/auth/me").with(bearer(as)))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return UUID.fromString(JsonPath.read(me, "$.id"));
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
}
