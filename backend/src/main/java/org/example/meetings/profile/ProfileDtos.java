package org.example.meetings.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.example.meetings.auth.NewPassword;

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

    public record ChangePasswordRequest(
            @NotBlank(message = "Enter your current password")
            String currentPassword,

            @NotBlank(message = "Enter a new password") @NewPassword
            String newPassword) {}
}
