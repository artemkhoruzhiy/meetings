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
     */
    public record MeetingFileResponse(
            UUID id,
            String name,
            long size,
            String contentType,
            MeetingFileKind kind,
            Instant uploadedAt,
            MeetingFileStatus status) {

        static MeetingFileResponse from(MeetingFile f) {
            return new MeetingFileResponse(
                    f.getId(),
                    f.getOriginalName(),
                    f.getSize(),
                    f.getContentType(),
                    f.getKind(),
                    f.getUploadedAt(),
                    f.getStatus());
        }
    }
}
