package org.example.meetings.meeting;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.meeting.MeetingDtos.CreateMeetingRequest;
import org.example.meetings.meeting.MeetingDtos.MeetingResponse;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Every operation is scoped to one user: nobody can see or touch another user's meetings. */
@Service
@Transactional(readOnly = true)
public class MeetingService {

    private final MeetingRepository repository;
    private final ApplicationEventPublisher events;

    public MeetingService(MeetingRepository repository, ApplicationEventPublisher events) {
        this.repository = repository;
        this.events = events;
    }

    public List<MeetingResponse> list(UUID ownerId) {
        var meetings = repository.findAllByOwnerIdOrderByStartsAtAsc(ownerId);
        var counts = fileCounts(meetings.stream().map(Meeting::getId).toList());
        return meetings.stream()
                .map(m -> MeetingResponse.from(m, counts.getOrDefault(m.getId(), 0L)))
                .toList();
    }

    /** Another user's meeting is reported as not found, so its existence isn't revealed. */
    public MeetingResponse get(UUID ownerId, UUID id) {
        var meeting = repository.findByIdAndOwnerId(id, ownerId).orElseThrow(() -> notFound(id));
        return MeetingResponse.from(meeting, fileCounts(List.of(id)).getOrDefault(id, 0L));
    }

    private Map<UUID, Long> fileCounts(List<UUID> meetingIds) {
        if (meetingIds.isEmpty()) {
            return Map.of();
        }
        return repository.countFilesByMeetingIds(meetingIds).stream()
                .collect(Collectors.toMap(
                        MeetingRepository.FileCount::getMeetingId, MeetingRepository.FileCount::getCount));
    }

    /**
     * Throws {@link NotFoundException} unless the meeting exists and belongs to the owner. Features that hang data
     * off a meeting (files) call this first, so another user's meeting looks exactly like a missing one everywhere.
     */
    public void requireOwned(UUID ownerId, UUID id) {
        if (!repository.existsByIdAndOwnerId(id, ownerId)) {
            throw notFound(id);
        }
    }

    private static NotFoundException notFound(UUID id) {
        return new NotFoundException("Meeting " + id + " not found");
    }

    @Transactional
    public MeetingResponse create(UUID ownerId, CreateMeetingRequest request) {
        var meeting =
                new Meeting(ownerId, request.title(), request.description(), request.startsAt(), request.endsAt());
        // A new meeting has no files yet.
        return MeetingResponse.from(repository.save(meeting), 0);
    }

    /**
     * Deletes the meeting and, through the cascading foreign key, its file rows, in one transaction. The content on
     * disk is removed after the commit by whoever listens for {@link MeetingDeletedEvent}.
     */
    @Transactional
    public void delete(UUID ownerId, UUID id) {
        if (repository.deleteByIdAndOwnerId(id, ownerId) == 0) {
            throw notFound(id);
        }
        events.publishEvent(new MeetingDeletedEvent(id));
    }
}
