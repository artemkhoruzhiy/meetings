package org.example.meetings.meeting;

import java.util.List;
import java.util.UUID;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.meeting.MeetingDtos.CreateMeetingRequest;
import org.example.meetings.meeting.MeetingDtos.MeetingResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class MeetingService {

    private final MeetingRepository repository;

    public MeetingService(MeetingRepository repository) {
        this.repository = repository;
    }

    public List<MeetingResponse> list() {
        return repository.findAllByOrderByStartsAtAsc().stream()
                .map(MeetingResponse::from)
                .toList();
    }

    public MeetingResponse get(UUID id) {
        return repository
                .findById(id)
                .map(MeetingResponse::from)
                .orElseThrow(() -> new NotFoundException("Meeting " + id + " not found"));
    }

    @Transactional
    public MeetingResponse create(CreateMeetingRequest request) {
        var meeting = new Meeting(request.title(), request.description(), request.startsAt(), request.endsAt());
        return MeetingResponse.from(repository.save(meeting));
    }
}
