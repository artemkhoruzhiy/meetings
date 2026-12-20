package org.example.meetings.file;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MeetingFileRepository extends JpaRepository<MeetingFile, UUID> {

    List<MeetingFile> findAllByMeetingIdOrderByUploadedAtDesc(UUID meetingId);

    Optional<MeetingFile> findByIdAndMeetingId(UUID id, UUID meetingId);
}
