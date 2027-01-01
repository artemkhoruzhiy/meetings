package org.example.meetings.auth;

import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

/** Reads the authenticated user out of a token this app issued. */
public final class CurrentUser {

    private CurrentUser() {}

    /** The id of the user the token was issued to, from the {@code uid} claim. */
    public static UUID id(Jwt jwt) {
        return UUID.fromString(jwt.getClaimAsString(TokenIssuer.USER_ID_CLAIM));
    }

    /**
     * The user's token version when the token was issued, from the {@code ver} claim. Tokens issued before the claim
     * existed count as the initial version.
     */
    static int tokenVersion(Jwt jwt) {
        Number version = jwt.getClaim(TokenIssuer.VERSION_CLAIM);
        return version == null ? User.INITIAL_TOKEN_VERSION : version.intValue();
    }
}
