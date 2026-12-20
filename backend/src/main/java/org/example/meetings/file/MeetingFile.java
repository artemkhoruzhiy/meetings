package org.example.meetings.file;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/**
 * A file's metadata. A new file is {@code PROCESSING}; the processing fields are written later by {@link
 * MeetingFileRepository#markReady} and {@link MeetingFileRepository#markFailed}, not through this object. The content is on disk, named after {@link #getId()}, never after the original name. */
@Entity
@Table(name = "meeting_files")
public class MeetingFile {

    static final int MAX_NAME_LENGTH = 255;
    static final int MAX_CONTENT_TYPE_LENGTH = 255;

    @Id
    private UUID id;

    /** Kept as an id, like {@code Meeting.ownerId}, so the file feature doesn't load meetings. */
    @Column(name = "meeting_id", nullable = false, updatable = false)
    private UUID meetingId;

    @Column(name = "original_name", nullable = false, updatable = false, length = MAX_NAME_LENGTH)
    private String originalName;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private long size;

    /** As the client declared it. Untrusted: never sent back as the download's content type. */
    @Column(name = "content_type", updatable = false, length = MAX_CONTENT_TYPE_LENGTH)
    private String contentType;

    /** Null only for files stored before types were checked, whose extension isn't supported. */
    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private MeetingFileKind kind;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private MeetingFileStatus status;

    @Column(name = "uploaded_at", nullable = false, updatable = false)
    private Instant uploadedAt;

    /** From the file's bytes, set when processing succeeds. Unlike {@link #contentType} this one can be trusted. */
    @Column(name = "detected_content_type", length = MAX_CONTENT_TYPE_LENGTH)
    private String detectedContentType;

    @Column(name = "duration_ms")
    private Long durationMs;

    @Column(name = "page_count")
    private Integer pageCount;

    @Column(name = "failure_reason")
    private String failureReason;

    protected MeetingFile() {}

    /**
     * @param id assigned by the caller, because the content is written to disk under it before the row is saved
     */
    public MeetingFile(
            UUID id, UUID meetingId, String originalName, long size, String contentType, MeetingFileKind kind) {
        if (id == null || meetingId == null || kind == null) {
            throw new IllegalArgumentException("A file must have an id, a meeting and a kind");
        }
        if (originalName == null || originalName.isBlank()) {
            throw new IllegalArgumentException("The file must have a name");
        }
        if (originalName.length() > MAX_NAME_LENGTH) {
            throw new IllegalArgumentException(
                    "The file name is too long. Use a name of at most " + MAX_NAME_LENGTH + " characters");
        }
        if (size < 0) {
            throw new IllegalArgumentException("File size can't be negative");
        }
        this.id = id;
        this.meetingId = meetingId;
        this.originalName = originalName;
        this.size = size;
        this.contentType =
                contentType == null || contentType.isBlank() || contentType.length() > MAX_CONTENT_TYPE_LENGTH
                        ? null
                        : contentType;
        this.kind = kind;
        this.status = MeetingFileStatus.PROCESSING;
        // Postgres keeps microseconds, so round here: the 201 then shows the same time a later list does.
        this.uploadedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    public UUID getId() {
        return id;
    }

    public UUID getMeetingId() {
        return meetingId;
    }

    public String getOriginalName() {
        return originalName;
    }

    public long getSize() {
        return size;
    }

    public String getContentType() {
        return contentType;
    }

    public MeetingFileKind getKind() {
        return kind;
    }

    public MeetingFileStatus getStatus() {
        return status;
    }

    public Instant getUploadedAt() {
        return uploadedAt;
    }

    public String getDetectedContentType() {
        return detectedContentType;
    }

    public Long getDurationMs() {
        return durationMs;
    }

    public Integer getPageCount() {
        return pageCount;
    }

    public String getFailureReason() {
        return failureReason;
    }
}
