package org.example.meetings.file;

/** Where a file is in its life cycle: stored and waiting for its content to be checked, then ready or failed. */
public enum MeetingFileStatus {
    PROCESSING,
    READY,
    FAILED
}
