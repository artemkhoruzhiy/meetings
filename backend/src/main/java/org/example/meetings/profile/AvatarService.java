package org.example.meetings.profile;

import java.util.UUID;
import org.example.meetings.auth.AuthDtos.UserResponse;
import org.example.meetings.auth.User;
import org.example.meetings.auth.UserRepository;
import org.example.meetings.common.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

/**
 * The content is written before the transaction that refers to it and removed after the one that stops referring to it,
 * so the user never points at a missing image and no database connection is held meanwhile.
 */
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

    /** The stored PNG. */
    public byte[] read(UUID userId) {
        return users.findById(userId)
                .map(User::getAvatarId)
                .flatMap(storage::read)
                .orElseThrow(() -> new NotFoundException("You have no avatar"));
    }

    /** Stores a new image, points the user at it and deletes the old one. A rejected upload changes nothing. */
    public UserResponse replace(UUID userId, MultipartFile upload) {
        var image = images.reencode(upload);
        var avatarId = UUID.randomUUID();
        storage.store(avatarId, image);
        Change change;
        try {
            change = change(userId, avatarId);
        } catch (RuntimeException e) {
            storage.delete(avatarId);
            throw e;
        }
        deleteOld(change);
        return change.user();
    }

    /** Removes the avatar. Succeeds when there is none. */
    public void delete(UUID userId) {
        deleteOld(change(userId, null));
    }

    private Change change(UUID userId, UUID avatarId) {
        return transaction.execute(status -> {
            var user = users.findByIdForUpdate(userId)
                    .orElseThrow(() -> new NotFoundException("User " + userId + " not found"));
            var previous = user.getAvatarId();
            user.changeAvatar(avatarId);
            return new Change(previous, UserResponse.from(user));
        });
    }

    private void deleteOld(Change change) {
        if (change.previousAvatarId() != null) {
            storage.delete(change.previousAvatarId());
        }
    }

    private record Change(UUID previousAvatarId, UserResponse user) {}
}
