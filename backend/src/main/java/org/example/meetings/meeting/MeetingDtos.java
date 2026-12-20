package org.example.meetings.meeting;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** Request/response contracts for the meetings API. Entities never leave the service layer. */
public final class MeetingDtos {

    private MeetingDtos() {}

    public record CreateMeetingRequest(
            @NotBlank @Size(max = 200) String title,
            @Size(max = 2000) String description,
            @NotNull Instant startsAt,
            @NotNull Instant endsAt) {}

    /** @param fileCount how many files are attached to the meeting */
    public record MeetingResponse(
            UUID id,
            String title,
            String description,
            Instant startsAt,
            Instant endsAt,
            Instant createdAt,
            long fileCount) {

        static MeetingResponse from(Meeting m, long fileCount) {
            return new MeetingResponse(
                    m.getId(),
                    m.getTitle(),
                    m.getDescription(),
                    m.getStartsAt(),
                    m.getEndsAt(),
                    m.getCreatedAt(),
                    fileCount);
        }
    }
}
