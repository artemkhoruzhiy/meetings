package org.example.meetings.meeting;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface MeetingRepository extends JpaRepository<Meeting, UUID> {

    List<Meeting> findAllByOwnerIdOrderByStartsAtAsc(UUID ownerId);

    Optional<Meeting> findByIdAndOwnerId(UUID id, UUID ownerId);

    boolean existsByIdAndOwnerId(UUID id, UUID ownerId);

    /**
     * A bulk delete, so a meeting deleted twice at once reports 0 rows the second time. The foreign key from the
     * meeting's files cascades.
     *
     * @return how many rows were deleted: 0 or 1
     */
    @Modifying
    @Query("delete from Meeting m where m.id = :id and m.ownerId = :ownerId")
    int deleteByIdAndOwnerId(UUID id, UUID ownerId);

    /**
     * How many files each of the given meetings has, in one query. Meetings without files are left out. Names the
     * {@code MeetingFile} entity only in JPQL, so this package doesn't depend on the file package.
     */
    @Query("select f.meetingId as meetingId, count(f) as count from MeetingFile f"
            + " where f.meetingId in :meetingIds group by f.meetingId")
    List<FileCount> countFilesByMeetingIds(Collection<UUID> meetingIds);

    interface FileCount {
        UUID getMeetingId();

        long getCount();
    }
}
