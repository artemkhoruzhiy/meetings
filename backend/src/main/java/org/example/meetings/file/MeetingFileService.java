package org.example.meetings.file;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.common.UnsupportedFileTypeException;
import org.example.meetings.file.MeetingFileDtos.MeetingFileResponse;
import org.example.meetings.meeting.MeetingService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

/**
 * Files attached to a meeting. Every operation first checks that the caller owns the meeting, so another user's
 * meeting or file is reported as not found.
 */
@Service
@Transactional(readOnly = true)
public class MeetingFileService {

    private final MeetingFileRepository repository;
    private final FileStorage storage;
    private final MeetingService meetings;
    private final FileProcessor processor;

    public MeetingFileService(
            MeetingFileRepository repository, FileStorage storage, MeetingService meetings, FileProcessor processor) {
        this.repository = repository;
        this.storage = storage;
        this.meetings = meetings;
        this.processor = processor;
    }

    /**
     * Writes the content to disk first, then saves the row. A crash in between can leave a stray file on disk, but
     * never a row without content.
     *
     * <p>Runs without a surrounding transaction, so no database connection is held while the content is moved: the
     * ownership check and the insert each take a short transaction of their own. If the insert fails, the content
     * is deleted again. Once the row is committed the file is queued for {@link FileProcessor}, and the answer is
     * its {@code PROCESSING} state.
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public MeetingFileResponse upload(UUID ownerId, UUID meetingId, MultipartFile upload) {
        meetings.requireOwned(ownerId, meetingId);
        var name = upload.getOriginalFilename();
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Choose a file to upload");
        }
        if (name.length() > MeetingFile.MAX_NAME_LENGTH) {
            // Checked before writing anything, so a bad request doesn't cost a disk write.
            throw new IllegalArgumentException(
                    "The file name is too long. Use a name of at most " + MeetingFile.MAX_NAME_LENGTH + " characters");
        }
        var type = SupportedFileType.of(name, upload.getContentType())
                .orElseThrow(() -> new UnsupportedFileTypeException(
                        "This type of file is not supported. Upload one of: " + SupportedFileType.SUPPORTED_LIST));

        var fileId = UUID.randomUUID();
        long size = storage.store(meetingId, fileId, upload);
        MeetingFile saved;
        try {
            var file = new MeetingFile(fileId, meetingId, name, size, upload.getContentType(), type.kind());
            // save() is transactional on its own, so the row is committed (or rolled back) before it returns.
            saved = repository.save(file);
        } catch (RuntimeException e) {
            storage.delete(meetingId, fileId);
            throw e;
        }
        // The answer is built first: it shows the file as PROCESSING even if the check is quicker than this method.
        var response = MeetingFileResponse.from(saved);
        processor.submit(saved);
        return response;
    }

    public List<MeetingFileResponse> list(UUID ownerId, UUID meetingId) {
        meetings.requireOwned(ownerId, meetingId);
        return repository.findAllByMeetingIdOrderByUploadedAtDesc(meetingId).stream()
                .map(MeetingFileResponse::from)
                .toList();
    }

    public MeetingFileResponse get(UUID ownerId, UUID meetingId, UUID fileId) {
        return MeetingFileResponse.from(find(ownerId, meetingId, fileId));
    }

    /** The file's metadata and where its content is on disk. */
    public StoredFile content(UUID ownerId, UUID meetingId, UUID fileId) {
        var file = find(ownerId, meetingId, fileId);
        var path = storage.pathOf(meetingId, fileId);
        if (!Files.isRegularFile(path)) {
            throw new NotFoundException("The content of file " + fileId + " is missing");
        }
        return new StoredFile(MeetingFileResponse.from(file), path);
    }

    /**
     * Deletes the row, then the content once the deletion has committed. If the content can't be removed, that is
     * logged and the file stays deleted: nothing can reach the content without its row.
     */
    @Transactional
    public void delete(UUID ownerId, UUID meetingId, UUID fileId) {
        meetings.requireOwned(ownerId, meetingId);
        if (repository.deleteByIdAndMeetingId(fileId, meetingId) == 0) {
            throw fileNotFound(fileId);
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                storage.delete(meetingId, fileId);
            }
        });
    }

    private static NotFoundException fileNotFound(UUID fileId) {
        return new NotFoundException("File " + fileId + " not found");
    }

    private MeetingFile find(UUID ownerId, UUID meetingId, UUID fileId) {
        meetings.requireOwned(ownerId, meetingId);
        return repository.findByIdAndMeetingId(fileId, meetingId).orElseThrow(() -> fileNotFound(fileId));
    }

    public record StoredFile(MeetingFileResponse file, Path path) {}
}
