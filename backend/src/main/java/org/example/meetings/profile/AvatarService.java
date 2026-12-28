package org.example.meetings.profile;

import java.util.UUID;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.common.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

@Service
public class AvatarService {

    private final UserRepository users;
    private final AvatarImages images;
    private final AvatarStorage storage;
    private final TransactionTemplate transaction;

    AvatarService(UserRepository users, AvatarImages images, AvatarStorage storage, TransactionTemplate transaction) {
        this.users = users;
        this.images = images;
        this.storage = storage;
        this.transaction = transaction;
    }

    /**
     * Stores a new image and points the user at it. A rejected upload changes nothing. The content is written before
     * the transaction starts, so no database connection is held meanwhile, and removed again if the update fails.
     */
    public UserResponse replace(UUID userId, MultipartFile upload) {
        var image = images.reencode(upload);
        var avatarId = UUID.randomUUID();
        storage.store(avatarId, image);
        try {
            return transaction.execute(status -> {
                var user = users.findById(userId)
                        .orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
                user.changeAvatar(avatarId);
                return UserResponse.from(user);
            });
        } catch (RuntimeException e) {
            storage.delete(avatarId);
            throw e;
        }
    }
}
