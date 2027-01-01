package org.example.meetings.profile;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.TokenIssuer;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.common.InvalidFieldException;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.profile.ProfileDtos.ChangePasswordRequest;
import org.example.meetings.profile.ProfileDtos.UpdateProfileRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ProfileService {

    /** BCrypt refuses to encode more. */
    private static final int MAX_PASSWORD_BYTES = 72;

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenIssuer tokens;

    public ProfileService(UserRepository users, PasswordEncoder passwordEncoder, TokenIssuer tokens) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
    }

    @Transactional
    public UserResponse update(UUID userId, UpdateProfileRequest request) {
        var user = users.findById(userId).orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
        user.changeDisplayName(request.displayName());
        return UserResponse.from(user);
    }

    /**
     * Signs out every session of the user, and returns a new token so that the caller's can go on. The row is locked, so
     * of two simultaneous changes the second is checked against the password the first one set.
     */
    @Transactional
    public TokenResponse changePassword(UUID userId, ChangePasswordRequest request) {
        var user = users.findByIdForUpdate(userId)
                .orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new InvalidFieldException("currentPassword", "Current password is incorrect");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new InvalidFieldException("newPassword", "New password must differ from the current one");
        }
        if (request.newPassword().getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new InvalidFieldException(
                    "newPassword",
                    "Password is too long. Accented and non-Latin letters count as more than one character");
        }
        user.changePassword(passwordEncoder.encode(request.newPassword()));
        return tokens.issue(user);
    }
}
