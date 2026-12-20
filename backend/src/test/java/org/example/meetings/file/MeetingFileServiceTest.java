package org.example.meetings.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.file.Path;
import java.util.UUID;
import org.example.meetings.meeting.MeetingService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mock.web.MockMultipartFile;

/** The content is written before the row, so a failed insert must take the content away again. */
class MeetingFileServiceTest {

    @TempDir
    Path root;

    @Test
    void deletesTheStoredContentWhenSavingTheRowFails() {
        var repository = mock(MeetingFileRepository.class);
        when(repository.save(any())).thenThrow(new DataIntegrityViolationException("meeting was deleted"));
        var service = new MeetingFileService(
                repository,
                new FileStorage(new StorageProperties(root)),
                mock(MeetingService.class),
                mock(FileProcessor.class));
        var meetingId = UUID.randomUUID();

        assertThatThrownBy(() -> service.upload(
                        UUID.randomUUID(),
                        meetingId,
                        new MockMultipartFile("file", "a.txt", "text/plain", "content".getBytes())))
                .isInstanceOf(DataIntegrityViolationException.class);

        var meetingDir = root.resolve(meetingId.toString());
        assertThat(meetingDir).isEmptyDirectory();
    }
}
