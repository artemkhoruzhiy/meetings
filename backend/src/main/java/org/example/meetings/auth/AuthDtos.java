package org.example.meetings.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

/** Request/response contracts for the auth API. Entities never leave the service layer. */
public final class AuthDtos {

    private AuthDtos() {}

    /**
     * The login is stripped of surrounding whitespace, so " bob " and "bob" are the same account. BCrypt ignores input
     * beyond 72 bytes, so longer passwords are rejected rather than silently truncated.
     */
    public record RegisterRequest(
            @NotBlank(message = "Enter a login") @Size(max = 50, message = "Login must be at most 50 characters")
            String login,

            @NotBlank(message = "Enter a password")
            @Size(min = 8, max = 72, message = "Password must be 8 to 72 characters")
            String password) {

        public RegisterRequest {
            login = strip(login);
        }
    }

    public record LoginRequest(
            @NotBlank(message = "Enter your login") String login,
            @NotBlank(message = "Enter your password") String password) {

        public LoginRequest {
            login = strip(login);
        }
    }

    /**
     * {@code displayName} is null until the user sets one. {@code avatarId} changes whenever the avatar changes, so
     * clients can tell that their copy of the image is stale, and is null without an avatar.
     */
    public record UserResponse(UUID id, String login, String displayName, UUID avatarId, Instant createdAt) {

        public static UserResponse from(User u) {
            return new UserResponse(u.getId(), u.getLogin(), u.getDisplayName(), u.getAvatarId(), u.getCreatedAt());
        }
    }

    public record TokenResponse(String token, String tokenType, Instant expiresAt) {}

    private static String strip(String s) {
        return s == null ? null : s.strip();
    }
}
