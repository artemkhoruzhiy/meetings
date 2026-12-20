package org.example.meetings.file;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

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

    List<MeetingFile> findAllByStatus(MeetingFileStatus status);

    /**
     * Records a successful check, but only while the file is still {@code PROCESSING}. A conditional bulk update, not
     * {@code save}: if the file was deleted meanwhile, nothing matches and the row is not brought back (with
     * app-assigned ids, {@code save} of a detached entity inserts it again).
     *
     * @return 1 if the file was updated, 0 if it is gone or already finished
     */
    @Transactional
    @Modifying
    @Query("""
            update MeetingFile f set f.status = :ready, f.kind = :kind, f.detectedContentType = :detectedType,
                f.durationMs = :durationMs, f.pageCount = :pageCount, f.failureReason = null
            where f.id = :id and f.status = :processing""")
    int updateProcessed(
            UUID id,
            MeetingFileStatus ready,
            MeetingFileStatus processing,
            MeetingFileKind kind,
            String detectedType,
            Long durationMs,
            Integer pageCount);

    /** Like {@link #updateProcessed}, for a file that can't be used. */
    @Transactional
    @Modifying
    @Query("""
            update MeetingFile f set f.status = :failed, f.failureReason = :reason
            where f.id = :id and f.status = :processing""")
    int updateFailed(UUID id, MeetingFileStatus failed, MeetingFileStatus processing, String reason);

    default boolean markReady(UUID id, MeetingFileKind kind, String detectedType, Long durationMs, Integer pageCount) {
        return updateProcessed(
                        id,
                        MeetingFileStatus.READY,
                        MeetingFileStatus.PROCESSING,
                        kind,
                        detectedType,
                        durationMs,
                        pageCount)
                == 1;
    }

    default boolean markFailed(UUID id, String reason) {
        return updateFailed(id, MeetingFileStatus.FAILED, MeetingFileStatus.PROCESSING, reason) == 1;
    }
}
