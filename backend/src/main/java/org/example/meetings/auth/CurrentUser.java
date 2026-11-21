package org.example.meetings.auth;

import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

/** Reads the authenticated user out of a token this app issued. */
public final class CurrentUser {

    private CurrentUser() {}

    /** The id of the user the token was issued to, from the {@code uid} claim. */
    public static UUID id(Jwt jwt) {
        return UUID.fromString(jwt.getClaimAsString(AuthService.USER_ID_CLAIM));
    }
}
