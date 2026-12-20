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
     */
    public record MeetingFileResponse(
            UUID id, String name, long size, String contentType, Instant uploadedAt, MeetingFileStatus status) {

        static MeetingFileResponse from(MeetingFile f) {
            return new MeetingFileResponse(
                    f.getId(), f.getOriginalName(), f.getSize(), f.getContentType(), f.getUploadedAt(), f.getStatus());
        }
    }
}
