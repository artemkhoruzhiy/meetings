package org.example.meetings.meeting;

import java.util.UUID;

/**
 * Published inside the transaction that deletes a meeting. Features that keep data outside the database (file
 * content) listen for it after the commit, so {@code meeting/} doesn't depend on them.
 */
public record MeetingDeletedEvent(UUID meetingId) {}
