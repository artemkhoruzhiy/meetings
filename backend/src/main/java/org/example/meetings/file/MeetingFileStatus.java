package org.example.meetings.file;

/** Where a file is in its life cycle. For now a file is {@link #READY} as soon as its content is stored. */
public enum MeetingFileStatus {
    PROCESSING,
    READY,
    FAILED
}
