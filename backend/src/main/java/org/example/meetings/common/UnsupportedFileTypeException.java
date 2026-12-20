package org.example.meetings.common;

/** An upload of a type the API doesn't accept. Answered with 415; the message is shown to the user as is. */
public class UnsupportedFileTypeException extends RuntimeException {

    public UnsupportedFileTypeException(String message) {
        super(message);
    }
}
