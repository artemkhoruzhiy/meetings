package org.example.meetings.file;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface MeetingFileRepository extends JpaRepository<MeetingFile, UUID> {

    List<MeetingFile> findAllByMeetingIdOrderByUploadedAtDesc(UUID meetingId);

    Optional<MeetingFile> findByIdAndMeetingId(UUID id, UUID meetingId);

    /**
     * A bulk delete, so a file deleted twice at once simply reports 0 rows the second time.
     *
     * @return how many rows were deleted: 0 or 1
     */
    @Modifying
    @Query("delete from MeetingFile f where f.id = :id and f.meetingId = :meetingId")
    int deleteByIdAndMeetingId(UUID id, UUID meetingId);
}
