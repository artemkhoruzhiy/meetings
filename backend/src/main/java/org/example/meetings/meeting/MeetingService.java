package org.example.meetings.meeting;

import java.util.List;
import java.util.UUID;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.meeting.MeetingDtos.CreateMeetingRequest;
import org.example.meetings.meeting.MeetingDtos.MeetingResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Every operation is scoped to one user: nobody can see or touch another user's meetings. */
@Service
@Transactional(readOnly = true)
public class MeetingService {

    private final MeetingRepository repository;

    public MeetingService(MeetingRepository repository) {
        this.repository = repository;
    }

    public List<MeetingResponse> list(UUID ownerId) {
        return repository.findAllByOwnerIdOrderByStartsAtAsc(ownerId).stream()
                .map(MeetingResponse::from)
                .toList();
    }

    /** Another user's meeting is reported as not found, so its existence isn't revealed. */
    public MeetingResponse get(UUID ownerId, UUID id) {
        return repository
                .findByIdAndOwnerId(id, ownerId)
                .map(MeetingResponse::from)
                .orElseThrow(() -> new NotFoundException("Meeting " + id + " not found"));
    }

    @Transactional
    public MeetingResponse create(UUID ownerId, CreateMeetingRequest request) {
        var meeting =
                new Meeting(ownerId, request.title(), request.description(), request.startsAt(), request.endsAt());
        return MeetingResponse.from(repository.save(meeting));
    }
}
