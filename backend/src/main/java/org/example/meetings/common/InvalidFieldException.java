package org.example.meetings.common;

/**
 * A request field that is well-formed but that the service has to refuse, such as a wrong current password. Answered
 * like a Bean Validation failure, so clients show the message next to the field.
 */
public class InvalidFieldException extends RuntimeException {

    private final String field;

    /** {@code field} is the name in the request; {@code message} is shown to the user. */
    public InvalidFieldException(String field, String message) {
        super(message);
        this.field = field;
    }

    public String getField() {
        return field;
    }
}
