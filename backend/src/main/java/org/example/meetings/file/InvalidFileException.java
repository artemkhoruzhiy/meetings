package org.example.meetings.file;

/** A stored file that can't be used. The message is shown to the user as the failure reason, so keep it plain. */
public class InvalidFileException extends RuntimeException {

    static final String WRONG_FORMAT = "The file's content does not match a supported format";
    static final String DAMAGED = "The file is damaged or incomplete and can't be read";
    static final String PASSWORD_PROTECTED = "The file is password protected and can't be read";
    static final String MISSING = "The file's content is missing";
    static final String UNEXPECTED = "The file could not be processed";

    public InvalidFileException(String reason) {
        super(reason);
    }
}
