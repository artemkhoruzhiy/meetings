package org.example.meetings.profile;

import java.util.UUID;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.TokenIssuer;
import org.example.meetings.auth.User;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.common.InvalidFieldException;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.profile.ProfileDtos.ChangePasswordRequest;
import org.example.meetings.profile.ProfileDtos.UpdatePreferencesRequest;
import org.example.meetings.profile.ProfileDtos.UpdateProfileRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ProfileService {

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
        var user = requireUser(userId);
        user.changeDisplayName(request.displayName());
        return UserResponse.from(user);
    }

    @Transactional
    public UserResponse updatePreferences(UUID userId, UpdatePreferencesRequest request) {
        var user = requireUser(userId);
        user.changeTimeSettings(request.timeZone(), request.timeFormat());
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
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw new InvalidFieldException("newPassword", "New password must differ from the current one");
        }
        user.changePassword(passwordEncoder.encode(request.newPassword()));
        return tokens.issue(user);
    }

    private User requireUser(UUID userId) {
        return users.findById(userId).orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
    }
}
