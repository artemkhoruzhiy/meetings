package org.example.meetings.common;

/** An upload over a limit of its endpoint. Answered with 413; the message is shown to the user as is. */
public class ContentTooLargeException extends RuntimeException {

    public ContentTooLargeException(String message) {
        super(message);
    }
}
