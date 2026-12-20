package org.example.meetings.file;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where uploaded file content is kept, bound from {@code app.storage.*}. The directory is made absolute here so that
 * every path built from it, and the multipart temp folder inside it, means the same place whatever the working
 * directory of the server.
 */
@ConfigurationProperties("app.storage")
public record StorageProperties(Path directory) {

    public StorageProperties {
        if (directory == null) {
            throw new IllegalArgumentException("app.storage.directory must be set");
        }
        directory = directory.toAbsolutePath().normalize();
    }

    /** Multipart uploads are buffered here, on the same disk as the final files, so storing one is a rename. */
    public Path tempDirectory() {
        return directory.resolve(".tmp");
    }
}
