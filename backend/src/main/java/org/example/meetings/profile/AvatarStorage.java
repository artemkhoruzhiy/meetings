package org.example.meetings.profile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.example.meetings.file.StorageProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/**
 * Avatar images on the local disk, laid out as {@code {directory}/avatars/{avatarId}}, apart from the meeting folders.
 * Paths are built only from server-generated UUIDs.
 */
@Component
class AvatarStorage {

    private static final Logger log = LoggerFactory.getLogger(AvatarStorage.class);

    private final Path root;

    AvatarStorage(StorageProperties properties) {
        this.root = properties.directory().resolve("avatars");
    }

    /** Moves the uploaded part to its place. Whatever was written is deleted if that fails. */
    void store(UUID avatarId, MultipartFile upload) {
        var target = pathOf(avatarId);
        try {
            Files.createDirectories(root);
            upload.transferTo(target.toFile());
        } catch (IOException e) {
            delete(avatarId);
            throw new UncheckedIOException("Could not store avatar " + avatarId, e);
        } catch (RuntimeException e) {
            delete(avatarId);
            throw e;
        }
    }

    /** Best effort: a file that can't be removed is logged, not thrown, because nothing refers to it. */
    void delete(UUID avatarId) {
        var path = pathOf(avatarId);
        try {
            Files.deleteIfExists(path);
        } catch (IOException e) {
            log.warn("Could not delete stored avatar {}", path, e);
        }
    }

    private Path pathOf(UUID avatarId) {
        return root.resolve(avatarId.toString());
    }
}
