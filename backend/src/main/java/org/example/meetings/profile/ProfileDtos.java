package org.example.meetings.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Request/response contracts for the profile API. */
public final class ProfileDtos {

    private ProfileDtos() {}

    /**
     * The name is stripped of surrounding whitespace before its length is checked. A missing, null or blank name removes
     * the current one.
     */
    public record UpdateProfileRequest(
            @Size(max = 50, message = "Display name must be at most 50 characters")
            String displayName) {

        public UpdateProfileRequest {
            displayName = displayName == null ? null : displayName.strip();
        }
    }

    /** The new password has the same limits as at registration. */
    public record ChangePasswordRequest(
            @NotBlank(message = "Enter your current password")
            String currentPassword,

            @NotBlank(message = "Enter a new password")
            @Size(min = 8, max = 72, message = "Password must be 8 to 72 characters")
            String newPassword) {}
}
