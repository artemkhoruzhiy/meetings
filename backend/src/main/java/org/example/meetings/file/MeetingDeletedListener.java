package org.example.meetings.file;

import org.example.meetings.meeting.MeetingDeletedEvent;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Removes a deleted meeting's file content. The rows are already gone through the cascading foreign key. */
@Component
class MeetingDeletedListener {

    private final FileStorage storage;

    MeetingDeletedListener(FileStorage storage) {
        this.storage = storage;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onMeetingDeleted(MeetingDeletedEvent event) {
        storage.deleteMeeting(event.meetingId());
    }
}
