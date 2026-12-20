package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;

import java.io.File;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.multipart.MultipartFile;

/** A failed store never leaves a partial file behind, whatever the failure. */
class FileStorageTest {

    @TempDir
    Path root;

    FileStorage storage;
    UUID meetingId = UUID.randomUUID();
    UUID fileId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        storage = new FileStorage(new StorageProperties(root));
    }

    @Test
    void storesTheContentUnderTheMeetingAndFileId() throws Exception {
        var size = storage.store(meetingId, fileId, writesThenSucceeds("hello"));

        assertThat(size).isEqualTo(5);
        assertThat(Files.readString(root.resolve(meetingId.toString()).resolve(fileId.toString())))
                .isEqualTo("hello");
    }

    @Test
    void deletesAPartialFileWhenTransferThrowsIOException() throws Exception {
        var upload = writesPartThenThrows(new IOException("disk full"));

        assertThatThrownBy(() -> storage.store(meetingId, fileId, upload))
                .isInstanceOf(UncheckedIOException.class)
                .hasCauseInstanceOf(IOException.class);
        assertThat(storage.pathOf(meetingId, fileId)).doesNotExist();
    }

    @Test
    void deletesAPartialFileWhenTransferThrowsARuntimeException() throws Exception {
        var upload = writesPartThenThrows(new IllegalStateException("part already moved"));

        assertThatThrownBy(() -> storage.store(meetingId, fileId, upload))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("part already moved");
        assertThat(storage.pathOf(meetingId, fileId)).doesNotExist();
    }

    private static MultipartFile writesThenSucceeds(String content) throws IOException {
        var upload = mock(MultipartFile.class);
        doAnswer(inv -> {
                    Files.writeString(inv.<File>getArgument(0).toPath(), content);
                    return null;
                })
                .when(upload)
                .transferTo(any(File.class));
        return upload;
    }

    private static MultipartFile writesPartThenThrows(Exception failure) throws IOException {
        var upload = mock(MultipartFile.class);
        doAnswer(inv -> {
                    Files.writeString(inv.<File>getArgument(0).toPath(), "partial");
                    throw failure;
                })
                .when(upload)
                .transferTo(any(File.class));
        return upload;
    }
}
