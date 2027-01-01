package org.example.meetings.auth;

import com.fasterxml.jackson.annotation.JsonCreator;
import java.util.Arrays;

/** The clock a user sees and enters times in. */
public enum TimeFormat {
    TWENTY_FOUR_HOUR,
    TWELVE_HOUR;

    /**
     * Reads a request value by its exact name. Any other text or number is null, so that validation can report it under
     * its field. Left to itself, Jackson would fail the whole body, and take a number as the position of the constant.
     */
    @JsonCreator
    static TimeFormat fromJson(String name) {
        return Arrays.stream(values())
                .filter(format -> format.name().equals(name))
                .findFirst()
                .orElse(null);
    }
}
