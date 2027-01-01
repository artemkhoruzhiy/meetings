package org.example.meetings.auth;

import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Rejects tokens issued before the user's last password change, and tokens of users that no longer exist. Reads the
 * user's current version from the database on every authenticated request.
 */
@Component
public class TokenVersionValidator implements OAuth2TokenValidator<Jwt> {

    private static final OAuth2Error REVOKED =
            new OAuth2Error(OAuth2ErrorCodes.INVALID_TOKEN, "The token is no longer valid", null);

    private final UserRepository users;

    TokenVersionValidator(UserRepository users) {
        this.users = users;
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt jwt) {
        var tokenVersion = CurrentUser.tokenVersion(jwt);
        return users.findTokenVersionById(CurrentUser.id(jwt))
                .filter(current -> current == tokenVersion)
                .map(current -> OAuth2TokenValidatorResult.success())
                .orElseGet(() -> OAuth2TokenValidatorResult.failure(REVOKED));
    }
}
