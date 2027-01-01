package org.example.meetings.profile;

import jakarta.validation.Valid;
import org.example.meetings.auth.AuthDtos.TokenResponse;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.CurrentUser;
import org.example.meetings.profile.ProfileDtos.ChangePasswordRequest;
import org.example.meetings.profile.ProfileDtos.UpdatePreferencesRequest;
import org.example.meetings.profile.ProfileDtos.UpdateProfileRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The caller's own profile. There is no user id in the path, so it only ever acts on the token's owner. */
@RestController
@RequestMapping("/api/profile")
public class ProfileController {

    private final ProfileService service;

    public ProfileController(ProfileService service) {
        this.service = service;
    }

    @PutMapping
    public UserResponse update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdateProfileRequest request) {
        return service.update(CurrentUser.id(jwt), request);
    }

    @PutMapping("/preferences")
    public UserResponse updatePreferences(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdatePreferencesRequest request) {
        return service.updatePreferences(CurrentUser.id(jwt), request);
    }

    /** Invalidates every token of the user, including the one this request came with. The response has its successor. */
    @PutMapping("/password")
    public TokenResponse changePassword(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangePasswordRequest request) {
        return service.changePassword(CurrentUser.id(jwt), request);
    }
}
