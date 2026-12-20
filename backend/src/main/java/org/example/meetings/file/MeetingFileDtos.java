package org.example.meetings.file;

import java.time.Instant;
import java.util.UUID;

/** Response contracts for the meeting files API. Entities never leave the service layer. */
public final class MeetingFileDtos {

    private MeetingFileDtos() {}

    /**
     * @param name the original file name, as uploaded
     * @param size in bytes
     * @param contentType the type the client declared on upload, or {@code null} if it sent none
     * @param kind {@code null} only for a file stored before types were checked, whose type isn't supported
     * @param detectedContentType the type found in the file's bytes; {@code null} until it is {@code READY}
     * @param durationMs length of a recording; {@code null} for other files, and for a recording whose length can't
     *     be read (a WebM from a browser recorder often has none)
     * @param pageCount pages of a PDF; {@code null} for other files
     * @param failureReason why the file is {@code FAILED}, in words for the user; {@code null} otherwise
     */
    public record MeetingFileResponse(
            UUID id,
            String name,
            long size,
            String contentType,
            MeetingFileKind kind,
            Instant uploadedAt,
            MeetingFileStatus status,
            String detectedContentType,
            Long durationMs,
            Integer pageCount,
            String failureReason) {

        static MeetingFileResponse from(MeetingFile f) {
            return new MeetingFileResponse(
                    f.getId(),
                    f.getOriginalName(),
                    f.getSize(),
                    f.getContentType(),
                    f.getKind(),
                    f.getUploadedAt(),
                    f.getStatus(),
                    f.getDetectedContentType(),
                    f.getDurationMs(),
                    f.getPageCount(),
                    f.getFailureReason());
        }
    }
}
