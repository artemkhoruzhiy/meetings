package org.example.meetings.profile;

import java.util.UUID;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.common.NotFoundException;
import org.example.meetings.profile.ProfileDtos.UpdateProfileRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ProfileService {

    private final UserRepository users;

    public ProfileService(UserRepository users) {
        this.users = users;
    }

    @Transactional
    public UserResponse update(UUID userId, UpdateProfileRequest request) {
        var user = users.findById(userId).orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
        user.changeDisplayName(request.displayName());
        return UserResponse.from(user);
    }
}
