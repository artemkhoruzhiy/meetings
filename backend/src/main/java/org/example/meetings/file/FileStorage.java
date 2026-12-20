package org.example.meetings.file;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/**
 * File content on the local disk, laid out as {@code {directory}/{meetingId}/{fileId}}. Paths are built only from
 * server-generated UUIDs, so a client-supplied name such as {@code ../../etc/passwd} can never pick where a file goes.
 */
@Component
public class FileStorage {

    private static final Logger log = LoggerFactory.getLogger(FileStorage.class);

    private final Path root;

    public FileStorage(StorageProperties properties) {
        this.root = properties.directory();
    }

    /**
     * Moves an uploaded part to its final place. The servlet container has already spooled the part to a temp file
     * on disk, so this is a rename (or, across disks, a streamed copy): the content never sits in the heap.
     *
     * <p>If anything fails, whatever was written of the target is deleted before the exception is rethrown, so a
     * failed upload never leaves a partial file behind.
     *
     * @return the stored size in bytes
     */
    public long store(UUID meetingId, UUID fileId, MultipartFile upload) {
        var target = pathOf(meetingId, fileId);
        try {
            Files.createDirectories(target.getParent());
            // An absolute File makes the servlet container write the part there itself, instead of resolving the
            // path against its multipart location.
            upload.transferTo(target.toFile());
            return Files.size(target);
        } catch (IOException e) {
            delete(meetingId, fileId);
            throw new UncheckedIOException("Could not store file " + fileId, e);
        } catch (RuntimeException e) {
            // transferTo also throws IllegalStateException, e.g. when the part was already moved or cleaned up.
            delete(meetingId, fileId);
            throw e;
        }
    }

    /** The file's content on disk. It may not exist, for example if it was removed by hand. */
    public Path pathOf(UUID meetingId, UUID fileId) {
        var path = root.resolve(meetingId.toString()).resolve(fileId.toString()).normalize();
        if (!path.startsWith(root)) {
            // Can't happen with UUIDs; a guard in case the layout ever takes other input.
            throw new IllegalStateException("Path escapes the storage directory: " + path);
        }
        return path;
    }

    /** Best effort: a file that can't be removed is logged, not thrown, because its row is already gone. */
    public void delete(UUID meetingId, UUID fileId) {
        var path = pathOf(meetingId, fileId);
        try {
            Files.deleteIfExists(path);
        } catch (IOException e) {
            log.warn("Could not delete stored file {}", path, e);
        }
    }

    /**
     * Removes all content of a meeting: its folder. Best effort like {@link #delete}: a failure is logged, not
     * thrown, because the meeting is already gone and nothing can reach the content.
     */
    public void deleteMeeting(UUID meetingId) {
        var folder = root.resolve(meetingId.toString()).normalize();
        if (!folder.startsWith(root) || folder.equals(root)) {
            throw new IllegalStateException("Path escapes the storage directory: " + folder);
        }
        if (!Files.isDirectory(folder)) {
            return;
        }
        try (var paths = Files.walk(folder)) {
            for (var path : paths.sorted(Comparator.reverseOrder()).toList()) {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException e) {
                    log.warn("Could not delete stored file {}", path, e);
                }
            }
        } catch (IOException | UncheckedIOException e) {
            log.warn("Could not delete the files of meeting {}", meetingId, e);
        }
    }
}
